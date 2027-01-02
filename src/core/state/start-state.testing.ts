import { drainOutbox } from '../index.ts'
import type { Core, GameState } from '../index.ts'

export const startStateInRegion = (core: Core, seed: number, region: number): GameState => {
  if (core.config.regions[region] === undefined) throw new Error(`Unknown region index ${region}`)
  let state = core.initialState(seed)
  while (state.region < region) {
    // Give each prior location a win so Move on builds the conquest history and tier state.
    const won = { ...state, win: { heldSince: state.time, peakShare: core.config.balance.WIN_THRESHOLD } }
    const moved = core.applyResult(won, { type: 'moveOn' })
    if (moved.result !== 'ok') throw new Error(`Cannot move on from ${state.region}.${state.location}: ${moved.result}`)
    state = moved.state
  }
  return drainOutbox(state).state
}
