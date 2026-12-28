import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ONE, add, eq, fromNumber, mul } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import type { GameConfig } from '../config/index.ts'
import { SaveError, UNSAVED_BOUNDARY_KINDS, createCore } from '../index.ts'
import type { Action, Conquered, GameState } from '../index.ts'
import { restoreRng } from '../rng/index.ts'
import { deepFreeze } from '../state/freeze.ts'

// AC 4: any reachable state, serialized and deserialized, is deep-equal to the original minus the dropped
// fields. Reachable means played: every action, time, and an absence with its claims, from a random start.

const META = { gameVersion: '0.1.0', savedAt: 1_765_470_000_000, highWater: 1_765_470_000_000 }

const build = (rivalBase: number, rivalGrowth: number, cash: number): GameConfig => {
  const base = tinyConfig()
  return {
    ...base,
    balance: {
      ...base.balance,
      START_CASH: cash,
      RIVAL_REGION_BASE: rivalBase,
      RIVAL_LOCATION_STEP: 2,
      RIVAL_LIMIT_RATIO: 100,
      RIVAL_GROWTH: rivalGrowth,
      WIN_THRESHOLD: 0.9,
      EVENT_INTERVAL: 20,
    },
    regions: [
      {
        ...base.regions[0]!,
        locations: ['a', 'b', 'c'].map((id) => ({
          id,
          name: id,
          rivalName: `Batterside ${id}`,
          rivalGrowthScale: 1,
        })),
      },
    ],
  }
}

type Step =
  | { readonly kind: 'act'; readonly action: Action }
  | { readonly kind: 'time'; readonly dt: number }
  | { readonly kind: 'away'; readonly seconds: number }

const item = fc.constantFrom('bun-tray', 'condiment-station', 'second-griddle', 'tea-urn', 'grill-master')
const franchise = fc.constantFrom('franchise-handbook', 'float-in-the-till', 'sharper-tongs', 'open-late')
const route = fc.constantFrom('welcomeBack', 'beforeYouGo')
// One score in each band of the tiny config (0, 25, 50, 75), so every stored boost band is reached.
const score = fc.constantFrom(0, 30, 60, 80)
const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 4, arbitrary: item.map((i): Step => ({ kind: 'act', action: { type: 'buy', item: i } })) },
  { weight: 2, arbitrary: franchise.map((id): Step => ({ kind: 'act', action: { type: 'buyFranchise', id } })) },
  {
    weight: 2,
    arbitrary: fc
      .record({ region: fc.constant(0), location: fc.integer({ min: 0, max: 2 }) })
      .map((p): Step => ({ kind: 'act', action: { type: 'buyDividend', ...p } })),
  },
  {
    weight: 2,
    arbitrary: fc
      .record({ count: fc.integer({ min: 0, max: 30 }), window: fc.double({ min: 0, max: 5, noNaN: true }) })
      .map((c): Step => ({ kind: 'act', action: { type: 'clickBatch', ...c } })),
  },
  { weight: 1, arbitrary: fc.constant<Step>({ kind: 'act', action: { type: 'moveOn' } }) },
  { weight: 1, arbitrary: fc.constant<Step>({ kind: 'act', action: { type: 'buyNightShift' } }) },
  {
    weight: 1,
    arbitrary: route.map((r): Step => ({
      kind: 'act',
      action: { type: 'startOfflineGame', route: r, gameId: 'sausage-catch' },
    })),
  },
  {
    weight: 2,
    arbitrary: score.map((n): Step => ({
      kind: 'act',
      action: { type: 'claimOfflineGame', gameId: 'sausage-catch', score: n },
    })),
  },
  { weight: 1, arbitrary: fc.constant<Step>({ kind: 'act', action: { type: 'endOfflineGame' } }) },
  {
    weight: 4,
    arbitrary: fc
      .oneof(fc.integer({ min: 0, max: 400 }), fc.double({ min: 0, max: 400, noNaN: true }))
      .map((dt): Step => ({ kind: 'time', dt })),
  },
  {
    weight: 2,
    arbitrary: fc
      .oneof(fc.integer({ min: 0, max: 200_000 }), fc.double({ min: 0, max: 200_000, noNaN: true }))
      .map((s): Step => ({ kind: 'away', seconds: s })),
  },
)

const record: Conquered = {
  region: 0,
  location: 0,
  peakShare: 0.96,
  secondsHeld: 0,
  dominance: 0,
  startDividendPct: 0.05,
  dominanceBonus: 0,
}

const BIG_FIELDS = ['cash', 'shares', 'sharesEarned'] as const

// What a load does not carry (architecture 9.1, 6.4). Big fields are compared apart, by value: arithmetic can leave a
// mantissa outside [1, 10), equal in value to the normalized one a load produces, and `encodeBig` must not be the
// judge of its own output.
const minusDropped = (s: GameState) => {
  const {
    revision,
    clickTokens,
    clickTokenAt,
    welcomeBack,
    activeEvent,
    customer,
    offlineSession,
    attention,
    outbox,
    ...rest
  } = s
  void [revision, clickTokens, clickTokenAt, welcomeBack, activeEvent, customer, offlineSession, attention, outbox]
  const { cash, shares, sharesEarned, ...others } = rest
  void [cash, shares, sharesEarned]
  return { ...others, boundaries: s.boundaries.filter((b) => !UNSAVED_BOUNDARY_KINDS.includes(b.kind)) }
}
// The oracle is the library's own normalizer, not the text codec: `mul(live, ONE)` runs `fromMantissaExponent` as the
// codec's `fromParts` does (`fromParts` is not on the public surface of core/big, which lint holds tests to). An oracle
// built on the codec's strings could not tell a codec that drifted from one that did not. Figures: the spec's notes.
const canonicalOf = (live: Big): Big => mul(live, ONE)
const mantissaOf = (x: Big): number => x.mantissa
const exponentOf = (x: Big): number => x.exponent
// Distance in mantissas, as a fraction of the canonical one. The live mantissa is rescaled by the one power of ten that
// normalizing moves it by (exact below 1e22), so the gap is read off doubles, not off Big subtraction, which returns 0
// for these two values.
const relativeGap = (live: Big, canonical: Big): number => {
  const shift = exponentOf(live) - exponentOf(canonical)
  if (Math.abs(shift) > 1) return Infinity
  const scaled = shift >= 0 ? mantissaOf(live) * 10 ** shift : mantissaOf(live) / 10 ** -shift
  return mantissaOf(canonical) === 0
    ? Math.abs(scaled)
    : Math.abs(scaled - mantissaOf(canonical)) / Math.abs(mantissaOf(canonical))
}
// One ulp of a double, relative, is at most 2^-52; the second one is the rounding of the rescale above.
const ONE_ULP_TWICE = 2 * 2 ** -52
// `eq(loaded, canonical)` carries the codec check, exactly. `relativeGap` only bounds the library's own normalization
// (it is 0 for a mantissa already in [1, 10)), so a codec fault cannot hide in it.
const expectSameBig = (loaded: GameState, live: GameState) => {
  for (const f of BIG_FIELDS) {
    const canonical = canonicalOf(live[f])
    expect(eq(loaded[f], canonical), `${f} loaded`).toBe(true)
    expect(relativeGap(live[f], canonical), `${f} live`).toBeLessThanOrEqual(ONE_ULP_TWICE)
  }
}

describe('save round trip over random play (property, AC 4)', () => {
  it('deserialize(serialize(state)) equals the state minus the dropped fields', async () => {
    let withEvent = 0
    let withConquered = 0
    let withBoost = 0
    let withFranchise = 0
    let withDividend = 0
    let withCountered = 0
    let withNightShift = 0
    let withWin = 0
    await fc.assert(
      fc.property(
        fc.double({ min: -2, max: 3, noNaN: true }).map((e) => 10 ** e),
        fc.double({ min: 0, max: 0.02, noNaN: true }),
        fc.double({ min: 10, max: 1e9, noNaN: true }),
        fc.double({ min: 0, max: 1e5, noNaN: true }),
        fc.integer({ min: 0, max: 60 }),
        fc.array(step, { minLength: 1, maxLength: 40 }),
        (rivalBase, rivalGrowth, cash, shares, trays, steps) => {
          const core = createCore(build(rivalBase, rivalGrowth, cash))
          const first = core.apply(core.initialState(7), { type: 'setAttention', on: true })
          let state = core.checkWin(
            deepFreeze({
              ...first,
              cash: fromNumber(cash),
              shares: fromNumber(shares),
              sharesEarned: fromNumber(shares),
              owned: { 'bun-tray': trays },
              location: 1,
              arrivedAt: 0,
              conquered: [record],
              revision: first.revision + 1,
            }),
          )
          const rng = restoreRng(state.rng)
          // A settle drops the running event without a win check and can leave the peak below the live share, so after
          // one the load's own check legitimately moves the win (the `settleOffline` stale-peak entry).
          let settled = false
          for (const s of steps) {
            if (s.kind === 'away') settled = true
            state =
              s.kind === 'time'
                ? core.step(state, s.dt, rng)
                : s.kind === 'away'
                  ? core.settleOffline(state, s.seconds).state
                  : core.apply(state, s.action, rng)
            const text = core.save.encode(state, META)
            const loaded = core.save.decode(text).state
            // Where an event ran or a settle happened the load's win check may legitimately differ, so the reference runs
            // the check too; everywhere else the win must come back exactly as saved.
            const rechecked = state.activeEvent !== null || settled
            const expected = rechecked ? core.checkWin(deepFreeze({ ...state, activeEvent: null })) : state
            expect(minusDropped(loaded)).toEqual(minusDropped(expected))
            expectSameBig(loaded, expected)
            if (!rechecked) expect(loaded.win).toEqual(state.win)
            const again = core.save.decode(core.save.encode(loaded, META)).state
            expect(minusDropped(again)).toEqual(minusDropped(loaded))
            expectSameBig(again, loaded)
            if (state.activeEvent !== null) withEvent++
            if (state.conquered.length > 1) withConquered++
            if (state.beforeYouGo !== null) withBoost++
            if (Object.keys(state.franchiseLevels).length > 0) withFranchise++
            if (Object.keys(state.dividendLevels).length > 0) withDividend++
            if (state.eventsCountered > 0) withCountered++
            if (state.dimensionScope.nightShift > 0) withNightShift++
            if (state.win !== null) withWin++
          }
        },
      ),
      { numRuns: 200 },
    )
    // Guards against a property that passes because the interesting cases never occur.
    expect(withEvent).toBeGreaterThan(0)
    expect(withConquered).toBeGreaterThan(0)
    expect(withBoost).toBeGreaterThan(0)
    expect(withFranchise).toBeGreaterThan(0)
    expect(withDividend).toBeGreaterThan(0)
    expect(withCountered).toBeGreaterThan(0)
    expect(withNightShift).toBeGreaterThan(0)
    expect(withWin).toBeGreaterThan(0)
  })

  // Owner decision Q13: the core does not canonicalize Big results, so a load can differ from the live value by an ulp.
  // This pins that difference where it was found, instead of hiding it in a tolerance. If the core canonicalizes, or a
  // library upgrade does, two lines flip, deliberately: the live-parts assertion (0.999999999999998, 5) and the
  // `eq(loaded.cash, live)` that is false below.
  it('keeps the known one-ulp case exact against the canonical form: add(99999.99999999975, 1e-13)', () => {
    const core = createCore(build(1, 0, 1e6))
    const live = add(fromNumber(99999.99999999975), fromNumber(1e-13))
    expect([mantissaOf(live), exponentOf(live)]).toEqual([0.999999999999998, 5])
    // The oracle's normalizer gives the same parts the codec writes, so the two cannot agree by both doing nothing.
    expect([mantissaOf(canonicalOf(live)), exponentOf(canonicalOf(live))]).toEqual([9.999999999999979, 4])
    const state = { ...core.initialState(7), cash: live }
    const loaded = core.save.decode(core.save.encode(state, META)).state
    expect([mantissaOf(loaded.cash), exponentOf(loaded.cash)]).toEqual([9.999999999999979, 4])
    expect(eq(loaded.cash, live)).toBe(false)
    expectSameBig(loaded, state)
  })

  it('a state at the end of the slice survives the round trip (played to the end, not left to chance)', () => {
    const core = createCore(build(0.05, 0.001, 1e9))
    let state = core.apply(core.initialState(7), { type: 'setAttention', on: true })
    for (let i = 0; i < 40 && !state.endOfSlice; i++) {
      state = core.apply(state, { type: 'buy', item: 'bun-tray' })
      if (state.win !== null && !state.endOfSlice) state = core.apply(state, { type: 'moveOn' })
    }
    expect(state.endOfSlice).toBe(true)
    const loaded = core.save.decode(core.save.encode(state, META)).state
    expect(loaded.endOfSlice).toBe(true)
    expect(minusDropped(loaded)).toEqual(minusDropped(state))
    expectSameBig(loaded, state)
  })

  it('every truncation of a saved text fails to load (property)', async () => {
    const core = createCore(build(1, 0.001, 1e6))
    const state = core.apply(core.apply(core.initialState(3), { type: 'buy', item: 'bun-tray' }), { type: 'click' })
    const text = core.save.encode(state, META)
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: text.length - 1 }), (cut) => {
        expect(() => core.save.decode(text.slice(0, cut))).toThrow(SaveError)
      }),
      { numRuns: 200 },
    )
  })

  it('a changed character in the payload is caught by the checksum or the schema (property)', async () => {
    const core = createCore(build(1, 0.001, 1e6))
    const state = core.apply(core.apply(core.initialState(3), { type: 'buy', item: 'bun-tray' }), { type: 'click' })
    const text = core.save.encode(state, META)
    const start = text.indexOf('"payload"')
    await fc.assert(
      fc.property(fc.integer({ min: start, max: text.length - 1 }), fc.constantFrom('0', '9', 'x', ' '), (at, ch) => {
        fc.pre(text[at] !== ch)
        const edited = text.slice(0, at) + ch + text.slice(at + 1)
        // CRC32 catches every single-character change, and a character that breaks the JSON fails earlier.
        expect(() => core.save.decode(edited)).toThrow(SaveError)
      }),
      { numRuns: 300 },
    )
  })
})
