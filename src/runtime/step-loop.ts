import { ZERO, gt } from '../core/big/index.ts'
import { restoreRng, drainOutbox } from '../core/index.ts'
import type { Core, GameEvent, GameState, OfflineSummary } from '../core/index.ts'
import type { Platform, Unsubscribe } from '../core/ports/index.ts'
import { createSnapshotStore } from './store.ts'

export type RuntimeCore = Pick<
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

// Each pass runs a full boundary cap, so this bounds a dispatch at passes * MAX_BOUNDARIES_PER_STEP
// boundaries. Past it the boundary chain is treated as a runaway handler, not as work to finish.
export const MAX_PENDING_PASSES = 100

export type StepLoopDeps = {
  readonly core: RuntimeCore
  readonly platform: Platform
  readonly seed: number
  readonly state: GameState | undefined
  readonly reportError: (error: unknown) => void
  readonly finiteNow: () => number
  readonly halt: (error: unknown) => void
}

// The game state and the monotonic time carried toward the next step, with everything that steps, settles and
// publishes them. The wake-up module and the debug hooks drive it through this interface: they never hold the state.
export const createStepLoop = ({
  core,
  platform,
  seed,
  state: initial,
  reportError,
  finiteNow,
  halt,
}: StepLoopDeps) => {
  const { TICK_MS, MAX_STEPS_PER_FRAME, PUBLISH_MS } = core.config.balance

  let state = initial ?? core.initialState(seed)
  // A loaded state carries its own streams; the seed only starts a new game.
  let rng = initial === undefined ? platform.rng.fromSeed(seed) : restoreRng(initial.rng)
  let accMs = 0
  let lastWake = finiteNow()
  let lastPublish = lastWake
  const eventListeners = new Set<(events: readonly GameEvent[]) => void>()
  let queued: GameEvent[] = []
  const welcomeListeners = new Set<(summary: OfflineSummary) => void>()
  let offers: OfflineSummary[] = []
  // Issue 152: an absence that earned Shares and no Cash makes no record, so it has no offer; this is the separate queue.
  const noticeListeners = new Set<(summary: OfflineSummary) => void>()
  let notices: OfflineSummary[] = []

  const snapshotOf = (s: GameState) => ({ state: s, derived: core.derive(s, core.context()) })
  const { store, publish } = createSnapshotStore(snapshotOf(state), reportError)
  let published = state

  // A failed core call may have advanced the generator past state.rng; rebuild it from the state.
  const guarded = (fn: () => GameState): void => {
    try {
      state = fn()
    } catch (error) {
      rng = restoreRng(state.rng)
      halt(error)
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

  const flushNotices = () => {
    if (notices.length === 0) return
    const summaries = notices
    notices = []
    for (const summary of summaries)
      for (const listener of [...noticeListeners]) {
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
        try {
          flushOffers()
        } finally {
          flushNotices()
        }
      }
    }
  }

  // The core carries `pending` time when a step stopped at the boundary cap; an action must see
  // the state at the end of that time, so finish it first (architecture 7.1).
  const finishPending = () => {
    for (let pass = 0; state.pending > 0; pass++) {
      if (pass === MAX_PENDING_PASSES) {
        const error = new Error(`pending time did not clear after ${MAX_PENDING_PASSES} steps; no action applied`)
        halt(error)
        throw error
      }
      stepBy(0)
    }
  }

  // A qualifying absence (the same short-return rule as the record) that credited Shares and no Cash: the settle makes
  // no record for it, so the player would be told nothing (issue 152). Never saved; it reports a settlement already applied.
  const awayNotice = (summary: OfflineSummary): boolean =>
    core.clockGuard.offersWelcomeBack(summary.creditedSeconds) &&
    gt(summary.sharesEarned, ZERO) &&
    !gt(summary.cashEarned, ZERO)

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
    if (summary !== undefined) {
      if (state.welcomeBack?.summary === summary) offers.push(summary)
      else if (awayNotice(summary)) notices.push(summary)
    }
    return summary
  }

  return {
    store,
    state: () => state,
    lastWake: () => lastWake,
    setLastWake: (now: number) => {
      lastWake = now
    },
    // A restart of the same runtime drops its stopped gap.
    beginRun: () => {
      lastPublish = lastWake
      accMs = 0
    },
    // The live generator, for an action that draws (Story 9.5). It is replaced when a failed call rebuilds it, so it is read at each use.
    rng: () => rng,
    // True when a listener waits for the credited state, so the settle publishes first.
    hasOffers: () => offers.length > 0 || notices.length > 0,
    guarded,
    stepBy,
    advance,
    settle,
    finishPending,
    settleAway,
    onEvents: (listener: (events: readonly GameEvent[]) => void): Unsubscribe => {
      const entry = (events: readonly GameEvent[]) => listener(events)
      eventListeners.add(entry)
      return () => void eventListeners.delete(entry)
    },
    onWelcomeBack: (listener: (summary: OfflineSummary) => void): Unsubscribe => {
      const entry = (summary: OfflineSummary) => listener(summary)
      welcomeListeners.add(entry)
      return () => void welcomeListeners.delete(entry)
    },
    onAwayNotice: (listener: (summary: OfflineSummary) => void): Unsubscribe => {
      const entry = (summary: OfflineSummary) => listener(summary)
      noticeListeners.add(entry)
      return () => void noticeListeners.delete(entry)
    },
  }
}

export type StepLoop = ReturnType<typeof createStepLoop>
