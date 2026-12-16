import { parseArgs } from 'node:util'

// A bad flag or value; the CLI maps it to exit code 2.
export class UsageError extends Error {}

export type RunArgs = {
  profiles: string[]
  seeds: number[]
  phase: number
  set: string[]
  config: string | undefined
  out: string | undefined
  md: string | undefined
  summary: boolean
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
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to)) throw new UsageError('--seeds values are too large')
    if (to < from) throw new UsageError(`--seeds range "${part}" runs backwards`)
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
      },
    }))
  } catch (e) {
    throw new UsageError(e instanceof Error ? e.message : String(e))
  }
  if (!new RegExp(`^${COUNT}$`).test(values.phase) || !Number.isSafeInteger(Number(values.phase)))
    throw new UsageError(`--phase must be a positive whole number (got "${values.phase}")`)
  return {
    profiles: [...new Set(values.profile.split(',').filter((p) => p !== ''))],
    seeds: parseSeeds(values.seeds),
    phase: Number(values.phase),
    set: values.set,
    config: values.config,
    out: values.out,
    md: values.md,
    summary: values.summary,
  }
}
