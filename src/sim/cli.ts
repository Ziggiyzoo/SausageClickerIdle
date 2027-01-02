// Entry point for `npm run sim`. Exit codes follow architecture 13.6:
// 0 all targets passed, 1 a target failed or a run stopped early, 2 usage error, 3 harness fault.
import { appendFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ConfigError, applyOverrides, createCore, parseOverridePairs } from '../core/index.ts'
import type { Overrides } from '../core/config/index.ts'
import { config as shipped } from '../data/index.ts'
import { UsageError, parseCompareArgs, parseRunArgs } from './args.ts'
import { compareReports, parseReports } from './compare.ts'
import { withMoveOn } from './pair.ts'
import { PHASES } from './phases.ts'
import { findProfile } from './profiles.ts'
import type { Profile } from './profiles.ts'
import { buildReport, toMarkdown } from './report.ts'
import type { Report } from './report.ts'
import { runOne } from './run.ts'
import type { RunResult } from './run.ts'

// A fault in the harness or the economy it drives, as opposed to a bad invocation; exit code 3.
class HarnessFault extends Error {
  // The failure lines of the runs that finished before the fault, which the exit code 3 would otherwise hide.
  prior = ''
}

export type CliResult = { code: number; stdout: string; stderr: string }

// Injection points for tests: the runner (to prove the determinism check and the exit codes) and
// the environment.
export type CliDeps = {
  runner?: typeof runOne
  env?: Readonly<Record<string, string | undefined>>
}

const SECONDS_PER_DAY = 86_400

const gameVersion = (): string => {
  const text = readFileSync(new URL('../../package.json', import.meta.url), 'utf8')
  const version = (JSON.parse(text) as { version?: unknown }).version
  return typeof version === 'string' ? version : '0.0.0'
}

const loadOverrides = (pairs: readonly string[], file: string | undefined): Overrides => {
  const merged: Overrides = parseOverridePairs(pairs)
  if (file === undefined) return merged
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(file, 'utf8'))
  } catch (e) {
    throw new UsageError(`cannot read --config ${file}: ${e instanceof Error ? e.message : String(e)}`)
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))
    throw new UsageError('--config must hold a JSON object')
  for (const [key, value] of Object.entries(parsed)) {
    // JSON.parse makes "__proto__" an own key; assigning it below would swap the prototype.
    if (key.split('.').some((part) => part === '__proto__' || part === 'constructor' || part === 'prototype'))
      throw new UsageError(`override key "${key}" is not allowed`)
    if (Object.hasOwn(merged, key)) throw new UsageError(`override "${key}" is given by both --set and --config`)
    merged[key] = value
  }
  return merged
}

// On a fault, what finished is still written. With nothing finished an old --out file must not
// survive to be mistaken for this run's result. Returns a note per write that failed.
const writePartial = (
  args: { readonly out?: string; readonly md?: string; readonly summary: boolean },
  summaryPath: string | undefined,
  reports: readonly Report[],
): string[] => {
  const notes: string[] = []
  const attempt = (label: string, fn: () => void) => {
    try {
      fn()
    } catch (e) {
      notes.push(`${label}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  if (args.out !== undefined) {
    const out = args.out
    attempt('--out', () =>
      reports.length > 0 ? writeFileSync(out, `${JSON.stringify(reports, null, 2)}\n`) : rmSync(out, { force: true }),
    )
  }
  if (reports.length === 0) return notes
  const md = `${toMarkdown(reports)}\n(partial: the run faulted)\n`
  if (args.md !== undefined) {
    const file = args.md
    attempt('--md', () => writeFileSync(file, md))
  }
  if (args.summary && summaryPath) attempt('summary', () => appendFileSync(summaryPath, `${md}\n`))
  return notes
}

const runCommand = (argv: readonly string[], deps: CliDeps): CliResult => {
  const args = parseRunArgs(argv)
  const phase = PHASES.get(args.phase)
  if (phase === undefined)
    throw new UsageError(`--phase ${args.phase} is not available (phases: ${[...PHASES.keys()]})`)
  const profiles: Profile[] = args.profiles.map((name) => {
    const p = findProfile(name)
    if (p === undefined) throw new UsageError(`unknown profile "${name}"`)
    return p
  })
  if (profiles.length === 0) throw new UsageError('--profile needs at least one profile')
  const env = deps.env ?? process.env
  const summaryPath = env.GITHUB_STEP_SUMMARY
  if (args.summary && !summaryPath) throw new UsageError('--summary needs GITHUB_STEP_SUMMARY to be set')
  // Compared after resolving, so "./x" and "x" are one file.
  const outputs = [args.out, args.md, args.summary ? summaryPath : undefined]
    .filter((p): p is string => p !== undefined)
    .map((p) => resolve(p))
  if (new Set(outputs).size !== outputs.length) throw new UsageError('output paths must differ')

  let core: ReturnType<typeof createCore>
  try {
    core = createCore(applyOverrides(shipped, loadOverrides(args.set, args.config)))
  } catch (e) {
    // A ConfigError is already a usage error; anything else came from the user's override shape.
    if (e instanceof UsageError || e instanceof ConfigError) throw e
    throw new UsageError(`overrides could not be applied: ${e instanceof Error ? e.message : String(e)}`)
  }
  const runner = deps.runner ?? runOne
  const version = gameVersion()
  const reports: Report[] = []
  const failureLines: string[] = []
  const runChecked = (profile: Profile, seed: number): RunResult => {
    const result = runner(core, profile, seed, {
      phase,
      maxSimSeconds: args.maxSimDays * SECONDS_PER_DAY,
      ...(args.autoCounter ? { autoCounter: true } : {}),
    })
    if (result.fault !== null) throw new HarnessFault(`${profile.name} seed ${seed}: ${result.fault}`)
    return result
  }
  // The determinism rerun does not replace it, so a partner run used only for pairing is not rerun.
  const finished = new Map<string, RunResult>()
  const partnerOf = (profile: Profile, seed: number): RunResult | null => {
    if (profile.pairedWith === undefined) return null
    const partner = findProfile(profile.pairedWith)
    if (partner === undefined)
      throw new HarnessFault(`profile ${profile.name} is paired with unknown ${profile.pairedWith}`)
    const key = `${partner.name}:${seed}`
    let run = finished.get(key)
    if (run === undefined) {
      run = runChecked(partner, seed)
      finished.set(key, run)
    }
    // A partner that gave up before completing region 1 is no evidence for the pair. One that stopped later
    // still pairs, and its own report fails when it is in the profile list.
    if (run.stats.stoppedEarly !== null && !run.stages.some((s) => s.kind === 'region'))
      throw new HarnessFault(
        `${partner.name} seed ${seed} stopped early: ${run.stats.stoppedEarly}, so ${profile.name} cannot be paired with it`,
      )
    return run
  }
  const makeReport = (profile: Profile, seed: number): Report => {
    let result = runChecked(profile, seed)
    if (!finished.has(`${profile.name}:${seed}`)) finished.set(`${profile.name}:${seed}`, result)
    const partner = partnerOf(profile, seed)
    result = withMoveOn(result, partner)
    const report = buildReport({
      core,
      profile,
      seed,
      phase: args.phase,
      targetData: phase.targetData,
      result,
      gameVersion: version,
      nodeVersion: process.version,
      phaseExit: args.phaseExit,
      maxSimDays: args.maxSimDays,
      ...(args.autoCounter ? { autoCounter: true } : {}),
      ...(partner === null ? {} : { partnerCompletedRegion: partner.stages.some((s) => s.kind === 'region') }),
    })
    return report
  }
  try {
    for (const profile of profiles) {
      for (const [i, seed] of args.seeds.entries()) {
        const report = makeReport(profile, seed)
        // Determinism self-check: the first seed of each profile (not only the first overall) runs
        // twice; any difference means hidden state or a non-deterministic call somewhere in the run.
        if (i === 0 && JSON.stringify(makeReport(profile, seed)) !== JSON.stringify(report))
          throw new HarnessFault(`determinism check failed for ${profile.name} seed ${seed}: two runs differ`)
        if (report.stats.stoppedEarly !== null)
          failureLines.push(`sim: fail: ${profile.name} seed ${seed} stopped early: ${report.stats.stoppedEarly}\n`)
        reports.push(report)
      }
    }
  } catch (e) {
    // Keep what finished: a fault in a later seed should not throw away the earlier runs.
    const notes = writePartial(args, summaryPath, reports)
    let fault = e
    if (notes.length > 0 && e instanceof Error)
      fault = new HarnessFault(`${e.message} (partial output not written: ${notes.join('; ')})`)
    if (fault instanceof HarnessFault) fault.prior = failureLines.join('')
    throw fault
  }

  const md = toMarkdown(reports)
  try {
    if (args.out !== undefined) writeFileSync(args.out, `${JSON.stringify(reports, null, 2)}\n`)
    if (args.md !== undefined) writeFileSync(args.md, md)
    if (args.summary && summaryPath) appendFileSync(summaryPath, `${md}\n`)
  } catch (e) {
    throw new UsageError(`cannot write output: ${e instanceof Error ? e.message : String(e)}`)
  }
  const failed = reports.some((r) => r.verdict !== 'pass')
  return { code: failed ? 1 : 0, stdout: md, stderr: failureLines.join('') }
}

const compareCommand = (argv: readonly string[]): CliResult => {
  const { a, b } = parseCompareArgs(argv)
  const read = (file: string): Report[] => {
    let text: string
    try {
      text = readFileSync(file, 'utf8')
    } catch (e) {
      throw new UsageError(`cannot read ${file}: ${e instanceof Error ? e.message : String(e)}`)
    }
    return parseReports(text, file)
  }
  return { code: 0, stdout: compareReports(read(a), read(b)), stderr: '' }
}

export function main(argv: readonly string[], deps: CliDeps = {}): CliResult {
  const [command, ...flags] = argv
  if (command !== 'run' && command !== 'compare')
    return {
      code: 2,
      stdout: '',
      stderr:
        'usage: sim run [--profile idle,active] [--seeds 1-5] [--phase 1] [--set KEY=value] [--config file] [--out file] [--md file] [--summary] [--max-sim-days 14] [--phase-exit] [--auto-counter]\n       sim compare a.json b.json\n',
    }
  try {
    return command === 'compare' ? compareCommand(flags) : runCommand(flags, deps)
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    if (e instanceof UsageError || e instanceof ConfigError) return { code: 2, stdout: '', stderr: `sim: ${message}\n` }
    const prior = e instanceof HarnessFault ? e.prior : ''
    return { code: 3, stdout: '', stderr: `${prior}sim: harness fault: ${message}\n` }
  }
}

if (import.meta.main) {
  const { code, stdout, stderr } = main(process.argv.slice(2))
  process.stdout.write(stdout)
  process.stderr.write(stderr)
  process.exitCode = code
}
