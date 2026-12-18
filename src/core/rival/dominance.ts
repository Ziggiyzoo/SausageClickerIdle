import type { GameConfig } from '../config/index.ts'
import { StateError } from '../state/error.ts'
import { deepFreeze } from '../state/freeze.ts'
import type { Conquered, GameState } from '../state/types.ts'

// NaN counts as 0 so a broken input never leaks into a record that Epic 5 pays from.
const clamp01 = (x: number): number => (x >= 1 ? 1 : x > 0 ? x : 0)

export type DominanceScore = Omit<Conquered, 'region' | 'location' | 'peakShare' | 'secondsHeld'> & {
  readonly shareScore: number
  readonly timeScore: number
}

// GDD "Market share and the rival" -> Dominance. Validation lets the two weights sum to 1 within
// 1e-9, so dominance is clamped too: Epic 5 may rely on the ranges holding exactly.
export const createDominance = (config: GameConfig) => {
  const b = config.balance
  const score = (peakShare: number, secondsHeld: number): DominanceScore => {
    const shareScore = clamp01((peakShare - b.WIN_THRESHOLD) / (1 - b.WIN_THRESHOLD))
    const timeScore = clamp01(secondsHeld / b.DOMINANCE_TIME_CAP)
    const dominance = clamp01(b.DOMINANCE_SHARE_WEIGHT * shareScore + b.DOMINANCE_TIME_WEIGHT * timeScore)
    return {
      shareScore,
      timeScore,
      dominance,
      startDividendPct: b.DIVIDEND_MIN + dominance * (b.DIVIDEND_MAX - b.DIVIDEND_MIN),
      dominanceBonus: dominance * b.SHARES_DOMINANCE_MAX,
    }
  }

  // The conquered-location record for the won location the player is in, as of `state.time`.
  // Move on stores it on leaving; Story 4.4 stores the region's final location's with it at the win (D17).
  const conquer = (state: GameState): Conquered => {
    if (state.win === null) throw new StateError('a location that is not won cannot be conquered')
    // Simulation time; a clock behind the win (a corrupt loaded state) or NaN reads as 0, never negative or NaN.
    const held = state.time - state.win.heldSince
    const secondsHeld = held > 0 ? held : 0
    const { dominance, startDividendPct, dominanceBonus } = score(state.win.peakShare, secondsHeld)
    return deepFreeze({
      region: state.region,
      location: state.location,
      peakShare: state.win.peakShare,
      secondsHeld,
      dominance,
      startDividendPct,
      dominanceBonus,
    })
  }

  return { score, conquer }
}
