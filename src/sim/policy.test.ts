import { describe, expect, it } from 'vitest'
import { applyOverrides, createCore } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { ZERO, fromNumber } from '../core/big/index.ts'
import { config } from '../data/index.ts'
import { runOne } from './run.ts'
import { createPaybackPolicy } from './policy.ts'
import { PROFILES } from './profiles.ts'

const stateWith = (core: ReturnType<typeof createCore>, patch: Partial<GameState>): GameState => ({
  ...core.initialState(1),
  ...patch,
})

describe('paybackPolicy', () => {
  const core = createCore(config)

  it('considers what buy accepts: Grill Master and the current region items', () => {
    expect(core.buyable(core.initialState(1))).toEqual([
      'grill-master',
      'bun-tray',
      'condiment-station',
      'second-griddle',
      'tea-urn',
    ])
  })

  it('buys the lowest cost / delta-income: Bun Tray when idle, Grill Master when clicking', () => {
    const state = stateWith(core, { cash: fromNumber(1000) })
    expect(createPaybackPolicy(core, PROFILES.idle!)(state)?.item).toBe('bun-tray')
    expect(createPaybackPolicy(core, PROFILES.active!)(state)?.item).toBe('grill-master')
  })

  it('never chooses an item from a later region, even when it would pay back fastest, because buy refuses it', () => {
    // Onion Fryer (region 2, items index 4) made absurdly cheap: unrestricted it would win.
    const cheap = createCore(applyOverrides(core.config, { 'items.4.baseCost': 0.001 }))
    const state = stateWith(cheap, { cash: fromNumber(1000) })
    for (const profile of Object.values(PROFILES)) {
      const choice = createPaybackPolicy(cheap, profile)(state)
      expect(cheap.buyable(state)).toContain(choice?.item)
      expect(choice?.item).not.toBe('onion-fryer')
    }
  })

  it('chooses a milestone-gated item when the next milestone is within the lookahead', () => {
    // Bun Tray at 9 levels is one level from the x1.25 milestone, so its bundle pays back
    // faster than the cheaper-looking single purchases; with lookahead 1 and 8 owned it cannot
    // see the milestone and picks the other item.
    const owned = { 'bun-tray': 8, 'condiment-station': 0 }
    const state = stateWith(core, { owned, cash: fromNumber(1e6), revision: 1 })
    const near = createCore(applyOverrides(core.config, { MILESTONE_LOOKAHEAD: 10 }))
    const blind = createCore(applyOverrides(core.config, { MILESTONE_LOOKAHEAD: 1 }))
    const withSight = createPaybackPolicy(near, PROFILES.idle!)(state)?.item
    const withoutSight = createPaybackPolicy(blind, PROFILES.idle!)(state)?.item
    expect(withSight).toBe('bun-tray')
    expect(withoutSight).not.toBe('bun-tray')
  })

  it('chooses as it would without a running event: it values purchases on income before events', () => {
    // A cut that scales items but not clicks would tip a clicking profile from Bun Tray to Grill Master.
    const rain = {
      id: 'rain-shower',
      target: 'yours',
      multiplier: 0.05,
      counterFactor: 0.15,
      counter: ZERO,
      startedAt: 0,
      endsAt: 20,
    } as const
    const quiet = stateWith(core, { grillMaster: 110, cash: fromNumber(1e9), revision: 1 })
    const busy = { ...quiet, activeEvent: rain, revision: 2 }
    for (const profile of [PROFILES.active!, PROFILES.baseline!]) {
      expect(createPaybackPolicy(core, profile)(quiet)?.item).toBe('bun-tray')
      expect(createPaybackPolicy(core, profile)(busy)).toEqual(createPaybackPolicy(core, profile)(quiet))
    }
  })

  it('values an item at what it adds to income with dividends: a conquered location tips a clicker to the item', () => {
    // Dividends are paid on item income, so they raise an item's gain and leave the click's gain alone.
    const bare = stateWith(core, { cash: fromNumber(1e9), grillMaster: 60, location: 1, revision: 1 })
    const paying = {
      ...bare,
      revision: 2,
      conquered: [
        {
          region: 0,
          location: 0,
          peakShare: 0.96,
          secondsHeld: 0,
          dominance: 1,
          startDividendPct: 1,
          dominanceBonus: 0,
        },
      ],
    }
    const active = createPaybackPolicy(core, PROFILES.active!)
    expect(active(bare)?.item).toBe('grill-master')
    expect(active(paying)?.item).toBe('bun-tray')
  })

  it('returns the cost of the next level of the chosen item', () => {
    const choice = createPaybackPolicy(core, PROFILES.idle!)(core.initialState(1))
    expect(choice?.item).toBe('bun-tray')
    expect(choice?.cost.toNumber()).toBe(10)
  })

  it('handles ITEM_COST_GROWTH of 1 (linear bundle cost) near a milestone and runs on', () => {
    const flat = createCore(applyOverrides(core.config, { ITEM_COST_GROWTH: 1, MILESTONE_LOOKAHEAD: 10 }))
    const state = stateWith(flat, {
      owned: { 'condiment-station': 8 },
      cash: fromNumber(1e6),
      revision: 1,
    })
    expect(createPaybackPolicy(flat, PROFILES.idle!)(state)?.item).toBe('condiment-station')
    const result = runOne(flat, PROFILES.idle!, 1, { endTime: 100 })
    expect(result.fault).toBeNull()
  })
})
