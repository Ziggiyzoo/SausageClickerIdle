import { createRng } from '../../core/rng/index.ts'
import type { Platform } from '../../core/ports/index.ts'
import { createFakeClock } from './clock.ts'
import type { FakeClock } from './clock.ts'
import { createMemoryEntitlements } from './entitlements.ts'
import type { MemoryEntitlements } from './entitlements.ts'
import { createManualFrameScheduler } from './frames.ts'
import type { ManualFrameScheduler } from './frames.ts'
import { createFakeLifecycle } from './lifecycle.ts'
import type { FakeLifecycle } from './lifecycle.ts'
import { createFakeSaveClaim } from './save-claim.ts'
import type { FakeSaveClaim } from './save-claim.ts'
import { createManualTimers } from './timers.ts'
import type { ManualTimers } from './timers.ts'
import { createMemoryStorage } from './storage.ts'
import type { MemoryStorage } from './storage.ts'

export { createFakeClock } from './clock.ts'
export { createMemoryEntitlements } from './entitlements.ts'
export { createManualFrameScheduler } from './frames.ts'
export { createFakeLifecycle } from './lifecycle.ts'
export { createFakeSaveClaim } from './save-claim.ts'
export { createMemoryStorage } from './storage.ts'
export { createManualTimers } from './timers.ts'
export type {
  FakeClock,
  FakeLifecycle,
  FakeSaveClaim,
  ManualFrameScheduler,
  MemoryEntitlements,
  MemoryStorage,
  ManualTimers,
}

export type MemoryPlatform = Platform & {
  readonly storage: MemoryStorage
  readonly clock: FakeClock
  readonly lifecycle: FakeLifecycle
  readonly saveClaim: FakeSaveClaim
  readonly frames: ManualFrameScheduler
  readonly timers: ManualTimers
  readonly entitlements: MemoryEntitlements
}

export const createMemoryPlatform = (): MemoryPlatform => ({
  storage: createMemoryStorage(),
  clock: createFakeClock(),
  rng: { fromSeed: (seed) => createRng(seed) },
  lifecycle: createFakeLifecycle(),
  saveClaim: createFakeSaveClaim(),
  frames: createManualFrameScheduler(),
  timers: createManualTimers(),
  entitlements: createMemoryEntitlements(),
})
