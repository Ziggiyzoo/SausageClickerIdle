import type { Core } from '../core/index.ts'
import type { Profile } from './profiles.ts'
import type { RunResult, Sample, Stage } from './run.ts'

// Bump when a field changes meaning; `compare` (Story 3.2) refuses to mix versions.
export const REPORT_VERSION = 1

export type Report = {
  readonly reportVersion: typeof REPORT_VERSION
  readonly meta: {
    readonly gameVersion: string
    readonly configHash: string
    readonly node: string
    readonly seed: number
    readonly profile: string
    readonly phase: number
  }
  readonly stages: readonly Stage[]
  readonly samples: readonly Sample[]
  readonly stats: RunResult['stats']
  // Story 3.2 fills this from data/targets; until then no target exists to fail.
  readonly targets: readonly never[]
  // Why the verdict is fail, one entry per cause; empty when it is pass.
  readonly failures: readonly string[]
  readonly verdict: 'pass' | 'fail'
}

// `startedAt` is left out on purpose: the determinism self-check compares whole reports.
export const buildReport = (input: {
  core: Core
  profile: Profile
  seed: number
  phase: number
  result: RunResult
  gameVersion: string
  nodeVersion: string
}): Report => {
  // An early stop means the run did not cover the window it claims to, so it cannot pass (owner decision, PR 33).
  const failures = input.result.stats.stoppedEarly === null ? [] : [`stopped early: ${input.result.stats.stoppedEarly}`]
  return {
    reportVersion: REPORT_VERSION,
    meta: {
      gameVersion: input.gameVersion,
      configHash: input.core.configHash,
      node: input.nodeVersion,
      seed: input.seed,
      profile: input.profile.name,
      phase: input.phase,
    },
    stages: input.result.stages,
    samples: input.result.samples,
    stats: input.result.stats,
    targets: [],
    failures,
    verdict: failures.length === 0 ? 'pass' : 'fail',
  }
}

// A profile name or stop reason may hold a pipe or newline, which would split or break a table row.
const cell = (value: string | number): string => String(value).replaceAll('|', '\\|').replace(/\r?\n/g, ' ')
const row = (cells: readonly (string | number)[]) => `| ${cells.map(cell).join(' | ')} |`

export const toMarkdown = (reports: readonly Report[]): string => {
  const lines = ['# Balance harness report', '']
  if (reports.length === 0) return `${lines.join('\n')}No runs.\n`
  const first = reports[0]!.meta
  lines.push(
    `Config \`${first.configHash}\`, game ${first.gameVersion}, Node ${first.node}, phase ${first.phase}.`,
    '',
    'No balance targets exist yet (Story 3.2), so a verdict of pass means only that every run finished with finite state and did not stop buying early. A run that stopped early fails and is listed under Failures.',
    '',
    row([
      'Profile',
      'Seed',
      'First purchase (s)',
      'Decisions',
      'Clicks',
      'Refused clicks',
      'End income (/s)',
      'Stopped early',
      'Verdict',
    ]),
    row(['---', '---', '---', '---', '---', '---', '---', '---', '---']),
  )
  for (const r of reports) {
    const last = r.samples[r.samples.length - 1]
    lines.push(
      row([
        r.meta.profile,
        r.meta.seed,
        r.stages[0]?.reachedAtSec.toFixed(1) ?? 'none',
        r.stats.decisions,
        r.stats.clicks,
        r.stats.refusedClicks,
        last?.income ?? 'n/a',
        r.stats.stoppedEarly ?? 'no',
        r.verdict,
      ]),
    )
  }
  const failing = reports.filter((r) => r.failures.length > 0)
  if (failing.length > 0) {
    lines.push('', '## Failures', '')
    for (const r of failing)
      for (const f of r.failures) lines.push(`- ${cell(r.meta.profile)} seed ${r.meta.seed}: ${cell(f)}`)
  }
  const overall = reports.every((r) => r.verdict === 'pass') ? 'pass' : 'fail'
  lines.push('', `Overall verdict: ${overall}`, '')
  return lines.join('\n')
}
