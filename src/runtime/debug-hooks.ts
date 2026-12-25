import { add, fromNumber, isFinite, lt } from '../core/big/index.ts'
import type { Big } from '../core/big/index.ts'
import { GRILL_MASTER_ID } from '../core/index.ts'
import type { GameState, OfflineSummary } from '../core/index.ts'
import type { Platform } from '../core/ports/index.ts'
import { deepFreeze } from '../core/state/freeze.ts'
import type { RuntimeCore, StepLoop } from './step-loop.ts'
import type { WakeUps } from './wake-up.ts'

// Dev builds only (architecture 10): none of this exists in core, and the runtime has it only when
// __DEBUG__ is true. Every hook sets state.debugUsed.
export type DebugHooks = {
  // Lets scripts/check-release-bundle.mjs prove these hooks are absent from a production build.
  readonly marker: typeof DEBUG_HOOKS_MARKER
  // 'full' goes through core.step; 'offline' goes through core.settleOffline as an absence of that length and
  // returns what it credited (so the cap shows); a full skip returns nothing.
  skip(seconds: number, mode?: 'full' | 'offline'): OfflineSummary | undefined
  // Claims the pending welcome-back x2 with a band the caller picks: throws and leaves the run unmarked when the core refuses.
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
// shortest event, halved by the Tea Urn), and customers a spawn and a leave every 30 s (under Relaxed timing, which holds
// the cycle to the stay: half a CUSTOMER_INTERVAL of 180 under the Condiment Station and ten Open Late levels is 27 s). So
// 4e5 s is about 38,000 boundaries, inside MAX_PENDING_PASSES passes of MAX_BOUNDARIES_PER_STEP. Raise it only with that
// sum. A skip above it is refused even while hidden, when no event or customer would run.
export const MAX_DEBUG_SKIP_SECONDS = 4e5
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

export type DebugHooksDeps = {
  readonly core: RuntimeCore
  readonly clock: Platform['clock']
  readonly step: StepLoop
  readonly wake: WakeUps
  readonly isRunning: () => boolean
}

const marked = (next: GameState): GameState => deepFreeze({ ...next, debugUsed: true, revision: next.revision + 1 })

export const createDebugHooks = ({ core, clock, step, wake, isRunning }: DebugHooksDeps): DebugHooks => {
  // Settles to now first, like dispatch, so a debug change lands on a current state. debugUsed is
  // marked before anything can fail (settling a clock gap steps the core too), and the publish is
  // in a finally so a failed change still shows it.
  const debugChange = (change: () => void) => {
    if (!isRunning()) throw new Error('debug hooks need a running runtime (it is stopped or has failed)')
    const now = wake.readClock()
    try {
      step.guarded(() => marked(step.state()))
      wake.catchUp(now, 'exact')
      step.finishPending()
      change()
    } finally {
      step.settle(now, true)
    }
  }

  const claim = (
    type: 'claimWelcomeBack' | 'claimBeforeYouGo',
    band: string,
    refusals: Readonly<Record<string, string>>,
  ): void => {
    if (!isRunning()) throw new Error('debug hooks need a running runtime (it is stopped or has failed)')
    const now = wake.readClock()
    let refusal: string | undefined
    try {
      wake.catchUp(now, 'exact')
      step.finishPending()
      const tried = core.applyResult(step.state(), { type, band })
      if (tried.result === 'ok') step.guarded(() => marked(tried.state))
      else refusal = refusals[tried.result] ?? `refused (${tried.result})`
    } finally {
      step.settle(now, true)
    }
    if (refusal !== undefined) throw new Error(`Cannot claim: ${refusal}`)
  }

  return {
    marker: DEBUG_HOOKS_MARKER,
    skip: (seconds, mode = 'full') => {
      if (mode !== 'full' && mode !== 'offline') throw new RangeError(`unknown skip mode "${String(mode)}"`)
      if (!Number.isFinite(seconds) || seconds < 0 || seconds > MAX_DEBUG_SKIP_SECONDS)
        throw new RangeError(`skip needs a finite number of seconds from 0 to ${MAX_DEBUG_SKIP_SECONDS}`)
      // An offline skip is a simulated absence: it moves neither the clocks nor highWater, only the state.
      let summary: OfflineSummary | undefined
      debugChange(() => {
        if (mode === 'offline') summary = step.settleAway(seconds, step.lastWake())
        else {
          step.stepBy(seconds)
          step.finishPending()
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
        const state = step.state()
        const cash = add(state.cash, amount)
        if (!isFinite(cash)) throw new RangeError('that grant would make Cash too large')
        step.guarded(() => marked({ ...state, cash }))
      })
    },
    resetHighWater: () => {
      debugChange(() => {
        const wall = clock.wallNow()
        if (!Number.isFinite(wall)) throw new RangeError(`the wall clock read ${String(wall)}; it must be finite`)
        wake.anchorAt(wall)
      })
    },
    setLevel: (id, level) => {
      const known = id === GRILL_MASTER_ID || core.config.items.some((item) => item.id === id)
      if (!known) throw new RangeError(`unknown item id "${id}"`)
      if (!Number.isInteger(level) || level < 0 || level > MAX_DEBUG_LEVEL)
        throw new RangeError(`setLevel needs a whole number from 0 to ${MAX_DEBUG_LEVEL}`)
      debugChange(() =>
        step.guarded(() => {
          const state = step.state()
          if (id === GRILL_MASTER_ID) return core.checkWin(marked({ ...state, grillMaster: level }))
          // 0 removes the entry so the state matches one that never owned the item.
          const owned = Object.fromEntries(Object.entries(state.owned).filter(([key]) => key !== id))
          return core.checkWin(marked({ ...state, owned: level === 0 ? owned : { ...owned, [id]: level } }))
        }),
      )
    },
  }
}
