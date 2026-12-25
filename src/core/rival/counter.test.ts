import { describe, expect, it } from 'vitest'
import { fromNumber, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import type { GameConfig } from '../config/index.ts'
import { StateError, createCore } from '../index.ts'
import type { Action, Core, GameEvent, GameState } from '../index.ts'
import { restoreRng } from '../rng/index.ts'
import { deepFreeze } from '../state/freeze.ts'

type EventDef = GameConfig['events'][number]
// Counter factors are large so a counter takes tens of clicks, and a test sees it fill.
const rival: EventDef = {
  id: 'fish-friday-rush',
  name: 'Fish Friday rush',
  target: 'rival',
  multiplier: 1.5,
  durationSeconds: 30,
  counterFactor: 20,
}
const yours: EventDef = {
  id: 'rain-shower',
  name: 'Rain shower',
  target: 'yours',
  multiplier: 0.5,
  durationSeconds: 20,
  counterFactor: 20,
}

const ctx = { entitlements: new Set<string>() }
const click: Action = { type: 'click' }
const build = (def: EventDef, balance: Partial<GameConfig['balance']> = {}): Core => {
  const base = tinyConfig()
  return createCore({ ...base, events: [def], balance: { ...base.balance, ...balance } })
}
const advance = (core: Core, from: GameState, dt: number): GameState => {
  let s = core.step(from, dt, restoreRng(from.rng))
  for (let i = 0; s.pending > 0 && i < 10_000; i++) s = core.step(s, 0, restoreRng(s.rng))
  return s
}
// Runs to just after the first start with `owned` set, so an event is active.
const active = (core: Core, owned: Record<string, number> = { 'bun-tray': 20 }, grillMaster = 0): GameState => {
  const open = core.apply(core.initialState(1), { type: 'setAttention', on: true })
  const s0 = advance(core, deepFreeze({ ...open, owned, grillMaster }), 0)
  const at = s0.boundaries.find((b) => b.kind === 'eventStart')!.at
  return advance(core, s0, at - s0.time + 0.001)
}
// One click with a token in the bucket, whatever the cap would allow.
const tap = (core: Core, s: GameState): GameState =>
  core.apply(deepFreeze({ ...s, clickTokens: 2, clickTokenAt: s.time }), click)
const counter = (s: GameState): number => toNumber(s.activeEvent!.counter)
const countered = (s: GameState) =>
  s.outbox.filter((e): e is Extract<GameEvent, { type: 'eventCountered' }> => e.type === 'eventCountered')
const perClick = (core: Core, s: GameState): number => {
  const d = core.derive(s, ctx)
  return toNumber(d.clickValue) * d.counterStrength
}
const goal = (core: Core, s: GameState): number =>
  s.activeEvent!.counterFactor * toNumber(core.derive(s, ctx).incomeBeforeEvents)

describe('a counted click on an active event', () => {
  it('adds clickValue x counterStrength to the counter and pays its normal Cash', () => {
    const core = build(rival)
    const s = active(core)
    expect(counter(s)).toBe(0)
    const next = tap(core, s)
    expect(next.activeEvent).not.toBeNull()
    expect(counter(next)).toBeCloseTo(perClick(core, s), 9)
    expect(toNumber(next.cash) - toNumber(s.cash)).toBeCloseTo(toNumber(core.derive(s, ctx).clickValue), 9)
    expect(next.clicks).toBe(s.clicks + 1)
  })

  it('adds nothing for a click the cap blocks, and leaves the state identical', () => {
    const core = build(rival)
    const s = deepFreeze({ ...active(core), clickTokens: 0, clickTokenAt: active(core).time })
    const out = core.applyResult(s, click)
    expect(out.result).toBe('capped')
    expect(out.state).toBe(s)
    expect(counter(out.state)).toBe(0)
  })

  it('keeps one memoised derive across counter updates', () => {
    const core = build(rival)
    const s = active(core)
    const before = core.derive(s, ctx)
    expect(core.derive(tap(core, s), ctx)).toBe(before)
  })

  it('does nothing to a click when no event is active', () => {
    const core = build(rival)
    const s = deepFreeze({ ...core.apply(core.initialState(1), { type: 'setAttention', on: true }), time: 5 })
    const next = tap(core, s)
    expect(next.activeEvent).toBeNull()
    expect(countered(next)).toEqual([])
  })
})

describe('an event ending early', () => {
  const tapUntilEnd = (core: Core, from: GameState): { state: GameState; clicks: number } => {
    let s = from
    let clicks = 0
    while (s.activeEvent !== null && clicks < 10_000) {
      s = tap(core, s)
      clicks++
    }
    return { state: s, clicks }
  }

  it('ends when the counter reaches counterFactor x incomeBeforeEvents, and not a click sooner', () => {
    const core = build(rival)
    const s = active(core)
    const needed = Math.ceil(goal(core, s) / perClick(core, s))
    expect(needed).toBeGreaterThan(10)
    const partway = Array.from({ length: needed - 1 }).reduce<GameState>((acc) => tap(core, acc), s)
    expect(partway.activeEvent).not.toBeNull()
    expect(countered(partway)).toEqual([])
    expect(tap(core, partway).activeEvent).toBeNull()
  })

  it('reads the goal from income before the event, so a "yours" event does not make countering easier', () => {
    const core = build(yours)
    const s = active(core)
    const quiet = toNumber(core.derive(s, ctx).incomeBeforeEvents)
    expect(toNumber(core.derive(s, ctx).incomePerSecond)).toBeCloseTo(quiet * 0.5, 9)
    const { clicks } = tapUntilEnd(core, s)
    expect(clicks).toBe(Math.ceil((yours.counterFactor * quiet) / perClick(core, s)))
  })

  it('raises one eventCountered with the event id, and pays nothing for the event itself', () => {
    const core = build(rival)
    const s = active(core)
    const before = tapUntilEnd(core, s)
    expect(countered(before.state)).toEqual([{ type: 'eventCountered', at: before.state.time, id: rival.id }])
    const gained = toNumber(before.state.cash) - toNumber(s.cash)
    expect(gained).toBeCloseTo(before.clicks * toNumber(core.derive(s, ctx).clickValue), 6)
  })

  it('drops the event and its boundaries and bumps the revision', () => {
    const core = build(rival)
    const s = active(core)
    expect(s.boundaries.some((b) => b.kind === 'eventEnd')).toBe(true)
    const { state } = tapUntilEnd(core, s)
    expect(state.activeEvent).toBeNull()
    expect(state.boundaries.filter((b) => b.kind === 'eventEnd' || b.kind === 'eventStart')).toEqual([])
    expect(state.revision).toBeGreaterThan(s.revision)
  })

  it('raises the goal when a purchase mid-event lifts income, so more clicks are still needed', () => {
    const core = build(rival)
    const s = active(core)
    const bought = core.apply(deepFreeze({ ...s, cash: fromNumber(1e30) }), { type: 'buy', item: 'bun-tray' })
    expect(bought.activeEvent).not.toBeNull()
    const { clicks } = tapUntilEnd(core, bought)
    expect(clicks).toBe(Math.ceil(goal(core, bought) / perClick(core, bought)))
    expect(clicks).toBeGreaterThan(Math.ceil(goal(core, s) / perClick(core, s)))
  })

  it('clears the counter at Move on, so the next event starts from zero', () => {
    const base = tinyConfig()
    const region = base.regions[0]!
    const second = { ...region.locations[0]!, id: 'church-hall', name: 'Church Hall' }
    const core = createCore({
      ...base,
      events: [rival],
      regions: [{ ...region, locations: [...region.locations, second] }],
    })
    const filled = tap(core, tap(core, active(core)))
    expect(counter(filled)).toBeGreaterThan(0)
    const won = deepFreeze({ ...filled, win: { heldSince: filled.time, peakShare: 1 } })
    const moved = core.apply(won, { type: 'moveOn' })
    expect(moved.activeEvent).toBeNull()
    const open = advance(core, moved, 0)
    const next = advance(core, open, open.boundaries.find((b) => b.kind === 'eventStart')!.at - open.time + 0.001)
    expect(next.activeEvent).not.toBeNull()
    expect(counter(next)).toBe(0)
  })

  it('draws the next gap on the next step, as a natural end does', () => {
    const core = build(rival)
    const { state } = tapUntilEnd(core, active(core))
    const { EVENT_INTERVAL } = core.config.balance
    const next = advance(core, state, 0)
    const gap = next.boundaries.find((b) => b.kind === 'eventStart')!.at - state.time
    expect(gap).toBeGreaterThanOrEqual(0.5 * EVENT_INTERVAL)
    expect(gap).toBeLessThanOrEqual(1.5 * EVENT_INTERVAL)
    // Nothing is left of the old end: stepping past it starts no second chain.
    const later = advance(core, next, 31)
    expect(later.boundaries.filter((b) => b.kind === 'eventStart')).toHaveLength(1)
  })

  it('ends an event whose goal is zero on the first counted click', () => {
    const core = build(rival)
    const s = active(core, {})
    expect(toNumber(core.derive(s, ctx).incomeBeforeEvents)).toBe(0)
    expect(tap(core, s).activeEvent).toBeNull()
  })

  it('adds nothing once the event is gone, and raises no second eventCountered', () => {
    const core = build(rival)
    const { state } = tapUntilEnd(core, active(core))
    const again = tap(core, state)
    expect(again.activeEvent).toBeNull()
    expect(countered(again)).toHaveLength(1)
  })

  it('returns the rival income to normal the moment a Fish Friday is countered', () => {
    const core = build(rival)
    const s = active(core)
    const during = toNumber(core.rival.income(s))
    const { state } = tapUntilEnd(core, s)
    expect(toNumber(core.rival.income(state))).toBeCloseTo(during / 1.5, 9)
  })

  it('records the win on the click that ends the event, when the end lifts share past the threshold', () => {
    const base = tinyConfig()
    // No customer boundary before the event: its win check would record the win the search below needs unrecorded (Story 9.1).
    const balance = {
      ...base.balance,
      RIVAL_REGION_BASE: 20,
      RIVAL_LIMIT_RATIO: 1000,
      RIVAL_GROWTH: 0,
      CUSTOMER_INTERVAL: 1e12,
    }
    const core = createCore({ ...base, events: [rival], balance })
    const open = core.apply(core.initialState(1), { type: 'setAttention', on: true })
    const threshold = balance.WIN_THRESHOLD
    // The most buns for which the event holds share below the threshold and its end lifts it past.
    let found: GameState | null = null
    for (let n = 1; n <= 400 && found === null; n++) {
      const s0 = advance(core, deepFreeze({ ...open, owned: { 'bun-tray': n } }), 0)
      const s = advance(core, s0, s0.boundaries.find((b) => b.kind === 'eventStart')!.at - s0.time + 0.001)
      const ended = deepFreeze({ ...s, activeEvent: null })
      if (core.rival.share(s, ctx) < threshold && core.rival.share(ended, ctx) >= threshold) found = s
    }
    expect(found, 'a state that the event holds just below the threshold').not.toBeNull()
    expect(found!.win).toBeNull()
    const needed = Math.ceil(goal(core, found!) / perClick(core, found!))
    const before = Array.from({ length: needed - 1 }).reduce<GameState>((acc) => tap(core, acc), found!)
    expect(before.activeEvent).not.toBeNull()
    expect(before.win).toBeNull()
    // The one click that ends the event is the one that records the win.
    const state = tap(core, before)
    expect(state.activeEvent).toBeNull()
    expect(state.win).not.toBeNull()
    expect(state.outbox.filter((e) => e.type === 'win')).toHaveLength(1)
  })
})

describe('a click batch against an event', () => {
  // The same clicks one at a time, each at its own time, as `clickBatch` documents.
  const oneByOne = (core: Core, from: GameState, count: number, window: number): GameState => {
    const gap = window / count
    let s = deepFreeze({ ...from, clickTokens: 1e6 })
    const end = s.time
    for (let i = 1; i <= count; i++)
      s = core.apply(deepFreeze({ ...s, time: end - window + i * gap, clickTokens: 1e6 }), click)
    return deepFreeze({ ...s, time: end })
  }

  it('fills the counter as the same clicks landing one at a time would', () => {
    const core = build(rival, { CLICK_BURST: 100_000 })
    const s0 = active(core)
    const s = deepFreeze({ ...s0, clickTokens: 100_000, time: s0.time + 5 })
    const batch = core.apply(s, { type: 'clickBatch', count: 30, window: 5 })
    const single = oneByOne(core, s, 30, 5)
    expect(batch.activeEvent).not.toBeNull()
    expect(counter(single)).toBeGreaterThan(0)
    expect(counter(batch)).toBeCloseTo(counter(single), 9)
    expect(batch.clicks).toBe(single.clicks)
  })

  it('ends the event once and raises one eventCountered however many clicks follow the end', () => {
    const core = build(rival, { CLICK_BURST: 100_000 })
    const s0 = active(core)
    const s = deepFreeze({ ...s0, clickTokens: 100_000, time: s0.time + 5 })
    const needed = Math.ceil(goal(core, s) / perClick(core, s))
    const out = core.apply(s, { type: 'clickBatch', count: needed + 50, window: 5 })
    expect(out.activeEvent).toBeNull()
    expect(countered(out)).toHaveLength(1)
    // Every counted click still paid its Cash, those after the end included.
    expect(out.clicks - s.clicks).toBe(needed + 50)
    expect(toNumber(out.cash) - toNumber(s.cash)).toBeCloseTo(
      (needed + 50) * toNumber(core.derive(s, ctx).clickValue),
      6,
    )
  })

  it('ends at the same click count as the clicks one at a time', () => {
    const core = build(rival, { CLICK_BURST: 100_000 })
    const s0 = active(core)
    const s = deepFreeze({ ...s0, clickTokens: 100_000, time: s0.time + 5 })
    const needed = Math.ceil(goal(core, s) / perClick(core, s))
    const short = core.apply(s, { type: 'clickBatch', count: needed - 1, window: 5 })
    expect(short.activeEvent).not.toBeNull()
    expect(counter(short)).toBeCloseTo((needed - 1) * perClick(core, s), 6)
    expect(core.apply(s, { type: 'clickBatch', count: needed, window: 5 }).activeEvent).toBeNull()
    const single = oneByOne(core, deepFreeze({ ...s0, time: s0.time + 5 }), needed, 5)
    expect(single.activeEvent).toBeNull()
  })

  it('counts only the clicks that land at or after the event started', () => {
    const core = build(rival, { CLICK_BURST: 100_000 })
    const s0 = active(core)
    // Most of a 2 s window falls before the event began.
    const startedAt = s0.activeEvent!.startedAt
    const s = deepFreeze({ ...s0, clickTokens: 100_000, time: startedAt + 1.05 })
    const out = core.apply(s, { type: 'clickBatch', count: 20, window: 2 })
    expect(out.clicks - s.clicks).toBe(20)
    // Clicks 10 to 20 land at 0.05 to 1.05 s after the start; the nine before it do not count.
    expect(counter(out)).toBeCloseTo(11 * perClick(core, s), 6)
  })

  it('counts a click made exactly at the event start', () => {
    const core = build(rival)
    const s0 = active(core)
    const s = deepFreeze({ ...s0, time: s0.activeEvent!.startedAt })
    expect(counter(tap(core, s))).toBeCloseTo(perClick(core, s), 9)
  })

  it('does not count a click made just before the event start', () => {
    const core = build(rival)
    const s0 = active(core)
    const s = deepFreeze({ ...s0, time: s0.activeEvent!.startedAt - 1e-6 })
    expect(counter(tap(core, s))).toBe(0)
  })

  it('does not count a batch when the cap blocked every click', () => {
    const core = build(rival)
    const s = deepFreeze({ ...active(core), clickTokens: 0, clickTokenAt: active(core).time })
    const out = core.applyResult(s, { type: 'clickBatch', count: 3, window: 0 })
    expect(out.result).toBe('capped')
    expect(counter(out.state)).toBe(0)
  })
})

describe('counterStrength', () => {
  it('is COUNTER_STRENGTH_BASE below level 1000 and includes SIG_GM_COUNTER at Grill Master level 1000', () => {
    const core = build(rival, { COUNTER_STRENGTH_BASE: 1.5, SIG_GM_COUNTER: 3 })
    const low = active(core)
    expect(core.derive(low, ctx).counterStrength).toBe(1.5)
    const high = active(core, { 'bun-tray': 20 }, 1000)
    expect(core.derive(high, ctx).counterStrength).toBe(4.5)
  })

  it('gives a counted click at Grill Master level 1000 clickValue x counterStrength with SIG_GM_COUNTER in it', () => {
    // A goal no click reaches, so the event is still there to read.
    const core = build({ ...rival, counterFactor: 1e25 })
    const s = active(core, { 'bun-tray': 20 }, 1000)
    const d = core.derive(s, ctx)
    expect(d.counterStrength).toBe(core.config.balance.COUNTER_STRENGTH_BASE * core.config.balance.SIG_GM_COUNTER)
    expect(counter(tap(core, s))).toBeCloseTo(toNumber(d.clickValue) * d.counterStrength, 6)
  })

  it('multiplies in a Franchise hook, read from the state', () => {
    const base = tinyConfig()
    const hooked = createCore(base, {}, { counterStrength: (s) => 1 + 0.2 * s.grillMaster })
    const s = deepFreeze({ ...hooked.initialState(1), grillMaster: 5 })
    expect(hooked.derive(s, ctx).counterStrength).toBeCloseTo(2, 12)
    expect(createCore(base).derive(s, ctx).counterStrength).toBe(base.balance.COUNTER_STRENGTH_BASE)
  })

  it('refuses a hook that returns a value that is not a positive finite number', () => {
    const s = createCore(tinyConfig()).initialState(1)
    for (const bad of [0, -1, NaN, Infinity]) {
      const core = createCore(tinyConfig(), {}, { counterStrength: () => bad })
      expect(() => core.derive(s, ctx), String(bad)).toThrow(StateError)
    }
  })
})

describe('the events-countered count (Story 7.1, saved in the payload `counters`)', () => {
  const tapUntilEnd = (core: Core, from: GameState): GameState => {
    let s = from
    for (let i = 0; s.activeEvent !== null && i < 10_000; i++) s = tap(core, s)
    return s
  }

  it('starts at 0 and rises by one when clicks end an event', () => {
    const core = build(rival)
    const s = active(core)
    expect(s.eventsCountered).toBe(0)
    const out = tapUntilEnd(core, s)
    expect(out.activeEvent).toBeNull()
    expect(out.eventsCountered).toBe(1)
  })

  it('counts each event once, however many clicks follow the end', () => {
    const core = build(rival, { CLICK_BURST: 100_000 })
    const s0 = active(core)
    const s = deepFreeze({ ...s0, clickTokens: 100_000, time: s0.time + 5 })
    const out = core.apply(s, { type: 'clickBatch', count: 5000, window: 5 })
    expect(out.activeEvent).toBeNull()
    expect(out.eventsCountered).toBe(1)
  })

  it('does not count an event that ran out on its own', () => {
    const core = build(rival)
    const s = active(core)
    const end = s.boundaries.find((b) => b.kind === 'eventEnd')!.at
    const after = advance(core, s, end - s.time + 0.001)
    expect(after.activeEvent).toBeNull()
    expect(after.eventsCountered).toBe(0)
  })
})
