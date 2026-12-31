import type { Platform } from '../../core/ports/index.ts'
import { createWebClock } from './clock.ts'
import { createWebEntitlements } from './entitlements.ts'
import { createWebFrameScheduler } from './frames.ts'
import { createWebLifecycle } from './lifecycle.ts'
import { createWebRngFactory } from './rng.ts'
import { createWebSaveClaim } from './save-claim.ts'
import { createWebTimers } from './timers.ts'
import { createWebStorage } from './storage.ts'
import type { WebStorageDeps } from './storage.ts'

export { createWebClock } from './clock.ts'
export { createWebEntitlements } from './entitlements.ts'
export { createWebFrameScheduler } from './frames.ts'
export { createWebLifecycle } from './lifecycle.ts'
export { createWebRngFactory } from './rng.ts'
export { SAVE_OWNER_KEY, createWebSaveClaim } from './save-claim.ts'
export { createWebStorage } from './storage.ts'
export { createWebTimers } from './timers.ts'

// `ads` is left out: the web build registers no ad provider.
export const createWebPlatform = (overrides: { storage?: WebStorageDeps['storage'] } = {}): Platform => {
  const storageDeps = overrides.storage
  return Object.freeze({
    storage:
      storageDeps === undefined ? createWebStorage() : createWebStorage({ storage: storageDeps, persist: undefined }),
    // The same store as the saves, so an injected one holds the claim too.
    saveClaim: createWebSaveClaim(storageDeps === undefined ? {} : { storage: storageDeps }),
    clock: createWebClock(),
    rng: createWebRngFactory(),
    lifecycle: createWebLifecycle(),
    frames: createWebFrameScheduler(),
    timers: createWebTimers(),
    entitlements: createWebEntitlements(),
  })
}
