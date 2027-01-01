import type { BalanceConfig } from '../core/index.ts'
import { shownNumber } from './play.ts'

// An upgrade is priced in income, so the figure the player reads does not grow with their income: seconds for a dividend upgrade,
// hours for Night Shift (GDD D19). These repeat the core's own pricing (`createDividends.price`, `createNightShift.line`), and
// `tab-panels.test.ts` checks them against the cost the core reports, so a retune of the formula cannot leave the screen saying
// something else.
export const dividendSeconds = (balance: BalanceConfig, level: number): number =>
  balance.DIVIDEND_UPGRADE_SECONDS * balance.DIVIDEND_UPGRADE_GROWTH ** level

// Hours of the best income (issue #143), as the dividends' seconds are.
export const nightShiftHours = (balance: BalanceConfig, level: number): number =>
  balance.NIGHT_SHIFT_BASE_HOURS * balance.NIGHT_SHIFT_GROWTH ** level

export const nextDividendPct = (balance: BalanceConfig, pct: number): number =>
  Math.min(balance.DIVIDEND_CAP, pct + balance.DIVIDEND_STEP)

const plural = (n: number, unit: string): string => `${shownNumber(n)} ${unit}${n === 1 ? '' : 's'}`

// What a Franchise upgrade does, per level and as it stands now. The id picks the words; `effect` is the config's number.
export const franchiseEffect = (id: string, effect: number, level: number): string => {
  switch (id) {
    case 'sharper-tongs':
      return `+${shownNumber(effect * 100)}% counter strength per level, now +${shownNumber(effect * level * 100)}%`
    case 'open-late':
      return `Customers arrive sooner: the wait between them is x${shownNumber(effect)} per level, now x${shownNumber(effect ** level)}`
    case 'float-in-the-till':
      return `+${plural(effect, 'minute')} of previous income as your starting Cash after Move on per level, now +${plural(effect * level, 'minute')}`
    case 'franchise-handbook':
      return `Global income x${shownNumber(effect)} per level, now x${shownNumber(effect ** level)}`
    default:
      return `Effect ${shownNumber(effect)} per level`
  }
}
