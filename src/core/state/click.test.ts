import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fromNumber, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { GRILL_MASTER_ID, createCore, serializeState } from '../index.ts'
import type { GameState } from './types.ts'
import { deepFreeze } from './freeze.ts'

const core = createCore(tinyConfig())
const b = core.config.balance
const ctx = { entitlements: new Set<string>() }
const s0 = core.initialState(1)
const make = (cash: number, grillMaster = 0, owned: Record<string, number> = {}): GameState =>
  deepFreeze({ ...s0, cash: fromNumber(cash), grillMaster, owned })
const clickValueAt = (level: number, income: number) =>
  b.CLICK_FLAT * (1 + b.CLICK_FLAT_PER_LEVEL * level) + b.CLICK_INCOME_SHARE * income

describe('Story 2.2 acceptance: Grill Master', () => {
  it('AC1: derives clickValue from the Grill Master level and income', () => {
    for (const level of [0, 1, 9]) {
      const s = make(0, level, { 'bun-tray': 9, 'condiment-station': 4 })
      const income = 0.2 * 9 + 1.5 * 4
      expect(toNumber(core.derive(s, ctx).clickValue)).toBeCloseTo(clickValueAt(level, income), 9)
    }
  })

  it('AC2: a click pays clickValue, counts once and raises a click event', () => {
    const s = deepFreeze({ ...make(5, 3, { 'bun-tray': 10 }), time: 7.5 })
    const value = toNumber(core.derive(s, ctx).clickValue)
    const { state, result } = core.applyResult(s, { type: 'click' })
    expect(result).toBe('ok')
    expect(toNumber(state.cash)).toBeCloseTo(5 + value, 9)
    expect(state.clicks).toBe(s.clicks + 1)
    expect(state.outbox).toEqual([{ type: 'click', at: 7.5 }])
    expect(state.grillMaster).toBe(3)
    expect(Object.isFrozen(state)).toBe(true)
    expect(core.apply(s, { type: 'click' })).toEqual(state)
    expect(s.clicks).toBe(0)
  })

  it('AC2: clicks accumulate', () => {
    // Spaced past the bucket's refill so every click counts (Story 2.3 caps simultaneous ones).
    let s = s0
    for (let i = 0; i < 3; i++) s = core.apply({ ...s, time: s.time + 1 }, { type: 'click' })
    expect(s.clicks).toBe(3)
    expect(toNumber(s.cash)).toBeCloseTo(b.START_CASH + 3 * clickValueAt(0, 0), 9)
  })

  it('AC3: buying a Grill Master level uses the item cost formula through buy', () => {
    const cost = (level: number) => b.GRILL_MASTER_BASE_COST * b.ITEM_COST_GROWTH ** level
    for (const level of [0, 2, 30]) {
      expect(toNumber(core.derive(make(0, level), ctx).itemCosts[GRILL_MASTER_ID]!)).toBeCloseTo(cost(level), 6)
    }
    const s = deepFreeze({ ...make(100, 2, { 'bun-tray': 1 }), time: 3 })
    const { state, result } = core.applyResult(s, { type: 'buy', item: GRILL_MASTER_ID })
    expect(result).toBe('ok')
    expect(state.grillMaster).toBe(3)
    expect(state.owned).toEqual({ 'bun-tray': 1 })
    expect(toNumber(state.cash)).toBeCloseTo(100 - cost(2), 9)
    expect(state.revision).toBe(s.revision + 1)
    expect(state.outbox).toEqual([{ type: 'buy', at: 3 }])
  })

  it('AC3: an unaffordable Grill Master buy returns the same state', () => {
    const s = make(14.99)
    const out = core.applyResult(s, { type: 'buy', item: GRILL_MASTER_ID })
    expect(out.result).toBe('insufficient')
    expect(out.state).toBe(s)
  })

  it('AC3: a Grill Master buy raises clickValue (derive memo sees the new level)', () => {
    const s = make(100)
    const before = toNumber(core.derive(s, ctx).clickValue)
    const after = toNumber(core.derive(core.apply(s, { type: 'buy', item: GRILL_MASTER_ID }), ctx).clickValue)
    expect(after).toBeCloseTo(before + b.CLICK_FLAT * b.CLICK_FLAT_PER_LEVEL, 9)
  })

  it('derive does not serve a stale result when only the Grill Master level differs', () => {
    const a = make(0, 1)
    const b2 = deepFreeze({ ...a, grillMaster: 5 })
    expect(b2.owned).toBe(a.owned)
    expect(b2.revision).toBe(a.revision)
    const first = core.derive(a, ctx)
    const second = core.derive(b2, ctx)
    expect(toNumber(second.clickValue)).toBeGreaterThan(toNumber(first.clickValue))
    expect(toNumber(second.itemCosts[GRILL_MASTER_ID]!)).toBeGreaterThan(toNumber(first.itemCosts[GRILL_MASTER_ID]!))
  })

  it('AC4: serialised state holds click counters as plain data and no derived value', () => {
    const s = core.apply(core.apply(make(100, 4), { type: 'click' }), { type: 'click' })
    const out = serializeState(s)
    expect(out.grillMaster).toBe(4)
    expect(out.clicks).toBe(2)
    expect(JSON.parse(JSON.stringify(out))).toEqual(out)
    expect(JSON.stringify(out)).not.toMatch(/clickValue|incomePerSecond|itemCosts/)
    expect(Object.keys(s)).not.toContain('clickValue')
  })

  it('AC5: a click leaves events, boundaries, rng and the revision alone', () => {
    const s = core.apply(make(0), { type: 'click' })
    expect(s.revision).toBe(0)
    expect(s.boundaries).toEqual(s0.boundaries)
    expect(s.rng).toEqual(s0.rng)
    expect(s.outbox.map((e) => e.type)).toEqual(['click'])
  })

  it('property: clickValue never decreases with Grill Master level', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 500 }), (level) => {
        const at = (l: number) => toNumber(core.derive(make(0, l), ctx).clickValue)
        expect(at(level + 1)).toBeGreaterThan(at(level))
      }),
    )
  })
})
