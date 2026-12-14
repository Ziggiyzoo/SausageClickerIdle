import { configHash, validateConfig } from './config/index.ts'
import type { GameConfig } from './config/index.ts'

export { ConfigError, applyOverrides, configHash, parseOverridePairs, validateConfig } from './config/index.ts'
export type { BalanceConfig, GameConfig } from './config/index.ts'

export type Core = { readonly config: GameConfig; readonly configHash: string }

const deepFreeze = <T>(value: T): T => {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    Object.values(value).forEach(deepFreeze)
  }
  return value
}

// Validates once; an invalid config is a boot failure, never a silent default (architecture 6.5).
// Later stories add step, apply, derive and settleOffline to this object.
export const createCore = (input: unknown): Core => {
  const config = deepFreeze(validateConfig(input))
  return Object.freeze({ config, configHash: configHash(config) })
}

export { RngError, STREAM_NAMES, createRng, restoreRng } from './rng/index.ts'
export type { Rng, RngSnapshot, RngState, Stream, StreamName } from './rng/index.ts'
