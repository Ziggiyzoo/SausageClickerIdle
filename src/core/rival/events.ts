import { ZERO } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'
import type { Rng } from '../rng/index.ts'
import { NO_CONTEXT } from '../state/context.ts'
import type { ContextSource } from '../state/context.ts'
import { deepFreeze } from '../state/freeze.ts'
import { EVENT_BOUNDARY_KINDS, bumpRevision, emit, schedule } from '../state/state.ts'
import type { BoundaryHandler } from '../state/step.ts'
import type { ActiveEvent, Derived, DeriveContext, GameState } from '../state/types.ts'

// Rival events (GDD "Rival events"). Everything is a boundary: a start draws the type from the
// `events` stream and schedules its end, an end schedules the next start one gap later. The gap
// runs from the end of one event to the start of the next, uniform in [0.5, 1.5] x EVENT_INTERVAL
// (D26), so the mean is EVENT_INTERVAL and one event runs at a time.
export const createEvents = (
  config: GameConfig,
  derive: (state: GameState, ctx: DeriveContext) => Derived,
  context: ContextSource = NO_CONTEXT,
) => {
  const { EVENT_INTERVAL } = config.balance
  const defs = config.events

  const gap = (rng: Rng): number => (0.5 + rng.stream('events').next()) * EVENT_INTERVAL

  const eventStart: BoundaryHandler = (state, _boundary, rng) => {
    // A start that falls due while the game is hidden is dropped, not delayed: nothing is
    // rescheduled, and `prepare` draws a fresh gap once `attention` returns.
    if (!state.attention || state.activeEvent !== null) return state
    const def = defs[rng.stream('events').int(defs.length)]!
    const d = derive(state, context())
    // The Tea Urn halves duration and impact. Impact moves the multiplier towards 1 by that factor
    // (x0.5 becomes x0.75, x1.5 becomes x1.25), and both are fixed for the life of the event.
    const active: ActiveEvent = {
      id: def.id,
      target: def.target,
      multiplier: 1 + (def.multiplier - 1) * d.eventImpactMultiplier,
      counterFactor: def.counterFactor,
      counter: ZERO,
      startedAt: state.time,
      endsAt: state.time + def.durationSeconds * d.eventDurationMultiplier,
    }
    const started = schedule(bumpRevision(deepFreeze({ ...state, activeEvent: active })), {
      at: active.endsAt,
      kind: 'eventEnd',
    })
    return emit(started, { type: 'eventStart', at: state.time, id: def.id })
  }

  // An end with no event running is stray; scheduling from it would start a second chain of events. The `eventExpired`
  // event marks the natural end that a counter, Move on and a reload (which drop the boundary) never reach.
  const eventEnd: BoundaryHandler = (state, _boundary, rng) =>
    state.activeEvent === null
      ? state
      : emit(
          schedule(bumpRevision(deepFreeze({ ...state, activeEvent: null })), {
            at: state.time + gap(rng),
            kind: 'eventStart',
          }),
          { type: 'eventExpired', at: state.time, id: state.activeEvent.id },
        )

  // Runs at the start of every step: while the game is open and no event is running or scheduled,
  // draw the first gap. This is how events begin, and how they resume after a hidden start was
  // dropped or Move on cleared them.
  const prepare = (state: GameState, rng: Rng): GameState => {
    if (!state.attention || state.activeEvent !== null) return state
    if (state.boundaries.some((b) => EVENT_BOUNDARY_KINDS.includes(b.kind))) return state
    return schedule(state, { at: state.time + gap(rng), kind: 'eventStart' })
  }

  return { handlers: { eventStart, eventEnd } as Readonly<Record<string, BoundaryHandler>>, prepare }
}
