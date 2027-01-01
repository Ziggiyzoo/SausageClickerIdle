// Story 8.5 on the shipped config: Fete Worse Than Death carries the `bulk-buy` unlock, so x10, x100 and max open when
// the region is complete and not before. Core tests may not import src/data, so the shipped list is checked here.
import { describe, expect, it } from 'vitest'
import { fromNumber } from '../core/big/index.ts'
import { GRILL_MASTER_ID, createCore } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { deepFreeze } from '../core/state/freeze.ts'
import { config } from '../data/index.ts'

const core = createCore(config)
const base = (patch: Partial<GameState> = {}): GameState => {
  const s = core.initialState(7)
  return deepFreeze({ ...s, time: 400, cash: fromNumber(1e12), revision: s.revision + 1, ...patch })
}

describe('the shipped config unlocks bulk-buy with Fete Worse Than Death', () => {
  it('carries the unlock on that achievement alone', () => {
    expect(config.achievements.filter((a) => a.unlock === 'bulk-buy').map((a) => a.id)).toEqual([
      'fete-worse-than-death',
    ])
  })

  it('refuses x10, x100 and max before the region is complete, and buys one level', () => {
    const s = base()
    expect(core.achievements.unlocked(s, 'bulk-buy')).toBe(false)
    for (const amount of [10, 100, 'max'] as const)
      expect(core.applyResult(s, { type: 'buy', item: 'bun-tray', amount }).result).toBe('notUnlocked')
    expect(core.applyResult(s, { type: 'buy', item: 'bun-tray', amount: 1 }).result).toBe('ok')
  })

  it('opens them at the Village Fête win, for items and Grill Master', () => {
    const location = config.regions[0]!.locations.length - 1
    const s = core.checkWin(base({ location, owned: { 'tea-urn': 1000 } }))
    expect(s.win).not.toBeNull()
    expect(s.endOfSlice).toBe(false)
    expect(s.outbox.filter((e) => e.type === 'achievementUnlocked' && e.id === 'fete-worse-than-death')).toHaveLength(1)
    expect(core.achievements.unlocked(s, 'bulk-buy')).toBe(true)
    const ten = core.applyResult(s, { type: 'buy', item: 'bun-tray', amount: 10 })
    expect(ten.result).toBe('ok')
    expect(ten.state.owned['bun-tray']).toBe(10)
    expect(core.applyResult(s, { type: 'buy', item: GRILL_MASTER_ID, amount: 100 }).state.grillMaster).toBe(100)
    expect(
      core.applyResult(s, { type: 'buy', item: 'bun-tray', amount: 'max' }).state.owned['bun-tray'],
    ).toBeGreaterThan(100)
  })
})
