import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ZERO, fromNumber, gte, isFinite, mul } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import type { GameConfig } from '../config/index.ts'
import { createCore } from '../index.ts'
import type { Action, Conquered, GameState } from '../index.ts'
import { deepFreeze } from '../state/freeze.ts'
import { restoreRng } from '../rng/index.ts'

// Epic 4 retro F12, owner decision OD4(a). Unit tests pin examples; this plays random sequences of every
// action that can change income (item and dividend and Franchise buys, clicks, Move on) and of time, with a
// random rival, Cash and Shares, and checks the win rules after each: a recorded win never precedes the
// share reaching WIN_THRESHOLD, it never un-sets while the player stays, and running the check again
// after an action changes nothing.

const ctx = { entitlements: new Set<string>() }
const THRESHOLD = 0.9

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
      WIN_THRESHOLD: THRESHOLD,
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

type Step = { readonly kind: 'act'; readonly action: Action } | { readonly kind: 'time'; readonly dt: number }

const item = fc.constantFrom('bun-tray', 'condiment-station', 'second-griddle', 'tea-urn', 'grill-master')
// Handbook is the one that raises income, so it is drawn most: a level can lift share across the threshold.
const franchise = fc.constantFrom(
  'franchise-handbook',
  'franchise-handbook',
  'float-in-the-till',
  'sharper-tongs',
  'open-late',
)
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
  { weight: 4, arbitrary: fc.double({ min: 0, max: 400, noNaN: true }).map((dt): Step => ({ kind: 'time', dt })) },
)

// Trap: Big addition is not exactly monotonic. Adding a tiny positive amount to a figure near 1e-120 rounds the
// mantissa down by one double-precision unit (found by this property: 2.0205319994982105e-120 became
// 2.02053199949821e-120 after a step of 1e-135 s), so "never decreases" is asserted up to that rounding.
const noLess = (after: Big, before: Big): boolean => gte(after, mul(before, fromNumber(1 - 1e-12)))

const record: Conquered = {
  region: 0,
  location: 0,
  peakShare: 0.96,
  secondsHeld: 0,
  dominance: 0,
  startDividendPct: 0.05,
  dominanceBonus: 0,
}

describe('winCheck over random play (property, OD4(a))', () => {
  it('never records a win before the threshold, never un-sets it, and is a no-op after every action', async () => {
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
          const share = (s: GameState) => core.rival.share(s, ctx)
          const first = core.apply(core.initialState(7), { type: 'setAttention', on: true })
          // Built by hand, so run the check once: a start that already qualifies would be an inconsistent state.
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
            const before = state
            state = s.kind === 'time' ? core.step(state, s.dt, rng) : core.apply(state, s.action)
            const moved = state.location !== before.location
            if (before.win !== null && !moved) {
              // Once recorded: still there, same instant, and the peak only rises.
              expect(state.win).not.toBeNull()
              expect(state.win!.heldSince).toBe(before.win.heldSince)
              expect(state.win!.peakShare).toBeGreaterThanOrEqual(before.win.peakShare)
            }
            if (before.endOfSlice) expect(state.endOfSlice).toBe(true)
            if (before.win === null && state.win !== null) {
              // The win was recorded in this call, at a share at or over the threshold.
              expect(moved).toBe(false)
              expect(state.win.peakShare).toBeGreaterThanOrEqual(THRESHOLD)
              expect(state.win.heldSince).toBeGreaterThanOrEqual(before.time)
              expect(state.win.heldSince).toBeLessThanOrEqual(state.time)
              if (s.kind === 'act') expect(share(state)).toBeGreaterThanOrEqual(THRESHOLD)
            }
            if (moved) expect(state.win).toBeNull()
            // Running the check again changes nothing.
            expect(core.checkWin(state)).toBe(state)
            for (const [name, value] of [
              ['cash', state.cash],
              ['shares', state.shares],
              ['sharesEarned', state.sharesEarned],
              ['cashEarned', state.cashEarned],
              ['highestIncome', state.highestIncome],
            ] as const) {
              expect(isFinite(value), `${name} is finite`).toBe(true)
              expect(gte(value, ZERO), `${name} is not negative`).toBe(true)
            }
            expect(noLess(state.sharesEarned, before.sharesEarned), 'sharesEarned never decreases').toBe(true)
            // Story 8.1, OD6: the new counters are monotone too, to the same one-ulp allowance, even across a Move on.
            expect(noLess(state.cashEarned, before.cashEarned), 'cashEarned never decreases').toBe(true)
            expect(noLess(state.highestIncome, before.highestIncome), 'highestIncome never decreases').toBe(true)
            expect(state.clicks).toBeGreaterThanOrEqual(before.clicks)
            // Exact, with no rounding allowance: purchases only subtract from `shares`.
            expect(gte(state.sharesEarned, state.shares), 'sharesEarned is at least shares').toBe(true)
          }
        },
      ),
      {
        numRuns: 300,
        // The case that found the Big rounding trap above, pinned so it runs every time.
        examples: [
          [
            1,
            0,
            10,
            2.0205319994982103e-120,
            0,
            [
              { kind: 'time', dt: 1e-135 },
              { kind: 'time', dt: 0 },
            ],
          ],
        ],
      },
    )
  })

  it('can reach a win and a Move on from the start it builds', () => {
    // Guards against a property that passes because nothing ever happens: a rival small enough, over
    // enough buys and time, must win, and a rich player must be able to move on.
    const core = createCore(build(0.05, 0.001, 1e6))
    let s = core.apply(core.initialState(7), { type: 'setAttention', on: true })
    for (let i = 0; i < 12; i++) s = core.apply(s, { type: 'buy', item: 'bun-tray' })
    expect(s.win).not.toBeNull()
    const moved = core.apply(s, { type: 'moveOn' })
    expect(moved.location).toBe(1)
    expect(moved.win).toBeNull()
  })
})
