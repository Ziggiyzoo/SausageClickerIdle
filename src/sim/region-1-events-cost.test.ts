import { describe, expect, it, vi } from 'vitest'
import { applyOverrides, createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { SEEDS, core, regionSeconds, runOf } from './region-1.testing.ts'

vi.setConfig({ testTimeout: 240_000 })

const quiet = createCore(applyOverrides(config, { EVENT_INTERVAL: 1e12 }))

// D33 (owner, 2026-12-26) replaces D29's per-seed band on seeds 1 to 5: a seed's cost is noise of about 1.5 points, so the
// mean over 20 seeds is the band and a single seed is bounded only from above. Cost is the `active` region-complete time with
// events minus the same run with no event ever starting (an EVENT_INTERVAL no run reaches), over the latter.
describe('rival events cost the active profile on average over seeds 1 to 20 (D33)', () => {
  it('costs 0.5 to 1.5% of region 1 time on average, and no seed more than 4%', () => {
    const costs = SEEDS.map((seed) => {
      const without = regionSeconds(runOf(quiet, 'active', seed))
      return ((regionSeconds(runOf(core, 'active', seed)) - without) / without) * 100
    })
    const mean = costs.reduce((a, b) => a + b, 0) / costs.length
    const spread = `mean ${mean.toFixed(2)}%, per seed ${costs.map((c) => c.toFixed(2)).join(' ')}`
    expect(mean, spread).toBeGreaterThanOrEqual(0.5)
    expect(mean, spread).toBeLessThanOrEqual(1.5)
    const worst = SEEDS.filter((_, i) => costs[i]! > 4).map((seed) => `seed ${seed}: ${costs[seed - 1]!.toFixed(2)}%`)
    expect(worst).toEqual([])
  })
})
