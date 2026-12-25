import { add, fromNumber, mul } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'
import type { Rng } from '../rng/index.ts'
import { StateError } from './error.ts'
import { NO_CONTEXT } from './context.ts'
import type { ContextSource } from './context.ts'
import { NO_AUTO_COUNTER } from './auto-counter.ts'
import type { AutoCounter } from './auto-counter.ts'
import { endCountered } from './countered.ts'
import { deepFreeze } from './freeze.ts'
import type { Boundary, Derived, DeriveContext, GameState, WinCheck } from './types.ts'

// Receives the state with `time` set to the boundary's time and the boundary already removed.
// It must not change `time` or `pending`, and must leave `boundaries` sorted by `at`, finite, and
// none earlier than the boundary it handled; step rejects a handler that breaks any of these,
// because step reads boundaries[0] as the next due one.
export type BoundaryHandler = (state: GameState, boundary: Boundary, rng: Rng) => GameState

export const createStep = (
  config: GameConfig,
  derive: (state: GameState, ctx: DeriveContext) => Derived,
  handlers: Readonly<Record<string, BoundaryHandler>>,
  // Runs after each boundary, once income is recomputed (architecture 6.2). The core always passes
  // it; the default exists so tests of the integration alone need not.
  winCheck: WinCheck = (state) => state,
  // Runs once at the start of every call, before the first boundary is read, with the live rng. Rival
  // events use it to schedule their first start. It may draw and add boundaries, never move time.
  prepare: (state: GameState, rng: Rng) => GameState = (state) => state,
  context: ContextSource = NO_CONTEXT,
  // Runs once more at the end of a call, after the last stretch of income: a Cash total moves with time, and no boundary
  // need follow it (Story 8.1). An unlock is dated at that end, so it is late by at most the step.
  after: WinCheck = (state) => state,
  auto: AutoCounter = NO_AUTO_COUNTER,
) => {
  const cap = config.balance.MAX_BOUNDARIES_PER_STEP

  const advanceTo = (state: GameState, time: number): GameState => {
    const span = time - state.time
    if (span <= 0) return state
    const d = derive(state, context())
    const seconds = fromNumber(span)
    // Shares ride the same segments as Cash: their rate changes only where a record is added or a
    // purchase bumps the revision, which are boundaries and actions, so each segment is exact.
    const gained = mul(d.sharesPerSecond, seconds)
    const earned = mul(d.incomePerSecond, seconds)
    return {
      ...state,
      time,
      activeEvent: auto.progress(state, span) ?? state.activeEvent,
      cash: add(state.cash, earned),
      cashEarned: add(state.cashEarned, earned),
      shares: add(state.shares, gained),
      sharesEarned: add(state.sharesEarned, gained),
    }
  }

  // If this throws, the caller's rng bundle may have advanced past state.rng (a handler drew
  // before failing). Rebuild it with restoreRng(state.rng) before retrying.
  // Exact for any dt: income is constant between boundaries, so cash grows linearly there and
  // each boundary fires at its own time (architecture 6.2).
  return (state: GameState, dt: number, rng: Rng): GameState => {
    if (!Number.isFinite(dt) || dt < 0)
      throw new StateError(`dt must be a finite number of seconds >= 0, got ${String(dt)}`)
    const end = state.time + state.pending + dt
    if (!Number.isFinite(end)) throw new StateError('step would move time beyond a finite number')
    // The caller's bundle is the live generator; a mismatch would silently overwrite state.rng.
    if (JSON.stringify(rng.snapshot()) !== JSON.stringify(state.rng))
      throw new StateError('rng does not match state.rng')
    let current: GameState = prepare(state, rng)
    // The boundaries queued before the first one fires. Handlers keep each queued boundary object as it is, so a boundary
    // that is none of these was made by a handler during this call.
    const queued = current.boundaries
    let fired = 0
    for (;;) {
      const next = current.boundaries[0]
      const boundaryDue = next !== undefined && next.at <= end
      // The auto-counter's goal time comes between boundaries: derive's figures hold until the next one, so it is
      // exact.
      const countAt = auto.dueAt(current)
      const counterDue = countAt !== null && countAt <= end && (!boundaryDue || countAt < next.at)
      if (counterDue) {
        // Ends as a countered click does, and draws the next gap from this time, not from the end of the call. It does
        // not count towards the cap: it ends the event it found, so it cannot repeat, and the next one starts at a
        // counted boundary.
        const due = advanceTo(current, Math.max(countAt, current.time))
        current = winCheck(prepare(endCountered(deepFreeze(due)), rng), context())
        continue
      }
      if (next === undefined || !boundaryDue) break
      if (fired === cap) {
        // A whole cap fired, time never left where the call began, and what is next was made by a handler during
        // the call: a handler is rescheduling itself at the current time. Carrying on would burn one cap per call for ever.
        // A burst that was already queued at that instant is work, not a runaway: it fires once each, across calls
        // (Epic 4 retro item 32; Story 9.1).
        if (current.time === state.time && !queued.includes(next))
          throw new StateError(
            `${cap} boundaries fired at the same time (${String(state.time)}); a handler reschedules itself at the current time`,
          )
        // Carry the unspent time; the next call resumes from the last boundary's time.
        return deepFreeze({ ...current, pending: end - current.time, rng: rng.snapshot() })
      }
      const handler = Object.hasOwn(handlers, next.kind) ? handlers[next.kind] : undefined
      if (handler === undefined) throw new StateError(`no handler for boundary kind "${next.kind}"`)
      const at = Math.max(next.at, current.time)
      const due = advanceTo(current, at)
      const result = handler(deepFreeze({ ...due, boundaries: due.boundaries.slice(1) }), next, rng)
      if (result.time !== at) throw new StateError(`handler for "${next.kind}" changed time`)
      if (result.pending !== due.pending) throw new StateError(`handler for "${next.kind}" changed pending`)
      if (result.boundaries.some((b) => !Number.isFinite(b.at)))
        throw new StateError(`handler for "${next.kind}" returned a boundary at a non-finite time`)
      if (result.boundaries[0] !== undefined && result.boundaries[0].at < next.at)
        throw new StateError(`handler for "${next.kind}" returned a boundary earlier than the one it handled`)
      if (result.boundaries.some((b, i) => i > 0 && b.at < (result.boundaries[i - 1] as Boundary).at))
        throw new StateError(`handler for "${next.kind}" left boundaries out of order`)
      current = winCheck(deepFreeze({ ...result, revision: Math.max(result.revision, due.revision + 1) }), context())
      fired++
    }
    const ended = advanceTo(current, end)
    return deepFreeze({ ...after(deepFreeze(ended), context()), pending: 0, rng: rng.snapshot() })
  }
}
