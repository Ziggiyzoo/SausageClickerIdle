import type { TimerHandle, Timers } from '../../core/ports/index.ts'

export type ManualTimers = Timers & {
  /** Runs every timer pending now; timers set while it runs wait for the next call. */
  fire(): void
  pending(): number
  /** Every delay ever requested, in order. */
  delays(): readonly number[]
}

export const createManualTimers = (): ManualTimers => {
  const queue = new Map<TimerHandle, () => void>()
  const requested: number[] = []
  let nextHandle = 1
  return {
    after: (ms, cb) => {
      const handle = nextHandle++
      requested.push(ms)
      queue.set(handle, cb)
      return handle
    },
    cancel: (handle) => void queue.delete(handle),
    fire: () => {
      let failure: { error: unknown } | undefined
      for (const handle of [...queue.keys()]) {
        const cb = queue.get(handle)
        if (cb === undefined) continue
        queue.delete(handle)
        try {
          cb()
        } catch (error) {
          failure ??= { error }
        }
      }
      if (failure !== undefined) throw failure.error
    },
    pending: () => queue.size,
    delays: () => [...requested],
  }
}
