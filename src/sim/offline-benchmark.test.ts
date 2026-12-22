import { describe, expect, it } from 'vitest'
import { createCore } from '../core/index.ts'
import type { Conquered, GameState } from '../core/index.ts'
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
    const { summary } = core.settleOffline(s, 8 * 3600)
    expect(performance.now() - start).toBeLessThan(1000)
    expect(summary.capped).toBe(false)
  })

  it('costs the same for a month as for 8 hours: 200 month-long settles fit in a second', () => {
    const s = mid()
    const start = performance.now()
    for (let i = 0; i < 200; i++) core.settleOffline(s, 30 * 86_400)
    expect(performance.now() - start).toBeLessThan(1000)
  })
})
