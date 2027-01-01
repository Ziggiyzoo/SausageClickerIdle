import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fromNumber, gte, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import type { GameConfig } from '../config/index.ts'
import { createCore } from '../index.ts'
import type { Conquered, GameState } from '../index.ts'
import { StateError } from './error.ts'
import { deepFreeze } from './freeze.ts'
import { serializeState } from './state.ts'

// Three locations as in dividend.test.ts; the player is in the last one, with the first two conquered.
const build = (patch: Partial<GameConfig['balance']> = {}, outputScale = 1): GameConfig => {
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
      ...patch,
    },
    items: base.items.map((i) => ({ ...i, baseOutput: i.baseOutput * outputScale })),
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

const playing = (core: ReturnType<typeof createCore>, patch: Partial<GameState> = {}, trays = 20): GameState => {
  const s = core.initialState(1)
  return deepFreeze({
    ...s,
    location: 2,
    owned: { 'bun-tray': trays },
    conquered: [record(0, 0.02), record(1, 0.05)],
    cash: fromNumber(1e15),
    revision: s.revision + 1,
    ...patch,
  })
}

const core = createCore(build())
const buy = (s: GameState, location = 0, region = 0) => core.applyResult(s, { type: 'buyDividend', region, location })
const line = (s: GameState, location: number, c = core) =>
  c.derive(s, ctx).dividends.find((l) => l.location === location)!

describe('dividend upgrade cost (Story 5.2, AC 1)', () => {
  const { DIVIDEND_UPGRADE_SECONDS, DIVIDEND_UPGRADE_GROWTH } = core.config.balance

  it('is DIVIDEND_UPGRADE_SECONDS x total income x DIVIDEND_UPGRADE_GROWTH^k, k being upgrades bought there', () => {
    for (const k of [0, 1, 2, 5]) {
      const s = playing(core, { dividendLevels: { '0.0': k } })
      const total = toNumber(core.derive(s, ctx).incomeBeforeEvents)
      const cost = toNumber(line(s, 0).upgradeCost)
      expect(cost / (DIVIDEND_UPGRADE_SECONDS * total * DIVIDEND_UPGRADE_GROWTH ** k)).toBeCloseTo(1, 9)
    }
  })

  it('counts each location separately and reads the total, not the location income alone', () => {
    const s = playing(core, { dividendLevels: { '0.0': 3 } })
    const d = core.derive(s, ctx)
    expect(toNumber(d.locationIncomeBeforeEvents)).toBeLessThan(toNumber(d.incomeBeforeEvents))
    expect(toNumber(line(s, 1).upgradeCost) / toNumber(d.incomeBeforeEvents)).toBeCloseTo(DIVIDEND_UPGRADE_SECONDS, 9)
    expect(line(s, 0).level).toBe(3)
    expect(line(s, 1).level).toBe(0)
  })

  it('is not repriced by a rival event on your income', () => {
    const s = playing(core)
    const event = {
      id: 'e',
      target: 'yours' as const,
      multiplier: 0.5,
      counterFactor: 0.1,
      counter: fromNumber(0),
      startedAt: 0,
      endsAt: 9,
    }
    const hit = deepFreeze({ ...s, activeEvent: event })
    expect(toNumber(line(hit, 0).upgradeCost)).toBe(toNumber(line(s, 0).upgradeCost))
  })

  // Issue #133: the price reads the best income too, so the best is drawn on either side of the current income and
  // doubles with it.
  it('doubles when income doubles, the best income with it (property test)', async () => {
    const doubled = createCore(build({}, 2))
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 8 }),
        fc.integer({ min: 1, max: 60 }),
        fc.double({ min: 0.001, max: 0.06, noNaN: true }),
        fc.double({ min: 0, max: 4, noNaN: true }),
        (k, trays, pct, bestRatio) => {
          const patch = { dividendLevels: { '0.0': k }, conquered: [record(0, pct), record(1, 0.03)] }
          const withBest = (c: typeof core, s: GameState): GameState =>
            deepFreeze({ ...s, highestIncome: fromNumber(bestRatio * toNumber(c.derive(s, ctx).incomeBeforeEvents)) })
          const one = withBest(core, playing(core, patch, trays))
          const two = withBest(doubled, playing(doubled, patch, trays))
          const ratioIncome =
            toNumber(doubled.derive(two, ctx).incomeBeforeEvents) / toNumber(core.derive(one, ctx).incomeBeforeEvents)
          expect(ratioIncome).toBeCloseTo(2, 9)
          const ratioCost = toNumber(line(two, 0, doubled).upgradeCost) / toNumber(line(one, 0).upgradeCost)
          expect(ratioCost).toBeCloseTo(2, 9)
        },
      ),
      { numRuns: 60 },
    )
  })
})

describe('buying a dividend upgrade (Story 5.2, AC 2)', () => {
  const { DIVIDEND_STEP } = core.config.balance

  it('takes the cost, raises that percentage by DIVIDEND_STEP, bumps the revision and raises dividend income', () => {
    const s = playing(core)
    const cost = line(s, 0).upgradeCost
    const before = core.derive(s, ctx)
    const r = buy(s)
    expect(r.result).toBe('ok')
    const after = core.derive(r.state, ctx)
    expect(toNumber(r.state.cash)).toBeCloseTo(toNumber(s.cash) - toNumber(cost), -3)
    expect(r.state.revision).toBeGreaterThan(s.revision)
    expect(line(r.state, 0).pct).toBeCloseTo(0.02 + DIVIDEND_STEP, 12)
    expect(line(r.state, 0).level).toBe(1)
    expect(line(r.state, 1).pct).toBe(0.05)
    expect(toNumber(after.dividendIncome)).toBeGreaterThan(toNumber(before.dividendIncome))
    expect(toNumber(line(r.state, 0).upgradeCost)).toBeGreaterThan(toNumber(cost))
    expect(r.state.outbox.at(-1)).toMatchObject({ type: 'buy' })
  })

  it('serves a fresh result at once: the memo key holds the levels', () => {
    const s = playing(core)
    const first = core.derive(s, ctx)
    // The same revision with another level must not serve the old result.
    const forked = deepFreeze({ ...s, dividendLevels: { '0.0': 4 } })
    expect(core.derive(forked, ctx)).not.toBe(first)
    expect(line(forked, 0).level).toBe(4)
  })

  it('rejects a purchase at DIVIDEND_CAP with the state unchanged, and never rises above it', () => {
    const capped = createCore(build({ DIVIDEND_CAP: 0.045, DIVIDEND_MAX: 0.045 }))
    let s = playing(capped)
    const results: string[] = []
    for (let i = 0; i < 6; i++) {
      const r = capped.applyResult(s, { type: 'buyDividend', region: 0, location: 0 })
      results.push(r.result)
      s = r.state
      expect(line(s, 0, capped).pct).toBeLessThanOrEqual(0.045)
    }
    expect(results).toEqual(['ok', 'ok', 'ok', 'maxed', 'maxed', 'maxed'])
    expect(line(s, 0, capped).pct).toBe(0.045)
    expect(line(s, 0, capped).maxed).toBe(true)
    const again = capped.applyResult(s, { type: 'buyDividend', region: 0, location: 0 })
    expect(again.state).toBe(s)
  })

  it('never exceeds the cap whatever the sequence of purchases (property test)', async () => {
    await fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 1 }), { maxLength: 40 }), (places) => {
        let s = playing(core)
        for (const p of places) s = buy(s, p).state
        for (const l of core.derive(s, ctx).dividends)
          expect(l.pct).toBeLessThanOrEqual(core.config.balance.DIVIDEND_CAP)
      }),
      { numRuns: 30 },
    )
  })

  it('keeps the levels across Move on', () => {
    const s = playing(core, { location: 1, conquered: [record(0, 0.02)] })
    const bought = buy(s).state
    expect(bought.dividendLevels).toEqual({ '0.0': 1 })
    const won = deepFreeze({ ...bought, win: { heldSince: 0, peakShare: 0.96 } })
    const moved = core.apply(won, { type: 'moveOn' })
    expect(moved.dividendLevels).toEqual({ '0.0': 1 })
    expect(line(moved, 0).level).toBe(1)
  })

  it('is saved with the run', () => {
    expect(serializeState(buy(playing(core)).state).dividendLevels).toEqual({ '0.0': 1 })
  })
})

describe('review patches (Story 5.2)', () => {
  it('refuses a level that is not a whole number from 0 up, as it does a bad percentage (ASVS 2.2.1)', () => {
    for (const bad of [Number.NaN, -1, 1.5, Number.POSITIVE_INFINITY]) {
      const s = playing(core, { dividendLevels: { '0.0': bad } })
      expect(() => core.derive(s, ctx), String(bad)).toThrow(StateError)
    }
  })

  // A huge whole level passed, overflowed the price and gave a silent `insufficient`.
  it('refuses a level above the last one a purchase can reach, and accepts that level', () => {
    const { DIVIDEND_CAP, DIVIDEND_STEP } = core.config.balance
    const top = Math.ceil(DIVIDEND_CAP / DIVIDEND_STEP)
    expect(() => core.derive(playing(core, { dividendLevels: { '0.0': top } }), ctx)).not.toThrow()
    for (const bad of [top + 1, 1e300]) {
      const s = playing(core, { dividendLevels: { '0.0': bad } })
      expect(() => core.derive(s, ctx), String(bad)).toThrow(StateError)
    }
  })

  // The shipped ratio 0.15 / 0.02 is 7.5: the purchase that reaches the cap is level 8, so a floor would refuse it.
  it('accepts the level that reaches the cap when the cap is not a whole number of steps', () => {
    const odd = createCore(build({ DIVIDEND_STEP: 0.02, DIVIDEND_CAP: 0.15 }))
    expect(() => odd.derive(playing(odd, { dividendLevels: { '0.0': 8 } }), ctx)).not.toThrow()
    expect(() => odd.derive(playing(odd, { dividendLevels: { '0.0': 9 } }), ctx)).toThrow(StateError)
  })

  // Trap: 0.07 / 0.01 is 7.000000000000001 in floating point, so a bare ceil would allow a level that is not reachable.
  it('does not let a float overshoot in cap / step add a level', () => {
    const c = createCore(build({ DIVIDEND_STEP: 0.01, DIVIDEND_CAP: 0.07 }))
    expect(() => c.derive(playing(c, { dividendLevels: { '0.0': 7 } }), ctx)).not.toThrow()
    expect(() => c.derive(playing(c, { dividendLevels: { '0.0': 8 } }), ctx)).toThrow(StateError)
  })

  it('keeps the level bound a safe integer when the step is tiny', () => {
    const c = createCore(build({ DIVIDEND_STEP: 1e-300, DIVIDEND_CAP: 0.15 }))
    expect(() => c.derive(playing(c, { dividendLevels: { '0.0': 2 ** 53 } }), ctx)).toThrow(StateError)
    expect(() => c.derive(playing(c, { dividendLevels: { '0.0': Number.MAX_SAFE_INTEGER } }), ctx)).not.toThrow()
  })

  it('allows only level 0 when a zero step could never raise a percentage', () => {
    const flat = createCore(build({ DIVIDEND_STEP: 0 }))
    expect(() => flat.derive(playing(flat, { dividendLevels: { '0.0': 0 } }), ctx)).not.toThrow()
    expect(() => flat.derive(playing(flat, { dividendLevels: { '0.0': 1 } }), ctx)).toThrow(StateError)
  })

  it('rejects a purchase while income is zero, because every upgrade would cost nothing', () => {
    const s = playing(core, { owned: {} })
    expect(toNumber(core.derive(s, ctx).incomeBeforeEvents)).toBe(0)
    expect(toNumber(line(s, 0).upgradeCost)).toBe(0)
    const r = buy(s)
    expect(r.result).toBe('insufficient')
    expect(r.state).toBe(s)
  })

  it('refuses a corrupt level on the played place, or on a key with no record', () => {
    const played = playing(core, {
      conquered: [record(0, 0.02), record(1, 0.05), record(2, 0.04)],
      dividendLevels: { '0.2': -1 },
    })
    expect(() => core.derive(played, ctx)).toThrow(StateError)
    const orphan = playing(core, { dividendLevels: { '9.9': 1.5 } })
    expect(() => core.derive(orphan, ctx)).toThrow(StateError)
  })

  it('treats a zero step as maxed, so Cash is never spent on an upgrade that adds nothing', () => {
    const flat = createCore(build({ DIVIDEND_STEP: 0 }))
    const s = playing(flat)
    expect(line(s, 0, flat).maxed).toBe(true)
    const r = flat.applyResult(s, { type: 'buyDividend', region: 0, location: 0 })
    expect(r.result).toBe('maxed')
    expect(r.state).toBe(s)
  })

  it('never cuts a stored start above the cap, and refuses to upgrade it', () => {
    const s = playing(core, { conquered: [record(0, 0.2), record(1, 0.05)] })
    expect(line(s, 0).pct).toBe(0.2)
    expect(line(s, 0).maxed).toBe(true)
    const r = buy(s)
    expect(r.result).toBe('maxed')
    expect(r.state).toBe(s)
  })

  it('accepts a purchase when Cash equals the price exactly', () => {
    const s = playing(core)
    const exact = deepFreeze({ ...s, cash: line(s, 0).upgradeCost })
    const r = buy(exact)
    expect(r.result).toBe('ok')
    expect(toNumber(r.state.cash)).toBe(0)
  })

  it('prices every place on the total, so buying at one place reprices the others (owner to confirm)', () => {
    const s = playing(core)
    const before = toNumber(line(s, 1).upgradeCost)
    const after = toNumber(line(buy(s, 0).state, 1).upgradeCost)
    expect(after).toBeGreaterThan(before)
  })
})

describe('buyDividend validation (ASVS 2.2.1)', () => {
  it('rejects insufficient Cash with the state unchanged', () => {
    const s = playing(core, { cash: fromNumber(1) })
    expect(gte(s.cash, line(s, 0).upgradeCost)).toBe(false)
    const r = buy(s)
    expect(r.result).toBe('insufficient')
    expect(r.state).toBe(s)
  })

  it('rejects a location that is not conquered, and the current location, which pays nothing', () => {
    const s = playing(core, { location: 1, conquered: [record(0, 0.02), record(1, 0.05)] })
    for (const [region, location] of [
      [0, 2],
      [0, 1],
    ] as const) {
      const r = buy(s, location, region)
      expect(r.result, `${region}.${location}`).toBe('notConquered')
      expect(r.state).toBe(s)
    }
  })

  it('rejects an unknown or malformed place with the state unchanged', () => {
    const s = playing(core)
    const bad: [unknown, unknown][] = [
      [9, 0],
      [0, 9],
      [-1, 0],
      [0, -1],
      [0.5, 0],
      [0, 1.5],
      [Number.NaN, 0],
      [0, Number.POSITIVE_INFINITY],
      ['0', 0],
      [0, '0'],
      [undefined, 0],
      [0, null],
      [{}, 0],
      [0, ['0']],
    ]
    for (const [region, location] of bad) {
      const r = core.applyResult(s, { type: 'buyDividend', region, location } as never)
      expect(r.result, JSON.stringify([region, location])).toBe('unknown')
      expect(r.state).toBe(s)
    }
  })
})

describe('a dividend upgrade can win the location (Story 5.2, risky area: win check)', () => {
  it('runs the win check after the purchase', () => {
    const s = playing(core, { owned: { 'bun-tray': 3 }, win: null })
    const upgraded = buy(s).state
    const between = core.rival.share(upgraded, ctx)
    expect(between).toBeGreaterThan(core.rival.share(s, ctx))
    // A threshold the upgrade just reaches and the state before did not.
    const sharp = createCore(build({ WIN_THRESHOLD: between }))
    const before = playing(sharp, { owned: { 'bun-tray': 3 }, win: null })
    expect(sharp.rival.share(before, ctx)).toBeLessThan(between)
    expect(before.win).toBeNull()
    const r = sharp.applyResult(before, { type: 'buyDividend', region: 0, location: 0 })
    expect(r.result).toBe('ok')
    expect(r.state.win).not.toBeNull()
  })
})

// Issue #133: Move on resets the location's items, so a price on the current income fell to almost nothing straight
// after a move (£25 for an upgrade that had cost millions). The price reads the best income so far.
describe('the price after Move on (issue #133)', () => {
  const { DIVIDEND_UPGRADE_SECONDS, DIVIDEND_UPGRADE_GROWTH } = core.config.balance
  // Location 1 of 3 with location 0 conquered. A purchase runs the achievement pass, which records the best income.
  const departing = (): GameState => {
    const s = playing(core, { location: 1, conquered: [record(0, 0.02)], dividendLevels: { '0.0': 2 } }, 400)
    const played = core.apply(s, { type: 'buy', item: 'bun-tray' })
    return deepFreeze({ ...played, win: { heldSince: 0, peakShare: 0.96 } })
  }
  // The move, then one Bun Tray at the new location: a small income, as in the issue.
  const arrived = (): { best: number; moved: GameState; started: GameState } => {
    const before = departing()
    const best = toNumber(before.highestIncome)
    const moved = core.apply(before, { type: 'moveOn' })
    const started = core.apply(deepFreeze({ ...moved, cash: fromNumber(1e15) }), { type: 'buy', item: 'bun-tray' })
    return { best, moved, started }
  }
  const priceAt = (income: number, level: number): number =>
    DIVIDEND_UPGRADE_SECONDS * income * DIVIDEND_UPGRADE_GROWTH ** level

  it('keeps an upgrade priced on the best income, not on the income that starts again at the new location', () => {
    const { best, moved, started } = arrived()
    expect(best).toBeGreaterThan(0)
    expect(moved.location).toBe(2)
    const now = toNumber(core.derive(started, ctx).incomeBeforeEvents)
    expect(now).toBeGreaterThan(0)
    expect(now).toBeLessThan(best / 100)
    expect(toNumber(line(started, 0).upgradeCost) / priceAt(best, 2)).toBeCloseTo(1, 9)
    expect(toNumber(line(started, 1).upgradeCost) / priceAt(best, 0)).toBeCloseTo(1, 9)
  })

  it('has a price at once after the move, while the new location earns nothing yet', () => {
    const { best, moved } = arrived()
    expect(toNumber(core.derive(moved, ctx).incomeBeforeEvents)).toBe(0)
    expect(toNumber(line(moved, 0).upgradeCost) / priceAt(best, 2)).toBeCloseTo(1, 9)
  })

  it('refuses the purchase for the Cash the current income would have priced it at', () => {
    const { best, started } = arrived()
    const now = toNumber(core.derive(started, ctx).incomeBeforeEvents)
    const short = deepFreeze({ ...started, cash: fromNumber(priceAt(now, 2) * 10) })
    const r = buy(short)
    expect(r.result).toBe('insufficient')
    expect(r.state).toBe(short)
    // The core's own price, not one recomputed in doubles, which can land an ulp short.
    const cost = line(started, 0).upgradeCost
    expect(toNumber(cost) / priceAt(best, 2)).toBeCloseTo(1, 9)
    const paid = buy(deepFreeze({ ...started, cash: cost }))
    expect(paid.result).toBe('ok')
    expect(toNumber(paid.state.cash)).toBe(0)
  })

  it('follows the current income again once it passes the best', () => {
    const s = playing(core, { highestIncome: fromNumber(1) })
    const now = toNumber(core.derive(s, ctx).incomeBeforeEvents)
    expect(now).toBeGreaterThan(1)
    expect(toNumber(line(s, 0).upgradeCost) / priceAt(now, 0)).toBeCloseTo(1, 9)
  })

  // Owner decision T14 (2026-12-23) kept Night Shift on the current income; D59 (issue #143, reopening T14) moved it, so
  // both prices read the best income.
  it('prices Night Shift on the best income after the move', () => {
    const { best, started } = arrived()
    const d = core.derive(started, ctx)
    const now = toNumber(d.incomeBeforeEvents)
    expect(now).toBeLessThan(best / 100)
    const { NIGHT_SHIFT_BASE_HOURS } = core.config.balance
    expect(toNumber(d.nightShift.cost) / (NIGHT_SHIFT_BASE_HOURS * 3600 * best)).toBeCloseTo(1, 9)
  })
})
