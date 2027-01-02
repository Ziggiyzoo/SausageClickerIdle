import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ZERO, fromNumber, fromString, gt, lte, toNumber } from '../big/index.ts'
import { applyOverrides } from '../config/index.ts'
import type { GameConfig } from '../config/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { createApply } from '../state/apply.ts'
import { createDerive } from '../state/derive.ts'
import { StateError } from '../state/error.ts'
import { deepFreeze } from '../state/freeze.ts'
import { initialState } from '../state/state.ts'
import type { GameState } from '../state/types.ts'
import { createCore } from '../index.ts'
import type { Core } from '../index.ts'
import { restoreRng } from '../rng/index.ts'
import { createRival, shareOf } from './rival.ts'

// Two regions of three and two locations, with a per-location growth scale, so the formula's
// region and location exponents and the per-location factor all have something to act on.
const twoRegions = (): GameConfig => {
  const base = tinyConfig()
  const items = base.regions[0]!.itemIds
  return {
    ...base,
    regions: [
      {
        id: 'r-one',
        name: 'One',
        tierLabel: 'Cart',
        itemIds: items,
        locations: [
          { id: 'l-a', name: 'A', rivalName: 'Batterside A', rivalGrowthScale: 1 },
          { id: 'l-b', name: 'B', rivalName: 'Batterside B', rivalGrowthScale: 1.5 },
          { id: 'l-c', name: 'C', rivalName: 'Batterside C', rivalGrowthScale: 1.25 },
        ],
      },
      {
        id: 'r-two',
        name: 'Two',
        tierLabel: 'Stand',
        itemIds: [],
        locations: [
          { id: 'l-d', name: 'D', rivalName: 'Batterside D', rivalGrowthScale: 1 },
          { id: 'l-e', name: 'E', rivalName: 'Batterside E', rivalGrowthScale: 1 },
        ],
      },
    ],
  }
}

const config = twoRegions()
const derive = createDerive(config)
const rival = createRival(config, derive)
const ctx = { entitlements: new Set<string>() }
const b = config.balance

const at = (patch: Partial<GameState>): GameState => deepFreeze({ ...initialState(config, 1), ...patch })
const withIncome = (patch: Partial<GameState> = {}): GameState => at({ owned: { 'bun-tray': 25 }, ...patch })

const restore = (core: Core) => restoreRng(core.initialState(1).rng)

describe('rival base, limit and growth (AC 1)', () => {
  it('computes RIVAL_BASE from the region and location steps', () => {
    for (const [r, l] of [
      [0, 0],
      [0, 2],
      [1, 0],
      [1, 1],
    ] as const) {
      const expected = b.RIVAL_REGION_BASE * b.RIVAL_REGION_STEP ** r * b.RIVAL_LOCATION_STEP ** l
      expect(toNumber(rival.base(r, l))).toBeCloseTo(expected, 9)
    }
  })

  it('sets RIVAL_LIMIT per location as RIVAL_BASE * RIVAL_LIMIT_RATIO', () => {
    expect(toNumber(rival.limit(0, 0))).toBeCloseTo(b.RIVAL_REGION_BASE * b.RIVAL_LIMIT_RATIO, 9)
    expect(toNumber(rival.limit(1, 1))).toBeCloseTo(
      b.RIVAL_REGION_BASE * b.RIVAL_REGION_STEP * b.RIVAL_LOCATION_STEP * b.RIVAL_LIMIT_RATIO,
      6,
    )
  })

  it('applies the per-location factor to RIVAL_GROWTH', () => {
    expect(rival.growth(0, 0)).toBe(b.RIVAL_GROWTH)
    expect(rival.growth(0, 1)).toBeCloseTo(b.RIVAL_GROWTH * 1.5, 15)
    expect(rival.growth(0, 2)).toBeCloseTo(b.RIVAL_GROWTH * 1.25, 15)
  })

  it('reads every value from config: an override changes base, limit and growth', () => {
    const overridden = applyOverrides(config, {
      RIVAL_REGION_BASE: 7,
      RIVAL_REGION_STEP: 3,
      RIVAL_LOCATION_STEP: 2,
      RIVAL_LIMIT_RATIO: 10,
      RIVAL_GROWTH: 0.001,
    })
    const r = createRival(overridden, createDerive(overridden))
    expect(toNumber(r.base(1, 1))).toBeCloseTo(7 * 3 * 2, 9)
    expect(toNumber(r.limit(1, 1))).toBeCloseTo(7 * 3 * 2 * 10, 9)
    expect(r.growth(0, 1)).toBeCloseTo(0.001 * 1.5, 15)
  })

  it('keeps a rival base past a double as a Big, so a small player has share 0', () => {
    const huge = applyOverrides(config, { RIVAL_REGION_STEP: 1e200, RIVAL_LOCATION_STEP: 1e200 })
    const r = createRival(huge, createDerive(huge))
    expect(gt(r.base(1, 1), fromString('1e400'))).toBe(true)
    const s = deepFreeze({ ...initialState(huge, 1), region: 1, location: 1, owned: { 'bun-tray': 50 } })
    expect(r.share(s, ctx)).toBe(0)
  })

  it('gives a finite share of 1 when the player income itself exceeds a double', () => {
    const s = withIncome({ owned: { 'bun-tray': 1e6 }, grillMaster: 1e6 })
    expect(gt(derive(s, ctx).incomePerSecond, fromString('1e400'))).toBe(true)
    expect(rival.share(s, ctx)).toBe(1)
  })

  it('rejects an index outside the config (ASVS 2.2.1)', () => {
    for (const [r, l] of [
      [2, 0],
      [0, 3],
      [-1, 0],
      [0, 1.5],
      [Number.NaN, 0],
    ] as const) {
      expect(() => rival.base(r, l), `${r},${l}`).toThrow(StateError)
    }
  })
})

describe('rival income (AC 2)', () => {
  it('starts at RIVAL_BASE when t is 0', () => {
    expect(toNumber(rival.incomeAt(0, 0, 0))).toBeCloseTo(b.RIVAL_REGION_BASE, 12)
  })

  it('equals BASE + (LIMIT - BASE) * (1 - exp(-GROWTH * t))', () => {
    for (const t of [1, 100, 1000, 2500, 10_000]) {
      const base = toNumber(rival.base(0, 1))
      const limit = toNumber(rival.limit(0, 1))
      const expected = base + (limit - base) * (1 - Math.exp(-rival.growth(0, 1) * t))
      expect(toNumber(rival.incomeAt(0, 1, t)), `t=${t}`).toBeCloseTo(expected, 9)
    }
  })

  it('reaches the ceiling for a very large t and never exceeds it', () => {
    expect(toNumber(rival.incomeAt(0, 0, 1e9))).toBe(toNumber(rival.limit(0, 0)))
    expect(toNumber(rival.incomeAt(0, 0, Number.MAX_VALUE))).toBe(toNumber(rival.limit(0, 0)))
  })

  it('never exceeds RIVAL_LIMIT and never falls below RIVAL_BASE for any t (property)', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1 }),
        fc.integer({ min: 0, max: 1 }),
        fc.oneof(fc.double({ min: 0, max: 1e7, noNaN: true }), fc.double({ min: 0, max: 1e300, noNaN: true })),
        (region, location, t) => {
          const income = rival.incomeAt(region, location, t)
          return lte(income, rival.limit(region, location)) && lte(rival.base(region, location), income)
        },
      ),
    )
  })

  it('does not decrease as t grows (property)', async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1e6, noNaN: true }),
        fc.double({ min: 0, max: 1e6, noNaN: true }),
        (x, y) => {
          const [lo, hi] = x <= y ? [x, y] : [y, x]
          return lte(rival.incomeAt(0, 1, lo), rival.incomeAt(0, 1, hi))
        },
      ),
    )
  })

  it('reads t as seconds since arriving: state.time minus arrivedAt', () => {
    const s = at({ time: 1500, arrivedAt: 500 })
    expect(toNumber(rival.income(s))).toBeCloseTo(toNumber(rival.incomeAt(0, 0, 1000)), 12)
  })

  it('uses the location in state', () => {
    const s = at({ time: 2000, region: 1, location: 1 })
    expect(toNumber(rival.income(s))).toBeCloseTo(toNumber(rival.incomeAt(1, 1, 2000)), 12)
  })

  it('incomeAt clamps a negative t to 0 and rejects a t that is not finite', () => {
    expect(toNumber(rival.incomeAt(0, 0, -500))).toBeCloseTo(b.RIVAL_REGION_BASE, 12)
    for (const t of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])
      expect(() => rival.incomeAt(0, 0, t), String(t)).toThrow(StateError)
  })

  it('rejects arrival and time whose difference overflows a double', () => {
    expect(() => rival.income(at({ time: 1e308, arrivedAt: -1e308 }))).toThrow(StateError)
  })

  it('clamps t to 0 when arrival is after the current time', () => {
    expect(toNumber(rival.income(at({ time: 5, arrivedAt: 50 })))).toBeCloseTo(b.RIVAL_REGION_BASE, 12)
  })

  it('rejects a time that is not finite and a location outside the config', () => {
    expect(() => rival.income(at({ time: Number.NaN }))).toThrow(StateError)
    expect(() => rival.income(at({ time: Number.POSITIVE_INFINITY }))).toThrow(StateError)
    expect(() => rival.income(at({ region: 5 }))).toThrow(StateError)
    expect(() => rival.income(at({ location: 9 }))).toThrow(StateError)
  })

  it('is not stored: state has no rival field and derive does not carry one', () => {
    // `shares` is the Shares currency (Story 5.3), not the market share this guards.
    const marketShare = (allowed: readonly string[]) => (k: string) => /rival|share/i.test(k) && !allowed.includes(k)
    const keys = Object.keys(initialState(config, 1))
    expect(keys.filter(marketShare(['shares', 'sharesEarned']))).toEqual([])
    expect(
      Object.keys(derive(initialState(config, 1), ctx)).filter(marketShare(['shares', 'sharesPerSecond'])),
    ).toEqual([])
  })
})

describe('share (AC 3)', () => {
  it('equals yourIncome / (yourIncome + rivalIncome)', () => {
    const s = withIncome({ time: 1200 })
    const mine = toNumber(derive(s, ctx).incomePerSecond)
    const theirs = toNumber(rival.income(s))
    expect(rival.share(s, ctx)).toBeCloseTo(mine / (mine + theirs), 12)
  })

  it('is NaN, not 0, when the player income is NaN, so the harness fault can see it', () => {
    expect(shareOf(fromString('NaN'), fromNumber(5))).toBeNaN()
    expect(shareOf(ZERO, fromString('NaN'))).toBeNaN()
  })

  it('is 0 when both incomes are 0', () => {
    expect(shareOf(ZERO, ZERO)).toBe(0)
    const zeroRival = twoRegions()
    const flat = { ...zeroRival, balance: { ...zeroRival.balance, RIVAL_REGION_BASE: 0 } }
    const r = createRival(flat, createDerive(flat))
    expect(r.share(initialState(flat, 1), ctx)).toBe(0)
  })

  it('is 0 with no income and a rival above 0, and 1 with income and no rival', () => {
    expect(rival.share(initialState(config, 1), ctx)).toBe(0)
    expect(shareOf(fromNumber(5), ZERO)).toBe(1)
  })

  it('stays finite and in [0, 1] for huge incomes, beyond a double', () => {
    expect(shareOf(fromString('1e500'), fromNumber(100))).toBe(1)
    expect(shareOf(fromString('1e500'), fromString('1e500'))).toBeCloseTo(0.5, 12)
    expect(shareOf(fromNumber(100), fromString('1e500'))).toBe(0)
    const s = at({ owned: { 'bun-tray': 5000 } })
    const v = rival.share(s, ctx)
    expect(Number.isFinite(v) && v >= 0 && v <= 1).toBe(true)
  })

  it('stays in [0, 1] for any pair of incomes (property)', async () => {
    const big = fc.tuple(fc.double({ min: 0, max: 10, noNaN: true }), fc.integer({ min: 0, max: 5000 }))
    await fc.assert(
      fc.property(big, big, ([am, ae], [bm, be]) => {
        const v = shareOf(fromString(`${am}e${ae}`), fromString(`${bm}e${be}`))
        return Number.isFinite(v) && v >= 0 && v <= 1
      }),
    )
  })

  // Pinned from the A-1 counterexample in settle.test.ts (rival income 26.44 to its ceiling of 100).
  it('does not rise when only the rival grows, at the A-1 counterexample (pinned)', () => {
    const mine = fromString('1.022260686352241e19')
    expect(shareOf(mine, fromNumber(100))).toBeLessThanOrEqual(shareOf(mine, fromNumber(26.43915059989936)))
  })

  it('reads a negative rival as no rival, so share stays in [0, 1]', () => {
    expect(shareOf(fromNumber(5), fromNumber(-5))).toBe(1)
    expect(shareOf(fromNumber(5), fromNumber(-10))).toBe(1)
    expect(shareOf(fromNumber(5), fromNumber(-2))).toBe(1)
  })

  it('never rises as the rival grows, for any income (A-1, property)', async () => {
    const mantissa = fc.double({ min: 1, max: 9.99, noNaN: true })
    await fc.assert(
      fc.property(
        mantissa,
        fc.integer({ min: 0, max: 40 }),
        fc.double({ min: 0.1, max: 1e4, noNaN: true }),
        fc.double({ min: 1, max: 1e3, noNaN: true }),
        (ym, ye, small, growth) => {
          const yours = fromString(`${ym}e${ye}`)
          expect(shareOf(yours, fromNumber(small * growth))).toBeLessThanOrEqual(shareOf(yours, fromNumber(small)))
        },
      ),
      { numRuns: 1000 },
    )
  })

  it('never falls as income grows, for any rival (property)', async () => {
    const mantissa = fc.double({ min: 1, max: 9.99, noNaN: true })
    await fc.assert(
      fc.property(
        mantissa,
        fc.integer({ min: 0, max: 40 }),
        fc.double({ min: 1, max: 1e3, noNaN: true }),
        fc.double({ min: 0.1, max: 1e4, noNaN: true }),
        (ym, ye, growth, rival) => {
          const small = fromString(`${ym}e${ye}`)
          const grown = fromString(`${ym * growth}e${ye}`)
          expect(shareOf(grown, fromNumber(rival))).toBeGreaterThanOrEqual(shareOf(small, fromNumber(rival)))
        },
      ),
      { numRuns: 1000 },
    )
  })

  it('never falls below income / (income + RIVAL_LIMIT) (property)', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 500 }),
        fc.double({ min: 0, max: 1e12, noNaN: true }),
        fc.integer({ min: 0, max: 1 }),
        fc.integer({ min: 0, max: 1 }),
        (level, time, region, location) => {
          const s = at({ owned: { 'bun-tray': level }, time, region, location })
          const mine = derive(s, ctx).incomePerSecond
          const floor = shareOf(mine, rival.limit(region, location))
          // One part in 1e12 of slack for the division's rounding.
          return rival.share(s, ctx) >= floor * (1 - 1e-12)
        },
      ),
    )
  })
})

describe('share moves with purchases and time (AC 4)', () => {
  it('a purchase raises share at once, with t unchanged', () => {
    const core = createCore(config)
    let s = core.step(core.initialState(1), 0, restore(core))
    s = deepFreeze({ ...s, time: 300, cash: fromNumber(1e6) })
    const before = core.rival.share(s, ctx)
    const bought = core.apply(s, { type: 'buy', item: 'bun-tray' })
    expect(bought).not.toBe(s)
    expect(bought.time).toBe(s.time)
    expect(core.rival.share(bought, ctx)).toBeGreaterThan(before)
  })

  it('a purchase never lowers share (property)', async () => {
    const { apply } = createApply(config, derive)
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 300 }),
        fc.double({ min: 0, max: 1e6, noNaN: true }),
        fc.constantFrom('bun-tray', 'condiment-station', 'second-griddle', 'tea-urn', 'grill-master'),
        (level, time, item) => {
          const s = at({ owned: { 'bun-tray': level }, time, cash: fromNumber(1e300) })
          const after = apply(s, { type: 'buy', item })
          return after !== s && rival.share(after, ctx) >= rival.share(s, ctx)
        },
      ),
    )
  })

  it('elapsed time never raises share and lowers it while the rival is below its ceiling (property)', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 300 }),
        fc.double({ min: 0, max: 1e6, noNaN: true }),
        fc.double({ min: 0, max: 1e6, noNaN: true }),
        (level, t1, dt) => {
          const early = withIncome({ owned: { 'bun-tray': level }, time: t1 })
          const late = withIncome({ owned: { 'bun-tray': level }, time: t1 + dt })
          return rival.share(late, ctx) <= rival.share(early, ctx)
        },
      ),
    )
  })

  it('share is strictly lower after a stretch of time early in a location', () => {
    expect(rival.share(withIncome({ time: 3600 }), ctx)).toBeLessThan(rival.share(withIncome({ time: 0 }), ctx))
  })
})

describe('core.rival', () => {
  it('is exposed on the core and agrees with the module', () => {
    const core = createCore(config)
    const s = withIncome({ time: 900 })
    expect(core.rival.share(s, ctx)).toBe(rival.share(s, ctx))
    expect(toNumber(core.rival.income(s))).toBe(toNumber(rival.income(s)))
    expect(toNumber(core.rival.limit(0, 0))).toBe(toNumber(rival.limit(0, 0)))
  })

  it('draws nothing from the rng while the game is hidden, and the check can see a draw', () => {
    const core = createCore(config)
    const s = withIncome({ time: 0 })
    const hidden = restore(core)
    const before = JSON.stringify(hidden.snapshot())
    core.rival.share(core.step(s, 60, hidden), ctx)
    expect(JSON.stringify(hidden.snapshot())).toBe(before)
    // Control: with the game open the same step draws the first event gap, so a draw changes the snapshot.
    const open = restore(core)
    core.step({ ...s, attention: true }, 60, open)
    expect(JSON.stringify(open.snapshot())).not.toBe(before)
  })
})
