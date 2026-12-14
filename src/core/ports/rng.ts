import type { Rng } from '../rng/index.ts'

export type RngFactory = {
  fromSeed(seed: number): Rng
}
