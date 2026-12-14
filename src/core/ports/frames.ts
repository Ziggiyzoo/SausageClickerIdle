export type FrameHandle = number

export type FrameScheduler = {
  /** Runs `cb` once with a monotonic timestamp in milliseconds. */
  request(cb: (nowMs: number) => void): FrameHandle
  cancel(handle: FrameHandle): void
}
