// Story 9.2 acceptance tests: the free reward of a customer. Core tests may not import src/data, so the values come from the
// tiny config, whose customer balance is the GDD's (x2 for 30 s, 60 s of income).
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fromNumber, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import type { GameConfig } from '../config/index.ts'
import { createCore, restoreRng, serializeState } from '../index.ts'
import type { Core, CustomerType, GameState } from '../index.ts'
import { deepFreeze } from '../state/freeze.ts'

const withBalance = (patch: Partial<GameConfig['balance']>): GameConfig => {
  const base = tinyConfig()
  return { ...base, balance: { ...base.balance, ...patch } }
}
const ONLY: Record<CustomerType, Partial<GameConfig['balance']>> = {
  'food-critic': { CUSTOMER_WEIGHT_CRITIC: 1, CUSTOMER_WEIGHT_BULK: 0 },
  'bulk-order': { CUSTOMER_WEIGHT_CRITIC: 0, CUSTOMER_WEIGHT_BULK: 1 },
}
const make = (type: CustomerType, patch: Partial<GameConfig['balance']> = {}) =>
  createCore(withBalance({ ...ONLY[type], ...patch }))

const visited = (core: Core, owned = 30, seed = 1): GameState => {
  const start = core.apply(core.initialState(seed), { type: 'setAttention', on: true })
  let s: GameState = deepFreeze({ ...start, owned: { 'bun-tray': owned }, revision: start.revision + 1 })
  const rng = restoreRng(s.rng)
  for (let i = 0; i < 2000 && s.customer === null; i++) s = core.step(s, 1, rng)
  expect(s.customer).not.toBeNull()
  return s
}
const income = (core: Core, s: GameState): number => toNumber(core.derive(s, core.context()).incomePerSecond)

describe('Food critic free reward (Story 9.2, AC 1)', () => {
  const core = make('food-critic')
  const { CUSTOMER_CRITIC_FREE_MULTIPLIER: FACTOR, CUSTOMER_CRITIC_FREE_SECONDS: SECONDS } = core.config.balance

  it('multiplies income by the config factor for the config duration and pays no currency', () => {
    const s = visited(core)
    const before = income(core, s)
    const { state, result } = core.applyResult(s, { type: 'serveCustomer' })
    expect(result).toBe('ok')
    expect(state.customerBoost).toEqual({ multiplier: FACTOR, endsAt: s.time + SECONDS })
    expect(income(core, state)).toBeCloseTo(before * FACTOR, 6)
    expect(state.cash).toEqual(s.cash)
    expect(state.cashEarned).toEqual(s.cashEarned)
  })

  it('bumps the revision, so the memoized income is not stale (deferred 9.1 finding 15)', () => {
    const s = visited(core)
    const warm = income(core, s)
    const { state } = core.applyResult(s, { type: 'serveCustomer' })
    expect(state.revision).toBeGreaterThan(s.revision)
    expect(income(core, state)).toBeCloseTo(warm * FACTOR, 6)
  })

  it('earns the boosted rate for exactly the duration, then ends at its boundary and bumps the revision', () => {
    const s = visited(core)
    const base = income(core, s)
    const { state } = core.applyResult(s, { type: 'serveCustomer' })
    const rng = restoreRng(state.rng)
    expect(state.boundaries.some((b) => b.kind === 'customerBoostEnd' && b.at === s.time + SECONDS)).toBe(true)
    const during = core.step(state, SECONDS - 1, rng)
    expect(during.customerBoost).not.toBeNull()
    const after = core.step(during, 5, rng)
    expect(after.customerBoost).toBeNull()
    expect(after.revision).toBeGreaterThan(during.revision)
    expect(income(core, after)).toBeCloseTo(base, 6)
    const plain = core.step(s, SECONDS + 4, restoreRng(s.rng))
    const gained = toNumber(after.cash) - toNumber(plain.cash)
    expect(gained).toBeCloseTo(base * (FACTOR - 1) * SECONDS, 3)
  })

  it('does not enter the income before events, so the income curve and dividends never see the boost', () => {
    const s = visited(core)
    const { state } = core.applyResult(s, { type: 'serveCustomer' })
    const d = core.derive(state, core.context())
    expect(toNumber(d.incomeBeforeEvents)).toBeCloseTo(toNumber(core.derive(s, core.context()).incomeBeforeEvents), 6)
    expect(toNumber(d.incomePerSecond)).toBeGreaterThan(toNumber(d.incomeBeforeEvents))
  })

  it('replaces a running boost with a fresh one instead of stacking (owner to confirm)', () => {
    const s = visited(core)
    const first = core.applyResult(s, { type: 'serveCustomer' }).state
    const rng = restoreRng(first.rng)
    const later = deepFreeze({
      ...core.step(first, 10, rng),
      customer: { type: 'food-critic' as const, arrivedAt: 0, leavesAt: 99 },
    })
    const second = core.applyResult(later, { type: 'serveCustomer' }).state
    expect(second.customerBoost).toEqual({ multiplier: FACTOR, endsAt: later.time + SECONDS })
    expect(second.boundaries.filter((b) => b.kind === 'customerBoostEnd')).toHaveLength(1)
    expect(income(core, second)).toBeCloseTo(income(core, s) * FACTOR, 6)
  })

  it('ignores a stray end boundary when no boost runs', () => {
    const s = visited(core)
    const stray = deepFreeze({
      ...s,
      boundaries: [...s.boundaries, { at: s.time + 1, kind: 'customerBoostEnd' }].sort((a, b) => a.at - b.at),
    })
    const out = core.step(stray, 5, restoreRng(stray.rng))
    expect(out.customerBoost).toBeNull()
  })

  it('ignores an end that comes before a running boost ends, and a real end changes only the boost', () => {
    const s = visited(core)
    const running = deepFreeze({
      ...s,
      customerBoost: { multiplier: FACTOR, endsAt: s.time + 10 },
      boundaries: [...s.boundaries, { at: s.time + 1, kind: 'customerBoostEnd' }].sort((a, b) => a.at - b.at),
    })
    const early = core.step(running, 2, restoreRng(running.rng))
    expect(early.customerBoost).toEqual(running.customerBoost)

    const event = {
      id: 'rain-shower',
      target: 'yours',
      multiplier: 0.5,
      counterFactor: 0.0001,
      counter: fromNumber(0),
      startedAt: s.time,
      endsAt: s.time + 100,
    } as const
    const due = deepFreeze({
      ...running,
      activeEvent: event,
      customerBoost: { multiplier: FACTOR, endsAt: s.time + 1 },
    })
    const ended = core.step(due, 2, restoreRng(due.rng))
    expect(ended.customerBoost).toBeNull()
    expect(ended.activeEvent).toEqual(event)
  })
})

describe('Bulk order free reward (Story 9.2, AC 2)', () => {
  const core = make('bulk-order')
  const { CUSTOMER_BULK_FREE_SECONDS: SECONDS } = core.config.balance

  it('adds the config number of seconds of current income to Cash and to Cash earned, and starts no boost', () => {
    const s = visited(core)
    const rate = income(core, s)
    const { state, result } = core.applyResult(s, { type: 'serveCustomer' })
    expect(result).toBe('ok')
    expect(toNumber(state.cash) - toNumber(s.cash)).toBeCloseTo(rate * SECONDS, 3)
    expect(toNumber(state.cashEarned) - toNumber(s.cashEarned)).toBeCloseTo(rate * SECONDS, 3)
    expect(state.customerBoost).toBeNull()
    expect(income(core, state)).toBeCloseTo(rate, 9)
  })

  it('reads the current income, a running event included', () => {
    const s = visited(core)
    const event = {
      id: 'rain-shower',
      target: 'yours',
      multiplier: 0.5,
      counterFactor: 0.15,
      counter: fromNumber(0),
      startedAt: s.time,
      endsAt: s.time + 20,
    } as const
    const hit = deepFreeze({ ...s, activeEvent: event, revision: s.revision + 1 })
    const { state } = core.applyResult(hit, { type: 'serveCustomer' })
    expect(toNumber(state.cash) - toNumber(hit.cash)).toBeCloseTo(income(core, hit) * SECONDS, 3)
    expect(income(core, hit)).toBeCloseTo(income(core, s) * 0.5, 6)
  })
})

describe.each<CustomerType>(['food-critic', 'bulk-order'])('serving a %s (Story 9.2, AC 3)', (type) => {
  const core = make(type)

  it('removes the customer and its leaving, raises customersServed by one, keeps the next spawn', () => {
    const s = visited(core)
    const { state } = core.applyResult(s, { type: 'serveCustomer' })
    expect(state.customer).toBeNull()
    expect(state.customersServed).toBe(s.customersServed + 1)
    expect(state.boundaries.some((b) => b.kind === 'customerLeave')).toBe(false)
    expect(state.boundaries.some((b) => b.kind === 'customerSpawn')).toBe(true)
  })

  it('pays nothing permanent: Shares, Dimension scope and every permanent field are unchanged', () => {
    const s = visited(core)
    const { state } = core.applyResult(s, { type: 'serveCustomer' })
    expect(state.shares).toEqual(s.shares)
    expect(state.sharesEarned).toEqual(s.sharesEarned)
    expect(state.dimensionScope).toEqual(s.dimensionScope)
    expect(state.franchiseLevels).toEqual(s.franchiseLevels)
    expect(state.dividendLevels).toEqual(s.dividendLevels)
    expect(state.conquered).toEqual(s.conquered)
    expect(state.achievements).toEqual(s.achievements)
    expect(state.grillMaster).toBe(s.grillMaster)
    expect(state.owned).toEqual(s.owned)
  })

  it('is refused with no customer, with the same state object, and a second serve pays nothing twice', () => {
    const s = visited(core)
    const once = core.applyResult(s, { type: 'serveCustomer' })
    const twice = core.applyResult(once.state, { type: 'serveCustomer' })
    expect(twice.result).toBe('noCustomer')
    expect(twice.state).toBe(once.state)
    expect(twice.state.customersServed).toBe(s.customersServed + 1)
    const empty = core.apply(core.initialState(1), { type: 'setAttention', on: true })
    expect(core.applyResult(empty, { type: 'serveCustomer' })).toEqual({ state: empty, result: 'noCustomer' })
  })

  it('defensive: runs the win check on the serve itself, so a state already past the threshold with no win recorded is won there', () => {
    const open = core.apply(core.initialState(1), { type: 'setAttention', on: true })
    const threshold = core.config.balance.WIN_THRESHOLD
    let stale: GameState | null = null
    for (let k = 1; k < 5000 && stale === null; k++) {
      const held = deepFreeze({ ...open, owned: { 'bun-tray': k }, revision: open.revision + 1 })
      if (core.rival.share(held, core.context()) >= threshold) stale = held
    }
    expect(stale).not.toBeNull()
    expect(stale!.win).toBeNull()
    const present = deepFreeze({ ...stale!, customer: { type, arrivedAt: 0, leavesAt: 15 } })
    const { state } = core.applyResult(present, { type: 'serveCustomer' })
    expect(state.win).not.toBeNull()
    expect(state.win!.heldSince).toBe(present.time)
    // Recording the win adds no bump of its own: the serve's revision is the critic's one bump, or none for a Bulk order.
    expect(state.revision).toBe(present.revision + (type === 'food-critic' ? 1 : 0))
    expect(state.outbox.some((e) => e.type === 'win')).toBe(true)
  })

  it('raises the counter once per serve, over many serves (property)', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 12 }), (serves) => {
        let s = visited(core)
        const rng = restoreRng(s.rng)
        let served = 0
        for (let i = 0; i < serves; i++) {
          s = core.applyResult(s, { type: 'serveCustomer' }).state
          served++
          expect(s.customersServed).toBe(served)
          for (let t = 0; t < 2000 && s.customer === null; t++) s = core.step(s, 1, rng)
        }
      }),
      { numRuns: 15 },
    )
  })

  it('moves Cash and Cash earned by the same amount on a serve and on the click after it (property, deferred 8.1)', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 60 }), fc.integer({ min: 1, max: 7 }), (owned, seed) => {
        const s = visited(core, owned, seed)
        const { state } = core.applyResult(s, { type: 'serveCustomer' })
        const cash = toNumber(state.cash) - toNumber(s.cash)
        const earned = toNumber(state.cashEarned) - toNumber(s.cashEarned)
        expect(earned).toBeCloseTo(cash, 6)
        const clicked = core.applyResult(state, { type: 'click' }).state
        expect(toNumber(clicked.cashEarned) - toNumber(state.cashEarned)).toBeCloseTo(
          toNumber(clicked.cash) - toNumber(state.cash),
          6,
        )
      }),
      { numRuns: 20 },
    )
  })
})

describe('market share and the boost (Story 9.2, D30)', () => {
  const core = make('food-critic')

  it('never wins a location by itself: market share ignores the boost, because a win is permanent (GDD "Customers")', () => {
    const open = core.apply(core.initialState(1), { type: 'setAttention', on: true })
    const threshold = core.config.balance.WIN_THRESHOLD
    let found: GameState | null = null
    for (let k = 1; k < 5000 && found === null; k++) {
      const plain = deepFreeze({ ...open, owned: { 'bun-tray': k }, revision: open.revision + 1 })
      const share = core.rival.share(plain, core.context())
      if (share >= threshold) break
      // Without the boost's exclusion a doubled income would cross: the share is within a factor of two below the line.
      if ((share * 2) / (1 + share) >= threshold) found = plain
    }
    expect(found).not.toBeNull()
    const present = deepFreeze({ ...found!, customer: { type: 'food-critic' as const, arrivedAt: 0, leavesAt: 15 } })
    const { state } = core.applyResult(present, { type: 'serveCustomer' })
    expect(core.rival.share(state, core.context())).toBe(core.rival.share(present, core.context()))
    expect(state.win).toBeNull()
    expect(toNumber(core.derive(state, core.context()).incomeBeforeBoost)).toBeCloseTo(
      toNumber(core.derive(present, core.context()).incomePerSecond),
      9,
    )
  })

  it("pays a Bulk order from the boosted income when a critic's boost is still running", () => {
    const bulk = make('bulk-order')
    const s = visited(bulk)
    const plain = income(bulk, s)
    const boosted = deepFreeze({
      ...s,
      customerBoost: { multiplier: 2, endsAt: s.time + 20 },
      revision: s.revision + 1,
    })
    const { state } = bulk.applyResult(boosted, { type: 'serveCustomer' })
    expect(toNumber(state.cash) - toNumber(boosted.cash)).toBeCloseTo(
      plain * 2 * bulk.config.balance.CUSTOMER_BULK_FREE_SECONDS,
      3,
    )
    expect(state.customerBoost).toEqual(boosted.customerBoost)
  })
})

describe('expiry unclaimed (Story 9.2, AC 4)', () => {
  it.each<CustomerType>(['food-critic', 'bulk-order'])(
    'pays nothing and moves no counter when the %s leaves',
    (type) => {
      const core = make(type)
      const s = visited(core)
      const rng = restoreRng(s.rng)
      const after = core.step(s, s.customer!.leavesAt - s.time + 1, rng)
      expect(after.customer).toBeNull()
      expect(after.customersServed).toBe(s.customersServed)
      expect(after.customerBoost).toBeNull()
      expect(toNumber(after.cash) - toNumber(s.cash)).toBeCloseTo(income(core, s) * (after.time - s.time), 6)
    },
  )

  it('a second customer leaving unclaimed leaves a running boost and its end alone', () => {
    const core = make('food-critic')
    const served = core.applyResult(visited(core), { type: 'serveCustomer' }).state
    const present = deepFreeze({
      ...served,
      customer: { type: 'food-critic' as const, arrivedAt: served.time, leavesAt: served.time + 5 },
      boundaries: [...served.boundaries, { at: served.time + 5, kind: 'customerLeave' }].sort((a, b) => a.at - b.at),
    })
    const after = core.step(present, 6, restoreRng(present.rng))
    expect(after.customer).toBeNull()
    expect(after.customerBoost).toEqual(served.customerBoost)
    expect(after.boundaries.filter((b) => b.kind === 'customerBoostEnd')).toHaveLength(1)
  })

  it('a dismissal pays nothing either', () => {
    const core = make('bulk-order')
    const s = visited(core)
    const { state } = core.applyResult(s, { type: 'dismissCustomer' })
    expect(state.customersServed).toBe(s.customersServed)
    expect(state.cash).toEqual(s.cash)
  })
})

describe('the boost is in-flight state (Story 9.2; GDD D16)', () => {
  const core = make('food-critic')
  const boosted = (): GameState => core.applyResult(visited(core), { type: 'serveCustomer' }).state

  it('is dropped, with its boundary, by Move on', () => {
    // The tiny config has one location, so Move on is refused; the core's own clear is checked through a two-location config.
    const base = tinyConfig()
    const region = base.regions[0]!
    const two = createCore({
      ...withBalance(ONLY['food-critic']),
      regions: [
        {
          ...region,
          locations: [region.locations[0]!, { ...region.locations[0]!, id: 'b', name: 'B', rivalName: 'B' }],
        },
      ],
    })
    let s = visited(two)
    s = two.applyResult(s, { type: 'serveCustomer' }).state
    const won = deepFreeze({ ...s, win: { heldSince: s.time, peakShare: 0.99 } })
    const moved = two.applyResult(won, { type: 'moveOn' })
    expect(moved.result).toBe('ok')
    expect(moved.state.customerBoost).toBeNull()
    expect(moved.state.boundaries.some((b) => b.kind === 'customerBoostEnd')).toBe(false)
  })

  it('is dropped, with its boundary, by an offline settle', () => {
    const s = boosted()
    const hidden = core.apply(s, { type: 'setAttention', on: false })
    const { state } = core.settleOffline(hidden, 3600)
    expect(state.customerBoost).toBeNull()
    expect(state.boundaries.some((b) => b.kind === 'customerBoostEnd')).toBe(false)
  })

  it('is never saved, and a decoded state has none', () => {
    const s = boosted()
    expect(Object.keys(serializeState(s))).not.toContain('customerBoost')
    expect(serializeState(s).boundaries.some((b) => b.kind === 'customerBoostEnd')).toBe(false)
    const text = core.save.encode(s, { gameVersion: '0.1.0', savedAt: 1_765_470_000_000, highWater: 1_765_470_001_000 })
    expect(text).not.toContain('customerBoost')
    expect(text).not.toContain('customerBoostEnd')
  })

  it('a countered rival event leaves it alone', () => {
    const s = boosted()
    const event = {
      id: 'rain-shower',
      target: 'yours',
      multiplier: 0.5,
      counterFactor: 0.0001,
      counter: fromNumber(0),
      startedAt: s.time,
      endsAt: s.time + 20,
    } as const
    const hit = deepFreeze({ ...s, activeEvent: event, revision: s.revision + 1 })
    const after = core.applyResult(hit, { type: 'click' }).state
    expect(after.activeEvent).toBeNull()
    expect(after.eventsCountered).toBe(hit.eventsCountered + 1)
    expect(after.customerBoost).toEqual(s.customerBoost)
  })
})

describe('config (Story 9.2, AC 1 and 2)', () => {
  it.each([
    ['CUSTOMER_CRITIC_FREE_MULTIPLIER', 1],
    ['CUSTOMER_CRITIC_FREE_MULTIPLIER', 0.5],
    ['CUSTOMER_CRITIC_FREE_SECONDS', 0],
    ['CUSTOMER_BULK_FREE_SECONDS', -1],
    ['CUSTOMER_BULK_FREE_SECONDS', Number.NaN],
  ])('refuses %s of %s', (key, value) => {
    expect(() => createCore(withBalance({ [key]: value } as never))).toThrow()
  })

  it('takes a changed duration and factor', () => {
    const core = make('food-critic', { CUSTOMER_CRITIC_FREE_MULTIPLIER: 3, CUSTOMER_CRITIC_FREE_SECONDS: 10 })
    const s = visited(core)
    const { state } = core.applyResult(s, { type: 'serveCustomer' })
    expect(state.customerBoost).toEqual({ multiplier: 3, endsAt: s.time + 10 })
  })
})
