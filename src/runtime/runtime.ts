import { add, fromNumber, isFinite, lt } from '../core/big/index.ts'
import type { Big } from '../core/big/index.ts'
import { GRILL_MASTER_ID, drainOutbox, restoreRng } from '../core/index.ts'
import { deepFreeze } from '../core/state/freeze.ts'
import type { Action, Core, GameEvent, GameState, OfflineSummary } from '../core/index.ts'
import type { Platform, Unsubscribe } from '../core/ports/index.ts'
import { createSnapshotStore } from './store.ts'
import type { Store } from './store.ts'

export type RuntimeDeps = {
  readonly core: Pick<
    Core,
    | 'config'
    | 'derive'
    | 'context'
    | 'step'
    | 'apply'
    | 'applyResult'
    | 'initialState'
    | 'checkWin'
    | 'settleOffline'
    | 'clockGuard'
  >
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

// Dev builds only (architecture 10): none of this exists in core, and the runtime has it only when
// __DEBUG__ is true. Every hook sets state.debugUsed.
export type DebugHooks = {
  // Lets scripts/check-release-bundle.mjs prove these hooks are absent from a production build.
  readonly marker: typeof DEBUG_HOOKS_MARKER
  // 'full' goes through core.step; 'offline' goes through core.settleOffline as an absence of that length and
  // returns what it credited (so the cap shows); a full skip returns nothing.
  skip(seconds: number, mode?: 'full' | 'offline'): OfflineSummary | undefined
  // Claims the pending welcome-back x2 with a band the caller picks: Throws and leaves the run unmarked when the core refuses.
  claimWelcomeBack(band: string): void
  // Claims the before-you-go boost for the next absence with a band the caller picks. Throws, leaving the run unmarked,
  // when the core refuses (a boost already waiting, or the shared cooldown running).
  claimBeforeYouGo(band: string): void
  grantCash(amount: Big): void
  // An item id from config, or Grill Master's id.
  setLevel(id: string, level: number): void
  // Moves highWater to the wall clock now and drops the live-play credit against it, so a clock that was set far back or
  // forward stops being measured against the old mark. Sets debugUsed. A gap already open is credited first, as for any
  // hook; the absence after it is measured from now.
  resetHighWater(): void
}

export const DEBUG_HOOKS_MARKER = '__SC_DEBUG_HOOKS__'
// Dev-only bounds: past these a hook would only make state non-finite or spin for no reason.
// Rival events recur: at the fastest a start and an end every 70 s (half an EVENT_INTERVAL of 120 plus the
// shortest event, halved by the Tea Urn), so 1e6 s is about 28,600 boundaries, inside
// MAX_PENDING_PASSES passes of MAX_BOUNDARIES_PER_STEP. Raise it only with that sum. A skip above
// it is refused even while hidden, when no event would run.
export const MAX_DEBUG_SKIP_SECONDS = 1e6
export const MAX_DEBUG_LEVEL = 1e6
const CLAIM_REFUSALS: Readonly<Record<string, string>> = {
  unknown: 'that is not a band',
  noOffer: 'no welcome-back offer is pending',
  claimed: 'the offer is already claimed',
  cooldown: 'the mini-game cooldown is running',
}
const BOOST_REFUSALS: Readonly<Record<string, string>> = {
  unknown: CLAIM_REFUSALS.unknown!,
  claimed: 'a before-you-go boost is already waiting for the next absence',
  cooldown: CLAIM_REFUSALS.cooldown!,
}

// A moment at which the game should be written (architecture 9.2). `hidden` and `pagehide` fire after the runtime has
// settled, cleared attention and stamped highWater, so `getSaveInput` gives what to store. `beforeAction` fires on the
// state settled to now, before the action is applied: a listener that wants the state a Move on is about to leave
// reads it here, because the `beforeMoveOn` event is only delivered after the move.
export type Checkpoint =
  | { readonly reason: 'hidden' }
  | { readonly reason: 'pagehide' }
  | { readonly reason: 'beforeAction'; readonly action: Action }

export type Runtime = Store & {
  debugHooks?: DebugHooks
  dispatch(action: Action): void
  onEvents(listener: (events: readonly GameEvent[]) => void): Unsubscribe
  // Listener errors are reported, never thrown: a failed save must not fail the action or the lifecycle handler.
  onCheckpoint(listener: (checkpoint: Checkpoint) => void): Unsubscribe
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
  // The largest wall reading accepted so far, epoch ms; what a save stores. Never decreases (architecture 8.3).
  getHighWater(): number | null
  start(): void
  stop(): void
}

const HIDDEN_WAKE_MS = 1000
// Each pass runs a full boundary cap, so this bounds a dispatch at passes * MAX_BOUNDARIES_PER_STEP
// boundaries. Past it the boundary chain is treated as a runaway handler, not as work to finish.
export const MAX_PENDING_PASSES = 100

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
  let lastPublish = lastWake
  let running = false
  let hidden = false
  let frameHandle: number | undefined
  let timerHandle: number | undefined
  let unsubscribe: Unsubscribe[] = []
  const eventListeners = new Set<(events: readonly GameEvent[]) => void>()
  let queued: GameEvent[] = []
  const welcomeListeners = new Set<(summary: OfflineSummary) => void>()
  let offers: OfflineSummary[] = []
  const checkpointListeners = new Set<(checkpoint: Checkpoint) => void>()

  const snapshotOf = (s: GameState) => ({ state: s, derived: core.derive(s, core.context()) })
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

  const flushOffers = () => {
    if (offers.length === 0) return
    const summaries = offers
    offers = []
    for (const summary of summaries)
      for (const listener of [...welcomeListeners]) {
        try {
          listener(summary)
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
      try {
        flushEvents()
      } finally {
        flushOffers()
      }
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

  // Offline credit for an absence: the settle replaces stepping, so the carried monotonic gap is covered by it
  // and dropped (architecture 7.1). `pending` is finished first, as dispatch does, because the settle ignores it.
  const settleAway = (seconds: number, now: number): OfflineSummary | undefined => {
    finishPending()
    let summary: OfflineSummary | undefined
    guarded(() => {
      const settled = core.settleOffline(state, seconds)
      summary = settled.summary
      return settled.state
    })
    accMs = 0
    lastWake = Math.max(lastWake, now)
    // Identity, not value: the settle puts this exact summary in the record, so cloning it would silence every offer.
    if (summary !== undefined && state.welcomeBack?.summary === summary) offers.push(summary)
    return summary
  }

  // Only a wall gap above BACKGROUND_MAX_GAP_SECONDS is an absence; anything within it is stepped at full rate on
  // the monotonic clock. A hidden tab therefore never looks away only while its wakes arrive within that limit.
  // highWater moves after the settle succeeds, so a failed settle does not swallow the absence.
  const catchUp = (now: number, mode: 'ticks' | 'exact') => {
    // Before the first start of a loaded game its gap since highWater belongs to start(); moving highWater here
    // would swallow it.
    const liveMs = Math.max(0, now - lastWake)
    if (pendingLoad) {
      advance(now, mode)
      steppedSinceAnchorMs += liveMs
      return
    }
    const reading = core.clockGuard.read(highWater, clock.wallNow(), steppedSinceAnchorMs / 1000)
    if (core.clockGuard.isAway(reading.wallGapSeconds)) settleAway(reading.wallGapSeconds, now)
    else {
      advance(now, mode)
      steppedSinceAnchorMs += liveMs
    }
    moveHighWater(reading.highWater)
  }

  const wake = () => {
    const now = readClock()
    catchUp(now, 'ticks')
    // A welcome-back listener must read the credited state, not the one the publish throttle held back.
    settle(now, offers.length > 0)
  }

  const checkpoint = (point: Checkpoint) => {
    for (const listener of [...checkpointListeners]) {
      try {
        listener(point)
      } catch (error) {
        reportError(error)
      }
    }
  }

  // pagehide and hidden stamp highWater (architecture 7.2); the autosave subscribes to the checkpoint that follows.
  const stamp = () => {
    const now = readClock()
    catchUp(now, 'exact')
    settle(now, true)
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

  const dispatch = (action: Action) => {
    const now = readClock()
    catchUp(now, 'exact')
    finishPending()
    checkpoint({ reason: 'beforeAction', action })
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
      catchUp(now, 'exact')
      finishPending()
      change()
    } finally {
      settle(now, true)
    }
  }
  const marked = (next: GameState): GameState => deepFreeze({ ...next, debugUsed: true, revision: next.revision + 1 })

  const claim = (
    type: 'claimWelcomeBack' | 'claimBeforeYouGo',
    band: string,
    refusals: Readonly<Record<string, string>>,
  ): void => {
    if (!running) throw new Error('debug hooks need a running runtime (it is stopped or has failed)')
    const now = readClock()
    let refusal: string | undefined
    try {
      catchUp(now, 'exact')
      finishPending()
      const tried = core.applyResult(state, { type, band })
      if (tried.result === 'ok') guarded(() => marked(tried.state))
      else refusal = refusals[tried.result] ?? `refused (${tried.result})`
    } finally {
      settle(now, true)
    }
    if (refusal !== undefined) throw new Error(`Cannot claim: ${refusal}`)
  }

  const debugHooks: DebugHooks = {
    marker: DEBUG_HOOKS_MARKER,
    skip: (seconds, mode = 'full') => {
      if (mode !== 'full' && mode !== 'offline') throw new RangeError(`unknown skip mode "${String(mode)}"`)
      if (!Number.isFinite(seconds) || seconds < 0 || seconds > MAX_DEBUG_SKIP_SECONDS)
        throw new RangeError(`skip needs a finite number of seconds from 0 to ${MAX_DEBUG_SKIP_SECONDS}`)
      // An offline skip is a simulated absence: it moves neither the clocks nor highWater, only the state.
      let summary: OfflineSummary | undefined
      debugChange(() => {
        if (mode === 'offline') summary = settleAway(seconds, lastWake)
        else {
          stepBy(seconds)
          finishPending()
        }
      })
      return summary
    },
    claimWelcomeBack: (band) => claim('claimWelcomeBack', band, CLAIM_REFUSALS),
    claimBeforeYouGo: (band) => claim('claimBeforeYouGo', band, BOOST_REFUSALS),
    grantCash: (amount) => {
      if (!isFinite(amount) || lt(amount, fromNumber(0)))
        throw new RangeError('grantCash needs a finite amount, 0 or more')
      debugChange(() => {
        const cash = add(state.cash, amount)
        if (!isFinite(cash)) throw new RangeError('that grant would make Cash too large')
        guarded(() => marked({ ...state, cash }))
      })
    },
    resetHighWater: () => {
      debugChange(() => {
        const wall = clock.wallNow()
        if (!Number.isFinite(wall)) throw new RangeError(`the wall clock read ${String(wall)}; it must be finite`)
        steppedSinceAnchorMs = 0
        moveHighWater(wall)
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
    onCheckpoint: (listener) => {
      const entry = (point: Checkpoint) => listener(point)
      checkpointListeners.add(entry)
      return () => void checkpointListeners.delete(entry)
    },
    getSaveInput: () => ({ state, highWater: highWater === null ? null : highWater + steppedSinceAnchorMs }),
    isRunning: () => running,
    onEvents: (listener) => {
      const entry = (events: readonly GameEvent[]) => listener(events)
      eventListeners.add(entry)
      return () => void eventListeners.delete(entry)
    },
    onWelcomeBack: (listener) => {
      const entry = (summary: OfflineSummary) => listener(summary)
      welcomeListeners.add(entry)
      return () => void welcomeListeners.delete(entry)
    },
    getHighWater: () => highWater,
    start: () => {
      if (running) return
      // Both clocks are read before anything is subscribed or scheduled, so a bad clock leaves nothing to unwind.
      lastWake = readClock()
      const reading = core.clockGuard.read(highWater, clock.wallNow(), steppedSinceAnchorMs / 1000)
      // The page may already be hidden (a tab opened in the background), and then no onHidden will come.
      hidden = lifecycle.isHidden()
      running = true
      lastPublish = lastWake
      accMs = 0
      unsubscribe = [
        lifecycle.onHidden(() => {
          if (hidden) return
          hidden = true
          cancelWakeups()
          timerHandle = timers.after(HIDDEN_WAKE_MS, onTimer)
          dispatch({ type: 'setAttention', on: false })
          checkpoint({ reason: 'hidden' })
        }),
        lifecycle.onPageHide(() => {
          if (!running) return
          stamp()
          checkpoint({ reason: 'pagehide' })
        }),
        lifecycle.onVisible(() => {
          if (!hidden) return
          hidden = false
          cancelWakeups()
          frameHandle = frames.request(onFrame)
          dispatch({ type: 'setAttention', on: true })
        }),
      ]
      if (hidden) timerHandle = timers.after(HIDDEN_WAKE_MS, onTimer)
      else frameHandle = frames.request(onFrame)
      guarded(() => core.apply(state, { type: 'setAttention', on: !hidden }))
      if (pendingLoad && reading.wallGapSeconds > 0) settleAway(reading.wallGapSeconds, lastWake)
      pendingLoad = false
      moveHighWater(reading.highWater)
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
