import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fromNumber, log10, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { GRILL_MASTER_ID, createCore } from '../index.ts'
import type { GameState } from './types.ts'
import { deepFreeze } from './freeze.ts'

const core = createCore(tinyConfig())
const b = core.config.balance
const ctx = { entitlements: new Set<string>() }
const s0 = core.initialState(1)
const make = (cash: number, owned: Record<string, number> = {}, grillMaster = 0): GameState =>
  deepFreeze({ ...s0, cash: fromNumber(cash), owned, grillMaster })
const m = core.milestones

// Straightforward reference: walk every level and apply the highest tier at each.
const reference = (level: number) => {
  let small = 0
  let big = 0
  for (let l = 1; l <= level; l++) {
    if (l % 1000 === 0) continue
    if (l % 100 === 0) big++
    else if (l % 10 === 0) small++
  }
  return { small, big, log10: small * Math.log10(b.MILESTONE_SMALL) + big * Math.log10(b.MILESTONE_BIG) }
}
const tierOf = (l: number) =>
  l <= 0 ? null : l % 1000 === 0 ? 'huge' : l % 100 === 0 ? 'big' : l % 10 === 0 ? 'small' : null

describe('Story 2.4 acceptance: milestone tiers', () => {
  it('AC1/AC2: only the highest tier applies', () => {
    for (const l of [10, 20, 50, 90]) expect(m.tier(l)).toBe('small')
    expect(m.tier(100)).toBe('big')
    expect(m.tier(200)).toBe('big')
    expect(m.tier(1000)).toBe('huge')
    expect(m.tier(3000)).toBe('huge')
    for (const l of [0, 1, 9, 11, 99, 101, 999]) expect(m.tier(l)).toBeNull()
  })

  it('AC3: multiplier is SMALL^nSmall * BIG^nBig over milestones reached', () => {
    expect(toNumber(m.multiplier(9))).toBe(1)
    expect(toNumber(m.multiplier(10))).toBeCloseTo(1.25, 12)
    expect(toNumber(m.multiplier(100))).toBeCloseTo(1.25 ** 9 * 3, 9)
    expect(m.counts(250)).toEqual({ small: 23, big: 2, huge: 0 })
    expect(m.bigCount(250)).toBe(2)
  })

  it('AC3: derive scales item output and adds the global factor per Big milestone', () => {
    const at10 = core.derive(make(0, { 'bun-tray': 10 }), ctx)
    expect(toNumber(at10.incomePerSecond)).toBeCloseTo(10 * 0.2 * 1.25, 9)
    const at100 = core.derive(make(0, { 'bun-tray': 100 }), ctx)
    expect(toNumber(at100.incomePerSecond)).toBeCloseTo(100 * 0.2 * 1.25 ** 9 * 3 * b.MILESTONE_BIG_GLOBAL, 6)
    // The global factor reaches other items and Grill Master Big milestones count too.
    const mixed = core.derive(make(0, { 'bun-tray': 100, 'condiment-station': 3 }, 100), ctx)
    const items = 100 * 0.2 * 1.25 ** 9 * 3 + 3 * 1.5
    expect(toNumber(mixed.incomePerSecond)).toBeCloseTo(items * b.MILESTONE_BIG_GLOBAL ** 2, 6)
  })

  it('AC3: Grill Master milestones scale the flat click part', () => {
    const s = make(0, {}, 10)
    expect(toNumber(core.derive(s, ctx).clickValue)).toBeCloseTo(
      b.CLICK_FLAT * (1 + b.CLICK_FLAT_PER_LEVEL * 10) * 1.25,
      9,
    )
  })

  it('AC3: Grill Master level 100 and 120 clicks: global factor reaches the income share only', () => {
    const owned = { 'bun-tray': 100, 'condiment-station': 3 }
    const s = make(0, owned, 100)
    const d = core.derive(s, ctx)
    const flat = b.CLICK_FLAT * (1 + b.CLICK_FLAT_PER_LEVEL * 100) * toNumber(m.multiplier(100))
    const share = toNumber(d.incomePerSecond) * b.CLICK_INCOME_SHARE
    expect(toNumber(d.clickValue)).toBeCloseTo(flat + share, 6)
    const d120 = core.derive(make(0, {}, 120), ctx)
    expect(m.counts(120)).toEqual({ small: 11, big: 1, huge: 0 })
    expect(toNumber(d120.clickValue)).toBeCloseTo(b.CLICK_FLAT * (1 + b.CLICK_FLAT_PER_LEVEL * 120) * 1.25 ** 11 * 3, 6)
  })

  it('AC4: a buy that crosses a milestone raises a milestone event on the same revision', () => {
    const s = make(1000, { 'bun-tray': 9 })
    const { state } = core.applyResult(s, { type: 'buy', item: 'bun-tray' })
    expect(state.outbox.map((e) => e.type)).toEqual(['buy', 'milestone'])
    expect(state.revision).toBe(s.revision + 1)
    expect(toNumber(core.derive(state, ctx).incomePerSecond)).toBeCloseTo(10 * 0.2 * 1.25, 9)
    expect(core.derive(s, ctx).incomePerSecond).not.toEqual(core.derive(state, ctx).incomePerSecond)
  })

  it('AC4: Grill Master crossings raise the event; other buys do not', () => {
    const gm = core.applyResult(make(1e9, {}, 99), { type: 'buy', item: GRILL_MASTER_ID })
    expect(gm.state.outbox.map((e) => e.type)).toEqual(['buy', 'milestone'])
    const plain = core.applyResult(make(1e9, { 'bun-tray': 10 }), { type: 'buy', item: 'bun-tray' })
    expect(plain.state.outbox.map((e) => e.type)).toEqual(['buy'])
  })

  it('AC4: a Huge crossing raises the event but adds no multiplier yet', () => {
    const s = make(1e300, { 'bun-tray': 999 })
    const { state } = core.applyResult(s, { type: 'buy', item: 'bun-tray' })
    // The income this buy buys also wins the one-location region; the win is not under test here.
    expect(state.outbox.map((e) => e.type).filter((t) => t !== 'win' && t !== 'regionComplete')).toEqual([
      'buy',
      'milestone',
    ])
    expect(toNumber(m.multiplier(1000))).toBe(toNumber(m.multiplier(999)))
  })

  it('AC5: a bulk jump counts every crossed milestone', () => {
    expect(m.crossed(0, 1000)).toBe(100)
    expect(m.crossed(95, 205)).toBe(11)
    expect(m.crossed(10, 11)).toBe(0)
    expect(m.crossed(9, 10)).toBe(1)
    expect(toNumber(m.multiplier(1000))).toBe(toNumber(m.multiplier(999)))
    expect(toNumber(m.multiplier(1001))).toBe(toNumber(m.multiplier(999)))
    expect(m.counts(1000)).toEqual({ small: 90, big: 9, huge: 1 })
    expect(m.bigCount(1000)).toBe(9)
    expect(m.bigCount(999)).toBe(9)
    expect(toNumber(core.derive(make(0, { 'bun-tray': 1000 }), ctx).incomePerSecond)).toBeGreaterThan(
      toNumber(core.derive(make(0, { 'bun-tray': 999 }), ctx).incomePerSecond),
    )
  })

  it('AC6: tier and multiplier agree with the reference for any level', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 5000 }), (level) => {
        expect(m.tier(level)).toBe(tierOf(level))
        const ref = reference(level)
        expect(m.counts(level)).toMatchObject({ small: ref.small, big: ref.big })
        expect(log10(m.multiplier(level))).toBeCloseTo(ref.log10, 6)
      }),
    )
  })
})

// Retro F13: the suite above fixes the spacing at 10/100/1000, so a lookup replaced by its literal
// would pass. Here the same rules run at 5/50/500 against a reference that takes the spacing.
describe('milestone tiers at non-default spacing', () => {
  const spacing = { small: 5, big: 50, huge: 500 }
  const custom = createCore({
    ...tinyConfig(),
    milestoneTiers: [
      { id: 'small', every: spacing.small },
      { id: 'big', every: spacing.big },
      { id: 'huge', every: spacing.huge },
    ],
  })
  const cm = custom.milestones
  const cb = custom.config.balance

  const tierAt = (l: number) =>
    l <= 0
      ? null
      : l % spacing.huge === 0
        ? 'huge'
        : l % spacing.big === 0
          ? 'big'
          : l % spacing.small === 0
            ? 'small'
            : null
  const walk = (level: number) => {
    const n = { small: 0, big: 0, huge: 0 }
    for (let l = 1; l <= level; l++) {
      const t = tierAt(l)
      if (t !== null) n[t]++
    }
    return n
  }

  it('tier and counts follow the configured spacing', () => {
    expect(cm.tier(5)).toBe('small')
    expect(cm.tier(10)).toBe('small')
    expect(cm.tier(50)).toBe('big')
    expect(cm.tier(500)).toBe('huge')
    for (const l of [0, 1, 4, 6, 49, 51, 499]) expect(cm.tier(l)).toBeNull()
    expect(cm.counts(260)).toEqual({ small: 47, big: 5, huge: 0 })
    expect(cm.bigCount(260)).toBe(5)
  })

  it('multiplier, counts and crossed agree with a spacing-aware reference', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 2000 }), fc.integer({ min: 0, max: 2000 }), (a, z) => {
        const [from, to] = a <= z ? [a, z] : [z, a]
        const ref = walk(to)
        expect(cm.counts(to)).toEqual(ref)
        expect(log10(cm.multiplier(to))).toBeCloseTo(
          ref.small * Math.log10(cb.MILESTONE_SMALL) + ref.big * Math.log10(cb.MILESTONE_BIG),
          6,
        )
        const before = walk(from)
        expect(cm.crossed(from, to)).toBe(ref.small + ref.big + ref.huge - before.small - before.big - before.huge)
        expect(cm.tier(to)).toBe(tierAt(to))
      }),
    )
  })

  it('a buy raises a milestone event at the configured levels only', () => {
    const types = (level: number) => {
      const s = deepFreeze({ ...custom.initialState(1), cash: fromNumber(1e300), owned: { 'bun-tray': level - 1 } })
      // Huge income also wins the one-location region; only the buy and milestone events are under test.
      return custom
        .applyResult(s, { type: 'buy', item: 'bun-tray' })
        .state.outbox.map((e) => e.type)
        .filter((t) => t !== 'win' && t !== 'regionComplete')
    }
    for (const level of [5, 50, 500]) expect(types(level)).toEqual(['buy', 'milestone'])
    for (const level of [4, 6, 9, 11]) expect(types(level)).toEqual(['buy'])
    expect(types(10)).toEqual(['buy', 'milestone'])
  })

  it('income uses the configured spacing', () => {
    const s = deepFreeze({ ...custom.initialState(1), owned: { 'bun-tray': 5 } })
    expect(toNumber(custom.derive(s, ctx).incomePerSecond)).toBeCloseTo(5 * 0.2 * 1.25, 9)
  })
})
