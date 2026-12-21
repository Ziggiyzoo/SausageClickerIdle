import { ZERO, add, fromNumber } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'
import { StateError } from './error.ts'
import type { GameState, ShareLine } from './types.ts'

// The Shares lines of derive. Every conquered record pays, the one for the location being played included
// (the final record, OD2): unlike a dividend, nothing here skips the current location.
export const createShares = (config: GameConfig) => {
  const { SHARES_BASE, SHARES_TIER_GROWTH } = config.balance

  return (state: GameState): { lines: ShareLine[]; perSecond: Big } => {
    const lines: ShareLine[] = []
    let total: Big = ZERO
    for (const c of state.conquered) {
      const bonus = c.dominanceBonus
      if (!Number.isFinite(bonus) || bonus < 0)
        throw new StateError(`a dominance bonus must be a finite number from 0 up, got ${String(bonus)}`)
      // regionTier is the 1-based region number (region 1, the Cart, is tier 1), so the exponent is the 0-based index.
      const perSecond = fromNumber(SHARES_BASE * SHARES_TIER_GROWTH ** c.region * (1 + bonus))
      lines.push({ region: c.region, location: c.location, perSecond })
      total = add(total, perSecond)
    }
    return { lines, perSecond: total }
  }
}
export type Shares = ReturnType<typeof createShares>
