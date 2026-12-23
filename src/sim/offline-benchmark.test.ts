import { describe, expect, it, vi } from 'vitest'
import * as bigOps from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import type { Conquered, GameState } from '../core/index.ts'
import { createSettle } from '../core/offline/settle.ts'
import { config } from '../data/index.ts'

// The budget is in architecture 8.1 (D14: an 8 hour catch-up under 1 s). It lives here, not beside the settle, because
// core may not read a clock. The 1 s and 8 hour checks have wide margins; the 2 ms check below is a deliberately tight
// best-of-nine bound, with its reason beside it.
const core = createCore(config)

const record = (location: number): Conquered => ({
  region: 0,
  location,
  peakShare: 0.97,
  secondsHeld: 60,
  dominance: 0.5,
  startDividendPct: 0.04,
  dominanceBonus: 0.25,
})

const mid = (): GameState => ({
  ...core.initialState(1),
  time: 3600,
  owned: Object.fromEntries(core.buyable(core.initialState(1)).map((id) => [id, 40])),
  conquered: [record(0), record(1)],
  location: 2,
})

describe('offline settle benchmark (Story 6.1)', () => {
  it('settles an 8 hour absence in under a second on the shipped config', () => {
    const s = mid()
    const start = performance.now()
    core.settleOffline(s, 8 * 3600)
    expect(performance.now() - start).toBeLessThan(1000)
  })

  // A month is 2.6 million seconds. The closed form takes about 0.25 ms; a loop over those seconds with at least the
  // weight of `acc += Math.sqrt(i)` adds about 5 ms, and any Big or `derive` call in it adds seconds. Cheaper arithmetic
  // (`acc += i`) is invisible to this bound, and so is a loop over the credited seconds, which the cap holds to 8 hours.
  // The call-count test below is the deterministic guard for both. The best of nine runs is read, so a scheduler pause
  // or the cold first run on a loaded machine cannot fail it. If this bound ever flakes (Windows or a loaded runner),
  // drop it and keep the call-count test alone; never raise it above about 4 ms.
  it('settles a 30 day absence in under 2 ms, best of 9 runs: catches a loop of at least Math.sqrt weight', () => {
    const best = Math.min(
      ...Array.from({ length: 9 }, () => {
        const fresh = createCore(config)
        const s = mid()
        const start = performance.now()
        fresh.settleOffline(s, 30 * 86_400)
        return performance.now() - start
      }),
    )
    expect(best).toBeLessThan(2)
  })

  it('does the same work for an hour, 8 hours and a month: a closed form, not a loop over the seconds', () => {
    // Counts calls, not time, so it cannot flake. A fresh core per measure: derive memoizes, so a second settle of
    // the same state would do less work than the first and hide a difference.
    const work = (away: number): number[] => {
      const fresh = createCore(config)
      const derive = vi.fn(fresh.derive)
      // Every function export, so a loop calling `sub`, `gt` or `pow` is counted as well as `add` and `mul`.
      const big = Object.entries(bigOps)
        .filter(([, value]) => typeof value === 'function')
        .map(([name]) => vi.spyOn(bigOps, name as 'add'))
      try {
        createSettle(config, derive, fresh.rival, fresh.context)(mid(), away)
        return [derive.mock.calls.length, ...big.map((spy) => spy.mock.calls.length)]
      } finally {
        vi.restoreAllMocks()
      }
    }
    const hour = work(3600)
    expect(hour[0]).toBeGreaterThan(0) // derive ran; the Big spies include functions this settle never calls
    expect(hour.slice(1).some((n) => n > 0)).toBe(true)
    expect(work(8 * 3600)).toEqual(hour)
    expect(work(30 * 86_400)).toEqual(hour)
  })
})
