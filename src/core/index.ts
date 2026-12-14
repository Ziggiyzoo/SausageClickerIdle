import { configHash, validateConfig } from './config/index.ts'
import type { GameConfig } from './config/index.ts'
import { apply } from './state/apply.ts'
import { createDerive } from './state/derive.ts'
import { deepFreeze } from './state/freeze.ts'
import { initialState } from './state/state.ts'
import { createStep } from './state/step.ts'
import type { BoundaryHandler } from './state/step.ts'
import type { GameState } from './state/types.ts'

export { ConfigError, applyOverrides, configHash, parseOverridePairs, validateConfig } from './config/index.ts'
export type { BalanceConfig, GameConfig } from './config/index.ts'

export type { Action } from './state/apply.ts'
export { StateError } from './state/error.ts'
export { bumpRevision, drainOutbox, emit, initialState, schedule, serializeState } from './state/state.ts'
export type { BoundaryHandler } from './state/step.ts'
export type { Boundary, Derived, DeriveContext, GameEvent, GameState } from './state/types.ts'

export type Core = {
  readonly config: GameConfig
  readonly configHash: string
  readonly initialState: (seed: number) => GameState
  readonly apply: typeof apply
  readonly step: ReturnType<typeof createStep>
  readonly derive: ReturnType<typeof createDerive>
}

// No boundary kinds exist yet; the stories that add customers, events and boosts register theirs.
const BOUNDARY_HANDLERS: Readonly<Record<string, BoundaryHandler>> = {}

// Validates once; an invalid config is a boot failure, never a silent default (architecture 6.5).
// Later stories add settleOffline to this object.
export const createCore = (input: unknown): Core => {
  const config = deepFreeze(validateConfig(input))
  const derive = createDerive(config)
  return Object.freeze({
    config,
    configHash: configHash(config),
    initialState: (seed: number) => initialState(config, seed),
    apply,
    step: createStep(config, derive, BOUNDARY_HANDLERS),
    derive,
  })
}

export { RngError, STREAM_NAMES, createRng, restoreRng } from './rng/index.ts'
export type { Rng, RngSnapshot, RngState, Stream, StreamName } from './rng/index.ts'
