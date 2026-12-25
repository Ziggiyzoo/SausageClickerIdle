// Story 8.5: once Not Today, Chippy is unlocked the auto-counter fills a running event's counter by itself, at
// AUTO_COUNTER_RATE * clickValue * counterStrength per second. It earns no click income, uses no click bucket and
// counts no click. On a test config (core tests may not import src/data); the shipped config is in
// src/sim/auto-counter.test.ts.
import { describe, expect, it } from 'vitest'
import { fromNumber, mul, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import type { GameConfig } from '../config/index.ts'
import { createCore } from '../index.ts'
import type { Core, DeriveHooks, GameEvent, GameState } from '../index.ts'
import { restoreRng } from '../rng/index.ts'
import { deepFreeze } from './freeze.ts'

type EventDef = GameConfig['events'][number]
// A goal of five times the income, so the auto-counter takes some seconds to fill it, well inside the 30 s event.
const rival: EventDef = {
  id: 'fish-friday-rush',
  name: 'Fish Friday rush',
  target: 'rival',
  multiplier: 1.5,
  durationSeconds: 30,
  counterFactor: 5,
}
const chippy: GameConfig['achievements'][number] = {
  id: 'chippy',
  name: 'Chippy',
  condition: { kind: 'counter', counter: 'eventsCountered', threshold: 50 },
  unlock: 'auto-counter',
}
const ctx = { entitlements: new Set<string>() }
const build = (
  balance: Partial<GameConfig['balance']> = {},
  def: EventDef = rival,
  achievements: GameConfig['achievements'] = [chippy],
  hooks: DeriveHooks = {},
): Core => {
  const base = tinyConfig()
  return createCore({ ...base, events: [def], achievements, balance: { ...base.balance, ...balance } }, {}, hooks)
}
const advance = (core: Core, from: GameState, dt: number): GameState => {
  let s = core.step(from, dt, restoreRng(from.rng))
  for (let i = 0; s.pending > 0 && i < 10_000; i++) s = core.step(s, 0, restoreRng(s.rng))
  return s
}
const active = (core: Core, held: boolean): GameState => {
  const open = core.apply(core.initialState(1), { type: 'setAttention', on: true })
  const s0 = advance(core, deepFreeze({ ...open, owned: { 'bun-tray': 20 }, achievements: held ? ['chippy'] : [] }), 0)
  const at = s0.boundaries.find((b) => b.kind === 'eventStart')!.at
  return advance(core, s0, at - s0.time + 0.001)
}
const counter = (s: GameState): number => toNumber(s.activeEvent!.counter)
const countered = (s: GameState) =>
  s.outbox.filter((e): e is Extract<GameEvent, { type: 'eventCountered' }> => e.type === 'eventCountered')
const perSecond = (core: Core, s: GameState): number => {
  const d = core.derive(s, ctx)
  return core.config.balance.AUTO_COUNTER_RATE * toNumber(d.clickValue) * d.counterStrength
}
const goal = (core: Core, s: GameState): number =>
  s.activeEvent!.counterFactor * toNumber(core.derive(s, ctx).incomeBeforeEvents)
const tap = (core: Core, s: GameState): GameState =>
  core.apply(deepFreeze({ ...s, clickTokens: 2, clickTokenAt: s.time }), { type: 'click' })

describe('AC5: unlocked, with an event active, time adds AUTO_COUNTER_RATE x clickValue x counterStrength per second', () => {
  it('fills the counter at that rate', () => {
    const core = build()
    const s = active(core, true)
    // The event started a millisecond ago, so a little is already there.
    const before = counter(s)
    const rate = perSecond(core, s)
    expect(goal(core, s) / rate).toBeGreaterThan(5)
    const later = advance(core, s, 3)
    expect(counter(later) - before).toBeCloseTo(rate * 3, 6)
  })

  it('follows the rate: a retuned AUTO_COUNTER_RATE changes the progress', () => {
    const slow = build({ AUTO_COUNTER_RATE: 1 })
    const fast = build({ AUTO_COUNTER_RATE: 4 })
    const a = counter(advance(slow, active(slow, true), 2))
    const b = counter(advance(fast, active(fast, true), 2))
    expect(b / a).toBeCloseTo(4, 6)
  })

  it('does nothing while Not Today, Chippy is locked', () => {
    const core = build()
    const s = active(core, false)
    expect(counter(advance(core, s, 5))).toBe(0)
  })

  it('does nothing with no event active', () => {
    const core = build()
    const open = core.apply(core.initialState(1), { type: 'setAttention', on: true })
    const s = advance(core, deepFreeze({ ...open, achievements: ['chippy'] }), 1)
    expect(s.activeEvent).toBeNull()
    expect(s.eventsCountered).toBe(0)
  })

  it('earns no click income, uses no click bucket and counts no click', () => {
    const core = build()
    const start = active(core, true)
    const held = advance(core, start, 3)
    const locked = advance(core, active(core, false), 3)
    // Only the income paid in: a click would add its value on top. (Holding the achievement adds its 1% bonus, so the
    // locked run is compared on the buckets and counts, and the held run on its own income.)
    const income = toNumber(core.derive(start, ctx).incomePerSecond)
    expect(toNumber(held.cash) - toNumber(start.cash)).toBeCloseTo(income * 3, 6)
    expect(toNumber(held.cashEarned) - toNumber(start.cashEarned)).toBeCloseTo(income * 3, 6)
    for (const key of ['clicks', 'locationClicks', 'clickTokens', 'clickTokenAt'] as const)
      expect(held[key]).toBe(locked[key])
    expect(held.outbox.some((e) => e.type === 'click')).toBe(false)
  })
})

describe('AC5: the event ends, as a countered click ends it, at the time the counter reaches the goal', () => {
  it('counters it at that time inside a long step, and draws the next gap from there', () => {
    const core = build()
    const s = active(core, true)
    const took = (goal(core, s) - counter(s)) / perSecond(core, s)
    expect(took).toBeLessThan(25)
    const next = advance(core, s, 28)
    expect(next.activeEvent).toBeNull()
    expect(next.eventsCountered).toBe(1)
    const [event] = countered(next)
    expect(event!.id).toBe(rival.id)
    expect(event!.at).toBeCloseTo(s.time + took, 6)
    expect(next.time).toBeCloseTo(s.time + 28, 9)
    const { EVENT_INTERVAL } = core.config.balance
    const gap = next.boundaries.find((b) => b.kind === 'eventStart')!.at - event!.at
    expect(gap).toBeGreaterThanOrEqual(0.5 * EVENT_INTERVAL)
    expect(gap).toBeLessThanOrEqual(1.5 * EVENT_INTERVAL)
    expect(next.boundaries.some((b) => b.kind === 'eventEnd')).toBe(false)
  })

  it('counters it at the same time whatever the step size', () => {
    const core = build()
    const start = active(core, true)
    const one = advance(core, start, 20)
    let many = start
    for (let i = 0; i < 40; i++) many = advance(core, many, 0.5)
    expect(countered(many)).toHaveLength(1)
    expect(countered(many)[0]!.at).toBeCloseTo(countered(one)[0]!.at, 6)
  })

  it('does not break the zero-click rule or the click counters when it counters an event', () => {
    const core = build()
    const next = advance(core, active(core, true), 28)
    expect(next.eventsCountered).toBe(1)
    expect(next.clicks).toBe(0)
    expect(next.locationClicks).toBe(0)
  })

  it('counts towards the events countered like a countered click, once for each event', () => {
    const core = build()
    let s = active(core, true)
    for (let i = 0; i < 3; i++) {
      s = advance(core, s, 28)
      expect(s.eventsCountered).toBe(i + 1)
      expect(s.activeEvent).toBeNull()
      const at = s.boundaries.find((b) => b.kind === 'eventStart')!.at
      s = advance(core, s, at - s.time + 0.001)
    }
    expect(countered(s)).toHaveLength(3)
  })
})

describe('AC6: with the auto-counter on and the player clicking, both add to the counter', () => {
  it('adds a click on top of the progress', () => {
    const core = build()
    const s = active(core, true)
    const clicked = tap(core, s)
    const click = counter(clicked)
    expect(click).toBeGreaterThan(0)
    const later = advance(core, clicked, 2)
    expect(counter(later)).toBeCloseTo(click + perSecond(core, s) * 2, 6)
  })

  it('lets a click finish an event the auto-counter has nearly filled', () => {
    const core = build()
    const s = active(core, true)
    const nearly = advance(core, s, goal(core, s) / perSecond(core, s) - 0.01)
    expect(nearly.activeEvent).not.toBeNull()
    let clicked = nearly
    for (let i = 0; i < 5 && clicked.activeEvent !== null; i++) clicked = tap(core, clicked)
    expect(clicked.activeEvent).toBeNull()
    expect(clicked.eventsCountered).toBe(1)
  })
})

describe('AC5: while away, a running event is dropped, so the auto-counter counters none', () => {
  it('makes no progress and counters nothing in an offline settle', () => {
    const core = build()
    const s = advance(core, active(core, true), 1)
    const settled = core.settleOffline(s, 3600).state
    expect(settled.activeEvent).toBeNull()
    expect(settled.eventsCountered).toBe(s.eventsCountered)
    expect(countered(settled)).toHaveLength(0)
    expect(settled.boundaries.some((b) => b.kind === 'eventStart' || b.kind === 'eventEnd')).toBe(false)
  })
})

describe('the auto-counter reads the same figures a click does', () => {
  it('scales with counterStrength (Sharper Tongs, the Grill Master signature)', () => {
    const plain = build()
    const strong = build({}, rival, [chippy], { counterStrength: () => 2 })
    const a = counter(advance(plain, active(plain, true), 2)) - counter(active(plain, true))
    const b = counter(advance(strong, active(strong, true), 2)) - counter(active(strong, true))
    expect(b / a).toBeCloseTo(2, 6)
  })

  it("holds the goal to this location's income, not to the dividends of conquered ones", () => {
    const base = tinyConfig()
    const region = base.regions[0]!
    const second = { ...region.locations[0]!, id: 'church-hall', name: 'Church Hall' }
    const core = createCore({
      ...base,
      events: [rival],
      achievements: [chippy],
      regions: [{ ...region, locations: [...region.locations, second] }],
    })
    const open = core.apply(core.initialState(1), { type: 'setAttention', on: true })
    const record = {
      region: 0,
      location: 0,
      peakShare: 0.97,
      secondsHeld: 30,
      dominance: 0.4,
      startDividendPct: 0.05,
      dominanceBonus: 0,
    }
    const start = deepFreeze({
      ...open,
      location: 1,
      owned: { 'bun-tray': 20 },
      achievements: ['chippy'],
      conquered: [record],
    })
    const s0 = advance(core, start, 0)
    const s = advance(core, s0, s0.boundaries.find((b) => b.kind === 'eventStart')!.at - s0.time + 0.001)
    const d = core.derive(s, ctx)
    expect(toNumber(d.incomeBeforeEvents)).toBeGreaterThan(toNumber(d.locationIncomeBeforeEvents))
    const expected = (rival.counterFactor * toNumber(d.locationIncomeBeforeEvents) - counter(s)) / perSecond(core, s)
    const ended = advance(core, s, 28)
    expect(countered(ended)[0]!.at).toBeCloseTo(s.time + expected, 6)
  })
})

describe('the end of an event by the auto-counter runs the achievements, as a countered click does', () => {
  it('unlocks an achievement that waits for that event being countered, once', () => {
    const waits = {
      id: 'saw-it-off',
      name: 'Saw it off',
      condition: { kind: 'event' as const, event: 'eventCountered' as const, id: rival.id },
    }
    const core = build({}, rival, [chippy, waits])
    const s = active(core, true)
    const next = advance(core, s, 28)
    expect(next.achievements.filter((id) => id === 'saw-it-off')).toHaveLength(1)
    expect(advance(core, next, 1).achievements.filter((id) => id === 'saw-it-off')).toHaveLength(1)
  })
})

describe('a click value of zero', () => {
  it('makes no progress and ends no event, instead of countering it at once', () => {
    const core = build({ CLICK_FLAT: 0, CLICK_INCOME_SHARE: 0 })
    const s = active(core, true)
    const later = advance(core, s, 5)
    expect(later.eventsCountered).toBe(0)
    expect(later.activeEvent === null ? 0 : counter(later)).toBe(0)
  })
})

describe('ties and zero goals, pinned as built (owner to confirm: Story 8.5 review questions 1 and 2)', () => {
  it('at the exact time the counter fills, a boundary due at that time goes first: the event expires', () => {
    const core = build()
    const s = active(core, true)
    const full = mul(core.derive(s, ctx).locationIncomeBeforeEvents, fromNumber(s.activeEvent!.counterFactor))
    const end = s.boundaries.find((b) => b.kind === 'eventEnd')!
    const tied = deepFreeze({
      ...s,
      activeEvent: { ...s.activeEvent!, counter: full },
      boundaries: [{ ...end, at: s.time }, ...s.boundaries.filter((b) => b !== end)],
    })
    const next = core.step(tied, 0, restoreRng(tied.rng))
    expect(next.activeEvent).toBeNull()
    expect(next.eventsCountered).toBe(0)
    expect(next.outbox.some((e) => e.type === 'eventExpired')).toBe(true)
    expect(countered(next)).toHaveLength(0)
  })

  it('counters an event at once in a location with nothing owned, as a click does at a goal of zero', () => {
    const core = build()
    const s = active(core, true)
    const bare = deepFreeze({ ...s, owned: {}, revision: s.revision + 1 })
    expect(toNumber(core.derive(bare, ctx).locationIncomeBeforeEvents)).toBe(0)
    const next = advance(core, bare, 0.5)
    expect(next.activeEvent).toBeNull()
    expect(next.eventsCountered).toBe(1)
    expect(countered(next)[0]!.at).toBeCloseTo(bare.time, 9)
  })
})

describe('the end of an event by the auto-counter runs the win check, as a countered click does', () => {
  it('records the win at the moment the event ends, when its end lifts share past the threshold', () => {
    const base = tinyConfig()
    // No customer boundary before the event: its win check would record the win the search below needs unrecorded (Story 9.1).
    const balance = {
      ...base.balance,
      RIVAL_REGION_BASE: 20,
      RIVAL_LIMIT_RATIO: 1000,
      RIVAL_GROWTH: 0,
      CUSTOMER_INTERVAL: 1e12,
    }
    const core = createCore({ ...base, events: [{ ...rival, counterFactor: 0.2 }], achievements: [chippy], balance })
    const open = core.apply(core.initialState(1), { type: 'setAttention', on: true })
    let found: GameState | null = null
    for (let n = 1; n <= 400 && found === null; n++) {
      const s0 = advance(core, deepFreeze({ ...open, owned: { 'bun-tray': n }, achievements: ['chippy'] }), 0)
      const s = advance(core, s0, s0.boundaries.find((b) => b.kind === 'eventStart')!.at - s0.time + 0.001)
      const ended = deepFreeze({ ...s, activeEvent: null })
      if (core.rival.share(s, ctx) < balance.WIN_THRESHOLD && core.rival.share(ended, ctx) >= balance.WIN_THRESHOLD)
        found = s
    }
    expect(found, 'a state that the event holds just below the threshold').not.toBeNull()
    expect(found!.win).toBeNull()
    // The next boundary is a whole gap away, so only the auto-counter's own end can have recorded it.
    const next = advance(core, found!, 28)
    expect(next.activeEvent).toBeNull()
    expect(next.win).not.toBeNull()
    expect(next.outbox.filter((e) => e.type === 'win')).toHaveLength(1)
  })
})
