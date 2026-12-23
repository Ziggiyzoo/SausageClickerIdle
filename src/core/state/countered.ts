import { deepFreeze } from './freeze.ts'
import { EVENT_BOUNDARY_KINDS, bumpRevision, emit } from './state.ts'
import type { GameState } from './types.ts'

// The one way a rival event ends because the player countered it, by a click or by the auto-counter. Ending drops the event's
// boundaries as Move on does; the next `step` draws the next gap from the stream a natural end draws it from. The caller runs
// the win check, since a countered event lifts income again.
export const endCountered = (state: GameState): GameState => {
  const event = state.activeEvent
  if (event === null) return state
  const ended = deepFreeze({
    ...state,
    activeEvent: null,
    eventsCountered: state.eventsCountered + 1,
    boundaries: state.boundaries.filter((b) => !EVENT_BOUNDARY_KINDS.includes(b.kind)),
  })
  return emit(bumpRevision(ended), { type: 'eventCountered', at: state.time, id: event.id })
}
