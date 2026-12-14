import type { Timers } from '../../core/ports/index.ts'

export type WebTimerDeps = {
  setTimeout: (fn: () => void, ms: number) => number
  clearTimeout: (id: number) => void
}

const browserDeps = (): WebTimerDeps => ({
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms) as unknown as number,
  clearTimeout: (id) => globalThis.clearTimeout(id),
})

export const createWebTimers = (deps: WebTimerDeps = browserDeps()): Timers => ({
  after: (ms, cb) => deps.setTimeout(cb, ms),
  cancel: (handle) => deps.clearTimeout(handle),
})
