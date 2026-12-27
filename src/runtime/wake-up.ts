import type { Platform } from '../core/ports/index.ts'
import type { RuntimeCore, StepLoop } from './step-loop.ts'

const HIDDEN_WAKE_MS = 1000

export type WakeUpDeps = {
  readonly core: RuntimeCore
  readonly platform: Platform
  readonly step: StepLoop
  readonly loadedHighWater: number | undefined
  readonly finiteNow: () => number
  readonly halt: (error: unknown) => void
  readonly isRunning: () => boolean
  readonly isHidden: () => boolean
}

// This module owns `highWater` and the wake-ups; the step loop owns the state.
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
      halt(error)
      throw error
    }
  }
  // A loaded game's gap is settled once, at its first start.
  let highWater: number | null = loadedHighWater ?? null
  let pendingLoad = loadedHighWater !== undefined
  // Monotonic ms run live (stepped, or carried by the step loop) since highWater last moved: wakes whose reading is
  // behind, equal or not finite, and any before a loaded game's first start. It comes off the next wall gap (ADR-9).
  // Saved by folding it into the `highWater` a save stores (`saveHighWater`), so the envelope needs no extra field.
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
    // Must run after start()'s setAttention apply and before its first settle. settleAway reads step.lastWake(), and
    // moveHighWater goes last so a loaded game's gap is credited before highWater moves. `reading` is taken by start()
    // before anything is subscribed, so a bad clock leaves nothing to unwind.
    finishLoad: (reading: ReturnType<typeof readGuard>) => {
      if (pendingLoad && reading.wallGapSeconds > 0) step.settleAway(reading.wallGapSeconds, step.lastWake())
      pendingLoad = false
      moveHighWater(reading.highWater)
    },
    anchorAt: (wall: number) => {
      steppedSinceAnchorMs = 0
      moveHighWater(wall)
    },
    getHighWater: () => highWater,
    saveHighWater: () => (highWater === null ? null : highWater + steppedSinceAnchorMs),
  }
}

export type WakeUps = ReturnType<typeof createWakeUps>
