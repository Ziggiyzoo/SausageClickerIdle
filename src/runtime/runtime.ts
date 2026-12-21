import { add, fromNumber, isFinite, lt } from '../core/big/index.ts'
import type { Big } from '../core/big/index.ts'
import { GRILL_MASTER_ID, drainOutbox, restoreRng } from '../core/index.ts'
import { deepFreeze } from '../core/state/freeze.ts'
import type { Action, Core, DeriveContext, GameEvent, GameState } from '../core/index.ts'
import type { Platform, Unsubscribe } from '../core/ports/index.ts'
import { createSnapshotStore } from './store.ts'
import type { Store } from './store.ts'

export type RuntimeDeps = {
  readonly core: Pick<Core, 'config' | 'derive' | 'step' | 'apply' | 'initialState' | 'checkWin'>
  readonly platform: Platform
  readonly seed: number
  // Receives errors thrown by store and onEvents listeners. It must not throw. Listener errors are
  // reported rather than rethrown so that dispatch never fails for an action that was applied.
  readonly reportError: (error: unknown) => void
  // For a loaded save (Epic 7) or a test; defaults to a new game.
  readonly state?: GameState
}

// Dev builds only (architecture 10): none of this exists in core, and the runtime has it only when
// __DEBUG__ is true. Every hook sets state.debugUsed.
export type DebugHooks = {
  // Lets scripts/check-release-bundle.mjs prove these hooks are absent from a production build.
  readonly marker: typeof DEBUG_HOOKS_MARKER
  // 'full' goes through core.step; 'offline' needs settleOffline (Epic 6) and throws until then.
  skip(seconds: number, mode?: 'full' | 'offline'): void
  grantCash(amount: Big): void
  // An item id from config, or Grill Master's id.
  setLevel(id: string, level: number): void
}

export const DEBUG_HOOKS_MARKER = '__SC_DEBUG_HOOKS__'
// Dev-only bounds: past these a hook would only make state non-finite or spin for no reason.
// Rival events recur: at the fastest a start and an end every 70 s (half an EVENT_INTERVAL of 120 plus the
// shortest event, halved by the Tea Urn), so 1e6 s is about 28,600 boundaries, inside
// MAX_PENDING_PASSES passes of MAX_BOUNDARIES_PER_STEP. Raise it only with that sum. A skip above
// it is refused even while hidden, when no event would run.
export const MAX_DEBUG_SKIP_SECONDS = 1e6
export const MAX_DEBUG_LEVEL = 1e6

export type Runtime = Store & {
  debugHooks?: DebugHooks
  dispatch(action: Action): void
  onEvents(listener: (events: readonly GameEvent[]) => void): Unsubscribe
  start(): void
  stop(): void
}

const HIDDEN_WAKE_MS = 1000
// Each pass runs a full boundary cap, so this bounds a dispatch at passes * MAX_BOUNDARIES_PER_STEP
// boundaries. Past it the boundary chain is treated as a runaway handler, not as work to finish.
export const MAX_PENDING_PASSES = 100
// Constant so derive's memo stays warm. Entitlements do not affect income yet.
const DERIVE_CONTEXT: DeriveContext = { entitlements: new Set() }

// Time comes from Clock.monotonicNow only, never from the frame callback's timestamp or the wall
// clock, so a clock edit moves nothing and frame time needs no shared origin (architecture 7.1).
export const createRuntime = ({ core, platform, seed, state: initial, reportError }: RuntimeDeps): Runtime => {
  const { TICK_MS, MAX_STEPS_PER_FRAME, PUBLISH_MS } = core.config.balance
  const { clock, frames, timers, lifecycle } = platform

  let state = initial ?? core.initialState(seed)
  // A loaded state carries its own streams; the seed only starts a new game.
  let rng = initial === undefined ? platform.rng.fromSeed(seed) : restoreRng(initial.rng)
  let accMs = 0
  // A NaN or infinite reading would poison the carried gap for good, so it is refused at the source.
  const finiteNow = (): number => {
    const now = clock.monotonicNow()
    if (!Number.isFinite(now)) throw new Error(`monotonicNow returned ${String(now)}; the clock must be finite`)
    return now
  }
  // A failed read stops the loop: later reads would likely fail too and the gap is unknown.
  const readClock = (): number => {
    try {
      return finiteNow()
    } catch (error) {
      halt()
      throw error
    }
  }
  let lastWake = finiteNow()
  let lastPublish = lastWake
  let running = false
  let hidden = false
  let frameHandle: number | undefined
  let timerHandle: number | undefined
  let unsubscribe: Unsubscribe[] = []
  const eventListeners = new Set<(events: readonly GameEvent[]) => void>()
  let queued: GameEvent[] = []

  const snapshotOf = (s: GameState) => ({ state: s, derived: core.derive(s, DERIVE_CONTEXT) })
  const { store, publish } = createSnapshotStore(snapshotOf(state), reportError)
  let published = state

  // A failed core call may have advanced the generator past state.rng; rebuild it from the state.
  const guarded = (fn: () => GameState): void => {
    try {
      state = fn()
    } catch (error) {
      rng = restoreRng(state.rng)
      halt()
      throw error
    }
    const drained = drainOutbox(state)
    state = drained.state
    if (drained.events.length > 0) queued.push(...drained.events)
  }

  const stepBy = (seconds: number) => guarded(() => core.step(state, seconds, rng))

  // Whole ticks up to the cap, then one exact step for any larger remainder: a stall costs one
  // step, never a spiral (architecture 7.1).
  const advance = (now: number, mode: 'ticks' | 'exact') => {
    accMs += Math.max(0, now - lastWake)
    lastWake = Math.max(lastWake, now)
    if (mode === 'ticks') {
      for (let n = 0; accMs >= TICK_MS && n < MAX_STEPS_PER_FRAME; n++) {
        stepBy(TICK_MS / 1000)
        accMs -= TICK_MS
      }
      if (accMs < TICK_MS) return
    }
    if (accMs > 0) {
      // Cleared only after the step succeeds, so a failed step does not lose the gap.
      stepBy(accMs / 1000)
      accMs = 0
    }
  }

  const flushEvents = () => {
    if (queued.length === 0) return
    const events = queued
    queued = []
    for (const listener of [...eventListeners]) {
      try {
        listener(events)
      } catch (error) {
        reportError(error)
      }
    }
  }

  const publishIfDue = (now: number, force: boolean) => {
    if (state === published) return
    if (!force && now - lastPublish < PUBLISH_MS) return
    const next = snapshotOf(state)
    published = state
    lastPublish = now
    publish(next)
  }

  const settle = (now: number, force: boolean) => {
    // Events go out even when snapshotOf throws (a core failure, which still surfaces).
    try {
      publishIfDue(now, force)
    } finally {
      flushEvents()
    }
  }

  const wake = () => {
    const now = readClock()
    advance(now, 'ticks')
    settle(now, false)
  }

  const onFrame = () => {
    frameHandle = undefined
    try {
      wake()
    } finally {
      // A subscriber may have hidden and shown the page during wake, which already requested a frame.
      if (running && !hidden && frameHandle === undefined) frameHandle = frames.request(onFrame)
    }
  }

  const onTimer = () => {
    timerHandle = undefined
    try {
      wake()
    } finally {
      if (running && hidden && timerHandle === undefined) timerHandle = timers.after(HIDDEN_WAKE_MS, onTimer)
    }
  }

  // The core carries `pending` time when a step stopped at the boundary cap; an action must see
  // the state at the end of that time, so finish it first (architecture 7.1).
  const finishPending = () => {
    for (let pass = 0; state.pending > 0; pass++) {
      if (pass === MAX_PENDING_PASSES) {
        halt()
        throw new Error(`pending time did not clear after ${MAX_PENDING_PASSES} steps; no action applied`)
      }
      stepBy(0)
    }
  }

  const dispatch = (action: Action) => {
    const now = readClock()
    advance(now, 'exact')
    finishPending()
    guarded(() => core.apply(state, action))
    settle(now, true)
  }

  const cancelWakeups = () => {
    if (frameHandle !== undefined) frames.cancel(frameHandle)
    if (timerHandle !== undefined) timers.cancel(timerHandle)
    frameHandle = undefined
    timerHandle = undefined
  }

  function halt() {
    running = false
    cancelWakeups()
    for (const off of unsubscribe) off()
    unsubscribe = []
  }

  // Settles to now first, like dispatch, so a debug change lands on a current state. debugUsed is
  // marked before anything can fail (settling a clock gap steps the core too), and the publish is
  // in a finally so a failed change still shows it.
  const debugChange = (change: () => void) => {
    if (!running) throw new Error('debug hooks need a running runtime (it is stopped or has failed)')
    const now = readClock()
    try {
      guarded(() => marked(state))
      advance(now, 'exact')
      finishPending()
      change()
    } finally {
      settle(now, true)
    }
  }
  const marked = (next: GameState): GameState => deepFreeze({ ...next, debugUsed: true, revision: next.revision + 1 })

  const debugHooks: DebugHooks = {
    marker: DEBUG_HOOKS_MARKER,
    skip: (seconds, mode = 'full') => {
      if (mode !== 'full' && mode !== 'offline') throw new RangeError(`unknown skip mode "${String(mode)}"`)
      if (mode === 'offline') throw new Error('offline skip needs settleOffline, which arrives with Epic 6')
      if (!Number.isFinite(seconds) || seconds < 0 || seconds > MAX_DEBUG_SKIP_SECONDS)
        throw new RangeError(`skip needs a finite number of seconds from 0 to ${MAX_DEBUG_SKIP_SECONDS}`)
      debugChange(() => {
        stepBy(seconds)
        finishPending()
      })
    },
    grantCash: (amount) => {
      if (!isFinite(amount) || lt(amount, fromNumber(0)))
        throw new RangeError('grantCash needs a finite amount, 0 or more')
      debugChange(() => {
        const cash = add(state.cash, amount)
        if (!isFinite(cash)) throw new RangeError('that grant would make Cash too large')
        guarded(() => marked({ ...state, cash }))
      })
    },
    setLevel: (id, level) => {
      const known = id === GRILL_MASTER_ID || core.config.items.some((item) => item.id === id)
      if (!known) throw new RangeError(`unknown item id "${id}"`)
      if (!Number.isInteger(level) || level < 0 || level > MAX_DEBUG_LEVEL)
        throw new RangeError(`setLevel needs a whole number from 0 to ${MAX_DEBUG_LEVEL}`)
      debugChange(() =>
        guarded(() => {
          if (id === GRILL_MASTER_ID) return core.checkWin(marked({ ...state, grillMaster: level }))
          // 0 removes the entry so the state matches one that never owned the item.
          const owned = Object.fromEntries(Object.entries(state.owned).filter(([key]) => key !== id))
          return core.checkWin(marked({ ...state, owned: level === 0 ? owned : { ...owned, [id]: level } }))
        }),
      )
    },
  }

  return {
    ...store,
    ...(__DEBUG__ ? { debugHooks } : {}),
    dispatch,
    onEvents: (listener) => {
      const entry = (events: readonly GameEvent[]) => listener(events)
      eventListeners.add(entry)
      return () => void eventListeners.delete(entry)
    },
    start: () => {
      if (running) return
      // Read first so a bad clock leaves nothing to unwind.
      lastWake = readClock()
      running = true
      hidden = false
      lastPublish = lastWake
      accMs = 0
      unsubscribe = [
        lifecycle.onHidden(() => {
          if (hidden) return
          hidden = true
          cancelWakeups()
          timerHandle = timers.after(HIDDEN_WAKE_MS, onTimer)
          dispatch({ type: 'setAttention', on: false })
        }),
        lifecycle.onVisible(() => {
          if (!hidden) return
          hidden = false
          cancelWakeups()
          frameHandle = frames.request(onFrame)
          dispatch({ type: 'setAttention', on: true })
        }),
      ]
      frameHandle = frames.request(onFrame)
      // Visible at start: the Lifecycle port has no visibility query, so the shell assumes it.
      guarded(() => core.apply(state, { type: 'setAttention', on: true }))
      settle(lastWake, true)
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
        settle(lastWake, true)
        throw error
      }
      settle(now, true)
    },
  }
}
