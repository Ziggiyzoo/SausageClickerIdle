// Story 8.5: `{type:'buy', item, amount}`. Bulk-buy is unlocked by the achievement that carries `bulk-buy`; the shipped
// list is checked in src/sim/bulk-buy.test.ts (core tests may not import src/data).
import { describe, expect, it } from 'vitest'
import { fromNumber, fromString, isFinite, toNumber } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import type { GameConfig } from '../config/index.ts'
import { GRILL_MASTER_ID, MAX_MILESTONE_EVENTS, createCore } from '../index.ts'
import type { Action, Core, GameState } from '../index.ts'
import { deepFreeze } from './freeze.ts'

type Achievement = GameConfig['achievements'][number]
// Never met by play: a test holds it in the state instead.
const fete: Achievement = {
  id: 'fete',
  name: 'Fete',
  condition: { kind: 'counter', counter: 'clicks', threshold: 1e15 },
  unlock: 'bulk-buy',
}
const core: Core = createCore({ ...tinyConfig(), achievements: [fete] })
const ctx = { entitlements: new Set<string>() }
const growth = core.config.balance.ITEM_COST_GROWTH
const base = core.initialState(1)
const locked = (cash: Big, patch: Partial<GameState> = {}): GameState => deepFreeze({ ...base, cash, ...patch })
const unlocked = (cash: Big, patch: Partial<GameState> = {}): GameState =>
  deepFreeze({ ...base, cash, achievements: ['fete'], revision: 1, ...patch })
const buy = (state: GameState, amount: unknown, item = 'bun-tray') =>
  core.applyResult(state, { type: 'buy', item, amount } as Action)

// What n levels from `level` cost, one level at a time (the oracle for the closed form).
const stepwise = (item: string, level: number, n: number): number => {
  const first = item === GRILL_MASTER_ID ? core.config.balance.GRILL_MASTER_BASE_COST : 10
  let total = 0
  for (let i = 0; i < n; i++) total += first * growth ** (level + i)
  return total
}

describe('AC1/AC2: an amount buys that many levels at the summed cost', () => {
  it('buys 10 levels for the sum of their prices, with one buy event', () => {
    const s = unlocked(fromNumber(1e6), { owned: { 'bun-tray': 3 } })
    const { state, result } = buy(s, 10)
    expect(result).toBe('ok')
    expect(state.owned).toEqual({ 'bun-tray': 13 })
    expect(toNumber(state.cash)).toBeCloseTo(1e6 - stepwise('bun-tray', 3, 10), 4)
    expect(state.outbox.filter((e) => e.type === 'buy')).toEqual([{ type: 'buy', at: s.time }])
    expect(state.revision).toBeGreaterThan(s.revision)
  })

  it('buys 100 levels', () => {
    const { state, result } = buy(unlocked(fromNumber(1e12)), 100)
    expect(result).toBe('ok')
    expect(state.owned).toEqual({ 'bun-tray': 100 })
    expect(toNumber(state.cash) / (1e12 - stepwise('bun-tray', 0, 100))).toBeCloseTo(1, 9)
  })

  it('takes amount 1, or none, as the single buy it always was', () => {
    const s = locked(fromNumber(100))
    const plain = core.applyResult(s, { type: 'buy', item: 'bun-tray' })
    expect(buy(s, 1)).toEqual(plain)
    expect(plain.result).toBe('ok')
  })

  it('takes the same amounts for Grill Master', () => {
    const { state, result } = buy(unlocked(fromNumber(1e6)), 10, GRILL_MASTER_ID)
    expect(result).toBe('ok')
    expect(state.grillMaster).toBe(10)
    expect(toNumber(state.cash)).toBeCloseTo(1e6 - stepwise(GRILL_MASTER_ID, 0, 10), 4)
  })

  it('does not buy a partial amount, and returns the very same state', () => {
    const s = unlocked(fromNumber(stepwise('bun-tray', 0, 7)))
    const out = buy(s, 10)
    expect(out.result).toBe('insufficient')
    expect(out.state).toBe(s)
  })

  it('buys when the cash is just above the summed price, and not when just below', () => {
    const cost = stepwise('bun-tray', 0, 10)
    expect(buy(unlocked(fromNumber(cost * 1.000001)), 10).result).toBe('ok')
    expect(buy(unlocked(fromNumber(cost * 0.999999)), 10).result).toBe('insufficient')
  })
})

describe('AC2: an amount that is not unlocked is rejected, and applyResult says so', () => {
  it.each([10, 100, 'max'])('refuses %s while bulk-buy is locked', (amount) => {
    const s = locked(fromNumber(1e12))
    const out = buy(s, amount)
    expect(out.result).toBe('notUnlocked')
    expect(out.state).toBe(s)
    expect(core.apply(s, { type: 'buy', item: 'bun-tray', amount: amount as 10 })).toBe(s)
  })

  it.each([5, 0, -1, 1.5, NaN, 'all', '10', null, {}, [], true])(
    'refuses the amount %j as unknown, unlocked or not',
    (a) => {
      for (const s of [locked(fromNumber(1e12)), unlocked(fromNumber(1e12))]) {
        const out = buy(s, a)
        expect(out.result).toBe('unknown')
        expect(out.state).toBe(s)
      }
    },
  )

  it('still reports an item outside the shop before the amount', () => {
    expect(buy(locked(fromNumber(1e12)), 10, 'nope').result).toBe('unknown')
    expect(buy(locked(fromNumber(1e12)), 10, 'constructor').result).toBe('unknown')
  })
})

describe('AC2: max buys as many as can be afforded, in closed form', () => {
  const owned = (state: GameState): number => state.owned['bun-tray'] ?? 0

  it('buys the largest count whose summed price fits, and one more would not', () => {
    for (const cash of [12, 25, 1000, 123_456, 9e7]) {
      const s = unlocked(fromNumber(cash), { owned: { 'bun-tray': 2 } })
      const { state, result } = buy(s, 'max')
      const n = owned(state) - 2
      expect(result, String(cash)).toBe('ok')
      expect(stepwise('bun-tray', 2, n)).toBeLessThanOrEqual(cash * (1 + 1e-12))
      expect(stepwise('bun-tray', 2, n + 1)).toBeGreaterThan(cash * (1 - 1e-12))
      expect(toNumber(state.cash)).toBeGreaterThanOrEqual(-1e-6)
    }
  })

  it('reports insufficient, and returns the same state, when not even one level is affordable', () => {
    const s = unlocked(fromNumber(9))
    const out = buy(s, 'max')
    expect(out.result).toBe('insufficient')
    expect(out.state).toBe(s)
  })

  it('buys exactly one for the cash of one', () => {
    expect(owned(buy(unlocked(fromNumber(10)), 'max').state)).toBe(1)
  })

  it('works out a very large cash without a loop over the levels', () => {
    const cash = fromString('1e300000')
    const s = unlocked(cash)
    const { state, result } = buy(s, 'max')
    expect(result).toBe('ok')
    const n = owned(state)
    expect(n).toBeGreaterThan(1e6)
    // Past double range, so the sum is compared in logarithms: it is base * (g^n - 1) / (g - 1), about g^n for large n.
    const sum = (levels: number): number => Math.log10(10 / (growth - 1)) + levels * Math.log10(growth)
    expect(sum(n)).toBeLessThanOrEqual(300000 + 1e-6)
    expect(sum(n + 1)).toBeGreaterThan(300000 - 1e-6)
    expect(isFinite(state.cash)).toBe(true)
    // A loop over some nine million levels would not finish in this time.
  }, 1000)

  it('takes a count of levels a save can hold, however much cash there is', () => {
    const s = unlocked(fromString('1e1000000000000000'))
    const out = buy(s, 'max')
    expect(out.result).toBe('ok')
    expect(owned(out.state)).toBe(Number.MAX_SAFE_INTEGER)
    expect(isFinite(out.state.cash)).toBe(true)
  }, 1000)
})

describe('AC3: a bulk purchase counts every milestone it crosses', () => {
  const milestones = (s: GameState) => s.outbox.filter((e) => e.type === 'milestone').length

  it('raises one event per crossed milestone and lifts income as the same levels bought singly do', () => {
    const s = unlocked(fromNumber(1e15), { owned: { 'bun-tray': 5 } })
    const bulk = buy(s, 100).state
    expect(milestones(bulk)).toBe(core.milestones.crossed(5, 105))
    expect(core.milestones.crossed(5, 105)).toBe(10)
    let single = s
    for (let i = 0; i < 100; i++) single = core.apply(single, { type: 'buy', item: 'bun-tray' })
    expect(milestones(single)).toBe(milestones(bulk))
    expect(toNumber(core.derive(bulk, ctx).incomePerSecond)).toBeCloseTo(
      toNumber(core.derive(single, ctx).incomePerSecond),
      6,
    )
  })

  it('counts them for Grill Master and for max, and not one that is not reached', () => {
    const gm = buy(unlocked(fromNumber(1e15)), 100, GRILL_MASTER_ID).state
    expect(gm.grillMaster).toBe(100)
    expect(milestones(gm)).toBe(10)
    const short = buy(unlocked(fromNumber(1e15), { owned: { 'bun-tray': 5 } }), 4).state
    expect(milestones(short)).toBe(0)
  })

  it('keeps the work and the outbox bounded for a huge purchase', () => {
    const out = buy(unlocked(fromString('1e300000')), 'max').state
    expect(out.outbox.filter((e) => e.type === 'milestone')).toHaveLength(MAX_MILESTONE_EVENTS)
  })

  it('finds an achievement threshold a bulk purchase jumps over', () => {
    const levels: Achievement = {
      id: 'big-tray',
      name: 'Big tray',
      condition: { kind: 'itemLevel', item: 'bun-tray', threshold: 50 },
    }
    const master: Achievement = {
      id: 'big-master',
      name: 'Big master',
      condition: { kind: 'counter', counter: 'grillMasterLevel', threshold: 25 },
    }
    const c = createCore({ ...tinyConfig(), achievements: [fete, levels, master] })
    const s = deepFreeze({ ...c.initialState(1), cash: fromNumber(1e15), achievements: ['fete'], revision: 1 })
    const tray = c.applyResult(s, { type: 'buy', item: 'bun-tray', amount: 100 }).state
    expect(tray.achievements).toContain('big-tray')
    const gm = c.applyResult(s, { type: 'buy', item: GRILL_MASTER_ID, amount: 'max' }).state
    expect(gm.achievements).toContain('big-master')
  })
})

describe('the edges of the closed form', () => {
  const with_ = (balance: Partial<GameConfig['balance']>): Core => {
    const base = tinyConfig()
    return createCore({ ...base, achievements: [fete], balance: { ...base.balance, ...balance } })
  }
  const heldBy = (c: Core, cash: Big): GameState => deepFreeze({ ...c.initialState(1), cash, achievements: ['fete'] })

  it('refuses a purchase that would pass the levels a save can hold, as capped, and the same state', () => {
    const s = unlocked(fromNumber(1e300), { owned: { 'bun-tray': Number.MAX_SAFE_INTEGER - 5 } })
    const out = buy(s, 10)
    expect(out.result).toBe('capped')
    expect(out.state).toBe(s)
  })

  it('reports capped for a single buy at the level limit, where it used to buy an unsafe level', () => {
    const s = unlocked(fromNumber(1e300), { owned: { 'bun-tray': Number.MAX_SAFE_INTEGER } })
    for (const amount of [1, undefined]) {
      const out = buy(s, amount)
      expect(out.result).toBe('capped')
      expect(out.state).toBe(s)
    }
    const before = unlocked(fromString('1e1000000000000000'), { owned: { 'bun-tray': Number.MAX_SAFE_INTEGER - 1 } })
    expect(buy(before, 1).state.owned['bun-tray']).toBe(Number.MAX_SAFE_INTEGER)
  })

  it('reports capped for max at the level limit too, not insufficient', () => {
    const s = unlocked(fromNumber(1e300), { owned: { 'bun-tray': Number.MAX_SAFE_INTEGER } })
    expect(buy(s, 'max').result).toBe('capped')
  })

  it('prices levels at a flat cost when the growth is 1', () => {
    const c = with_({ ITEM_COST_GROWTH: 1 })
    const out = c.applyResult(heldBy(c, fromNumber(105)), { type: 'buy', item: 'bun-tray', amount: 'max' })
    expect(out.state.owned['bun-tray']).toBe(10)
    expect(toNumber(out.state.cash)).toBeCloseTo(5, 9)
    expect(c.applyResult(heldBy(c, fromNumber(95)), { type: 'buy', item: 'bun-tray', amount: 10 }).result).toBe(
      'insufficient',
    )
  })

  it('buys every level once the cash passes the total of falling prices (growth below 1)', () => {
    const c = with_({ ITEM_COST_GROWTH: 0.5 })
    // The prices 10, 5, 2.5 ... sum to 20, so 1e6 covers any count.
    const out = c.applyResult(heldBy(c, fromNumber(1e6)), { type: 'buy', item: 'bun-tray', amount: 'max' })
    expect(out.result).toBe('ok')
    expect(out.state.owned['bun-tray']).toBe(Number.MAX_SAFE_INTEGER)
    const some = c.applyResult(heldBy(c, fromNumber(17.5)), { type: 'buy', item: 'bun-tray', amount: 'max' })
    expect(some.state.owned['bun-tray']).toBe(2 + 1)
  })

  it('takes one level of a free price for max', () => {
    const c = with_({ GRILL_MASTER_BASE_COST: 0 })
    const out = c.applyResult(heldBy(c, fromNumber(0)), { type: 'buy', item: GRILL_MASTER_ID, amount: 'max' })
    expect(out.result).toBe('ok')
    expect(out.state.grillMaster).toBe(1)
  })
})
