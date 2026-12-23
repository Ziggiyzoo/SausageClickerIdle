// Story 8.5: once Not Today, Chippy is unlocked the auto-counter fills a running event's counter by itself, at
// AUTO_COUNTER_RATE * clickValue * counterStrength per second. It earns no click income, uses no click bucket and counts
// no click. On a test config (core tests may not import src/data); the shipped config is in src/sim/auto-counter.test.ts.
import { describe, expect, it } from 'vitest'
import { toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import type { GameConfig } from '../config/index.ts'
import { createCore } from '../index.ts'
import type { Core, GameEvent, GameState } from '../index.ts'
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
const chippy = {
  id: 'chippy',
  name: 'Chippy',
  condition: { kind: 'counter' as const, counter: 'eventsCountered', threshold: 50 },
  unlock: 'auto-counter' as const,
}
const ctx = { entitlements: new Set<string>() }
const build = (balance: Partial<GameConfig['balance']> = {}, def: EventDef = rival): Core => {
  const base = tinyConfig()
  return createCore({ ...base, events: [def], achievements: [chippy], balance: { ...base.balance, ...balance } })
}
const advance = (core: Core, from: GameState, dt: number): GameState => {
  let s = core.step(from, dt, restoreRng(from.rng))
  for (let i = 0; s.pending > 0 && i < 10_000; i++) s = core.step(s, 0, restoreRng(s.rng))
  return s
}
// Just after the first event starts, with Chippy held or not.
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

  it('follows the rate: a retuned AUTO_COUNTER_RATE and a counterStrength hook change the progress', () => {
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

  it('counts towards the events countered like a countered click', () => {
    const core = build()
    let s = active(core, true)
    for (let i = 0; i < 3; i++) {
      s = advance(core, s, 28)
      const at = s.boundaries.find((b) => b.kind === 'eventStart')?.at
      if (at !== undefined) s = advance(core, s, at - s.time + 0.001)
    }
    expect(s.eventsCountered).toBeGreaterThanOrEqual(2)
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
