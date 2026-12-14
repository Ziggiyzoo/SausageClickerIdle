import type { Clock } from '../../core/ports/index.ts'

export type WebClockDeps = { wallNow: () => number; monotonicNow: () => number }

export const createWebClock = (
  deps: WebClockDeps = { wallNow: () => Date.now(), monotonicNow: () => performance.now() },
): Clock => ({ wallNow: () => deps.wallNow(), monotonicNow: () => deps.monotonicNow() })
