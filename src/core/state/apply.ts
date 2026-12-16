import { gte, sub } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'
import { StateError } from './error.ts'
import { deepFreeze } from './freeze.ts'
import { bumpRevision, emit } from './state.ts'
import type { Derived, DeriveContext, GameState } from './types.ts'

// Click joins this union in Story 2.2. `setAttention` is how the runtime reports the lifecycle.
export type Action =
  { readonly type: 'setAttention'; readonly on: boolean } | { readonly type: 'buy'; readonly item: string }

// Why a buy changed nothing. Only actions that can fail in play report one.
export type ApplyResult = 'ok' | 'insufficient' | 'unknown'

const NO_ENTITLEMENTS: DeriveContext = { entitlements: new Set() }

// The runtime has already stepped the core to now (architecture 7.1). Actions that draw from an
// rng stream add the parameter with the story that needs it.
export const createApply = (config: GameConfig, derive: (state: GameState, ctx: DeriveContext) => Derived) => {
  const known = new Set(config.items.map((item) => item.id))

  // A failed buy returns the same state object, so callers can test for "nothing happened" by identity.
  const buy = (state: GameState, item: unknown): { state: GameState; result: ApplyResult } => {
    // Payloads are untrusted (ASVS 2.2.1): a Set lookup on a string cannot reach the prototype.
    if (typeof item !== 'string' || !known.has(item)) return { state, result: 'unknown' }
    const cost = derive(state, NO_ENTITLEMENTS).itemCosts[item]!
    if (!gte(state.cash, cost)) return { state, result: 'insufficient' }
    const level = Object.hasOwn(state.owned, item) ? state.owned[item]! : 0
    const bought = deepFreeze({
      ...state,
      cash: sub(state.cash, cost),
      owned: { ...state.owned, [item]: level + 1 },
    })
    return { state: emit(bumpRevision(bought), { type: 'buy', at: state.time }), result: 'ok' }
  }

  const applyResult = (state: GameState, action: Action): { state: GameState; result: ApplyResult } => {
    if (action === null || typeof action !== 'object') throw new StateError('an action must be an object')
    switch (action.type) {
      case 'setAttention':
        if (typeof action.on !== 'boolean') throw new StateError('setAttention needs a boolean')
        return {
          state: action.on === state.attention ? state : deepFreeze({ ...state, attention: action.on }),
          result: 'ok',
        }
      case 'buy':
        return buy(state, action.item)
      default:
        throw new StateError(`unknown action "${String((action as { type?: unknown }).type)}"`)
    }
  }

  return { applyResult, apply: (state: GameState, action: Action): GameState => applyResult(state, action).state }
}
