import { applyOverrides, createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { PROFILES } from './profiles.ts'
import { buildReport } from './report.ts'
import type { Report } from './report.ts'
import { runOne } from './run.ts'
import type { RunResult } from './run.ts'

// Shared by the region-1 balance tests (sprint-change-proposal-2026-12-26.md P4, D33, D35). They sit in several files so
// vitest runs them in parallel workers: twenty seeds of one profile is about 15 s, and all of them in one file was 90 s.
export const core = createCore(config)
export const quiet = createCore(applyOverrides(config, { EVENT_INTERVAL: 1e12 }))
export const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1)

// Keyed by the core itself, so a third core (an override) never gets another core's run.
const runs = new WeakMap<typeof core, Map<string, RunResult>>()
export const runOf = (c: typeof core, profile: string, seed: number): RunResult => {
  let byRun = runs.get(c)
  if (byRun === undefined) runs.set(c, (byRun = new Map()))
  const key = `${profile}:${seed}`
  let r = byRun.get(key)
  if (r === undefined) {
    r = runOne(c, PROFILES[profile]!, seed)
    byRun.set(key, r)
  }
  return r
}

export const reportOf = (profile: string, seed: number, result: RunResult = runOf(core, profile, seed)): Report =>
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

export const regionSeconds = (r: RunResult): number => {
  const region = r.stages.find((s) => s.kind === 'region')
  if (region === undefined)
    throw new Error(`the run (stopped early: ${String(r.stats.stoppedEarly)}) never completed region 1`)
  return region.reachedAtSec
}

// The measured value is compared with the nominal bound itself, so a check built on it holds whatever the status label says.
export const outsideNominal = (t: Report['targets'][number]): boolean =>
  typeof t.actual === 'number' &&
  ((t.nominal.min !== undefined && t.actual < t.nominal.min) ||
    (t.nominal.max !== undefined && t.actual > t.nominal.max))

// Every target of a profile's report on every seed that is not inside its nominal bound, as readable lines.
export const offNominal = (profile: string): string[] => {
  const bad: string[] = []
  for (const seed of SEEDS) {
    const report = reportOf(profile, seed)
    for (const t of report.targets)
      // milestone-1000-reachable is the one target with no producer in Phase 1; any other target that is not measured is a gap.
      if (t.status === 'not-yet-available' && t.id !== 'milestone-1000-reachable')
        bad.push(`seed ${seed} ${t.id} was not measured`)
      else if (t.status === 'pass (tolerance)' || t.status === 'fail' || outsideNominal(t))
        bad.push(`seed ${seed} ${t.id} ${t.status} (${t.actual}, nominal ${JSON.stringify(t.nominal)})`)
    if (report.verdict !== 'pass') bad.push(`seed ${seed} verdict ${report.verdict}`)
  }
  return bad
}
