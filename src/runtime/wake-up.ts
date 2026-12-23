import type { Platform } from '../core/ports/index.ts'
import type { RuntimeCore, StepLoop } from './step-loop.ts'

const HIDDEN_WAKE_MS = 1000

export type WakeUpDeps = {
  readonly core: RuntimeCore
  readonly platform: Platform
  readonly step: StepLoop
  // The save's `highWater` for a loaded game; undefined for a new one.
  readonly loadedHighWater: number | undefined
  readonly finiteNow: () => number
  // Stops the runtime after a failed clock read.
  readonly halt: () => void
  readonly isRunning: () => boolean
  readonly isHidden: () => boolean
}

// How the runtime wakes, reads the clocks and moves `highWater`: the frame and timer wake-ups, the wall gap that
// decides an absence, and the monotonic time played live since `highWater` last moved.
export const createWakeUps = ({
  core,
  platform,
  step,
  loadedHighWater,
  finiteNow,
  halt,
  isRunning,
  isHidden,
}: WakeUpDeps) => {
  const { clock, frames, timers } = platform

  // A failed read stops the loop: later reads would likely fail too and the gap is unknown.
  const readClock = (): number => {
    try {
      return finiteNow()
    } catch (error) {
      halt()
      throw error
    }
  }
  // A loaded game's gap is settled once, at its first start; a restart of the same runtime drops its stopped gap.
  let highWater: number | null = loadedHighWater ?? null
  let pendingLoad = loadedHighWater !== undefined
  // Monotonic ms run live (stepped or carried in accMs) since highWater last moved: wakes whose reading is behind,
  // equal or not finite, and any before a loaded game's first start. It comes off the next wall gap (ADR-9).
  // Saved by folding it into the `highWater` a save stores (`getSaveInput`), so the envelope needs no extra field.
  let steppedSinceAnchorMs = 0
  const moveHighWater = (next: number | null) => {
    if (next !== highWater) steppedSinceAnchorMs = 0
    highWater = next
  }
  let frameHandle: number | undefined
  let timerHandle: number | undefined

  const readGuard = () => core.clockGuard.read(highWater, clock.wallNow(), steppedSinceAnchorMs / 1000)

  // Only a wall gap above BACKGROUND_MAX_GAP_SECONDS is an absence; anything within it is stepped at full rate on
  // the monotonic clock. A hidden tab therefore never looks away only while its wakes arrive within that limit.
  // highWater moves after the settle succeeds, so a failed settle does not swallow the absence.
  const catchUp = (now: number, mode: 'ticks' | 'exact') => {
    // Before the first start of a loaded game its gap since highWater belongs to start(); moving highWater here
    // would swallow it.
    const liveMs = Math.max(0, now - step.lastWake())
    if (pendingLoad) {
      step.advance(now, mode)
      steppedSinceAnchorMs += liveMs
      return
    }
    const reading = readGuard()
    if (core.clockGuard.isAway(reading.wallGapSeconds)) step.settleAway(reading.wallGapSeconds, now)
    else {
      step.advance(now, mode)
      steppedSinceAnchorMs += liveMs
    }
    moveHighWater(reading.highWater)
  }

  const wake = () => {
    const now = readClock()
    catchUp(now, 'ticks')
    // A welcome-back listener must read the credited state, not the one the publish throttle held back.
    step.settle(now, step.hasOffers())
  }

  // pagehide and hidden stamp highWater (architecture 7.2); the autosave subscribes to the checkpoint that follows.
  const stamp = () => {
    const now = readClock()
    catchUp(now, 'exact')
    step.settle(now, true)
  }

  const onFrame = () => {
    frameHandle = undefined
    try {
      wake()
    } finally {
      // A subscriber may have hidden and shown the page during wake, which already requested a frame.
      if (isRunning() && !isHidden() && frameHandle === undefined) frameHandle = frames.request(onFrame)
    }
  }

  const onTimer = () => {
    timerHandle = undefined
    try {
      wake()
    } finally {
      if (isRunning() && isHidden() && timerHandle === undefined) timerHandle = timers.after(HIDDEN_WAKE_MS, onTimer)
    }
  }

  return {
    readClock,
    readGuard,
    catchUp,
    stamp,
    scheduleFrame: () => {
      frameHandle = frames.request(onFrame)
    },
    scheduleTimer: () => {
      timerHandle = timers.after(HIDDEN_WAKE_MS, onTimer)
    },
    cancelWakeups: () => {
      if (frameHandle !== undefined) frames.cancel(frameHandle)
      if (timerHandle !== undefined) timers.cancel(timerHandle)
      frameHandle = undefined
      timerHandle = undefined
    },
    // The first start of a loaded game settles its gap since highWater, whatever its length (architecture 7.2).
    finishLoad: (reading: ReturnType<typeof readGuard>) => {
      if (pendingLoad && reading.wallGapSeconds > 0) step.settleAway(reading.wallGapSeconds, step.lastWake())
      pendingLoad = false
      moveHighWater(reading.highWater)
    },
    // A new anchor: the live-play credit against the old one is dropped.
    anchorAt: (wall: number) => {
      steppedSinceAnchorMs = 0
      moveHighWater(wall)
    },
    getHighWater: () => highWater,
    saveHighWater: () => (highWater === null ? null : highWater + steppedSinceAnchorMs),
  }
}

export type WakeUps = ReturnType<typeof createWakeUps>
