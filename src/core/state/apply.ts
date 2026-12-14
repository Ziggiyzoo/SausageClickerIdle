import { StateError } from './error.ts'
import { deepFreeze } from './freeze.ts'
import type { GameState } from './types.ts'

// Click and buy join this union in Epic 2. `setAttention` is how the runtime reports the lifecycle.
export type Action = { readonly type: 'setAttention'; readonly on: boolean }

// The runtime has already stepped the core to now (architecture 7.1). Actions that draw from an
// rng stream add the parameter with the story that needs it.
export const apply = (state: GameState, action: Action): GameState => {
  switch (action.type) {
    case 'setAttention':
      if (typeof action.on !== 'boolean') throw new StateError('setAttention needs a boolean')
      return action.on === state.attention ? state : deepFreeze({ ...state, attention: action.on })
    default:
      throw new StateError(`unknown action "${String((action as { type?: unknown }).type)}"`)
  }
}
