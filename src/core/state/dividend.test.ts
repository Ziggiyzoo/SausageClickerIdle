import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ZERO, fromNumber, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import type { GameConfig } from '../config/index.ts'
import { createCore } from '../index.ts'
import type { Conquered, GameState } from '../index.ts'
import { restoreRng } from '../rng/index.ts'
import { StateError } from './error.ts'
import { deepFreeze } from './freeze.ts'
import { bumpRevision } from './state.ts'

// Three locations, and a tiny rival (as win.test.ts) that one Bun Tray overtakes, so a location is won quickly.
const build = (): GameConfig => {
  const base = tinyConfig()
  return {
    ...base,
    balance: {
      ...base.balance,
      START_CASH: 1000,
      RIVAL_REGION_BASE: 0.1,
      RIVAL_LOCATION_STEP: 2,
      RIVAL_LIMIT_RATIO: 100,
      RIVAL_GROWTH: 0.01,
      WIN_THRESHOLD: 0.95,
    },
    regions: [
      {
        ...base.regions[0]!,
        locations: [
          { id: 'a', name: 'A', rivalName: 'Batterside A', rivalGrowthScale: 1 },
          { id: 'b', name: 'B', rivalName: 'Batterside B', rivalGrowthScale: 1 },
          { id: 'c', name: 'C', rivalName: 'Batterside C', rivalGrowthScale: 1 },
        ],
      },
    ],
  }
}

const config = build()
const core = createCore(config)
const ctx = { entitlements: new Set<string>() }

const record = (location: number, pct: number): Conquered => ({
  region: 0,
  location,
  peakShare: 0.96,
  secondsHeld: 0,
  dominance: 0,
  startDividendPct: pct,
  dominanceBonus: 0,
})

const playing = (
  at: number,
  conquered: readonly Conquered[],
  owned: Record<string, number> = { 'bun-tray': 20 },
): GameState => {
  const s = core.initialState(1)
  return deepFreeze({ ...s, location: at, owned, conquered, revision: s.revision + 1 })
}

const locationIncome = (s: GameState) => toNumber(core.derive(s, ctx).locationIncomeBeforeEvents)

describe('dividend lines (Story 5.1, AC 2)', () => {
  it('has no lines and pays nothing when nothing is conquered', () => {
    const d = core.derive(playing(1, []), ctx)
    expect(d.dividends).toEqual([])
    expect(toNumber(d.dividendIncome)).toBe(0)
    expect(toNumber(d.incomeBeforeEvents)).toBe(toNumber(d.locationIncomeBeforeEvents))
  })

  it('pays each conquered location its percentage of the current location income, on its own line', () => {
    const s = playing(2, [record(0, 0.02), record(1, 0.05)])
    const d = core.derive(s, ctx)
    const base = locationIncome(s)
    expect(base).toBeGreaterThan(0)
    expect(d.dividends.map((l) => [l.region, l.location, l.pct])).toEqual([
      [0, 0, 0.02],
      [0, 1, 0.05],
    ])
    expect(toNumber(d.dividends[0]!.income)).toBeCloseTo(0.02 * base, 9)
    expect(toNumber(d.dividends[1]!.income)).toBeCloseTo(0.05 * base, 9)
    expect(toNumber(d.dividendIncome)).toBeCloseTo(0.07 * base, 9)
    expect(toNumber(d.incomePerSecond)).toBeCloseTo(1.07 * base, 9)
  })

  it('never feeds a dividend into its own base: the location income ignores every line', () => {
    const none = core.derive(playing(2, []), ctx)
    const some = core.derive(playing(2, [record(0, 0.06), record(1, 0.06)]), ctx)
    expect(toNumber(some.locationIncomeBeforeEvents)).toBe(toNumber(none.locationIncomeBeforeEvents))
    expect(toNumber(some.clickValue)).toBe(toNumber(none.clickValue))
  })

  it('pays a record from another region even at the same location index', () => {
    const s = deepFreeze({ ...playing(0, [{ ...record(0, 0.05), region: 0 }]), region: 1 })
    expect(core.derive(s, ctx).dividends.map((l) => [l.region, l.location])).toEqual([[0, 0]])
  })

  it('pays nothing for the location the player is in: the final location never pays itself', () => {
    const s = playing(2, [record(0, 0.04), record(2, 0.06)])
    const d = core.derive(s, ctx)
    expect(d.dividends.map((l) => l.location)).toEqual([0])
    expect(toNumber(d.dividendIncome)).toBeCloseTo(0.04 * locationIncome(s), 9)
  })

  it('adds the percentages and never multiplies them (property test)', async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0.001, max: 0.15, noNaN: true }), { minLength: 1, maxLength: 2 }),
        fc.integer({ min: 1, max: 60 }),
        (pcts, trays) => {
          const records = pcts.map((p, i) => record(i, p))
          const s = playing(pcts.length, records, { 'bun-tray': trays })
          const d = core.derive(s, ctx)
          const base = locationIncome(s)
          const sum = pcts.reduce((a, b) => a + b, 0)
          expect(toNumber(d.dividendIncome)).toBeCloseTo(sum * base, 6)
          expect(toNumber(d.incomePerSecond)).toBeCloseTo((1 + sum) * base, 6)
          // Compounding (each location's percentage taken on the one before) would give a larger figure.
          const compounded = pcts.reduce((a, p) => a * (1 + p), 1) * base
          if (pcts.length > 1) expect(toNumber(d.incomePerSecond)).toBeLessThan(compounded)
          expect(toNumber(d.incomePerSecond)).toBeCloseTo(
            toNumber(
              core.derive(playing(pcts.length, [...records].reverse(), { 'bun-tray': trays }), ctx).incomePerSecond,
            ),
            6,
          )
        },
      ),
      { numRuns: 80 },
    )
  })

  it('refuses a percentage that is not a number from 0 to 1 (ASVS 2.2.1)', () => {
    for (const bad of [Number.NaN, -0.1, 1.5, Number.POSITIVE_INFINITY]) {
      expect(() => core.derive(playing(1, [record(0, bad)]), ctx)).toThrow(StateError)
      // The current location's own record is checked too, before it is skipped.
      expect(() => core.derive(playing(1, [record(1, bad)]), ctx)).toThrow(StateError)
    }
  })

  it('cuts the total when a rival event hits yours, while the dividend lines stay before events', () => {
    const s = playing(1, [record(0, 0.05)])
    const quiet = core.derive(s, ctx)
    const event = {
      id: 'e',
      target: 'yours' as const,
      multiplier: 0.5,
      counterFactor: 0.1,
      counter: ZERO,
      startedAt: 0,
      endsAt: 9,
    }
    const hit = core.derive(deepFreeze({ ...s, activeEvent: event }), ctx)
    expect(toNumber(hit.incomePerSecond)).toBeCloseTo(toNumber(quiet.incomePerSecond) * 0.5, 9)
    expect(toNumber(hit.incomeBeforeEvents)).toBeCloseTo(toNumber(quiet.incomePerSecond), 9)
    expect(toNumber(hit.dividendIncome)).toBeCloseTo(toNumber(quiet.dividendIncome), 9)
  })
})

describe('dividends are income (Story 5.1, AC 4)', () => {
  it('pays them into Cash, exactly, whatever the step size', () => {
    const s = playing(1, [record(0, 0.05)])
    const rng = () => restoreRng(s.rng)
    const rate = toNumber(core.derive(s, ctx).incomePerSecond)
    const whole = core.step(s, 30, rng())
    expect(toNumber(whole.cash) - toNumber(s.cash)).toBeCloseTo(30 * rate, 6)
    // Hops that avoid every rival event boundary: attention stays off, so none is scheduled.
    let hops = s
    for (let i = 0; i < 30; i++) hops = core.step(hops, 1, restoreRng(hops.rng))
    expect(toNumber(hops.cash)).toBeCloseTo(toNumber(whole.cash), 6)
  })

  it('makes share read the total income, dividends included', () => {
    const without = playing(1, [])
    const withDividends = playing(1, [record(0, 0.06)])
    const total = toNumber(core.derive(withDividends, ctx).incomePerSecond)
    const rival = toNumber(core.rival.income(withDividends))
    expect(core.rival.share(withDividends, ctx)).toBeCloseTo(total / (total + rival), 12)
    expect(core.rival.share(withDividends, ctx)).toBeGreaterThan(core.rival.share(without, ctx))
  })

  it('lets a dividend win the location: there is an income at which only the total reaches the threshold', () => {
    const { WIN_THRESHOLD } = config.balance
    let found = false
    for (let trays = 1; trays <= 60 && !found; trays++) {
      const alone = core.rival.share(playing(1, [], { 'bun-tray': trays }), ctx)
      const paid = core.rival.share(playing(1, [record(0, 0.15)], { 'bun-tray': trays }), ctx)
      found = alone < WIN_THRESHOLD && paid >= WIN_THRESHOLD
    }
    expect(found).toBe(true)
    const buyTo = (from: GameState, n: number): GameState => {
      let s = from
      for (let i = 0; i < n; i++) s = core.apply(s, { type: 'buy', item: 'bun-tray' })
      return s
    }
    const base = deepFreeze({ ...core.initialState(1), location: 1 })
    const withRecord = bumpRevision(deepFreeze({ ...base, conquered: [record(0, 0.15)] }))
    let wonAt = -1
    let lostAt = -1
    for (let n = 1; n <= 60 && (wonAt < 0 || lostAt < 0); n++) {
      if (wonAt < 0 && buyTo(withRecord, n).win !== null) wonAt = n
      if (lostAt < 0 && buyTo(base, n).win !== null) lostAt = n
    }
    expect(wonAt).toBeGreaterThan(0)
    expect(wonAt).toBeLessThan(lostAt)
  })

  it('leaves the counter goal on the location income, so dividends do not make countering harder', () => {
    const s0 = playing(1, [record(0, 0.15)], { 'bun-tray': 99 })
    const d = core.derive(s0, ctx)
    const factor = 0.5
    const perClick = toNumber(d.clickValue) * d.counterStrength
    const goal = locationIncome(s0) * factor
    // Half a click short of the goal on location income: the click ends it, unless the goal included dividends.
    expect(perClick / 2).toBeLessThan(toNumber(d.dividendIncome) * factor)
    const event = {
      id: 'e',
      target: 'rival' as const,
      multiplier: 1,
      counterFactor: factor,
      counter: fromNumber(goal - perClick / 2),
      startedAt: 0,
      endsAt: 99,
    }
    const after = core.apply(deepFreeze({ ...s0, activeEvent: event }), { type: 'click' })
    expect(after.activeEvent).toBeNull()
  })
})

describe('Move on keeps what it should (Story 5.1, AC 1 and 3)', () => {
  const winHere = (from: GameState): GameState => {
    let s = from
    for (let i = 0; i < 100 && s.win === null; i++) s = core.apply(s, { type: 'buy', item: 'bun-tray' })
    expect(s.win).not.toBeNull()
    return s
  }

  it('adds the left location to the conquered list with its stored percentage, then pays it', () => {
    const won = winHere(core.initialState(1))
    const held = deepFreeze({ ...won, time: won.time + 120 })
    const moved = core.apply(held, { type: 'moveOn' })
    expect(moved.conquered).toHaveLength(1)
    const score = core.dominance.score(won.win!.peakShare, 120)
    expect(moved.conquered[0]).toMatchObject({
      region: won.region,
      location: won.location,
      secondsHeld: 120,
      startDividendPct: score.startDividendPct,
    })
    const stored = moved.conquered[0]!.startDividendPct
    expect(stored).toBeGreaterThan(config.balance.DIVIDEND_MIN)
    expect(toNumber(moved.cash)).toBe(config.balance.START_CASH)
    expect(moved.owned).toEqual({})
    expect(moved.grillMaster).toBe(0)
    expect(core.derive(moved, ctx).dividends).toHaveLength(1)
    expect(toNumber(core.derive(moved, ctx).dividendIncome)).toBe(0)
    const bought = core.apply(moved, { type: 'buy', item: 'bun-tray' })
    const d = core.derive(bought, ctx)
    expect(toNumber(d.dividendIncome)).toBeCloseTo(stored * toNumber(d.locationIncomeBeforeEvents), 12)
    expect(toNumber(d.dividendIncome)).toBeGreaterThan(0)
  })

  it('keeps the dividends across a second Move on', () => {
    const second = core.apply(winHere(core.apply(winHere(core.initialState(1)), { type: 'moveOn' })), {
      type: 'moveOn',
    })
    expect(second.conquered.map((c) => c.location)).toEqual([0, 1])
    expect(core.derive(second, ctx).dividends.map((l) => l.location)).toEqual([0, 1])
  })

  it('pays nothing for the final location the player stays in (the record is not refreshed, OD2)', () => {
    let s = core.apply(winHere(core.apply(winHere(core.initialState(1)), { type: 'moveOn' })), { type: 'moveOn' })
    s = winHere(s)
    expect(s.endOfSlice).toBe(true)
    expect(s.conquered.map((c) => c.location)).toEqual([0, 1, 2])
    expect(core.derive(s, ctx).dividends.map((l) => l.location)).toEqual([0, 1])
  })

  // Story 5.3: the win check adds the record without bumping the revision, so the memoised rate must follow the list.
  it("starts paying the final location's Shares from its win, though not a dividend", () => {
    let s = core.apply(winHere(core.apply(winHere(core.initialState(1)), { type: 'moveOn' })), { type: 'moveOn' })
    const { SHARES_BASE } = core.config.balance
    const before = core.derive(s, ctx)
    expect(before.shares.map((l) => l.location)).toEqual([0, 1])
    s = winHere(s)
    const after = core.derive(s, ctx)
    expect(after.shares.map((l) => l.location)).toEqual([0, 1, 2])
    expect(toNumber(after.sharesPerSecond)).toBeGreaterThan(toNumber(before.sharesPerSecond))
    const last = s.conquered.at(-1)!
    expect(toNumber(after.shares[2]!.perSecond) / (SHARES_BASE * (1 + last.dominanceBonus))).toBeCloseTo(1, 12)
    expect(after.dividends.map((l) => l.location)).toEqual([0, 1])
  })
})
