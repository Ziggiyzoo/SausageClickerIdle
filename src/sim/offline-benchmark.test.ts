import { describe, expect, it, vi } from 'vitest'
import * as bigOps from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import type { Conquered, GameState } from '../core/index.ts'
import { createSettle } from '../core/offline/settle.ts'
import { config } from '../data/index.ts'

// The budget is in architecture 8.1 (D14: an 8 hour catch-up under 1 s). It lives here, not beside the settle, because
// core may not read a clock. The settle is constant-time, so the margin is wide and the check is not flaky.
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

  // A month is 2.6 million seconds. The closed form takes about 0.25 ms; a loop over those seconds, even a bare
  // `acc += Math.sqrt(i)` on plain numbers, adds about 5 ms, and any Big or `derive` call in it adds seconds. So 2 ms
  // catches the cheapest per-second loop with a margin both ways. The best of nine runs is read, so a scheduler pause
  // or the cold first run on a loaded machine cannot fail it. A loop over the credited seconds, which the cap holds to
  // 8 hours, is too short for any time bound to see; the call-count test below is its guard.
  it('settles a 30 day absence in under 2 ms, best of 9 runs: not a loop over the seconds', () => {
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
      const big = [vi.spyOn(bigOps, 'add'), vi.spyOn(bigOps, 'mul'), vi.spyOn(bigOps, 'fromNumber')]
      try {
        createSettle(config, derive, fresh.rival, fresh.context)(mid(), away)
        return [derive.mock.calls.length, ...big.map((spy) => spy.mock.calls.length)]
      } finally {
        vi.restoreAllMocks()
      }
    }
    const hour = work(3600)
    expect(hour.every((n) => n > 0)).toBe(true)
    expect(work(8 * 3600)).toEqual(hour)
    expect(work(30 * 86_400)).toEqual(hour)
  })
})
