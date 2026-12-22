import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { encodeBig, fromNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import type { GameConfig } from '../config/index.ts'
import { EVENT_BOUNDARY_KINDS, SaveError, createCore } from '../index.ts'
import type { Action, Conquered, GameState } from '../index.ts'
import { restoreRng } from '../rng/index.ts'
import { deepFreeze } from '../state/freeze.ts'

// AC 4: any reachable state, serialised and deserialised, is deep-equal to the original minus the dropped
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
const band = fc.constantFrom('bad', 'ok', 'good', 'perfect')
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
  { weight: 1, arbitrary: band.map((b): Step => ({ kind: 'act', action: { type: 'claimBeforeYouGo', band: b } })) },
  { weight: 1, arbitrary: band.map((b): Step => ({ kind: 'act', action: { type: 'claimWelcomeBack', band: b } })) },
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

// What a load does not carry (architecture 9.1, 6.4).
const minusDropped = (s: GameState) => {
  const { revision, clickTokens, clickTokenAt, welcomeBack, activeEvent, attention, outbox, ...rest } = s
  void [revision, clickTokens, clickTokenAt, welcomeBack, activeEvent, attention, outbox]
  // Big fields compare by their canonical text: arithmetic can leave a mantissa outside [1, 10), equal in value to the
  // normalized one a load produces.
  return {
    ...rest,
    cash: encodeBig(s.cash),
    shares: encodeBig(s.shares),
    sharesEarned: encodeBig(s.sharesEarned),
    boundaries: s.boundaries.filter((b) => !EVENT_BOUNDARY_KINDS.includes(b.kind)),
  }
}

describe('save round trip over random play (property, AC 4)', () => {
  it('deserialise(serialise(state)) equals the state minus the dropped fields', () => {
    let withEvent = 0
    let withConquered = 0
    let withBoost = 0
    fc.assert(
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
          for (const s of steps) {
            state =
              s.kind === 'time'
                ? core.step(state, s.dt, rng)
                : s.kind === 'away'
                  ? core.settleOffline(state, s.seconds).state
                  : core.apply(state, s.action)
            const text = core.save.encode(state, META)
            const loaded = core.save.decode(text).state
            // A load has no running event, and so does a settle's result: the share can be higher than the peak recorded
            // while one ran (a settle drops it without a win check). The load runs the check, so the reference does too.
            const expected = core.checkWin(deepFreeze({ ...state, activeEvent: null }))
            expect(minusDropped(loaded)).toEqual(minusDropped(expected))
            // A second round trip is stable.
            expect(minusDropped(core.save.decode(core.save.encode(loaded, META)).state)).toEqual(minusDropped(loaded))
            if (state.activeEvent !== null) withEvent++
            if (state.conquered.length > 1) withConquered++
            if (state.beforeYouGo !== null) withBoost++
          }
        },
      ),
      { numRuns: 200 },
    )
    // Guards against a property that passes because the interesting cases never occur.
    expect(withEvent).toBeGreaterThan(0)
    expect(withConquered).toBeGreaterThan(0)
    expect(withBoost).toBeGreaterThan(0)
  })

  it('every truncation of a saved text fails to load (property)', () => {
    const core = createCore(build(1, 0.001, 1e6))
    const state = core.apply(core.apply(core.initialState(3), { type: 'buy', item: 'bun-tray' }), { type: 'click' })
    const text = core.save.encode(state, META)
    fc.assert(
      fc.property(fc.integer({ min: 0, max: text.length - 1 }), (cut) => {
        expect(() => core.save.decode(text.slice(0, cut))).toThrow(SaveError)
      }),
      { numRuns: 200 },
    )
  })

  it('a changed character in the payload is caught by the checksum or the schema (property)', () => {
    const core = createCore(build(1, 0.001, 1e6))
    const state = core.apply(core.apply(core.initialState(3), { type: 'buy', item: 'bun-tray' }), { type: 'click' })
    const text = core.save.encode(state, META)
    const start = text.indexOf('"payload"')
    fc.assert(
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
