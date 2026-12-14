export type TimerHandle = number

export type Timers = {
  /** Runs `cb` once after about `ms` milliseconds. Hidden tabs may run it much later. */
  after(ms: number, cb: () => void): TimerHandle
  cancel(handle: TimerHandle): void
}
