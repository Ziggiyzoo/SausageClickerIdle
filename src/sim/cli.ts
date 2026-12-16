// Entry point for `npm run sim`. Exit codes follow architecture 13.6:
// 0 all targets passed, 1 a target failed, 2 usage error, 3 harness fault.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { ConfigError, applyOverrides, createCore, parseOverridePairs } from '../core/index.ts'
import type { Overrides } from '../core/config/index.ts'
import { config as shipped } from '../data/index.ts'
import { UsageError, parseRunArgs } from './args.ts'
import { findProfile } from './profiles.ts'
import type { Profile } from './profiles.ts'
import { buildReport, toMarkdown } from './report.ts'
import type { Report } from './report.ts'
import { runOne } from './run.ts'

export type CliResult = { code: number; stdout: string; stderr: string }

// Injection points for tests: the runner (to prove the determinism check and the exit codes),
// the verdict (targets arrive in Story 3.2) and the environment.
export type CliDeps = {
  runner?: typeof runOne
  verdictOf?: (report: Report) => 'pass' | 'fail'
  env?: Readonly<Record<string, string | undefined>>
}

const PHASES = [1]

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

const runCommand = (argv: readonly string[], deps: CliDeps): CliResult => {
  const args = parseRunArgs(argv)
  if (!PHASES.includes(args.phase)) throw new UsageError(`--phase ${args.phase} is not available (phases: ${PHASES})`)
  const profiles: Profile[] = args.profiles.map((name) => {
    const p = findProfile(name)
    if (p === undefined) throw new UsageError(`unknown profile "${name}"`)
    return p
  })
  if (profiles.length === 0) throw new UsageError('--profile needs at least one profile')
  if (args.out !== undefined && args.out === args.md) throw new UsageError('--out and --md must be different files')
  const env = deps.env ?? process.env
  const summaryPath = env.GITHUB_STEP_SUMMARY
  if (args.summary && summaryPath === undefined) throw new UsageError('--summary needs GITHUB_STEP_SUMMARY to be set')

  const core = createCore(applyOverrides(shipped, loadOverrides(args.set, args.config)))
  const runner = deps.runner ?? runOne
  const verdictOf = deps.verdictOf ?? ((r: Report) => r.verdict)
  const version = gameVersion()
  const reports: Report[] = []
  for (const profile of profiles) {
    args.seeds.forEach((seed, i) => {
      const make = () => {
        const result = runner(core, profile, seed)
        if (result.fault !== null) throw new HarnessFault(`${profile.name} seed ${seed}: ${result.fault}`)
        const report = buildReport({
          core,
          profile,
          seed,
          phase: args.phase,
          result,
          gameVersion: version,
          nodeVersion: process.version,
        })
        return { ...report, verdict: verdictOf(report) }
      }
      const report = make()
      // The first seed of each profile runs twice: any difference means hidden state or a
      // non-deterministic call somewhere in the run.
      if (i === 0 && JSON.stringify(make()) !== JSON.stringify(report))
        throw new HarnessFault(`determinism check failed for ${profile.name} seed ${seed}: two runs differ`)
      reports.push(report)
    })
  }

  const md = toMarkdown(reports)
  try {
    if (args.out !== undefined) writeFileSync(args.out, `${JSON.stringify(reports, null, 2)}\n`)
    if (args.md !== undefined) writeFileSync(args.md, md)
    if (args.summary && summaryPath !== undefined) appendFileSync(summaryPath, `${md}\n`)
  } catch (e) {
    throw new UsageError(`cannot write output: ${e instanceof Error ? e.message : String(e)}`)
  }
  const failed = reports.some((r) => r.verdict !== 'pass')
  return { code: failed ? 1 : 0, stdout: md, stderr: '' }
}

class HarnessFault extends Error {}

export function main(argv: readonly string[], deps: CliDeps = {}): CliResult {
  const [command, ...flags] = argv
  if (command !== 'run')
    return {
      code: 2,
      stdout: '',
      stderr:
        'usage: sim run [--profile idle,active] [--seeds 1-5] [--phase 1] [--set KEY=value] [--config file] [--out file] [--md file] [--summary]\n',
    }
  try {
    return runCommand(flags, deps)
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    if (e instanceof UsageError || e instanceof ConfigError) return { code: 2, stdout: '', stderr: `sim: ${message}\n` }
    return { code: 3, stdout: '', stderr: `sim: harness fault: ${message}\n` }
  }
}

if (import.meta.main) {
  const { code, stdout, stderr } = main(process.argv.slice(2))
  process.stdout.write(stdout)
  process.stderr.write(stderr)
  process.exitCode = code
}
