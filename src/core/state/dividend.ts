import { ZERO, add, fromNumber, mul, pow } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'
import { StateError } from './error.ts'
import { dividendKey } from './state.ts'
import type { DividendLine, GameState } from './types.ts'

// Float slack: start + k x step lands a hair under the cap after the last whole step.
const CAP_EPSILON = 1e-12

// The dividend lines of derive, kept in one place as `franchise.ts` keeps its own.
export const createDividends = (config: GameConfig) => {
  const { DIVIDEND_CAP, DIVIDEND_STEP, DIVIDEND_UPGRADE_SECONDS } = config.balance
  const upgradeGrowth = fromNumber(config.balance.DIVIDEND_UPGRADE_GROWTH)
  // The last level a purchase can reach from a start of 0: the percentage is at the cap from there on, and a zero
  // step is never bought. A looser start only lowers it, so this bound never refuses a level the game made.
  const topLevel = DIVIDEND_STEP > 0 ? Math.ceil(DIVIDEND_CAP / DIVIDEND_STEP) : 0

  // The location the player is in pays nothing to itself: the final location's record is made at
  // its win and not refreshed (OD2). `income` is the location's income before events.
  const collect = (state: GameState, income: Big): { lines: Omit<DividendLine, 'upgradeCost'>[]; income: Big } => {
    // Every stored level is checked, including the played place's and any key with no record.
    for (const level of Object.values(state.dividendLevels))
      if (!Number.isInteger(level) || level < 0 || level > topLevel)
        throw new StateError(`a dividend level must be a whole number from 0 to ${topLevel}, got ${String(level)}`)
    const lines: Omit<DividendLine, 'upgradeCost'>[] = []
    let total: Big = ZERO
    for (const c of state.conquered) {
      const pct = c.startDividendPct
      // Checked before the skip, so a corrupt record is caught while it is still the current location's.
      if (!Number.isFinite(pct) || pct < 0 || pct > 1)
        throw new StateError(`a dividend percentage must be a number from 0 to 1, got ${String(pct)}`)
      if (c.region === state.region && c.location === state.location) continue
      const key = dividendKey(c.region, c.location)
      const level = Object.hasOwn(state.dividendLevels, key) ? state.dividendLevels[key]! : 0
      const raised = Math.min(DIVIDEND_CAP, pct + level * DIVIDEND_STEP)
      // Config validation keeps DIVIDEND_MAX at or under the cap, but a stored percentage is only checked
      // to be 0 to 1: the cap stops upgrades and never cuts what a record holds.
      const paid = Math.max(pct, raised)
      const line = mul(income, fromNumber(paid))
      lines.push({
        region: c.region,
        location: c.location,
        pct: paid,
        income: line,
        level,
        // A zero step could never reach the cap, and buying it would spend Cash on nothing.
        maxed: paid >= DIVIDEND_CAP - CAP_EPSILON || DIVIDEND_STEP <= 0,
      })
      total = add(total, line)
    }
    return { lines, income: total }
  }

  // Priced on the player's total income before events (not the location income, and not after a rival
  // event, which must not reprice an upgrade), so it stays worth the same seconds of income at any scale.
  const price = (lines: readonly Omit<DividendLine, 'upgradeCost'>[], totalBeforeEvents: Big): DividendLine[] => {
    const priced = mul(totalBeforeEvents, fromNumber(DIVIDEND_UPGRADE_SECONDS))
    return lines.map((l) => ({ ...l, upgradeCost: mul(priced, pow(upgradeGrowth, l.level)) }))
  }

  return { collect, price }
}
export type Dividends = ReturnType<typeof createDividends>
