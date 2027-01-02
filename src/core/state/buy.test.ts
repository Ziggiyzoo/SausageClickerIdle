import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { cmp, fromNumber, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { createCore } from '../index.ts'
import type { GameState } from './types.ts'
import { deepFreeze } from './freeze.ts'
import { createRng } from '../rng/index.ts'

const core = createCore(tinyConfig())
const ctx = { entitlements: new Set<string>() }
const growth = core.config.balance.ITEM_COST_GROWTH
const withCash = (s: GameState, cash: number, owned: Record<string, number> = {}): GameState =>
  deepFreeze({ ...s, cash: fromNumber(cash), owned })
const s0 = core.initialState(1)

describe('Story 2.1 acceptance: buy', () => {
  it('AC2: derives cost as baseCost * ITEM_COST_GROWTH^L', () => {
    for (const level of [0, 1, 7, 40]) {
      const s = withCash(s0, 0, { 'bun-tray': level })
      expect(toNumber(core.derive(s, ctx).itemCosts['bun-tray']!)).toBeCloseTo(10 * growth ** level, 6)
    }
  })

  it('AC3: deducts the cost, raises the level, bumps the revision and raises a buy event', () => {
    const s = deepFreeze({ ...withCash(s0, 100, { 'bun-tray': 2 }), time: 12.5 })
    const cost = toNumber(core.derive(s, ctx).itemCosts['bun-tray']!)
    const { state, result } = core.applyResult(s, { type: 'buy', item: 'bun-tray' })
    expect(result).toBe('ok')
    expect(toNumber(state.cash)).toBeCloseTo(100 - cost, 9)
    expect(state.owned).toEqual({ 'bun-tray': 3 })
    expect(state.revision).toBe(s.revision + 1)
    expect(state.outbox).toEqual([{ type: 'buy', at: s.time }])
    expect(Object.isFrozen(state)).toBe(true)
    expect(core.apply(s, { type: 'buy', item: 'bun-tray' })).toEqual(state)
    expect(s.owned).toEqual({ 'bun-tray': 2 })
  })

  it('rejects a missing action with a StateError', () => {
    for (const action of [null, undefined, 5, 'buy']) {
      expect(() => core.apply(s0, action as never)).toThrow('Invalid state operation')
    }
  })

  it('accumulates levels and raises the price across two buys', () => {
    const first = core.applyResult(withCash(s0, 100), { type: 'buy', item: 'bun-tray' })
    const second = core.applyResult(first.state, { type: 'buy', item: 'bun-tray' })
    expect(second.state.owned).toEqual({ 'bun-tray': 2 })
    expect(toNumber(second.state.cash)).toBeCloseTo(100 - 10 - 10 * growth, 9)
    expect(second.state.outbox).toHaveLength(2)
  })

  it('AC1: starts a new game with START_CASH', () => {
    expect(toNumber(s0.cash)).toBe(core.config.balance.START_CASH)
  })

  it('buys an unowned item and one priced exactly at the cash held', () => {
    const { state, result } = core.applyResult(withCash(s0, 10), { type: 'buy', item: 'bun-tray' })
    expect(result).toBe('ok')
    expect(toNumber(state.cash)).toBe(0)
    expect(state.owned).toEqual({ 'bun-tray': 1 })
  })

  it('AC4: reports insufficient and returns the very same state', () => {
    const s = withCash(s0, 9.99)
    const out = core.applyResult(s, { type: 'buy', item: 'bun-tray' })
    expect(out.result).toBe('insufficient')
    expect(out.state).toBe(s)
    expect(core.apply(s, { type: 'buy', item: 'bun-tray' })).toBe(s)
  })

  it('AC4: reports unknown for ids outside the config and malformed payloads', () => {
    const s = withCash(s0, 1e9)
    for (const item of ['nope', '__proto__', 'constructor', 'toString', '', 7, null, undefined, {}]) {
      const out = core.applyResult(s, { type: 'buy', item } as never)
      expect(out.result).toBe('unknown')
      expect(out.state).toBe(s)
    }
  })

  it('AC5: cash rises by sum(baseOutput * level) * dt with no boundary', () => {
    const s = withCash(s0, 0, { 'bun-tray': 4, 'condiment-station': 3 })
    const next = core.step(s, 2.5, createRng(1))
    expect(toNumber(next.cash)).toBeCloseTo((0.2 * 4 + 1.5 * 3) * 2.5, 9)
  })

  it('AC6: cost is strictly increasing in level (property)', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 400 }), (level) => {
        const at = (l: number) => core.derive(withCash(s0, 0, { 'bun-tray': l }), ctx).itemCosts['bun-tray']!
        expect(cmp(at(level + 1), at(level))).toBeGreaterThan(0)
      }),
    )
  })

  it('AC6: an unaffordable buy never changes the state (property)', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 60 }), fc.double({ min: 0, max: 1, noNaN: true }), (level, frac) => {
        const base = withCash(s0, 0, { 'bun-tray': level })
        const cost = toNumber(core.derive(base, ctx).itemCosts['bun-tray']!)
        const s = withCash(s0, cost * frac * 0.999999, { 'bun-tray': level })
        const out = core.applyResult(s, { type: 'buy', item: 'bun-tray' })
        expect(out.result).toBe('insufficient')
        expect(out.state).toBe(s)
      }),
    )
  })
})

describe('the region gate', () => {
  const base = tinyConfig()
  const two = createCore({
    ...base,
    items: [...base.items, { id: 'onion-fryer', name: 'Onion Fryer', baseCost: 190000, baseOutput: 750 }],
    regions: [
      base.regions[0]!,
      {
        id: 'market-town',
        name: 'Market Town',
        tierLabel: 'Stand',
        itemIds: ['onion-fryer'],
        locations: [
          { id: 'market-square', name: 'Market Square', rivalName: 'Batterside Market Hatch', rivalGrowthScale: 1 },
        ],
      },
    ],
  })
  const rich = (region: number): GameState => deepFreeze({ ...two.initialState(1), region, cash: fromNumber(1e12) })
  const reachedItems = (region: number) => two.config.regions.slice(0, region + 1).flatMap(({ itemIds }) => itemIds)
  const all = ['grill-master', ...two.config.items.map((i) => i.id)]

  it('refuses an item outside the current region, charges nothing and reports locked', () => {
    const s = rich(0)
    const out = two.applyResult(s, { type: 'buy', item: 'onion-fryer' })
    expect(out.result).toBe('locked')
    expect(out.state).toBe(s)
    expect(two.apply(s, { type: 'buy', item: 'onion-fryer' })).toBe(s)
  })

  it('keeps every item from reached regions, and Grill Master, buyable', () => {
    for (const region of [0, 1]) {
      for (const item of [...reachedItems(region), 'grill-master'])
        expect(two.applyResult(rich(region), { type: 'buy', item }).result, `${region} ${item}`).toBe('ok')
    }
  })

  it('still reports unknown, not locked, for an id in no region of the config', () => {
    expect(two.applyResult(rich(0), { type: 'buy', item: 'nope' }).result).toBe('unknown')
  })

  it('throws on a region outside the config rather than calling every item locked, but still says unknown first', () => {
    const corrupt = deepFreeze({ ...two.initialState(1), region: 9, cash: fromNumber(1e12) })
    expect(() => two.applyResult(corrupt, { type: 'buy', item: 'bun-tray' })).toThrow('Invalid state operation')
    expect(() => two.buyable(corrupt)).toThrow('Invalid state operation')
    expect(two.applyResult(corrupt, { type: 'buy', item: 'nope' }).result).toBe('unknown')
  })

  it('lists exactly what buy accepts, with Grill Master first and reached items in config order', () => {
    for (const region of [0, 1]) {
      const s = rich(region)
      expect(two.buyable(s)).toEqual(['grill-master', ...reachedItems(region)])
      expect([...two.buyable(s)].sort()).toEqual(
        all.filter((item) => two.applyResult(s, { type: 'buy', item }).result === 'ok').sort(),
      )
    }
  })

  it('never buys an item from a future region, whatever the cash and level (property)', async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(0, 1),
        fc.constantFrom(...all),
        fc.double({ min: 0, max: 1e15, noNaN: true }),
        fc.integer({ min: 0, max: 50 }),
        (region, item, cash, level) => {
          const s = deepFreeze({
            ...two.initialState(1),
            region,
            cash: fromNumber(cash),
            owned: Object.fromEntries(all.filter((id) => id !== 'grill-master').map((id) => [id, level])),
          })
          const out = two.applyResult(s, { type: 'buy', item })
          if (item === 'grill-master' || reachedItems(region).includes(item)) expect(out.result).not.toBe('locked')
          else {
            expect(out.result).toBe('locked')
            expect(out.state).toBe(s)
          }
        },
      ),
    )
  })
})
