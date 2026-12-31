import type { AdProvider } from './ads.ts'
import type { Clock } from './clock.ts'
import type { Entitlements } from './entitlements.ts'
import type { FrameScheduler } from './frames.ts'
import type { Lifecycle } from './lifecycle.ts'
import type { RngFactory } from './rng.ts'
import type { SaveClaim } from './save-claim.ts'
import type { StorageAdapter } from './storage.ts'
import type { Timers } from './timers.ts'

// `ads` is optional on purpose: a build with no ad provider leaves it out, and the shell treats
// that as "no ads", never as an error.
export type Platform = {
  readonly storage: StorageAdapter
  readonly clock: Clock
  readonly rng: RngFactory
  readonly lifecycle: Lifecycle
  readonly saveClaim: SaveClaim
  readonly frames: FrameScheduler
  readonly timers: Timers
  readonly entitlements: Entitlements
  readonly ads?: AdProvider
}
