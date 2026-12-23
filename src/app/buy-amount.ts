import type { Action } from '../core/index.ts'
import type { BuyAmount, Settings } from './settings.ts'

// The amount a buy uses: the stored setting once bulk-buy is unlocked, a single level before (Story 8.5, owner decision
// OD8). The setting survives on the device whatever game is loaded, so it is checked against the unlock here as well as in
// the core, which refuses an amount that is not unlocked.
export const effectiveBuyAmount = (settings: Pick<Settings, 'buyAmount'>, unlocked: boolean): BuyAmount =>
  unlocked ? settings.buyAmount : 1

// What the shell dispatches for a buy button (Epic 10 draws the buttons).
export const buyAction = (item: string, settings: Pick<Settings, 'buyAmount'>, unlocked: boolean): Action => ({
  type: 'buy',
  item,
  amount: effectiveBuyAmount(settings, unlocked),
})
