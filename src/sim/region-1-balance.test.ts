import { describe, expect, it, vi } from 'vitest'
import { applyOverrides, createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { withMoveOn } from './pair.ts'
import { PROFILES } from './profiles.ts'
import { buildReport } from './report.ts'
import type { Report } from './report.ts'
import { runOne } from './run.ts'
import type { RunResult } from './run.ts'

// Post-Epic-9 region-1 balance fix (sprint-change-proposal-2026-12-26.md P4, D33, D35). Twenty seeds of three profiles is
// 60 whole-region runs, plus 20 without events and 5 held ones for the move-on ratio.
vi.setConfig({ testTimeout: 240_000 })

const core = createCore(config)
const quiet = createCore(applyOverrides(config, { EVENT_INTERVAL: 1e12 }))
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1)

const runs = new Map<string, RunResult>()
const runOf = (c: typeof core, profile: string, seed: number): RunResult => {
  const key = `${c === quiet ? 'quiet' : 'shipped'}:${profile}:${seed}`
  let r = runs.get(key)
  if (r === undefined) {
    r = runOne(c, PROFILES[profile]!, seed)
    runs.set(key, r)
  }
  return r
}
const reportOf = (profile: string, seed: number, result: RunResult = runOf(core, profile, seed)): Report =>
  buildReport({
    core,
    profile: PROFILES[profile]!,
    seed,
    phase: 1,
    result,
    gameVersion: '0.0.0',
    nodeVersion: 'v26',
    phaseExit: false,
    maxSimDays: 14,
  })
const regionSeconds = (r: RunResult): number => r.stages.find((s) => s.kind === 'region')!.reachedAtSec

// The measured value is compared with the nominal bound itself, so the check holds whatever the status label says.
const outsideNominal = (t: Report['targets'][number]): boolean =>
  typeof t.actual === 'number' &&
  ((t.nominal.min !== undefined && t.actual < t.nominal.min) ||
    (t.nominal.max !== undefined && t.actual > t.nominal.max))

describe('region 1 on its nominal bounds (P4, D35)', () => {
  for (const profile of ['idle', 'active', 'baseline']) {
    it(`${profile} passes every timing target on its nominal bounds on seeds 1 to 20`, () => {
      const bad: string[] = []
      for (const seed of SEEDS) {
        const report = reportOf(profile, seed)
        for (const t of report.targets)
          if (t.status === 'pass (tolerance)' || t.status === 'fail' || outsideNominal(t))
            bad.push(`seed ${seed} ${t.id} ${t.status} (${t.actual}, nominal ${JSON.stringify(t.nominal)})`)
        if (report.verdict !== 'pass') bad.push(`seed ${seed} verdict ${report.verdict}`)
      }
      expect(bad).toEqual([])
    })
  }

  it('makes the timing targets exist for these profiles, so the check above is not vacuous', () => {
    const ids = reportOf('idle', 1).targets.map((t) => t.id)
    expect(ids).toEqual(expect.arrayContaining(['first-location-win', 'first-region-complete', 'location-attainable']))
    expect(reportOf('active', 1).targets.map((t) => t.id)).toEqual(
      expect.arrayContaining(['first-location-win', 'first-region-complete', 'stall-ratio', 'dividend-band']),
    )
  })
})

// D33 (owner, 2026-12-26) replaces D29's per-seed band on seeds 1 to 5: a seed's cost is noise of about 1.5 points, so the
// mean over 20 seeds is the band and a single seed is bounded only from above.
describe('rival events cost the active profile on average over seeds 1 to 20 (D33)', () => {
  it('costs 0.5 to 1.5% of region 1 time on average, and no seed more than 4%', () => {
    const costs = SEEDS.map((seed) => {
      const without = regionSeconds(runOf(quiet, 'active', seed))
      return ((regionSeconds(runOf(core, 'active', seed)) - without) / without) * 100
    })
    const mean = costs.reduce((a, b) => a + b, 0) / costs.length
    expect(mean).toBeGreaterThanOrEqual(0.5)
    expect(mean).toBeLessThanOrEqual(1.5)
    const worst = SEEDS.filter((_, i) => costs[i]! > 4).map((seed) => `seed ${seed}: ${costs[seed - 1]!.toFixed(2)}%`)
    expect(worst).toEqual([])
  })
})

describe('activeHeld keeps the move-on delay (P4 done criterion)', () => {
  it('passes move-on-delay on seeds 1 to 5, on its nominal bound', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const held = withMoveOn(runOf(core, 'activeHeld', seed), runOf(core, 'active', seed))
      const t = reportOf('activeHeld', seed, held).targets.find((x) => x.id === 'move-on-delay')!
      expect(t.status, `seed ${seed}`).toBe('pass')
      expect(outsideNominal(t), `seed ${seed}`).toBe(false)
    }
  })
})
