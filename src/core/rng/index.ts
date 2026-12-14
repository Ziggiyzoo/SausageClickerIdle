import { RngError } from './error.ts'
import { createSfc32, seedSfc32 } from './sfc32.ts'
import type { RngState, Sfc32 } from './sfc32.ts'

export { RngError } from './error.ts'
export type { RngState } from './sfc32.ts'

export const STREAM_NAMES = ['events', 'customers', 'minigame', 'generation', 'bot'] as const
export type StreamName = (typeof STREAM_NAMES)[number]

export type Stream = Sfc32
export type RngSnapshot = Readonly<Record<StreamName, RngState>>
export type Rng = {
  stream(name: StreamName): Stream
  snapshot(): RngSnapshot
}

const isWord = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < 2 ** 32

const bundle = (make: (name: StreamName) => Stream): Rng => {
  const streams = Object.fromEntries(STREAM_NAMES.map((n) => [n, make(n)])) as Record<StreamName, Stream>
  return {
    stream: (name) => {
      if (typeof name !== 'string' || !Object.hasOwn(streams, name)) throw new RngError('unknown stream name')
      return streams[name]
    },
    snapshot: () => Object.freeze(Object.fromEntries(STREAM_NAMES.map((n) => [n, streams[n].state()]))) as RngSnapshot,
  }
}

export const createRng = (seed: number): Rng => {
  if (!isWord(seed)) throw new RngError(`seed must be an integer in [0, 2^32), got ${String(seed)}`)
  return bundle((name) => seedSfc32(seed, name))
}

// Takes `unknown` because saved state is untrusted input (ASVS V2.2.1).
export const restoreRng = (input: unknown): Rng => {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) throw new RngError('state must be an object')
  const record = input as Record<string, unknown>
  for (const key of Object.keys(record)) {
    if (!(STREAM_NAMES as readonly string[]).includes(key)) throw new RngError('snapshot has an unknown stream')
  }
  return bundle((name) => {
    const words = Object.hasOwn(record, name) ? record[name] : undefined
    if (!Array.isArray(words) || words.length !== 4 || !Array.from(words as unknown[]).every(isWord)) {
      throw new RngError(`stream "${name}" needs four integers in [0, 2^32)`)
    }
    return createSfc32(words as unknown as RngState)
  })
}
