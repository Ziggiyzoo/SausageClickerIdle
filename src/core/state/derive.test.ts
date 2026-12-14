import { describe, expect, it } from 'vitest'
import { toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { createDerive } from './derive.ts'
import { bumpRevision, initialState } from './state.ts'
import { deepFreeze } from './freeze.ts'

const config = tinyConfig()
const ctx = { entitlements: new Set<string>() }

describe('derive', () => {
  it('computes income as owned count times base output, summed over items', () => {
    const derive = createDerive(config)
    const s = deepFreeze({ ...initialState(config, 1), owned: { 'bun-tray': 10, 'condiment-station': 2 } })
    expect(toNumber(derive(s, ctx).incomePerSecond)).toBeCloseTo(10 * 0.2 + 2 * 1.5, 12)
  })

  it('prices each item at baseCost times ITEM_COST_GROWTH to the owned count', () => {
    const derive = createDerive(config)
    const s = deepFreeze({ ...initialState(config, 1), owned: { 'bun-tray': 3 } })
    const costs = derive(s, ctx).itemCosts
    expect(toNumber(costs['bun-tray']!)).toBeCloseTo(10 * 1.07 ** 3, 9)
    expect(toNumber(costs['condiment-station']!)).toBeCloseTo(120, 9)
  })

  it('returns the memoised object on an unchanged revision', () => {
    const derive = createDerive(config)
    const s = initialState(config, 1)
    expect(derive(s, ctx)).toBe(derive(s, ctx))
  })

  it('recomputes after the revision changes', () => {
    const derive = createDerive(config)
    const a = initialState(config, 1)
    const b = bumpRevision(deepFreeze({ ...a, owned: { 'bun-tray': 5 } }))
    const first = derive(a, ctx)
    expect(derive(b, ctx)).not.toBe(first)
    expect(toNumber(derive(b, ctx).incomePerSecond)).toBeCloseTo(1, 12)
  })

  it('does not serve one fork the other fork result when both reach the same revision', () => {
    const derive = createDerive(config)
    const root = initialState(config, 1)
    const left = bumpRevision(deepFreeze({ ...root, owned: { 'bun-tray': 1 } }))
    const right = bumpRevision(deepFreeze({ ...root, owned: { 'bun-tray': 9 } }))
    expect(left.revision).toBe(right.revision)
    expect(toNumber(derive(left, ctx).incomePerSecond)).toBeCloseTo(0.2, 12)
    expect(toNumber(derive(right, ctx).incomePerSecond)).toBeCloseTo(1.8, 12)
  })

  it('recomputes for a different entitlements set', () => {
    const derive = createDerive(config)
    const s = initialState(config, 1)
    expect(derive(s, ctx)).not.toBe(derive(s, { entitlements: new Set(['x']) }))
  })

  it('keeps one memo per entitlements set, so alternating contexts do not evict each other', () => {
    const derive = createDerive(config)
    const s = initialState(config, 1)
    const other = { entitlements: new Set<string>() }
    const first = derive(s, ctx)
    const second = derive(s, other)
    expect(derive(s, ctx)).toBe(first)
    expect(derive(s, other)).toBe(second)
  })
})
