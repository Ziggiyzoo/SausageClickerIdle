import type { FrameHandle, FrameScheduler } from '../../core/ports/index.ts'

export type WebFrameDeps = {
  requestAnimationFrame?: (cb: (t: number) => void) => number
  cancelAnimationFrame?: (id: number) => void
  now?: () => number
  setInterval?: (fn: () => void, ms: number) => number
  clearInterval?: (id: number) => void
}

const FALLBACK_MS = 16

const browserDeps = (): WebFrameDeps => ({
  requestAnimationFrame: globalThis.requestAnimationFrame?.bind(globalThis),
  cancelAnimationFrame: globalThis.cancelAnimationFrame?.bind(globalThis),
  now: () => performance.now(),
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms) as unknown as number,
  clearInterval: (id) => globalThis.clearInterval(id),
})

export const createWebFrameScheduler = (deps: WebFrameDeps = browserDeps()): FrameScheduler => {
  const { requestAnimationFrame: raf, cancelAnimationFrame: caf } = deps
  if (raf !== undefined) {
    // Without cancel, a cancelled request would still run, so refuse the pair at construction.
    if (caf === undefined) throw new Error('cancelAnimationFrame is required with requestAnimationFrame')
    return { request: (cb) => raf(cb), cancel: (handle) => caf(handle) }
  }
  // Fallback for environments without requestAnimationFrame. One interval serves every pending
  // request and stops when none remain, so an idle scheduler holds no timer.
  const { now, setInterval: start, clearInterval: stop } = deps
  if (now === undefined || start === undefined || stop === undefined) {
    throw new Error('frame scheduler needs requestAnimationFrame or now, setInterval and clearInterval')
  }
  const pending = new Map<FrameHandle, (nowMs: number) => void>()
  let nextHandle = 1
  let timer: number | undefined
  const halt = () => {
    if (timer !== undefined && pending.size === 0) {
      stop(timer)
      timer = undefined
    }
  }
  const run = () => {
    // Entries stay in `pending` until their turn, so a callback can cancel a later one in this batch;
    // requests made during the batch get new handles and wait for the next one.
    const batch = [...pending.keys()]
    let t: number
    try {
      t = now()
    } catch (error) {
      // No timestamp to give the batch, so drop it rather than retry a broken clock every tick.
      for (const handle of batch) pending.delete(handle)
      halt()
      throw error
    }
    let failure: { error: unknown } | undefined
    for (const handle of batch) {
      const cb = pending.get(handle)
      if (cb === undefined) continue
      pending.delete(handle)
      try {
        cb(t)
      } catch (error) {
        failure ??= { error }
      }
    }
    halt()
    if (failure !== undefined) throw failure.error
  }
  return {
    request: (cb) => {
      const handle = nextHandle++
      pending.set(handle, cb)
      try {
        timer ??= start(run, FALLBACK_MS)
      } catch (error) {
        pending.delete(handle)
        throw error
      }
      return handle
    },
    cancel: (handle) => {
      pending.delete(handle)
      halt()
    },
  }
}
