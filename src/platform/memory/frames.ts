import type { FrameHandle, FrameScheduler } from '../../core/ports/index.ts'

export type ManualFrameScheduler = FrameScheduler & {
  /** Runs the requests made before this call; requests made while it runs wait for the next tick. */
  tick(nowMs: number): void
  pending(): number
}

export const createManualFrameScheduler = (): ManualFrameScheduler => {
  const queue = new Map<FrameHandle, (nowMs: number) => void>()
  let nextHandle = 1
  return {
    request: (cb) => {
      const handle = nextHandle++
      queue.set(handle, cb)
      return handle
    },
    cancel: (handle) => void queue.delete(handle),
    tick: (nowMs) => {
      // Entries stay queued until their turn, so a callback can cancel a later one in this batch.
      const batch = [...queue.keys()]
      let failure: { error: unknown } | undefined
      for (const handle of batch) {
        const cb = queue.get(handle)
        if (cb === undefined) continue
        queue.delete(handle)
        try {
          cb(nowMs)
        } catch (error) {
          failure ??= { error }
        }
      }
      if (failure !== undefined) throw failure.error
    },
    pending: () => queue.size,
  }
}
