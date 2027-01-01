import type { Action, ApplyResult, GameEvent, GameState, OfflineSummary } from '../core/index.ts'
import type { Platform, Unsubscribe } from '../core/ports/index.ts'
import { createDebugHooks } from './debug-hooks.ts'
import type { DebugHooks } from './debug-hooks.ts'
import { createStepLoop } from './step-loop.ts'
import type { RuntimeCore } from './step-loop.ts'
import type { Store } from './store.ts'
import { createWakeUps } from './wake-up.ts'

export type RuntimeDeps = {
  readonly core: RuntimeCore
  readonly platform: Platform
  readonly seed: number
  // Receives errors thrown by store and onEvents listeners. It must not throw. Listener errors are
  // reported rather than rethrown so that dispatch never fails for an action that was applied.
  readonly reportError: (error: unknown) => void
  // For a loaded save (Epic 7) or a test; defaults to a new game.
  readonly state?: GameState
  // The save's `highWater` (epoch ms), for a loaded game: the first start settles the gap since it offline, whatever
  // its length (architecture 7.2). `bootGame` supplies it from the loaded save (Story 7.2). Omitted for a new game.
  readonly highWater?: number
}

// A moment at which the game should be written (architecture 9.2). `hidden` and `pagehide` fire after the runtime has
// settled, cleared attention and stamped highWater, so `getSaveInput` gives what to store. `beforeAction` fires on the
// state settled to now. Autosave previews Move on and reward claims on that state without the live RNG. It saves before
// Move on replaces the state and after a reward claim applies.
export type Checkpoint =
  | { readonly reason: 'hidden' }
  | { readonly reason: 'pagehide' }
  | { readonly reason: 'beforeAction'; readonly action: Action }

export type Runtime = Store & {
  debugHooks?: DebugHooks
  // Why the action changed nothing, or 'ok' (Story 10.2): the screen tells the player a click was capped or a buy was short.
  dispatch(action: Action): ApplyResult
  onEvents(listener: (events: readonly GameEvent[]) => void): Unsubscribe
  // Listener errors are reported, never thrown: a failed save must not fail the action or the lifecycle handler.
  onCheckpoint(listener: (checkpoint: Checkpoint) => void): Unsubscribe
  // Told once, with the error, when a core failure halts the runtime; not for stop(). Nothing the failed pass reached is
  // published or delivered, and a halted runtime saves nothing. Listener errors are reported, never thrown.
  onFailure(listener: (error: unknown) => void): Unsubscribe
  // What a save stores: the latest state (not the one the publish throttle may hold back) and the highWater to write.
  // That is highWater plus the monotonic time played live since it last moved (ADR-9), which only differs after a wall
  // clock reading that was behind: a load settles the wall gap since this value, so the interval already played
  // is not credited a second time. Null only if no wall reading was ever taken.
  getSaveInput(): { readonly state: GameState; readonly highWater: number | null }
  // False before start, after stop and after a core failure halted the loop: a save must not be written for such a runtime.
  isRunning(): boolean
  // Called once per absence that credited at least WELCOME_BACK_MIN_SECONDS and earned Cash (the screen is Story 6.3 and Epic 10).
  // A loaded game's absence is settled inside start(), so subscribe before it.
  onWelcomeBack(listener: (summary: OfflineSummary) => void): Unsubscribe
  // Called once per qualifying absence (credited at least WELCOME_BACK_MIN_SECONDS) that earned Shares and no Cash, which makes
  // no welcome-back record (issue 152). It reports a settlement already applied and is never saved; subscribe before start().
  onAwayNotice(listener: (summary: OfflineSummary) => void): Unsubscribe
  // The largest wall reading accepted so far, epoch ms; what a save stores. Never decreases (architecture 8.3).
  getHighWater(): number | null
  start(): void
  stop(): void
}

// Time between frames comes from Clock.monotonicNow only, never from the frame callback's timestamp, so frame time
// needs no shared origin (architecture 7.1). The wall clock is read for one thing: the gap that decides an absence (and
// the highWater it moves), which the clock guard bounds (architecture 8.3, Story 6.2); a clock edit does move that.
export const createRuntime = ({
  core,
  platform,
  seed,
  state: initial,
  highWater: loadedHighWater,
  reportError,
}: RuntimeDeps): Runtime => {
  if (loadedHighWater !== undefined && !Number.isFinite(loadedHighWater))
    throw new RangeError(`highWater must be a finite number, got ${String(loadedHighWater)}`)
  const { clock, lifecycle } = platform

  let running = false
  let hidden = false
  let unsubscribe: Unsubscribe[] = []
  const checkpointListeners = new Set<(checkpoint: Checkpoint) => void>()
  const failureListeners = new Set<(error: unknown) => void>()

  // A NaN or infinite reading would poison the carried gap for good, so it is refused at the source.
  const finiteNow = (): number => {
    const now = clock.monotonicNow()
    if (!Number.isFinite(now)) throw new Error(`monotonicNow returned ${String(now)}; the clock must be finite`)
    return now
  }

  // `halt` is a hoisted declaration but reads `wake`, assigned after `step`: neither may call it while being built.
  const step = createStepLoop({ core, platform, seed, state: initial, reportError, finiteNow, halt: fail })
  const wake = createWakeUps({
    core,
    platform,
    step,
    loadedHighWater,
    finiteNow,
    halt: fail,
    isRunning: () => running,
    isHidden: () => hidden,
  })

  const checkpoint = (point: Checkpoint) => {
    for (const listener of [...checkpointListeners]) {
      try {
        listener(point)
      } catch (error) {
        reportError(error)
      }
    }
  }

  const dispatch = (action: Action): ApplyResult => {
    const now = wake.readClock()
    wake.catchUp(now, 'exact')
    step.finishPending()
    checkpoint({ reason: 'beforeAction', action })
    let result: ApplyResult = 'ok'
    step.guarded(() => {
      const applied = core.applyResult(step.state(), action, step.rng())
      result = applied.result
      return applied.state
    })
    step.settle(now, true)
    return result
  }

  // A core failure (a step that throws, pending time that never clears, a bad clock reading) stops the loop and tells the
  // listeners once. What the failed pass reached is neither published nor delivered, because that state may be the cause
  // (Story 10.1): the shell says the game has stopped, and the last save is not overwritten (a stopped runtime does not save).
  function fail(error: unknown) {
    const wasRunning = running
    halt()
    if (!wasRunning) return
    for (const listener of [...failureListeners]) {
      try {
        listener(error)
      } catch (listenerError) {
        reportError(listenerError)
      }
    }
  }

  function halt() {
    running = false
    wake.cancelWakeups()
    for (const off of unsubscribe) off()
    unsubscribe = []
  }

  return {
    ...step.store,
    ...(__DEBUG__ ? { debugHooks: createDebugHooks({ core, clock, step, wake, isRunning: () => running }) } : {}),
    dispatch,
    onCheckpoint: (listener) => {
      const entry = (point: Checkpoint) => listener(point)
      checkpointListeners.add(entry)
      return () => void checkpointListeners.delete(entry)
    },
    onFailure: (listener) => {
      const entry = (error: unknown) => listener(error)
      failureListeners.add(entry)
      return () => void failureListeners.delete(entry)
    },
    getSaveInput: () => ({ state: step.state(), highWater: wake.saveHighWater() }),
    isRunning: () => running,
    onEvents: step.onEvents,
    onWelcomeBack: step.onWelcomeBack,
    onAwayNotice: step.onAwayNotice,
    getHighWater: wake.getHighWater,
    start: () => {
      if (running) return
      // Both clocks are read before anything is subscribed or scheduled, so a bad clock leaves nothing to unwind.
      step.setLastWake(wake.readClock())
      const reading = wake.readGuard()
      // The page may already be hidden (a tab opened in the background), and then no onHidden will come.
      hidden = lifecycle.isHidden()
      running = true
      step.beginRun()
      unsubscribe = [
        lifecycle.onHidden(() => {
          if (hidden) return
          hidden = true
          wake.cancelWakeups()
          wake.scheduleTimer()
          dispatch({ type: 'setAttention', on: false })
          checkpoint({ reason: 'hidden' })
        }),
        lifecycle.onPageHide(() => {
          if (!running) return
          wake.stamp()
          checkpoint({ reason: 'pagehide' })
        }),
        lifecycle.onVisible(() => {
          if (!hidden) return
          hidden = false
          wake.cancelWakeups()
          wake.scheduleFrame()
          dispatch({ type: 'setAttention', on: true })
        }),
      ]
      if (hidden) wake.scheduleTimer()
      else wake.scheduleFrame()
      step.guarded(() => core.apply(step.state(), { type: 'setAttention', on: !hidden }))
      wake.finishLoad(reading)
      step.settle(step.lastWake(), true)
    },
    // Publishes what the throttle held back, so a stopped runtime does not leave the UI behind its
    // state. A runtime that already failed (halt ran) publishes nothing: its state may be the cause.
    // On a bad clock it still publishes at the last good time, then rethrows: the state is sound.
    stop: () => {
      if (!running) return
      halt()
      let now: number
      try {
        now = finiteNow()
      } catch (error) {
        step.settle(step.lastWake(), true)
        throw error
      }
      step.settle(now, true)
    },
  }
}
