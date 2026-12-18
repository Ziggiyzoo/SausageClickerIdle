import type { GameConfig } from '../config/index.ts'
import { emit } from '../state/state.ts'
import type { WinCheck } from '../state/types.ts'
import { deepFreeze } from '../state/freeze.ts'
import type { createRival } from './rival.ts'

// Share only rises at the instant income rises, then decays as the rival grows, so checking after
// each income change sees every peak; no timer is needed (architecture 6.2). Never run it from
// settleOffline: offline share can only fall (A-1).
export const createWinCheck = (config: GameConfig, rival: Pick<ReturnType<typeof createRival>, 'share'>): WinCheck => {
  const { WIN_THRESHOLD } = config.balance
  return (state, ctx) => {
    const share = rival.share(state, ctx)
    if (state.win === null) {
      // `>=` is false for NaN, so a broken share can never mark a win.
      if (!(share >= WIN_THRESHOLD)) return state
      return emit(deepFreeze({ ...state, win: { heldSince: state.time, peakShare: share } }), {
        type: 'win',
        at: state.time,
      })
    }
    return share > state.win.peakShare ? deepFreeze({ ...state, win: { ...state.win, peakShare: share } }) : state
  }
}
