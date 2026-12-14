import type { AdProvider } from './ads.ts'
import type { Clock } from './clock.ts'
import type { Entitlements } from './entitlements.ts'
import type { FrameScheduler } from './frames.ts'
import type { Lifecycle } from './lifecycle.ts'
import type { RngFactory } from './rng.ts'
import type { StorageAdapter } from './storage.ts'

// `ads` is optional on purpose: a build with no ad provider leaves it out, and the shell treats
// that as "no ads", never as an error (seed 8).
export type Platform = {
  readonly storage: StorageAdapter
  readonly clock: Clock
  readonly rng: RngFactory
  readonly lifecycle: Lifecycle
  readonly frames: FrameScheduler
  readonly entitlements: Entitlements
  readonly ads?: AdProvider
}
