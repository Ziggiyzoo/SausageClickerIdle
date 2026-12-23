import { parseArgs } from 'node:util'

// A bad flag or value; the CLI maps it to exit code 2.
export class UsageError extends Error {}

// A century; beyond it a typo is more likely than a wish, and days times 86400 stays finite.
const MAX_DAYS = 36_500

export type RunArgs = {
  profiles: string[]
  seeds: number[]
  phase: number
  set: string[]
  config: string | undefined
  out: string | undefined
  md: string | undefined
  summary: boolean
  maxSimDays: number
  phaseExit: boolean
  // Start with the auto-counter unlocked (Story 8.5): a run to see what the unlock does, never part of the per-PR runs.
  autoCounter: boolean
}

const MAX_SEEDS = 1000
// A positive integer with no leading zero, so "01" and "0" are not quietly accepted.
const COUNT = '[1-9]\\d*'

// "1-5", "7" and "1,3-4" all work.
export const parseSeeds = (text: string): number[] => {
  const seeds: number[] = []
  for (const part of text.split(',')) {
    const m = new RegExp(`^(${COUNT})(?:-(${COUNT}))?$`).exec(part)
    if (m === null) throw new UsageError(`--seeds must look like 1-5 or 1,3 (got "${text}")`)
    const from = Number(m[1])
    const to = m[2] === undefined ? from : Number(m[2])
    if (to < from) throw new UsageError(`--seeds range "${part}" runs backwards`)
    // Also keeps every value a safe integer.
    if (to >= 2 ** 32) throw new UsageError('--seeds values must be below 2^32')
    if (seeds.length + (to - from + 1) > MAX_SEEDS) throw new UsageError(`--seeds allows at most ${MAX_SEEDS} seeds`)
    for (let s = from; s <= to; s++) seeds.push(s)
  }
  return [...new Set(seeds)]
}

export const parseRunArgs = (argv: readonly string[]): RunArgs => {
  let values
  try {
    ;({ values } = parseArgs({
      args: [...argv],
      allowPositionals: false,
      strict: true,
      options: {
        profile: { type: 'string', default: 'idle,active' },
        seeds: { type: 'string', default: '1-5' },
        phase: { type: 'string', default: '1' },
        set: { type: 'string', multiple: true, default: [] },
        config: { type: 'string' },
        out: { type: 'string' },
        md: { type: 'string' },
        summary: { type: 'boolean', default: false },
        'max-sim-days': { type: 'string', default: '14' },
        'phase-exit': { type: 'boolean', default: false },
        'auto-counter': { type: 'boolean', default: false },
      },
    }))
  } catch (e) {
    throw new UsageError(e instanceof Error ? e.message : String(e))
  }
  if (!new RegExp(`^${COUNT}$`).test(values.phase) || !Number.isSafeInteger(Number(values.phase)))
    throw new UsageError(`--phase must be a positive whole number (got "${values.phase}")`)
  // A plain decimal; hex, exponents and the like are refused so the cap is what the user typed.
  const days = Number(values['max-sim-days'])
  if (!/^\d+(\.\d+)?$/.test(values['max-sim-days']) || !Number.isFinite(days) || days <= 0 || days > MAX_DAYS)
    throw new UsageError(`--max-sim-days must be a positive number of days (got "${values['max-sim-days']}")`)
  return {
    profiles: [...new Set(values.profile.split(',').filter((p) => p !== ''))],
    seeds: parseSeeds(values.seeds),
    phase: Number(values.phase),
    set: values.set,
    config: values.config,
    out: values.out,
    md: values.md,
    summary: values.summary,
    maxSimDays: days,
    phaseExit: values['phase-exit'],
    autoCounter: values['auto-counter'],
  }
}

export const parseCompareArgs = (argv: readonly string[]): { a: string; b: string } => {
  let positionals: string[]
  try {
    ;({ positionals } = parseArgs({ args: [...argv], allowPositionals: true, strict: true, options: {} }))
  } catch (e) {
    throw new UsageError(e instanceof Error ? e.message : String(e))
  }
  if (positionals.length !== 2) throw new UsageError('compare needs exactly two report files: compare a.json b.json')
  return { a: positionals[0]!, b: positionals[1]! }
}
