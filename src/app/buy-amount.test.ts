// Story 8.5: the shell's buy path uses the stored buy amount once Fete Worse Than Death has unlocked bulk-buy (owner
// decision OD8), and a single level before that, whatever the device holds.
import { describe, expect, it } from 'vitest'
import { fromNumber } from '../core/big/index.ts'
import { BUY_AMOUNTS as CORE_BUY_AMOUNTS, createCore } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { deepFreeze } from '../core/state/freeze.ts'
import { config } from '../data/index.ts'
import { BUY_AMOUNTS } from '../ui/settings-values.ts'
import { buyAction, effectiveBuyAmount, nextBuyAmount } from './buy-amount.ts'
import { DEFAULT_SETTINGS, bulkBuyUnlocked } from './settings.ts'
import type { Settings } from './settings.ts'

const core = createCore(config)
const fresh = (patch: Partial<GameState> = {}): GameState => {
  const s = core.initialState(3)
  return deepFreeze({ ...s, cash: fromNumber(1e12), ...patch })
}
const withAmount = (buyAmount: Settings['buyAmount']): Settings => ({ ...DEFAULT_SETTINGS, buyAmount })

describe('bulkBuyUnlocked reads the achievements state', () => {
  it('is locked on a new game and unlocked by Fete Worse Than Death', () => {
    expect(bulkBuyUnlocked(core, fresh())).toBe(false)
    expect(bulkBuyUnlocked(core, fresh({ achievements: ['fete-worse-than-death'] }))).toBe(true)
    expect(bulkBuyUnlocked(core, fresh({ achievements: ['hot-off-the-grill'] }))).toBe(false)
  })
})

describe('the buy amount the shell uses', () => {
  it('lists the amounts the core accepts', () => {
    expect([...BUY_AMOUNTS]).toEqual([...CORE_BUY_AMOUNTS])
  })

  it.each([1, 10, 100, 'max'] as const)('uses the stored %s once bulk-buy is unlocked', (amount) => {
    expect(effectiveBuyAmount(withAmount(amount), true)).toBe(amount)
    expect(buyAction('bun-tray', withAmount(amount), true)).toEqual({ type: 'buy', item: 'bun-tray', amount })
  })

  it.each([10, 100, 'max'] as const)('buys one level while locked, however %s was stored', (amount) => {
    expect(effectiveBuyAmount(withAmount(amount), false)).toBe(1)
    expect(buyAction('bun-tray', withAmount(amount), false)).toEqual({ type: 'buy', item: 'bun-tray', amount: 1 })
  })

  it('buys through the core: a stored x10 buys ten once unlocked, one before', () => {
    const settings = withAmount(10)
    const locked = fresh()
    const before = core.applyResult(locked, buyAction('bun-tray', settings, bulkBuyUnlocked(core, locked)))
    expect(before.result).toBe('ok')
    expect(before.state.owned['bun-tray']).toBe(1)
    const open = fresh({ achievements: ['fete-worse-than-death'] })
    const after = core.applyResult(open, buyAction('bun-tray', settings, bulkBuyUnlocked(core, open)))
    expect(after.result).toBe('ok')
    expect(after.state.owned['bun-tray']).toBe(10)
  })
})

describe('the next buy amount (Story 10.4)', () => {
  it('follows the list the settings screen shows and wraps from Max to x1', () => {
    expect(BUY_AMOUNTS.map((amount) => nextBuyAmount(amount))).toEqual([10, 100, 'max', 1])
  })
})
