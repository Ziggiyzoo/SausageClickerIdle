import { fromNumber } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'
import { StateError } from './error.ts'
import { deepFreeze } from './freeze.ts'
import { EVENT_BOUNDARY_KINDS, bumpRevision, emit } from './state.ts'
import type { Conquered, GameState } from './types.ts'

export type MoveOnResult = 'ok' | 'notWon' | 'noNext'

// What Move on clears and keeps is decision D16 (GDD "Prestige and Reset Mechanics"): Cash, items
// and Grill Master reset, as do the in-flight effects of the old location; counters, achievements,
// the mini-game cooldown and the welcome-back record stay.
// Trap: `boundaries` keeps every kind but the rival event's, which are dropped with the event
// itself (the next step schedules a fresh gap). The stories that add customer and boost
// boundaries (9.1, 9.3) must drop their own kinds here, and the mini-game cooldown must not be among them.
export const createMoveOn = (config: GameConfig, conquer: (state: GameState) => Conquered) => {
  const { START_CASH } = config.balance
  return (state: GameState): { state: GameState; result: MoveOnResult } => {
    if (state.win === null) return { state, result: 'notWon' }
    // `noNext` is the confirmed D17 reading: Phase 1 stays in the final location of region 1, and moving between regions is Phase 2.
    const region = config.regions[state.region]
    // A region outside the config is a corrupt state, not the end of a region (ASVS 2.2.1).
    if (region === undefined) throw new StateError(`no region at index ${String(state.region)}`)
    if (state.location + 1 >= region.locations.length) return { state, result: 'noNext' }
    const left = emit(state, { type: 'beforeMoveOn', at: state.time })
    const arrived = deepFreeze({
      ...left,
      cash: fromNumber(START_CASH),
      owned: {},
      grillMaster: 0,
      // Cleared (D16), not refilled: a refill would grant a free burst at every Move on and break the
      // cap's bound of CLICK_CAP * t + CLICK_BURST clicks. The bucket refills from this moment.
      clickTokens: 0,
      clickTokenAt: state.time,
      location: state.location + 1,
      arrivedAt: state.time,
      win: null,
      activeEvent: null,
      boundaries: state.boundaries.filter((b) => !EVENT_BOUNDARY_KINDS.includes(b.kind)),
      // Taken from the state before the reset: the win and the clock are what dominance reads.
      conquered: [...state.conquered, conquer(state)],
    })
    return { state: bumpRevision(arrived), result: 'ok' }
  }
}
