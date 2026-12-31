import { ZERO, add, fromNumber, mul, pow } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'
import { StateError } from './error.ts'
import { dividendKey } from './state.ts'
import type { DividendLine, GameState } from './types.ts'

// Float slack: start + k x step lands a hair under the cap after the last whole step.
const CAP_EPSILON = 1e-12

export const createDividends = (config: GameConfig) => {
  const { DIVIDEND_CAP, DIVIDEND_STEP, DIVIDEND_UPGRADE_SECONDS } = config.balance
  const upgradeGrowth = fromNumber(config.balance.DIVIDEND_UPGRADE_GROWTH)
  // The last level a purchase can reach from a start of 0 under this config: the percentage is at the cap from
  // there on, and a zero step is never bought. The bound is relative to the config, so a level saved under a
  // smaller step or a higher cap throws here; the save loader (core/save) clamps a loaded level to it.
  // The epsilon stops a float overshoot (0.07 / 0.01 is 7.000000000000001) adding a level; the safe-integer cap
  // keeps a tiny step from giving a bound whose price would overflow.
  const topLevel =
    DIVIDEND_STEP > 0 ? Math.min(Number.MAX_SAFE_INTEGER, Math.ceil(DIVIDEND_CAP / DIVIDEND_STEP - CAP_EPSILON)) : 0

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

  // Priced on a total income before events (not the location income, and not after a rival event, which must not
  // reprice an upgrade), so it stays worth the same seconds of income at any scale. Derive passes the higher of the
  // current total and the best so far (issue #133), so a move on, which restarts the current income, does not cheapen it.
  const price = (lines: readonly Omit<DividendLine, 'upgradeCost'>[], pricedOn: Big): DividendLine[] => {
    const priced = mul(pricedOn, fromNumber(DIVIDEND_UPGRADE_SECONDS))
    return lines.map((l) => ({ ...l, upgradeCost: mul(priced, pow(upgradeGrowth, l.level)) }))
  }

  return { collect, price, topLevel }
}
export type Dividends = ReturnType<typeof createDividends>
