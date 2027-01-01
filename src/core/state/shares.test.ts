import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ZERO, decodeBig, fromNumber, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { createCore } from '../index.ts'
import type { Conquered, GameState } from '../index.ts'
import { createRng } from '../rng/index.ts'
import { createDerive } from './derive.ts'
import { StateError } from './error.ts'
import { deepFreeze } from './freeze.ts'
import { initialState, schedule, serializeState } from './state.ts'
import { createStep } from './step.ts'
import type { BoundaryHandler } from './step.ts'

const config = tinyConfig()
const core = createCore(config)
const ctx = { entitlements: new Set<string>() }
const { SHARES_BASE, SHARES_TIER_GROWTH } = config.balance

const record = (region: number, location: number, dominanceBonus = 0): Conquered => ({
  region,
  location,
  peakShare: 0.96,
  secondsHeld: 0,
  dominance: 0,
  startDividendPct: 0.02,
  dominanceBonus,
})

const playing = (conquered: readonly Conquered[], patch: Partial<GameState> = {}): GameState => {
  const s = core.initialState(1)
  return deepFreeze({ ...s, owned: { 'bun-tray': 10 }, conquered, revision: s.revision + 1, ...patch })
}

describe('Shares rate (Story 5.3, AC 1)', () => {
  it('is SHARES_BASE x SHARES_TIER_GROWTH^(regionTier - 1) x (1 + dominanceBonus) for each record', () => {
    const s = playing([record(0, 0, 0), record(0, 1, 0.5), record(1, 0, 0.25), record(2, 3, 1)], {
      region: 2,
      location: 3,
    })
    const lines = core.derive(s, ctx).shares
    expect(lines.map((l) => [l.region, l.location])).toEqual([
      [0, 0],
      [0, 1],
      [1, 0],
      [2, 3],
    ])
    const want = [
      SHARES_BASE,
      SHARES_BASE * 1.5,
      SHARES_BASE * SHARES_TIER_GROWTH * 1.25,
      SHARES_BASE * SHARES_TIER_GROWTH ** 2 * 2,
    ]
    lines.forEach((l, i) => expect(toNumber(l.perSecond) / want[i]!).toBeCloseTo(1, 12))
  })

  it('sums the lines into sharesPerSecond', () => {
    const s = playing([record(0, 0, 0.1), record(0, 1, 0.3), record(1, 0, 0)])
    const d = core.derive(s, ctx)
    const sum = d.shares.reduce((a, l) => a + toNumber(l.perSecond), 0)
    expect(toNumber(d.sharesPerSecond) / sum).toBeCloseTo(1, 12)
    expect(sum).toBeGreaterThan(0)
  })

  it('is nothing before anything is conquered', () => {
    const d = core.derive(playing([]), ctx)
    expect(d.shares).toEqual([])
    expect(toNumber(d.sharesPerSecond)).toBe(0)
  })

  it("pays the final location's record its Shares though it pays no dividend to itself (OD2)", () => {
    const s = playing([record(0, 0, 0), record(0, 2, 0.2)], { location: 2 })
    const d = core.derive(s, ctx)
    expect(d.dividends.map((l) => l.location)).toEqual([0])
    expect(d.shares.map((l) => l.location)).toEqual([0, 2])
    expect(toNumber(d.sharesPerSecond) / (SHARES_BASE * 2.2)).toBeCloseTo(1, 12)
  })

  it('pays each departed region at its own tier after moving into region 3', () => {
    const first = config.regions[0]!
    const single = { ...first, locations: [first.locations[0]!] }
    const regions = [single, { ...single, id: 'high-street' }, { ...single, id: 'seaside-promenade' }]
    const tiers = createCore({ ...config, regions, dimensionUnlockRegion: 3 })
    const won = {
      ...tiers.initialState(1),
      region: 1,
      win: { heldSince: 0, peakShare: config.balance.WIN_THRESHOLD },
    }
    const held = { ...won, conquered: [record(0, 0, 0.5), tiers.dominance.conquer(won)] }
    const { state, result } = tiers.applyResult(held, { type: 'moveOn' })
    expect(result).toBe('ok')
    expect(state.region).toBe(2)
    const finalWin = {
      ...state,
      time: state.time + 20,
      win: { heldSince: state.time, peakShare: 1 },
    }
    const finalRecord = tiers.dominance.conquer(finalWin)
    const { shares, sharesPerSecond } = tiers.derive(
      { ...finalWin, conquered: [...state.conquered, finalRecord] },
      ctx,
    )
    const cartRate = SHARES_BASE * 1.5
    const standRate = SHARES_BASE * SHARES_TIER_GROWTH
    const vanRate = SHARES_BASE * SHARES_TIER_GROWTH ** 2 * (1 + finalRecord.dominanceBonus)
    expect(shares.map(({ region }) => region)).toEqual([0, 1, 2])
    expect(toNumber(shares[0]!.perSecond)).toBeCloseTo(cartRate, 12)
    expect(toNumber(shares[1]!.perSecond)).toBeCloseTo(standRate, 12)
    expect(toNumber(shares[2]!.perSecond)).toBeCloseTo(vanRate, 12)
    expect(toNumber(sharesPerSecond)).toBeCloseTo(cartRate + standRate + vanRate, 12)
  })

  it('refuses a bonus that is not a finite number from 0 up (ASVS 2.2.1)', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -0.5])
      expect(() => core.derive(playing([record(0, 0, bad)]), ctx), String(bad)).toThrow(StateError)
  })

  it('never feeds income, costs or the click: Shares held change nothing derived', () => {
    // Separate cores, so the second derive cannot be served from the first one's memo.
    const none = playing([record(0, 0)])
    const rich = deepFreeze({ ...none, shares: fromNumber(1e12), sharesEarned: fromNumber(1e12) })
    const a = createCore(config).derive(none, ctx)
    const b = createCore(config).derive(rich, ctx)
    expect(a).not.toBe(b)
    expect(toNumber(a.sharesPerSecond)).toBeGreaterThan(0)
    expect(toNumber(b.incomePerSecond)).toBe(toNumber(a.incomePerSecond))
    expect(toNumber(b.clickValue)).toBe(toNumber(a.clickValue))
    expect(toNumber(b.sharesPerSecond)).toBe(toNumber(a.sharesPerSecond))
    expect(b.dividends.map((l) => toNumber(l.upgradeCost))).toEqual(a.dividends.map((l) => toNumber(l.upgradeCost)))
    expect(Object.values(b.itemCosts).map(toNumber)).toEqual(Object.values(a.itemCosts).map(toNumber))
  })

  it('gives the worked example in plain numbers (fixture: base 0.01, growth 3)', () => {
    // Pinned apart from the config, so a changed formula and a changed constant cannot move together.
    expect([SHARES_BASE, SHARES_TIER_GROWTH]).toEqual([0.01, 3])
    const d = core.derive(playing([record(2, 0, 0.5)]), ctx)
    expect(toNumber(d.sharesPerSecond)).toBeCloseTo(0.135, 12)
  })
})

describe('Shares accrual (Story 5.3, AC 2)', () => {
  it('starts at zero, both fields', () => {
    const s = initialState(config, 1)
    expect(s.shares).toEqual(ZERO)
    expect(s.sharesEarned).toEqual(ZERO)
  })

  it('adds rate x seconds to both fields and leaves a run with no conquest at zero', () => {
    const s = playing([record(0, 0, 0.5)])
    const after = core.step(s, 100, createRng(1))
    const want = SHARES_BASE * 1.5 * 100
    expect(toNumber(after.shares) / want).toBeCloseTo(1, 12)
    expect(toNumber(after.sharesEarned) / want).toBeCloseTo(1, 12)
    const none = core.step(playing([]), 100, createRng(1))
    expect(toNumber(none.shares)).toBe(0)
    expect(toNumber(none.sharesEarned)).toBe(0)
  })

  it('counts a spent total apart: earned keeps growing from where it is, Shares held from theirs', () => {
    const s = playing([record(0, 0)], { shares: fromNumber(5), sharesEarned: fromNumber(50) })
    const after = core.step(s, 10, createRng(1))
    expect(toNumber(after.shares)).toBeCloseTo(5 + SHARES_BASE * 10, 12)
    expect(toNumber(after.sharesEarned)).toBeCloseTo(50 + SHARES_BASE * 10, 12)
  })

  it.each(['yours', 'rival'] as const)('is not scaled by a rival event aimed at %s', (target) => {
    const s = playing([record(0, 0, 0.2), record(1, 0)])
    const event = { id: 'e', target, multiplier: 0.5, counterFactor: 0.1, counter: ZERO, startedAt: 0, endsAt: 99 }
    const hit = deepFreeze({ ...s, activeEvent: event })
    expect(toNumber(core.derive(hit, ctx).sharesPerSecond)).toBe(toNumber(core.derive(s, ctx).sharesPerSecond))
    const quiet = core.step(s, 10, createRng(1))
    const struck = core.step(hit, 10, createRng(1))
    expect(toNumber(struck.shares)).toBe(toNumber(quiet.shares))
    expect(toNumber(struck.sharesEarned)).toBe(toNumber(quiet.sharesEarned))
  })

  const conquerAt: BoundaryHandler = (s) =>
    deepFreeze({ ...s, conquered: [...s.conquered, record(1, 0, 0.5)], revision: s.revision + 1 })
  const derive = createDerive(config)
  const step = createStep(config, derive, { conquerAt })

  it('accrues each segment at its own rate across a boundary that changes the rate', () => {
    const base = schedule(playing([record(0, 0)]), { at: 4, kind: 'conquerAt' })
    const after = step(base, 10, createRng(1))
    const want = SHARES_BASE * 4 + (SHARES_BASE + SHARES_BASE * SHARES_TIER_GROWTH * 1.5) * 6
    expect(toNumber(after.shares) / want).toBeCloseTo(1, 12)
    expect(toNumber(after.sharesEarned) / want).toBeCloseTo(1, 12)
  })

  it('matches one big step against many small ones, boundary included (property)', async () => {
    await fc.assert(
      fc.property(fc.double({ min: 0, max: 59, noNaN: true }), fc.integer({ min: 1, max: 300 }), (at, parts) => {
        const base = schedule(playing([record(0, 0, 0.2)]), { at, kind: 'conquerAt' })
        const rng = createRng(1)
        const whole = step(base, 60, rng)
        let split = base
        for (let i = 0; i < parts; i++) split = step(split, 60 / parts, rng)
        for (const field of ['shares', 'sharesEarned'] as const) {
          const a = toNumber(whole[field])
          const b = toNumber(split[field])
          expect(Math.abs(a - b) / a).toBeLessThan(1e-9)
        }
      }),
      { numRuns: 60 },
    )
  })

  it('keeps Cash on its own: Shares take nothing from it and add nothing', () => {
    const withShares = core.step(playing([record(0, 0)]), 50, createRng(1))
    const without = core.step(playing([]), 50, createRng(1))
    expect(toNumber(withShares.cash) / toNumber(without.cash)).toBeCloseTo(1, 12)
  })
})

describe('Shares saved and kept (Story 5.3, AC 3)', () => {
  it('saves Shares and total Shares earned separately, each as an encoded Big', () => {
    const s = deepFreeze({ ...playing([]), shares: fromNumber(12.5), sharesEarned: fromNumber(40) })
    const saved = serializeState(s)
    expect(typeof saved.shares).toBe('string')
    expect(typeof saved.sharesEarned).toBe('string')
    expect(toNumber(decodeBig(saved.shares))).toBe(12.5)
    expect(toNumber(decodeBig(saved.sharesEarned))).toBe(40)
    expect(serializeState(initialState(config, 1)).shares).toBe('0e0')
  })

  it('survives a JSON round trip beyond double range', () => {
    const huge = deepFreeze({ ...playing([]), shares: decodeBig('1.5e400'), sharesEarned: decodeBig('2e400') })
    const wire = JSON.parse(JSON.stringify(serializeState(huge))) as { shares: string; sharesEarned: string }
    expect(wire).toMatchObject({ shares: '1.5e400', sharesEarned: '2e400' })
  })

  it('keeps both across Move on', () => {
    const three = {
      ...config,
      regions: [
        {
          ...config.regions[0]!,
          locations: ['a', 'b', 'c'].map((id) => ({ id, name: id, rivalName: id, rivalGrowthScale: 1 })),
        },
      ],
    }
    const core = createCore(three)
    const s0 = core.initialState(1)
    const s = deepFreeze({
      ...s0,
      owned: { 'bun-tray': 10 },
      conquered: [],
      revision: 1,
      shares: fromNumber(7),
      sharesEarned: fromNumber(9),
      win: { heldSince: 0, peakShare: 0.96 },
    })
    const moved = core.apply(s, { type: 'moveOn' })
    expect(moved.location).toBe(1)
    expect(toNumber(moved.shares)).toBe(7)
    expect(toNumber(moved.sharesEarned)).toBe(9)
    // The location left joins the record list, so the rate rises with the move.
    expect(toNumber(core.derive(moved, ctx).sharesPerSecond)).toBeGreaterThan(
      toNumber(core.derive(s, ctx).sharesPerSecond),
    )
  })
})
