import type { GameConfig } from '../config/index.ts'
import { StateError } from '../state/error.ts'
import { emit } from '../state/state.ts'
import type { Conquered, GameState, WinCheck } from '../state/types.ts'
import { deepFreeze } from '../state/freeze.ts'
import { createDominance } from './dominance.ts'
import type { createRival } from './rival.ts'

// Share only rises at the instant income rises, then decays as the rival grows, so checking after
// each income change sees every peak; no timer is needed (architecture 6.2). Never run it from
// settleOffline: offline share can only fall (A-1).
export const createWinCheck = (
  config: GameConfig,
  rival: Pick<ReturnType<typeof createRival>, 'share'>,
  conquer: (state: GameState) => Conquered = createDominance(config).conquer,
): WinCheck => {
  const { WIN_THRESHOLD } = config.balance
  // Record the final location at the win for players who stay. Move on re-scores the record at departure.
  const isLast = (state: GameState): boolean => {
    const region = config.regions[state.region]
    if (region === undefined) throw new StateError(`no region at index ${String(state.region)}`)
    return state.location === region.locations.length - 1
  }
  return (state, ctx) => {
    const share = rival.share(state, ctx)
    if (state.win === null) {
      // A state saved after the slice ended already has its win recorded and its event raised; one
      // that lost its `win` is inconsistent, and re-winning it would raise `win` a second time.
      if (state.endOfSlice) return state
      // `>=` is false for NaN, so a broken share can never mark a win.
      if (!(share >= WIN_THRESHOLD)) return state
      const won = emit(deepFreeze({ ...state, win: { heldSince: state.time, peakShare: share } }), {
        type: 'win',
        at: state.time,
      })
      if (!isLast(state)) return won
      const done = deepFreeze({ ...won, endOfSlice: state.region + 1 === config.dimensionUnlockRegion })
      // A record already in the list (a hand-built or restored state) is not added twice.
      const recorded = done.conquered.some((c) => c.region === done.region && c.location === done.location)
      return emit(recorded ? done : deepFreeze({ ...done, conquered: [...done.conquered, conquer(done)] }), {
        type: 'regionComplete',
        at: state.time,
        region: state.region,
      })
    }
    return share > state.win.peakShare ? deepFreeze({ ...state, win: { ...state.win, peakShare: share } }) : state
  }
}
