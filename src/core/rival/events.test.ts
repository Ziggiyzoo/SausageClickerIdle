import { describe, expect, it } from 'vitest'
import { ZERO, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import type { GameConfig } from '../config/index.ts'
import { createCore, serializeState } from '../index.ts'
import { EVENT_BOUNDARY_KINDS } from '../state/state.ts'
import { createEvents } from './index.ts'
import type { Core, GameEvent, GameState } from '../index.ts'
import { restoreRng } from '../rng/index.ts'
import { deepFreeze } from '../state/freeze.ts'

type EventDef = GameConfig['events'][number]
const rain: EventDef = {
  id: 'rain-shower',
  name: 'Rain shower',
  target: 'yours',
  multiplier: 0.5,
  durationSeconds: 20,
  counterFactor: 0.15,
}
const peas: EventDef = {
  id: 'free-mushy-peas',
  name: 'Free mushy peas promotion',
  target: 'yours',
  multiplier: 0.7,
  durationSeconds: 40,
  counterFactor: 0.3,
}
const fish: EventDef = {
  id: 'fish-friday-rush',
  name: 'Fish Friday rush',
  target: 'rival',
  multiplier: 1.5,
  durationSeconds: 30,
  counterFactor: 0.25,
}

const coreWith = (events: GameConfig['events'], balance: Partial<GameConfig['balance']> = {}): Core => {
  const base = tinyConfig()
  return createCore({ ...base, events, balance: { ...base.balance, ...balance } })
}
const tiny = createCore(tinyConfig())
const { EVENT_INTERVAL } = tinyConfig().balance
const ctx = { entitlements: new Set<string>() }

const open = (core: Core, seed = 1): GameState =>
  core.apply(core.initialState(seed), { type: 'setAttention', on: true })
// Steps with the generator the state names, then finishes any carried time, as the runtime does.
const advance = (core: Core, from: GameState, dt: number): GameState => {
  let s = core.step(from, dt, restoreRng(from.rng))
  for (let i = 0; s.pending > 0 && i < 10_000; i++) s = core.step(s, 0, restoreRng(s.rng))
  return s
}
const eventsOf = (s: GameState) =>
  s.outbox.filter((e): e is Extract<GameEvent, { type: 'eventStart' }> => e.type === 'eventStart')
// The time of the first scheduled event boundary of a kind.
const dueAt = (s: GameState, kind: string): number | undefined => s.boundaries.find((b) => b.kind === kind)?.at
// Runs to just after the first start, with `owned` set before the first draw.
const started = (core: Core, owned: Record<string, number> = {}): GameState => {
  const s0 = advance(core, deepFreeze({ ...open(core), owned }), 0)
  const at = dueAt(s0, 'eventStart')!
  return advance(core, s0, at - s0.time + 0.001)
}

describe('the event boundary kinds', () => {
  // Move on, countering and serializeState drop boundaries by this list, so a handler it misses
  // would survive all three.
  it('are exactly the kinds the event handlers are registered under', () => {
    const { handlers } = createEvents(tinyConfig(), tiny.derive)
    expect(Object.keys(handlers).sort()).toEqual([...EVENT_BOUNDARY_KINDS].sort())
  })
})

describe('scheduling', () => {
  it('schedules nothing while attention is false', () => {
    const s = advance(tiny, tiny.initialState(1), 5000)
    expect(s.boundaries).toEqual([])
    expect(s.activeEvent).toBeNull()
    expect(eventsOf(s)).toEqual([])
  })

  it('schedules the first start one gap after attention is on, within 0.5 to 1.5 x EVENT_INTERVAL', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = advance(tiny, open(tiny, seed), 0)
      const at = dueAt(s, 'eventStart')
      expect(at, `seed ${seed}`).toBeGreaterThanOrEqual(0.5 * EVENT_INTERVAL)
      expect(at, `seed ${seed}`).toBeLessThanOrEqual(1.5 * EVENT_INTERVAL)
    }
  })

  it('draws every gap from end to next start in [0.5, 1.5] x EVENT_INTERVAL, from the events stream only', () => {
    const core = coreWith([rain])
    const s = advance(core, open(core), 400_000)
    const starts = eventsOf(s).map((e) => e.at)
    expect(starts.length).toBeGreaterThan(900)
    const gaps = starts.map((at, i) => at - (i === 0 ? 0 : starts[i - 1]! + rain.durationSeconds))
    for (const gap of gaps) {
      expect(gap).toBeGreaterThanOrEqual(0.5 * EVENT_INTERVAL - 1e-6)
      expect(gap).toBeLessThanOrEqual(1.5 * EVENT_INTERVAL + 1e-6)
    }
    // Uniform, not a constant or a corner: the spread covers most of the range.
    expect(Math.min(...gaps)).toBeLessThan(0.55 * EVENT_INTERVAL)
    expect(Math.max(...gaps)).toBeGreaterThan(1.45 * EVENT_INTERVAL)
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length
    expect(mean).toBeGreaterThan(0.95 * EVENT_INTERVAL)
    expect(mean).toBeLessThan(1.05 * EVENT_INTERVAL)
    const fresh = open(core).rng
    // `customers` has its own chain since Story 9.1; customers.test.ts pins that it leaves the events' draws alone.
    for (const name of ['minigame', 'generation', 'bot'] as const) expect(s.rng[name]).toEqual(fresh[name])
    expect(s.rng.events).not.toEqual(fresh.events)
  })

  it('picks the three types about equally often', () => {
    const core = coreWith([fish, peas, rain])
    const s = advance(core, open(core), 800_000)
    const ids = eventsOf(s).map((e) => e.id)
    expect(ids.length).toBeGreaterThan(2000)
    for (const def of [fish, peas, rain]) {
      const share = ids.filter((id) => id === def.id).length / ids.length
      expect(share, def.id).toBeGreaterThan(0.29)
      expect(share, def.id).toBeLessThan(0.37)
    }
  })

  it('runs the same three configured rival events in each region', () => {
    const base = tinyConfig()
    const first = base.regions[0]!
    const regions = [
      first,
      { ...first, id: 'high-street', name: 'High Street', tierLabel: 'Stand', itemIds: [] },
      { ...first, id: 'seaside-promenade', name: 'Seaside Promenade', tierLabel: 'Van', itemIds: [] },
    ]
    const core = createCore({ ...base, regions, dimensionUnlockRegion: 3 })
    const runIn = (region: number) => eventsOf(advance(core, deepFreeze({ ...open(core), region }), 20_000))
    const firstRegionEvents = runIn(0)
    expect(new Set(firstRegionEvents.map(({ id }) => id))).toEqual(new Set([fish.id, peas.id, rain.id]))
    expect(runIn(1)).toEqual(firstRegionEvents)
    expect(runIn(2)).toEqual(firstRegionEvents)
  })

  it('runs one event at a time: each start comes after the previous event has ended', () => {
    const core = coreWith([fish, peas, rain])
    const s = advance(core, open(core), 100_000)
    const defs = new Map([fish, peas, rain].map((d) => [d.id, d.durationSeconds]))
    const starts = eventsOf(s)
    expect(starts.length).toBeGreaterThan(100)
    starts.forEach((e, i) => {
      if (i > 0) expect(e.at).toBeGreaterThan(starts[i - 1]!.at + defs.get(starts[i - 1]!.id)!)
    })
  })

  it('ignores an eventEnd that fires with no event running, so a stray one starts no second chain', () => {
    const s0 = advance(tiny, open(tiny), 0)
    const stray = deepFreeze({ ...s0, boundaries: [{ at: s0.time + 1, kind: 'eventEnd' }, ...s0.boundaries] })
    const s = advance(tiny, stray, 2)
    expect(s.boundaries.filter((b) => b.kind === 'eventStart')).toHaveLength(1)
  })

  it('starts nothing while attention is false and draws a fresh gap when it returns', () => {
    const s0 = advance(tiny, open(tiny), 0)
    const due = dueAt(s0, 'eventStart')!
    let s = advance(tiny, s0, 1)
    s = tiny.apply(s, { type: 'setAttention', on: false })
    s = advance(tiny, s, due + 1 - s.time)
    expect(s.activeEvent).toBeNull()
    expect(eventsOf(s)).toEqual([])
    expect(s.boundaries).toEqual([])
    s = advance(tiny, tiny.apply(s, { type: 'setAttention', on: true }), 0)
    const gap = dueAt(s, 'eventStart')! - s.time
    expect(gap).toBeGreaterThanOrEqual(0.5 * EVENT_INTERVAL)
    expect(gap).toBeLessThanOrEqual(1.5 * EVENT_INTERVAL)
  })

  it('keeps a scheduled start when attention returns before it is due', () => {
    const s0 = advance(tiny, open(tiny), 0)
    const due = dueAt(s0, 'eventStart')!
    let s = tiny.apply(advance(tiny, s0, 1), { type: 'setAttention', on: false })
    s = tiny.apply(advance(tiny, s, 1), { type: 'setAttention', on: true })
    s = advance(tiny, s, due - s.time + 0.5)
    expect(eventsOf(s).map((e) => e.at)).toEqual([due])
  })

  it('lets an event that is running when attention drops run to its end', () => {
    const core = coreWith([peas])
    let s = started(core)
    expect(s.activeEvent).not.toBeNull()
    const end = s.activeEvent!.endsAt
    s = core.apply(s, { type: 'setAttention', on: false })
    s = advance(core, s, end - s.time + 1)
    expect(s.activeEvent).toBeNull()
    // The next start is due while hidden, so it is dropped and nothing is left scheduled.
    s = advance(core, s, 3 * EVENT_INTERVAL)
    expect(s.activeEvent).toBeNull()
    expect(s.boundaries).toEqual([])
  })

  it('is deterministic per seed, and seeds differ', () => {
    const run = (seed: number) => eventsOf(advance(tiny, open(tiny, seed), 20_000)).map((e) => [e.at, e.id])
    expect(run(3)).toEqual(run(3))
    const runs = [1, 2, 3, 4, 5].map((seed) => JSON.stringify(run(seed)))
    expect(new Set(runs).size).toBe(5)
  })

  it('fires at the same times however the time is stepped', () => {
    const whole = eventsOf(advance(tiny, open(tiny), 3000)).map((e) => [e.at, e.id])
    let s = open(tiny)
    for (let i = 0; i < 30_000; i++) s = tiny.step(s, 0.1, restoreRng(s.rng))
    const parts = eventsOf(s).map((e) => [e.at, e.id])
    expect(whole.length).toBeGreaterThan(5)
    expect(parts.length).toBe(whole.length)
    parts.forEach(([at, id], i) => {
      expect(at as number).toBeCloseTo(whole[i]![0] as number, 6)
      expect(id).toBe(whole[i]![1])
    })
  })
})

describe('an event starting', () => {
  it('raises eventStart, sets the active event from config, and schedules its end', () => {
    const core = coreWith([fish])
    const s0 = advance(core, open(core), 0)
    const at = dueAt(s0, 'eventStart')!
    const before = s0.revision
    const s = advance(core, s0, at - s0.time + 0.5)
    expect(eventsOf(s)).toEqual([{ type: 'eventStart', at, id: fish.id }])
    expect(s.activeEvent).toEqual({
      id: fish.id,
      target: 'rival',
      multiplier: 1.5,
      counterFactor: 0.25,
      counter: ZERO,
      startedAt: at,
      endsAt: at + 30,
    })
    expect(dueAt(s, 'eventEnd')).toBe(at + 30)
    expect(s.revision).toBeGreaterThan(before)
  })

  it('cuts your income for a "yours" event and leaves click value and income before events alone', () => {
    const core = coreWith([peas])
    const s0 = advance(core, deepFreeze({ ...open(core), owned: { 'bun-tray': 30 } }), 0)
    const quiet = core.derive(s0, ctx)
    const s = started(core, { 'bun-tray': 30 })
    const busy = core.derive(s, ctx)
    expect(toNumber(busy.incomePerSecond)).toBeCloseTo(toNumber(quiet.incomePerSecond) * 0.7, 9)
    expect(toNumber(busy.incomeBeforeEvents)).toBeCloseTo(toNumber(quiet.incomePerSecond), 9)
    expect(toNumber(busy.clickValue)).toBeCloseTo(toNumber(quiet.clickValue), 9)
  })

  it('earns cash at the cut rate while a "yours" event runs', () => {
    const core = coreWith([peas])
    const s0 = advance(core, deepFreeze({ ...open(core), owned: { 'bun-tray': 30 } }), 0)
    const quiet = toNumber(core.derive(s0, ctx).incomePerSecond)
    const s = started(core, { 'bun-tray': 30 })
    const after = advance(core, s, 10)
    expect(after.activeEvent).not.toBeNull()
    expect(toNumber(after.cash) - toNumber(s.cash)).toBeCloseTo(quiet * 0.7 * 10, 6)
  })

  it('raises the rival income for a "rival" event and leaves yours alone', () => {
    const core = coreWith([fish])
    const s0 = advance(core, deepFreeze({ ...open(core), owned: { 'bun-tray': 30 } }), 0)
    const s = started(core, { 'bun-tray': 30 })
    const rivalNow = toNumber(core.rival.income(s))
    const rivalWithout = toNumber(core.rival.income(deepFreeze({ ...s, activeEvent: null })))
    expect(rivalNow).toBeCloseTo(rivalWithout * 1.5, 9)
    expect(toNumber(core.derive(s, ctx).incomePerSecond)).toBeCloseTo(toNumber(core.derive(s0, ctx).incomePerSecond), 9)
    expect(core.rival.share(s, ctx)).toBeLessThan(core.rival.share(deepFreeze({ ...s, activeEvent: null }), ctx))
  })

  it('halves duration and impact with the Tea Urn at level 1000, as 1 + (m - 1) x SIG_URN_EVENT', () => {
    const urn = { 'tea-urn': 1000 }
    const cases: [EventDef, number][] = [
      [rain, 0.75],
      [peas, 0.85],
      [fish, 1.25],
    ]
    for (const [def, multiplier] of cases) {
      const core = coreWith([def])
      const plain = started(core)
      const halved = started(core, urn)
      expect(plain.activeEvent!.multiplier, def.id).toBeCloseTo(def.multiplier, 12)
      expect(plain.activeEvent!.endsAt - plain.activeEvent!.startedAt, def.id).toBeCloseTo(def.durationSeconds, 9)
      expect(halved.activeEvent!.multiplier, def.id).toBeCloseTo(multiplier, 12)
      expect(halved.activeEvent!.endsAt - halved.activeEvent!.startedAt, def.id).toBeCloseTo(def.durationSeconds / 2, 9)
      expect(halved.activeEvent!.counterFactor, def.id).toBe(def.counterFactor)
    }
  })

  it('does not change a running event when the Tea Urn is reached mid-event', () => {
    const core = coreWith([rain])
    const s = started(core)
    const before = s.activeEvent
    const later = advance(core, deepFreeze({ ...s, owned: { 'tea-urn': 1000 }, revision: s.revision + 1 }), 1)
    expect(later.activeEvent).toEqual(before)
  })

  it('does not start a second event while one is active', () => {
    const core = coreWith([rain])
    const s = started(core)
    const second = advance(
      core,
      deepFreeze({ ...s, boundaries: [{ at: s.time + 1, kind: 'eventStart' }, ...s.boundaries] }),
      2,
    )
    expect(second.activeEvent).toEqual(s.activeEvent)
    expect(eventsOf(second)).toHaveLength(1)
  })
})

describe('an event ending', () => {
  it('clears the active event, restores income and schedules the next start one gap on', () => {
    const core = coreWith([peas])
    const s0 = advance(core, deepFreeze({ ...open(core), owned: { 'bun-tray': 30 } }), 0)
    const quiet = toNumber(core.derive(s0, ctx).incomePerSecond)
    const s1 = started(core, { 'bun-tray': 30 })
    const end = s1.activeEvent!.endsAt
    const s = advance(core, s1, end - s1.time)
    expect(s.activeEvent).toBeNull()
    expect(s.revision).toBeGreaterThan(s1.revision)
    expect(toNumber(core.derive(s, ctx).incomePerSecond)).toBeCloseTo(quiet, 9)
    const gap = dueAt(s, 'eventStart')! - end
    expect(gap).toBeGreaterThanOrEqual(0.5 * EVENT_INTERVAL)
    expect(gap).toBeLessThanOrEqual(1.5 * EVENT_INTERVAL)
    expect(dueAt(s, 'eventEnd')).toBeUndefined()
  })

  it('runs the win check on the revision of the end, so the end of a "yours" event can win the location', () => {
    const base = tinyConfig()
    const core = createCore({
      ...base,
      events: [rain],
      balance: {
        ...base.balance,
        START_CASH: 1000,
        RIVAL_REGION_BASE: 0.1,
        RIVAL_LIMIT_RATIO: 100,
        RIVAL_GROWTH: 0.01,
      },
    })
    const endAt = 10
    const at = (owned: number, activeEvent: GameState['activeEvent']): GameState =>
      deepFreeze({
        ...core.initialState(1),
        attention: true,
        owned: { 'bun-tray': owned },
        time: endAt - 5,
        arrivedAt: 0,
        activeEvent,
        boundaries: activeEvent === null ? [] : [{ at: endAt, kind: 'eventEnd' }],
        revision: 5,
      })
    const event = {
      id: rain.id,
      target: 'yours' as const,
      multiplier: 0.5,
      counterFactor: 0.15,
      counter: ZERO,
      startedAt: endAt - 20,
      endsAt: endAt,
    }
    const shareAt = (s: GameState) => core.rival.share(deepFreeze({ ...s, time: endAt }), ctx)
    // The player is just short of the threshold while the event runs, and over it once it ends.
    let owned = 0
    for (let n = 1; n < 200 && owned === 0; n++)
      if (shareAt(at(n, event)) < 0.95 && shareAt(at(n, null)) >= 0.95) owned = n
    expect(owned).toBeGreaterThan(0)
    const s = advance(core, at(owned, event), 6)
    expect(s.activeEvent).toBeNull()
    expect(s.win).not.toBeNull()
    expect(s.win!.heldSince).toBe(endAt)
    expect(s.outbox.filter((e) => e.type === 'win')).toEqual([{ type: 'win', at: endAt }])
  })
})

describe('Move on and the active event', () => {
  const build = () => {
    const base = tinyConfig()
    const core = createCore({
      ...base,
      events: [rain],
      balance: {
        ...base.balance,
        START_CASH: 1000,
        RIVAL_REGION_BASE: 0.1,
        RIVAL_LIMIT_RATIO: 100,
        RIVAL_GROWTH: 0.01,
      },
      regions: [
        {
          ...base.regions[0]!,
          locations: [
            { id: 'a', name: 'A', rivalName: 'Batterside A', rivalGrowthScale: 1 },
            { id: 'b', name: 'B', rivalName: 'Batterside B', rivalGrowthScale: 1 },
          ],
        },
      ],
    })
    return core
  }

  it('clears the active event and drops event boundaries, keeping boundaries of other kinds', () => {
    const core = build()
    let s = open(core)
    for (let i = 0; i < 100 && s.win === null; i++) s = core.apply(s, { type: 'buy', item: 'bun-tray' })
    expect(s.win).not.toBeNull()
    s = advance(core, s, 0)
    const at = dueAt(s, 'eventStart')!
    s = advance(core, s, at - s.time + 1)
    expect(s.activeEvent).not.toBeNull()
    s = deepFreeze({ ...s, boundaries: [...s.boundaries, { at: s.time + 9_999, kind: 'later' }] })
    const moved = core.applyResult(s, { type: 'moveOn' })
    expect(moved.result).toBe('ok')
    expect(moved.state.activeEvent).toBeNull()
    expect(moved.state.boundaries).toEqual([{ at: s.time + 9_999, kind: 'later' }])
    expect(moved.state.revision).toBeGreaterThan(s.revision)
  })

  it('drops a scheduled start too, and the next step draws a fresh gap', () => {
    const core = build()
    let s = open(core)
    for (let i = 0; i < 100 && s.win === null; i++) s = core.apply(s, { type: 'buy', item: 'bun-tray' })
    s = advance(core, s, 1)
    expect(dueAt(s, 'eventStart')).toBeDefined()
    const moved = core.apply(s, { type: 'moveOn' })
    expect(moved.boundaries).toEqual([])
    const next = advance(core, moved, 0)
    const gap = dueAt(next, 'eventStart')! - next.time
    expect(gap).toBeGreaterThanOrEqual(0.5 * EVENT_INTERVAL)
    expect(gap).toBeLessThanOrEqual(1.5 * EVENT_INTERVAL)
  })
})

describe('serialization', () => {
  it('leaves out the active event and its boundaries, and keeps the stream words', () => {
    const core = coreWith([fish])
    const s = started(core)
    expect(s.activeEvent).not.toBeNull()
    expect(dueAt(s, 'eventEnd')).toBeDefined()
    const saved = serializeState(s)
    expect(Object.keys(saved)).not.toContain('activeEvent')
    expect(saved.boundaries.filter((b) => b.kind === 'eventStart' || b.kind === 'eventEnd')).toEqual([])
    expect(saved.rng).toEqual(s.rng)
    expect(saved.rng.events).not.toEqual(core.initialState(1).rng.events)
    expect(JSON.stringify(saved)).not.toContain(fish.id)
  })
})
