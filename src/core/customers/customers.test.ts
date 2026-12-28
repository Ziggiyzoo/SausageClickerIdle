// Story 9.1 acceptance tests. Core tests may not import src/data, so the shipped values come from the tiny config, whose
// customer balance is the GDD's (interval 180 s, stay 15 s, weights 50/50).
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { tinyConfig } from '../config/fixture.ts'
import type { GameConfig } from '../config/index.ts'
import { UNSAVED_BOUNDARY_KINDS, createCore, drainOutbox, restoreRng } from '../index.ts'
import type { Core, GameEvent, GameState, WelcomeBack } from '../index.ts'
import { deepFreeze } from '../state/freeze.ts'

type Arrival = { readonly at: number; readonly id: string }

const withBalance = (patch: Partial<GameConfig['balance']>): GameConfig => {
  const base = tinyConfig()
  return { ...base, balance: { ...base.balance, ...patch } }
}
const attended = (core: Core, seed = 1): GameState =>
  core.apply(core.initialState(seed), { type: 'setAttention', on: true })
const owning = (state: GameState, patch: Partial<GameState>): GameState =>
  deepFreeze({ ...state, ...patch, revision: state.revision + 1 })

const run = (core: Core, from: GameState, seconds: number, dt = 1) => {
  const rng = restoreRng(from.rng)
  const events: GameEvent[] = []
  let state = from
  const steps = Math.ceil(seconds / dt)
  for (let i = 0; i < steps; i++) {
    state = core.step(state, dt, rng)
    const drained = drainOutbox(state)
    events.push(...drained.events)
    state = drained.state
  }
  const arrivals: Arrival[] = events.flatMap((e) => (e.type === 'customerArrived' ? [{ at: e.at, id: e.id }] : []))
  return { state, events, arrivals }
}
const gapsOf = (arrivals: readonly Arrival[]): number[] => arrivals.slice(1).map((a, i) => a.at - arrivals[i]!.at)
const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length

const core = createCore(tinyConfig())
const { CUSTOMER_INTERVAL: INTERVAL, CUSTOMER_STAY_SECONDS: STAY } = core.config.balance
const customerKinds = (s: GameState) => s.boundaries.filter((b) => b.kind.startsWith('customer'))

describe('arrival (Story 9.1, AC 1)', () => {
  it('appears about every CUSTOMER_INTERVAL while attention is true: each gap within half to one and a half intervals, mean on the interval', () => {
    const { arrivals } = run(core, attended(core), 200_000, 100)
    expect(arrivals.length).toBeGreaterThan(900)
    expect(arrivals[0]!.at).toBeGreaterThanOrEqual(0.5 * INTERVAL - 1e-9)
    expect(arrivals[0]!.at).toBeLessThanOrEqual(1.5 * INTERVAL + 1e-9)
    const gaps = gapsOf(arrivals)
    for (const gap of gaps) {
      expect(gap).toBeGreaterThanOrEqual(0.5 * INTERVAL - 1e-9)
      expect(gap).toBeLessThanOrEqual(1.5 * INTERVAL + 1e-9)
    }
    expect(Math.abs(mean(gaps) - INTERVAL) / INTERVAL).toBeLessThan(0.05)
  })

  it('sets the active customer with its type, arrival and leaving time, and raises customerArrived with the type id', () => {
    const rng = restoreRng(attended(core).rng)
    let s = attended(core)
    let seen = 0
    for (let i = 0; i < 20_000 && seen < 5; i++) {
      s = core.step(s, 1, rng)
      const arrived = s.outbox.filter((e) => e.type === 'customerArrived')
      if (arrived.length > 0) {
        seen++
        expect(arrived).toHaveLength(1)
        const c = s.customer
        expect(c).not.toBeNull()
        expect(arrived[0]).toMatchObject({ type: 'customerArrived', id: c!.type, at: c!.arrivedAt })
        expect(c!.leavesAt - c!.arrivedAt).toBe(STAY)
      }
      s = drainOutbox(s).state
    }
    expect(seen).toBe(5)
  })

  it('leaves at the end of the stay: nothing is paid, no counter moves and the next arrival stays scheduled', () => {
    let s = attended(core)
    const rng = restoreRng(s.rng)
    while (s.customer === null) s = core.step(s, 1, rng)
    const at = s.customer.leavesAt
    const served = s.customersServed
    s = core.step(s, at - s.time + 0.5, rng)
    expect(s.customer).toBeNull()
    expect(s.customersServed).toBe(served)
    expect(s.eventsCountered).toBe(0)
    expect(s.boundaries.some((b) => b.kind === 'customerSpawn')).toBe(true)
    expect(s.boundaries.some((b) => b.kind === 'customerLeave')).toBe(false)
  })

  it('has one customer at a time, even when the stay is longer than the shortest gap', () => {
    const slow = createCore(withBalance({ CUSTOMER_STAY_SECONDS: 200 }))
    let s = attended(slow)
    const rng = restoreRng(s.rng)
    let previousLeave = -Infinity
    let ties = 0
    for (let i = 0; i < 20_000; i++) {
      s = slow.step(s, 1, rng)
      for (const e of drainOutbox(s).events) {
        if (e.type !== 'customerArrived') continue
        expect(e.at).toBeGreaterThanOrEqual(previousLeave - 1e-9)
        // A gap shorter than the stay puts the next spawn exactly on the leaving: the leaving fires first, so the spawn is
        // not dropped and the customer arrives at that instant.
        if (e.at === previousLeave) ties++
        previousLeave = s.customer!.leavesAt
      }
      s = drainOutbox(s).state
    }
    expect(previousLeave).toBeGreaterThan(0)
    expect(ties).toBeGreaterThan(10)
  })

  it('applies the Condiment Station signature and Open Late to the interval', () => {
    const base = attended(core)
    const both = owning(base, { owned: { 'condiment-station': 1000 }, franchiseLevels: { 'open-late': 10 } })
    const factor = 0.5 * 0.95 ** 10
    const { arrivals } = run(core, both, 60_000, 50)
    const gaps = gapsOf(arrivals)
    expect(gaps.length).toBeGreaterThan(500)
    for (const gap of gaps) {
      expect(gap).toBeGreaterThanOrEqual(0.5 * INTERVAL * factor - 1e-9)
      expect(gap).toBeLessThanOrEqual(1.5 * INTERVAL * factor + 1e-9)
    }
    expect(Math.abs(mean(gaps) - INTERVAL * factor) / (INTERVAL * factor)).toBeLessThan(0.06)
  })
})

describe('type (Story 9.1, AC 3)', () => {
  const shareOfCritics = (patch: Partial<GameConfig['balance']>) => {
    const c = createCore(withBalance(patch))
    const { arrivals } = run(c, attended(c), 150_000, 100)
    return { arrivals, critics: arrivals.filter((a) => a.id === 'food-critic').length, c }
  }

  it('draws Food critic or Bulk order by the two weights', () => {
    const { arrivals, critics } = shareOfCritics({ CUSTOMER_WEIGHT_CRITIC: 50, CUSTOMER_WEIGHT_BULK: 50 })
    expect(new Set(arrivals.map((a) => a.id))).toEqual(new Set(['food-critic', 'bulk-order']))
    expect(critics / arrivals.length).toBeGreaterThan(0.42)
    expect(critics / arrivals.length).toBeLessThan(0.58)
  })

  it('follows unequal weights', () => {
    const { arrivals, critics } = shareOfCritics({ CUSTOMER_WEIGHT_CRITIC: 3, CUSTOMER_WEIGHT_BULK: 1 })
    expect(critics / arrivals.length).toBeGreaterThan(0.67)
    expect(critics / arrivals.length).toBeLessThan(0.83)
  })

  it('never draws a type whose weight is 0', () => {
    const none = shareOfCritics({ CUSTOMER_WEIGHT_CRITIC: 0, CUSTOMER_WEIGHT_BULK: 1 })
    expect(none.arrivals.length).toBeGreaterThan(100)
    expect(none.critics).toBe(0)
    const only = shareOfCritics({ CUSTOMER_WEIGHT_CRITIC: 1, CUSTOMER_WEIGHT_BULK: 0 })
    expect(only.critics).toBe(only.arrivals.length)
  })
})

describe('the customers stream and determinism (Story 9.1, AC 1)', () => {
  it('draws from the customers stream only: the other streams the customer chain does not use stay where they were', () => {
    const start = attended(core)
    const { state } = run(core, start, 2000, 10)
    expect(state.rng.customers).not.toEqual(start.rng.customers)
    expect(state.rng.minigame).toEqual(start.rng.minigame)
    expect(state.rng.generation).toEqual(start.rng.generation)
    expect(state.rng.bot).toEqual(start.rng.bot)
  })

  it('leaves the rival events where they were: the same events at the same times with customers far away', () => {
    const away = createCore(withBalance({ CUSTOMER_INTERVAL: 1e12 }))
    const starts = (c: Core) =>
      run(c, attended(c), 3000, 5).events.flatMap((e) => (e.type === 'eventStart' ? [{ at: e.at, id: e.id }] : []))
    const without = starts(away)
    expect(without.length).toBeGreaterThan(5)
    expect(starts(core)).toEqual(without)
  })

  it('gives the same arrivals whatever the step size (property)', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 32 - 1 }), fc.integer({ min: 1, max: 97 }), (seed, dt) => {
        const total = Math.ceil(3000 / dt) * dt
        const fine = run(core, attended(core, seed), total, 1)
        const coarse = run(core, attended(core, seed), total, dt)
        expect(coarse.arrivals).toEqual(fine.arrivals)
        expect(coarse.state.rng.customers).toEqual(fine.state.rng.customers)
        expect(coarse.state.customer).toEqual(fine.state.customer)
      }),
      { numRuns: 25 },
    )
  })
})

describe('time scale (Story 9.1, AC 5; spec-7-6 deferred entry)', () => {
  const scaled = (scale: () => number) => createCore(tinyConfig(), {}, {}, undefined, undefined, scale)
  const firstCustomer = (c: Core, from: GameState = attended(c)): GameState => {
    let s = from
    const rng = restoreRng(s.rng)
    for (let i = 0; i < 2000 && s.customer === null; i++) s = c.step(s, 1, rng)
    expect(s.customer).not.toBeNull()
    return s
  }

  it('stays CUSTOMER_STAY_SECONDS under the default scale of 1', () => {
    const c = firstCustomer(core).customer!
    expect(c.leavesAt - c.arrivedAt).toBe(STAY)
  })

  it('stretches the stay by the supplied scale (Relaxed timing)', () => {
    const c = firstCustomer(scaled(() => core.config.balance.RELAXED_TIME_SCALE)).customer!
    expect(c.leavesAt - c.arrivedAt).toBe(STAY * 2)
  })

  it('reads the supplier at each arrival and keeps the stay of a customer already present', () => {
    let scale = 1
    const c = scaled(() => scale)
    const first = firstCustomer(c)
    scale = 3
    const unchanged = first.customer!
    expect(unchanged.leavesAt - unchanged.arrivedAt).toBe(STAY)
    const rng = restoreRng(first.rng)
    let s = c.step(first, unchanged.leavesAt - first.time + 0.5, rng)
    expect(s.customer).toBeNull()
    for (let i = 0; i < 2000 && s.customer === null; i++) s = c.step(s, 1, rng)
    expect(s.customer!.leavesAt - s.customer!.arrivedAt).toBe(STAY * 3)
  })

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, 'two' as unknown as number])(
    'refuses a supplier that returns %s when a customer arrives',
    (bad) => {
      const c = scaled(() => bad)
      const s = attended(c)
      const rng = restoreRng(s.rng)
      expect(() => c.step(s, 2000, rng)).toThrow(TypeError)
    },
  )
})

describe('attention and offline (Story 9.1, AC 2)', () => {
  it('spawns nothing and schedules nothing while attention is false', () => {
    const s = core.initialState(1)
    const out = run(core, s, 5000, 50)
    expect(out.arrivals).toEqual([])
    expect(out.state.customer).toBeNull()
    expect(customerKinds(out.state)).toEqual([])
    expect(out.state.rng.customers).toEqual(s.rng.customers)
  })

  it('drops a spawn that falls due while hidden, and a customer arrives once attention returns', () => {
    let s = attended(core)
    const rng = restoreRng(s.rng)
    s = core.step(s, 0, rng)
    const spawn = s.boundaries.find((b) => b.kind === 'customerSpawn')
    expect(spawn).toBeDefined()
    s = core.apply(s, { type: 'setAttention', on: false })
    s = core.step(s, spawn!.at + 1000 - s.time, rng)
    expect(s.customer).toBeNull()
    expect(drainOutbox(s).events.some((e) => e.type === 'customerArrived')).toBe(false)
    expect(customerKinds(s)).toEqual([])
    s = core.apply(drainOutbox(s).state, { type: 'setAttention', on: true })
    const back = run(core, s, 400, 1)
    expect(back.arrivals.length).toBeGreaterThan(0)
  })

  it('never spawns offline: a settle clears the customer and its boundaries, moves no time and raises nothing', () => {
    let s = attended(core)
    const rng = restoreRng(s.rng)
    while (s.customer === null) s = core.step(s, 1, rng)
    expect(customerKinds(s).length).toBeGreaterThan(0)
    const away = core.apply(drainOutbox(s).state, { type: 'setAttention', on: false })
    const settled = core.settleOffline(away, 86_400).state
    expect(settled.customer).toBeNull()
    expect(customerKinds(settled)).toEqual([])
    expect(settled.time).toBe(s.time)
    expect(settled.outbox.some((e) => e.type === 'customerArrived')).toBe(false)
    expect(settled.customersServed).toBe(s.customersServed)
  })

  it('resumes after a settle: the next step schedules afresh', () => {
    let s = attended(core)
    const rng = restoreRng(s.rng)
    while (s.customer === null) s = core.step(s, 1, rng)
    const away = core.settleOffline(core.apply(drainOutbox(s).state, { type: 'setAttention', on: false }), 3600).state
    const back = core.apply(away, { type: 'setAttention', on: true })
    expect(run(core, back, 600, 1).arrivals.length).toBeGreaterThan(0)
  })
})

describe('a customer already present (Story 9.1)', () => {
  it('still leaves on time while the game is hidden', () => {
    let s = attended(core)
    const rng = restoreRng(s.rng)
    while (s.customer === null) s = core.step(s, 1, rng)
    const leavesAt = s.customer.leavesAt
    s = core.apply(drainOutbox(s).state, { type: 'setAttention', on: false })
    s = core.step(s, leavesAt - s.time + 0.5, rng)
    expect(s.customer).toBeNull()
  })

  it('is not cleared by a leaving that was made for an earlier customer', () => {
    let s = attended(core)
    const rng = restoreRng(s.rng)
    while (s.customer === null) s = core.step(s, 1, rng)
    const stale = { at: s.time + 1, kind: 'customerLeave' }
    s = deepFreeze({ ...s, boundaries: [stale, ...s.boundaries.filter((b) => b.kind !== 'customerLeave')] })
    const next = core.step(s, 2, rng)
    expect(next.customer).toEqual(s.customer)
  })

  it('keeps it through a settle of 0 seconds: no time was missed, as for a running event', () => {
    let s = attended(core)
    const rng = restoreRng(s.rng)
    while (s.customer === null) s = core.step(s, 1, rng)
    expect(core.settleOffline(s, 0).state.customer).toEqual(s.customer)
  })
})

describe('dismiss (Story 9.1, AC 5)', () => {
  const present = (): { s: GameState; rng: ReturnType<typeof restoreRng> } => {
    let s = attended(core)
    const rng = restoreRng(s.rng)
    while (s.customer === null) s = core.step(s, 1, rng)
    return { s: drainOutbox(s).state, rng }
  }

  it('ends the visit: the customer and its leaving boundary go, the next arrival stays, nothing is paid', () => {
    const { s } = present()
    const result = core.applyResult(s, { type: 'dismissCustomer' })
    expect(result.result).toBe('ok')
    expect(result.state.customer).toBeNull()
    expect(result.state.boundaries.some((b) => b.kind === 'customerLeave')).toBe(false)
    expect(result.state.boundaries.some((b) => b.kind === 'customerSpawn')).toBe(true)
    expect(result.state.cash).toEqual(s.cash)
    expect(result.state.customersServed).toBe(s.customersServed)
  })

  it('lets the next customer arrive on schedule after a dismissal', () => {
    const { s } = present()
    const dismissed = core.apply(s, { type: 'dismissCustomer' })
    expect(run(core, dismissed, 600, 1).arrivals.length).toBeGreaterThan(0)
  })

  it('refuses with the same state object when no customer is present', () => {
    const s = attended(core)
    const result = core.applyResult(s, { type: 'dismissCustomer' })
    expect(result.result).toBe('noCustomer')
    expect(result.state).toBe(s)
  })

  it('is refused the second time', () => {
    const { s } = present()
    const once = core.apply(s, { type: 'dismissCustomer' })
    expect(core.applyResult(once, { type: 'dismissCustomer' }).result).toBe('noCustomer')
  })
})

describe('Move on (Story 9.1; GDD D16; deferred entry "Move on boundary kinds")', () => {
  const three = (): GameConfig => {
    const base = tinyConfig()
    return {
      ...base,
      balance: {
        ...base.balance,
        START_CASH: 1000,
        RIVAL_REGION_BASE: 0.1,
        RIVAL_LOCATION_STEP: 2,
        RIVAL_LIMIT_RATIO: 100,
      },
      regions: [
        {
          ...base.regions[0]!,
          locations: ['a', 'b', 'c'].map((id) => ({
            id,
            name: id,
            rivalName: `Batterside ${id}`,
            rivalGrowthScale: 1,
          })),
        },
      ],
    }
  }
  const moving = createCore(three())

  const wonWithCustomer = (): GameState => {
    // Won first, at time 0: the win is permanent until Move on, so waiting for the customer cannot lose it.
    let s = attended(moving)
    for (let i = 0; i < 100 && s.win === null; i++) s = moving.apply(s, { type: 'buy', item: 'bun-tray' })
    expect(s.win).not.toBeNull()
    const rng = restoreRng(s.rng)
    while (s.customer === null) s = moving.step(s, 1, rng)
    return s
  }

  it('clears the customer and drops the customer boundaries, and the next step schedules afresh', () => {
    const s = wonWithCustomer()
    expect(s.customer).not.toBeNull()
    const moved = moving.applyResult(s, { type: 'moveOn' })
    expect(moved.result).toBe('ok')
    expect(moved.state.customer).toBeNull()
    expect(customerKinds(moved.state)).toEqual([])
    const out = run(moving, moved.state, 600, 1)
    expect(out.arrivals.length).toBeGreaterThan(0)
  })

  it('holds no mini-game session or boundary kind for Move on to drop except the offline one it keeps (Story 9.3, 9.6; a key-name check, the next tests run Move on)', () => {
    const state = moving.initialState(1)
    // Story 9.6: `offlineSession` is the game open for an offer Move on keeps (the test below), not for the place it leaves.
    expect(Object.keys(state).filter((k) => /session|minigame/i.test(k))).toEqual(['minigameReadyAt', 'offlineSession'])
    expect([...UNSAVED_BOUNDARY_KINDS].filter((k) => /minigame|session/i.test(k))).toEqual([])
  })

  it('runs Move on with a cooldown set and keeps it', () => {
    const s = wonWithCustomer()
    const moved = moving.apply(owning(s, { minigameReadyAt: s.time + 100 }), { type: 'moveOn' })
    expect(moved.minigameReadyAt).toBe(s.time + 100)
  })

  it('never touches the mini-game cooldown, a waiting before-you-go boost or the welcome-back record', () => {
    const s = wonWithCustomer()
    const kept = owning(s, {
      minigameReadyAt: s.time + 100,
      beforeYouGo: { band: 'good', fraction: 0.8 },
      customersServed: 7,
      welcomeBack: { summary: {} as WelcomeBack['summary'], claimed: false, bonus: null },
    })
    const moved = moving.apply(kept, { type: 'moveOn' })
    expect(moved.minigameReadyAt).toBe(kept.minigameReadyAt)
    expect(moved.beforeYouGo).toEqual(kept.beforeYouGo)
    expect(moved.customersServed).toBe(7)
    expect(moved.welcomeBack).toEqual(kept.welcomeBack)
  })

  it('keeps the game open for a welcome-back or a boost, whose offers it keeps (Story 9.6)', () => {
    const s = wonWithCustomer()
    const kept = owning(s, { offlineSession: { route: 'beforeYouGo', gameId: 'sausage-catch', seed: 9 } })
    const moved = moving.applyResult(kept, { type: 'moveOn' })
    expect(moved.result).toBe('ok')
    expect(moved.state.offlineSession).toEqual(kept.offlineSession)
  })
})

describe('a countered rival event leaves the customer alone (Story 9.1 review, finding 1)', () => {
  const chippy: GameConfig['achievements'][number] = {
    id: 'chippy',
    name: 'Chippy',
    condition: { kind: 'counter', counter: 'eventsCountered', threshold: 50 },
    unlock: 'auto-counter',
  }
  const withEvent = (
    counterFactor: number,
    held: boolean,
  ): { c: Core; s: GameState; rng: ReturnType<typeof restoreRng> } => {
    const base = tinyConfig()
    const rival = {
      id: 'fish-friday-rush',
      name: 'Fish Friday rush',
      target: 'rival' as const,
      multiplier: 1.5,
      durationSeconds: 30,
      counterFactor,
    }
    const c = createCore({ ...base, events: [rival], achievements: held ? [chippy] : [] })
    let s = owning(attended(c), { owned: { 'bun-tray': 20 }, achievements: held ? ['chippy'] : [] })
    const rng = restoreRng(s.rng)
    for (
      let i = 0;
      i < 100_000 && !(s.customer !== null && s.activeEvent !== null && s.customer.leavesAt - s.time > 10);
      i++
    )
      s = c.step(s, 1, rng)
    expect(s.customer).not.toBeNull()
    expect(s.activeEvent).not.toBeNull()
    return { c, s: drainOutbox(s).state, rng }
  }
  const keepsCustomer = (after: GameState, before: GameState) => {
    expect(after.activeEvent).toBeNull()
    expect(after.customer).toEqual(before.customer)
    for (const kind of ['customerLeave', 'customerSpawn'])
      expect(after.boundaries.filter((b) => b.kind === kind)).toEqual(before.boundaries.filter((b) => b.kind === kind))
    expect(after.boundaries.some((b) => b.kind === 'eventEnd')).toBe(false)
  }

  it('by a click: the customer, its leaving and the next arrival stay', () => {
    const { c, s } = withEvent(0.25, false)
    let after = s
    for (let i = 0; i < 500 && after.activeEvent !== null; i++)
      after = c.apply(deepFreeze({ ...after, clickTokens: 2, clickTokenAt: after.time }), { type: 'click' })
    expect(after.eventsCountered).toBe(s.eventsCountered + 1)
    keepsCustomer(after, s)
  })

  it('by the auto-counter: the customer, its leaving and the next arrival stay', () => {
    const { c, s, rng } = withEvent(1, true)
    let after = s
    for (let i = 0; i < 60 && after.activeEvent !== null; i++) after = c.step(after, 0.25, rng)
    expect(after.eventsCountered).toBe(s.eventsCountered + 1)
    expect(after.time - s.time).toBeLessThan(s.customer!.leavesAt - s.time)
    keepsCustomer(after, s)
  })
})
