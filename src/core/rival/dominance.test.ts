import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fromNumber, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import type { GameConfig } from '../config/index.ts'
import { createCore } from '../index.ts'
import type { GameState } from '../index.ts'
import { nextPlace } from '../prestige/region.ts'
import { StateError } from '../state/error.ts'
import { deepFreeze } from '../state/freeze.ts'
import { serializeState } from '../state/state.ts'
import { restoreRng } from '../rng/index.ts'
import { createDominance } from './dominance.ts'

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
      DOMINANCE_TIME_CAP: 600,
      DOMINANCE_SHARE_WEIGHT: 0.25,
      DOMINANCE_TIME_WEIGHT: 0.75,
      DIVIDEND_MIN: 0.02,
      DIVIDEND_MAX: 0.06,
      SHARES_DOMINANCE_MAX: 0.5,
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
  }
}

const config = build()
const { WIN_THRESHOLD, DOMINANCE_TIME_CAP, DOMINANCE_SHARE_WEIGHT, DOMINANCE_TIME_WEIGHT } = config.balance
const { DIVIDEND_MIN, DIVIDEND_MAX, SHARES_DOMINANCE_MAX } = config.balance
const { score } = createDominance(config)

it('routes both regional departures to the first location of the next region', () => {
  const first = config.regions[0]!
  const second = { ...first, id: 'high-street', locations: first.locations.slice(0, 1) }
  const third = { ...first, id: 'seaside-promenade' }
  const progression = { ...config, dimensionUnlockRegion: 3, regions: [first, second, third] }

  expect(nextPlace(progression, { region: 0, location: 1 })).toEqual({ region: 1, location: 0 })
  expect(nextPlace(progression, { region: 1, location: 0 })).toEqual({ region: 2, location: 0 })
})

describe('dominance score (AC 1 to 3)', () => {
  it.each([
    ['win then leave at once', WIN_THRESHOLD, 0, 0, 0],
    ['a peak of 1.0, no hold', 1, 0, 1, 0],
    ['a hold of the cap, no extra share', WIN_THRESHOLD, DOMINANCE_TIME_CAP, 0, 1],
    ['a hold beyond the cap', WIN_THRESHOLD, DOMINANCE_TIME_CAP * 5, 0, 1],
    ['a peak of 1.0 and a hold of the cap', 1, DOMINANCE_TIME_CAP, 1, 1],
    ['half the share range, half the cap', (WIN_THRESHOLD + 1) / 2, DOMINANCE_TIME_CAP / 2, 0.5, 0.5],
  ])('%s', (_name, peak, held, shareScore, timeScore) => {
    const r = score(peak, held)
    expect(r.shareScore).toBeCloseTo(shareScore, 12)
    expect(r.timeScore).toBeCloseTo(timeScore, 12)
    const dominance = DOMINANCE_SHARE_WEIGHT * shareScore + DOMINANCE_TIME_WEIGHT * timeScore
    expect(r.dominance).toBeCloseTo(dominance, 12)
    expect(r.startDividendPct).toBeCloseTo(DIVIDEND_MIN + dominance * (DIVIDEND_MAX - DIVIDEND_MIN), 12)
    expect(r.dominanceBonus).toBeCloseTo(dominance * SHARES_DOMINANCE_MAX, 12)
  })

  it('gives the minimum dividend and no bonus at zero dominance, the maximum at full dominance', () => {
    expect(score(WIN_THRESHOLD, 0)).toMatchObject({ dominance: 0, startDividendPct: DIVIDEND_MIN, dominanceBonus: 0 })
    expect(score(1, DOMINANCE_TIME_CAP)).toMatchObject({
      dominance: 1,
      startDividendPct: DIVIDEND_MAX,
      dominanceBonus: SHARES_DOMINANCE_MAX,
    })
  })

  it('clamps a peak below the threshold and a negative, NaN or infinite input without leaking NaN', () => {
    expect(score(0.2, 0).shareScore).toBe(0)
    expect(score(WIN_THRESHOLD, -5).timeScore).toBe(0)
    expect(score(Number.NaN, Number.NaN)).toMatchObject({ shareScore: 0, timeScore: 0, dominance: 0 })
    expect(score(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY)).toMatchObject({ shareScore: 1, timeScore: 1 })
    expect(score(2, 0).shareScore).toBe(1)
  })

  it('keeps dominance and what it sets in range when the weights sum to 1 only within validation tolerance', () => {
    const loose = createDominance({
      ...config,
      balance: { ...config.balance, DOMINANCE_SHARE_WEIGHT: 0.5 + 5e-10, DOMINANCE_TIME_WEIGHT: 0.5 },
    })
    const r = loose.score(1, DOMINANCE_TIME_CAP)
    expect(r.dominance).toBe(1)
    expect(r.startDividendPct).toBeLessThanOrEqual(DIVIDEND_MAX)
    expect(r.dominanceBonus).toBeLessThanOrEqual(SHARES_DOMINANCE_MAX)
  })

  it('stays in [0, 1] and is monotone in peakShare and in the time held (property)', async () => {
    const peak = fc.double({ min: 0, max: 1.2, noNaN: true })
    const held = fc.double({ min: -10, max: DOMINANCE_TIME_CAP * 3, noNaN: true })
    await fc.assert(
      fc.property(peak, peak, held, held, (p1, p2, h1, h2) => {
        const a = score(Math.min(p1, p2), Math.min(h1, h2))
        const b = score(Math.max(p1, p2), Math.max(h1, h2))
        for (const r of [a, b]) {
          for (const v of [r.shareScore, r.timeScore, r.dominance]) {
            expect(v).toBeGreaterThanOrEqual(0)
            expect(v).toBeLessThanOrEqual(1)
          }
          expect(r.startDividendPct).toBeGreaterThanOrEqual(DIVIDEND_MIN)
          expect(r.startDividendPct).toBeLessThanOrEqual(DIVIDEND_MAX)
          expect(r.dominanceBonus).toBeGreaterThanOrEqual(0)
          expect(r.dominanceBonus).toBeLessThanOrEqual(SHARES_DOMINANCE_MAX)
        }
        expect(b.shareScore).toBeGreaterThanOrEqual(a.shareScore)
        expect(b.timeScore).toBeGreaterThanOrEqual(a.timeScore)
        expect(b.dominance).toBeGreaterThanOrEqual(a.dominance)
        expect(b.startDividendPct).toBeGreaterThanOrEqual(a.startDividendPct)
        expect(b.dominanceBonus).toBeGreaterThanOrEqual(a.dominanceBonus)
      }),
      { numRuns: 200 },
    )
  })

  it('is monotone in each input on its own (property)', async () => {
    const peak = fc.double({ min: 0, max: 1, noNaN: true })
    const held = fc.double({ min: 0, max: DOMINANCE_TIME_CAP * 2, noNaN: true })
    await fc.assert(
      fc.property(peak, peak, held, (p1, p2, h) => {
        expect(score(Math.max(p1, p2), h).dominance).toBeGreaterThanOrEqual(score(Math.min(p1, p2), h).dominance)
      }),
    )
    await fc.assert(
      fc.property(held, held, peak, (h1, h2, p) => {
        expect(score(p, Math.max(h1, h2)).dominance).toBeGreaterThanOrEqual(score(p, Math.min(h1, h2)).dominance)
      }),
    )
  })
})

describe('the conquered-location record at Move on (AC 3)', () => {
  const core = createCore(config)
  const rng = () => restoreRng(core.initialState(1).rng)
  const won = (): GameState => {
    let s = core.initialState(1)
    for (let i = 0; i < 10; i++) s = core.apply(s, { type: 'buy', item: 'bun-tray' })
    expect(s.win).not.toBeNull()
    return s
  }

  it('starts with no conquered location', () => {
    expect(core.initialState(1).conquered).toEqual([])
  })

  it('appends one record on Move on, from peakShare and the simulation seconds held since the win', () => {
    const s = core.step(won(), 120, rng())
    const held = s.time - s.win!.heldSince
    expect(held).toBe(120)
    const next = core.apply(s, { type: 'moveOn' })
    const expected = score(s.win!.peakShare, held)
    expect(next.conquered).toEqual([
      {
        region: 0,
        location: 0,
        peakShare: s.win!.peakShare,
        secondsHeld: 120,
        dominance: expected.dominance,
        startDividendPct: expected.startDividendPct,
        dominanceBonus: expected.dominanceBonus,
      },
    ])
  })

  it.each([0, 1])('re-scores the final record in place and resets on departure from region index %i', (region) => {
    const first = config.regions[0]!
    const regions = [first, { ...first, id: 'high-street' }, { ...first, id: 'seaside-promenade' }]
    const tiers = createCore({ ...config, regions, dimensionUnlockRegion: 3 })
    const location = 1
    const win = { heldSince: 10, peakShare: WIN_THRESHOLD }
    const atWin = {
      ...tiers.initialState(1),
      time: 10,
      region,
      location,
      win,
      cash: fromNumber(12345),
      owned: { 'bun-tray': 100 },
      grillMaster: 2,
      clicks: 5,
      locationClicks: 3,
    }
    const previous = tiers.dominance.conquer({ ...atWin, location: 0 })
    const final = tiers.dominance.conquer(atWin)
    const held = deepFreeze({
      ...atWin,
      time: 130,
      win: { ...win, peakShare: 0.99 },
      conquered: [previous, final],
    })
    const { state, result } = tiers.applyResult(held, { type: 'moveOn' })

    expect(result).toBe('ok')
    expect(state).toMatchObject({
      region: region + 1,
      location: 0,
      arrivedAt: 130,
      win: null,
      owned: {},
      grillMaster: 0,
      clicks: 5,
      locationClicks: 0,
      clickTokens: 0,
      clickTokenAt: 130,
    })
    expect(state.owned).toEqual({})
    expect(toNumber(state.cash)).toBe(config.balance.START_CASH)
    const { dominance, startDividendPct, dominanceBonus } = score(0.99, 120)
    expect(state.conquered).toEqual([
      previous,
      {
        region,
        location,
        peakShare: 0.99,
        secondsHeld: 120,
        dominance,
        startDividendPct,
        dominanceBonus,
      },
    ])
    expect(state.outbox.filter((e) => e.type === 'beforeMoveOn')).toEqual([{ type: 'beforeMoveOn', at: 130 }])
  })

  it('gives less dominance for an immediate departure than for a hold of the cap', () => {
    const now = won()
    const quick = core.apply(now, { type: 'moveOn' }).conquered[0]!
    const slow = core.apply(core.step(now, DOMINANCE_TIME_CAP, rng()), { type: 'moveOn' }).conquered[0]!
    expect(quick.secondsHeld).toBe(0)
    expect(slow.dominance).toBeGreaterThan(quick.dominance)
    expect(slow.startDividendPct).toBeGreaterThan(quick.startDividendPct)
    expect(slow.dominanceBonus).toBeGreaterThan(quick.dominanceBonus)
  })

  it('records nothing when Move on is rejected, and keeps earlier records through later moves', () => {
    const s = core.initialState(1)
    expect(core.apply(s, { type: 'moveOn' })).toBe(s)
    const second = core.apply(core.apply(won(), { type: 'moveOn' }), { type: 'buy', item: 'grill-master' })
    expect(second.conquered).toHaveLength(1)
    expect(second.conquered[0]).toMatchObject({ region: 0, location: 0 })
  })

  it('saves the records as plain JSON-clean data, and the state stays frozen', () => {
    const next = core.apply(won(), { type: 'moveOn' })
    const wire = JSON.parse(JSON.stringify(serializeState(next))) as { conquered: unknown }
    expect(wire.conquered).toEqual(next.conquered)
    expect(Object.isFrozen(next.conquered)).toBe(true)
    expect(Object.isFrozen(next.conquered[0])).toBe(true)
  })

  it('builds the same record through core.dominance.conquer for a state that has not moved on', () => {
    const s = core.step(won(), 30, rng())
    const record = core.dominance.conquer(s)
    expect(record).toEqual(core.apply(s, { type: 'moveOn' }).conquered[0])
  })

  it('does not build a record for a location that is not won', () => {
    expect(() => core.dominance.conquer(deepFreeze({ ...core.initialState(1) }))).toThrow(StateError)
  })

  it('reads a clock behind the win, or NaN, as no time held', () => {
    const s = won()
    for (const time of [s.win!.heldSince - 5, Number.NaN])
      expect(core.dominance.conquer(deepFreeze({ ...s, time })).secondsHeld).toBe(0)
  })

  it('records nothing when Move on is refused at the last location of the region (noNext)', () => {
    const b = core.apply(won(), { type: 'moveOn' })
    const last = deepFreeze({ ...b, win: { heldSince: b.time, peakShare: 0.99 } })
    const r = core.applyResult(last, { type: 'moveOn' })
    expect(r.result).toBe('noNext')
    expect(r.state).toBe(last)
    expect(r.state.conquered).toHaveLength(1)
  })
})
