import { fromNumber } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import type { CounterName } from '../config/index.ts'
import type { GameState } from '../state/types.ts'

// What a counter reads, from the saved fields alone, so the save reader can check a count against the counters it holds.
export type CounterFields = Pick<
  GameState,
  | 'clicks'
  | 'eventsCountered'
  | 'customersServed'
  | 'conquered'
  | 'cashEarned'
  | 'sharesEarned'
  | 'highestIncome'
  | 'grillMaster'
>

// Shares read `sharesEarned`, which a Franchise purchase leaves alone (OD6).
export const READERS: Readonly<Record<CounterName, (state: CounterFields) => Big>> = {
  clicks: (s) => fromNumber(s.clicks),
  eventsCountered: (s) => fromNumber(s.eventsCountered),
  customersServed: (s) => fromNumber(s.customersServed),
  locationsConquered: (s) => fromNumber(s.conquered.length),
  cashEarned: (s) => s.cashEarned,
  sharesEarned: (s) => s.sharesEarned,
  highestIncomePerSecond: (s) => s.highestIncome,
  grillMasterLevel: (s) => fromNumber(s.grillMaster),
}
