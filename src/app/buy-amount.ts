import type { Action } from '../core/index.ts'
import { BUY_AMOUNTS } from '../ui/settings-values.ts'
import type { BuyAmount, Settings } from './settings.ts'

// The amount a buy uses: the stored setting once bulk-buy is unlocked, a single level before (Story 8.5, owner decision
// OD8). The setting survives on the device whatever game is loaded, so it is checked against the unlock here as well as
// in the core, which refuses an amount that is not unlocked.
export const effectiveBuyAmount = (settings: Pick<Settings, 'buyAmount'>, unlocked: boolean): BuyAmount =>
  unlocked ? settings.buyAmount : 1

// Epic 10's buy buttons must dispatch this.
export const buyAction = (item: string, settings: Pick<Settings, 'buyAmount'>, unlocked: boolean): Action => ({
  type: 'buy',
  item,
  amount: effectiveBuyAmount(settings, unlocked),
})

// The order the settings screen lists, so the `B` key and the select agree; Max wraps to a single level.
export const nextBuyAmount = (current: BuyAmount): BuyAmount =>
  BUY_AMOUNTS[(BUY_AMOUNTS.indexOf(current) + 1) % BUY_AMOUNTS.length]!
