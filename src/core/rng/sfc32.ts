import { RngError } from './error.ts'

export type RngState = readonly [number, number, number, number]

export type Sfc32 = {
  next(): number
  int(maxExclusive: number): number
  state(): RngState
}

// Integer maths only (Math.imul, >>> 0), so output is bit-identical on every JS engine.
const splitmix32 = (seed: number): (() => number) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x9e3779b9) >>> 0
    let t = a ^ (a >>> 16)
    t = Math.imul(t, 0x21f0aaad)
    t ^= t >>> 15
    t = Math.imul(t, 0x735a2d97)
    return (t ^ (t >>> 15)) >>> 0
  }
}

// FNV-1a over the stream name, folded with the seed. Names are ASCII, so charCodeAt is enough.
const hashSeed = (seed: number, name: string): number => {
  let h = (0x811c9dc5 ^ seed) >>> 0
  for (let i = 0; i < name.length; i++) {
    h = Math.imul(h ^ name.charCodeAt(i), 0x01000193) >>> 0
  }
  return h
}

export const createSfc32 = (words: RngState): Sfc32 => {
  let [a, b, c, d] = words
  const nextWord = (): number => {
    const t = (((a + b) >>> 0) + d) >>> 0
    d = (d + 1) >>> 0
    a = (b ^ (b >>> 9)) >>> 0
    b = (c + (c << 3)) >>> 0
    c = ((c << 21) | (c >>> 11)) >>> 0
    c = (c + t) >>> 0
    return t
  }
  return {
    next: () => nextWord() / 4294967296,
    // Rejection sampling avoids modulo bias; the loop ends within two draws on average.
    int: (maxExclusive) => {
      if (!Number.isInteger(maxExclusive) || maxExclusive < 1 || maxExclusive > 4294967296) {
        throw new RngError(`int bound must be an integer in [1, 2^32], got ${String(maxExclusive)}`)
      }
      const limit = 4294967296 - (4294967296 % maxExclusive)
      let w = nextWord()
      while (w >= limit) w = nextWord()
      return w % maxExclusive
    },
    state: () => Object.freeze([a, b, c, d] as const),
  }
}

// The 12 discarded draws are the sfc32 authors' warm-up for weakly mixed seeds.
export const seedSfc32 = (seed: number, name: string): Sfc32 => {
  const sm = splitmix32(hashSeed(seed, name))
  const gen = createSfc32([sm(), sm(), sm(), sm()])
  for (let i = 0; i < 12; i++) gen.next()
  return gen
}
