import { createRng } from '../../core/rng/index.ts'
import type { RngFactory } from '../../core/ports/index.ts'

export const createWebRngFactory = (): RngFactory => ({ fromSeed: (seed) => createRng(seed) })
