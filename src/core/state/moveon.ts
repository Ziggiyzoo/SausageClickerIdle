import { ZERO, add, fromNumber, mul } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'
import { StateError } from './error.ts'
import { createFranchise } from './franchise.ts'
import { NO_CONTEXT } from './context.ts'
import type { ContextSource } from './context.ts'
import { deepFreeze } from './freeze.ts'
import { UNSAVED_BOUNDARY_KINDS, bumpRevision, emit } from './state.ts'
import type { Conquered, Derived, DeriveContext, GameState } from './types.ts'

export type MoveOnResult = 'ok' | 'notWon' | 'noNext'

// What Move on clears and keeps is decision D16 (GDD "Prestige and Reset Mechanics"): Cash, items, Grill Master and the
// location's click count reset, as do the in-flight effects of the old location (the event and the customer); counters,
// achievements, the mini-game cooldown, a waiting before-you-go boost and the welcome-back record stay.
// Trap: `boundaries` keeps every kind but the rival event's and the customer's, which are dropped with the event and the
// customer themselves (the next step schedules a fresh gap). A later boost boundary kind must drop its own here, and the
// mini-game cooldown and a waiting before-you-go boost must not be among them.
export const createMoveOn = (
  config: GameConfig,
  conquer: (state: GameState) => Conquered,
  derive: (state: GameState, ctx: DeriveContext) => Derived,
  context: ContextSource = NO_CONTEXT,
) => {
  const { START_CASH } = config.balance
  const franchise = createFranchise(config)
  return (state: GameState): { state: GameState; result: MoveOnResult } => {
    if (state.win === null) return { state, result: 'notWon' }
    // `noNext` is the confirmed D17 reading: Phase 1 stays in the final location of region 1, and moving between regions is Phase 2.
    const region = config.regions[state.region]
    // A region outside the config is a corrupt state, not the end of a region (ASVS 2.2.1).
    if (region === undefined) throw new StateError(`no region at index ${String(state.region)}`)
    if (state.location + 1 >= region.locations.length) return { state, result: 'noNext' }
    // Float in the Till (OD5): minutes of the total income of the location being left, measured here before the
    // reset and before rival events (a Rain shower in progress must not shrink the gift).
    const seconds = franchise.floatSeconds(state)
    const float = seconds === 0 ? ZERO : mul(derive(state, context()).incomeBeforeEvents, fromNumber(seconds))
    const left = emit(state, { type: 'beforeMoveOn', at: state.time })
    const arrived = deepFreeze({
      ...left,
      cash: add(fromNumber(START_CASH), float),
      owned: {},
      grillMaster: 0,
      locationClicks: 0,
      // Cleared (D16), not refilled: a refill would grant a free burst at every Move on and break the
      // cap's bound of CLICK_CAP * t + CLICK_BURST clicks. The bucket refills from this moment.
      clickTokens: 0,
      clickTokenAt: state.time,
      location: state.location + 1,
      arrivedAt: state.time,
      win: null,
      activeEvent: null,
      customer: null,
      customerBoost: null,
      boundaries: state.boundaries.filter((b) => !UNSAVED_BOUNDARY_KINDS.includes(b.kind)),
      // Taken from the state before the reset: the win and the clock are what dominance reads.
      conquered: [...state.conquered, conquer(state)],
    })
    return { state: bumpRevision(arrived), result: 'ok' }
  }
}
