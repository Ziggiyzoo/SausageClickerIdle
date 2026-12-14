import type { Clock } from '../../core/ports/index.ts'

export type FakeClock = Clock & {
  /** Moves both clocks forward, as real time does. */
  advance(ms: number): void
  /** Moves the wall clock alone, as a system clock edit does. */
  setWall(ms: number): void
}

const finite = (name: string, ms: number) => {
  if (!Number.isFinite(ms)) throw new RangeError(`${name} needs a finite number, got ${String(ms)}`)
  return ms
}

export const createFakeClock = ({ wall = 0, monotonic = 0 }: { wall?: number; monotonic?: number } = {}): FakeClock => {
  let wallMs = finite('wall', wall)
  let monoMs = finite('monotonic', monotonic)
  return {
    wallNow: () => wallMs,
    monotonicNow: () => monoMs,
    advance: (ms) => {
      if (!Number.isFinite(ms) || ms < 0)
        throw new RangeError(`advance needs a finite, non-negative ms, got ${String(ms)}`)
      wallMs += ms
      monoMs += ms
    },
    setWall: (ms) => {
      wallMs = finite('setWall', ms)
    },
  }
}
