import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ZERO, fromNumber, gt, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import type { GameConfig } from '../config/index.ts'
import { ConfigError } from '../config/index.ts'
import { createCore } from '../index.ts'
import type { Conquered, GameState } from '../index.ts'
import { StateError } from './error.ts'
import { deepFreeze } from './freeze.ts'
import { serializeState } from './state.ts'

// Three locations, so there is a place to move on to and a place to pay a dividend from.
const build = (patch: Partial<GameConfig['balance']> = {}): GameConfig => {
  const base = tinyConfig()
  return {
    ...base,
    balance: {
      ...base.balance,
      START_CASH: 1000,
      RIVAL_REGION_BASE: 0.1,
      RIVAL_LOCATION_STEP: 2,
      RIVAL_LIMIT_RATIO: 100,
      RIVAL_GROWTH: 0.01,
      WIN_THRESHOLD: 0.95,
      ...patch,
    },
    regions: [
      {
        ...base.regions[0]!,
        locations: [
          { id: 'a', name: 'A', rivalName: 'Batterside A', rivalGrowthScale: 1 },
          { id: 'b', name: 'B', rivalName: 'Batterside B', rivalGrowthScale: 1 },
          { id: 'c', name: 'C', rivalName: 'Batterside C', rivalGrowthScale: 1 },
        ],
      },
    ],
  }
}

const ctx = { entitlements: new Set<string>() }
const core = createCore(build())
const ids = ['sharper-tongs', 'open-late', 'float-in-the-till', 'franchise-handbook']

const record = (location: number): Conquered => ({
  region: 0,
  location,
  peakShare: 0.96,
  secondsHeld: 0,
  dominance: 0,
  startDividendPct: 0.05,
  dominanceBonus: 0,
})

const having = (
  shares: number,
  levels: Record<string, number> = {},
  patch: Partial<GameState> = {},
  c = core,
): GameState => {
  const s = c.initialState(1)
  return deepFreeze({
    ...s,
    owned: { 'bun-tray': 10 },
    shares: fromNumber(shares),
    sharesEarned: fromNumber(shares + 7),
    franchiseLevels: levels,
    revision: s.revision + 1,
    ...patch,
  })
}
const entry = (id: string, c = core) => c.config.franchise.find((f) => f.id === id)!
// Read when a test runs, not when the file loads, so a missing config key fails one test and not the suite.
const lazy = (id: string) =>
  new Proxy({} as ReturnType<typeof entry>, { get: (_t, key) => (entry(id) as Record<string | symbol, unknown>)[key] })
const buyF = (s: GameState, id: unknown, c = core) => c.applyResult(s, { type: 'buyFranchise', id: id as string })

describe('the four upgrades come from config (Story 5.4, AC 1)', () => {
  it('lists exactly the four, each with a level limit, base cost, cost growth and effect', () => {
    expect(core.config.franchise.map((f) => f.id)).toEqual(ids)
    for (const f of core.config.franchise) {
      expect(Number.isInteger(f.maxLevel)).toBe(true)
      expect(f.maxLevel).toBeGreaterThanOrEqual(1)
      expect(f.baseCost).toBeGreaterThan(0)
      expect(f.costGrowth).toBeGreaterThan(0)
      expect(Number.isFinite(f.effect)).toBe(true)
    }
  })

  const withFranchise = (change: (list: GameConfig['franchise']) => unknown[]) => {
    const base = tinyConfig()
    return { ...base, franchise: change(base.franchise) }
  }
  const refused = (input: unknown): ConfigError => {
    try {
      createCore(input)
    } catch (e) {
      if (e instanceof ConfigError) return e
      throw e
    }
    throw new Error('expected a ConfigError')
  }

  it('refuses a missing, extra, repeated or unknown upgrade', () => {
    expect(() => createCore(withFranchise((l) => l.slice(1)))).toThrow(ConfigError)
    expect(() => createCore(withFranchise((l) => [...l, l[0]]))).toThrow(ConfigError)
    expect(() => createCore(withFranchise((l) => [{ ...l[0]!, id: 'free-lunch' }, ...l.slice(1)]))).toThrow(ConfigError)
    expect(() => createCore(withFranchise((l) => [l[1], l[0], ...l.slice(2)]))).not.toThrow()
  })

  it.each([
    ['maxLevel', 0],
    ['maxLevel', 2.5],
    ['baseCost', 0],
    ['baseCost', -1],
    ['costGrowth', 0],
    ['effect', Number.NaN],
  ])('refuses %s of %s', (key, value) => {
    const input = withFranchise((l) => [{ ...l[3]!, [key]: value }, ...l.slice(0, 3)])
    expect(refused(input).message).toContain('franchise')
  })

  it('refuses effects that would not shrink, grow or add as the upgrade says', () => {
    // Open Late shortens the interval, Handbook raises income, Tongs and Float add.
    const bad = (id: string, effect: number) => withFranchise((l) => l.map((f) => (f.id === id ? { ...f, effect } : f)))
    expect(() => createCore(bad('open-late', 1.2))).toThrow(ConfigError)
    expect(() => createCore(bad('open-late', 0))).toThrow(ConfigError)
    expect(() => createCore(bad('franchise-handbook', 0.9))).toThrow(ConfigError)
    expect(() => createCore(bad('sharper-tongs', -0.1))).toThrow(ConfigError)
    expect(() => createCore(bad('float-in-the-till', -1))).toThrow(ConfigError)
  })

  it('accepts each effect on its boundary, so a neutral value can switch an upgrade off', () => {
    const neutral = (id: string, effect: number) =>
      withFranchise((l) => l.map((f) => (f.id === id ? { ...f, effect } : f)))
    expect(() => createCore(neutral('open-late', 1))).not.toThrow()
    expect(() => createCore(neutral('franchise-handbook', 1))).not.toThrow()
    expect(() => createCore(neutral('sharper-tongs', 0))).not.toThrow()
    expect(() => createCore(neutral('float-in-the-till', 0))).not.toThrow()
  })

  it('refuses an effect, limit or cost that would overflow or vanish at the level limit', () => {
    const edit = (id: string, patch: object) =>
      withFranchise((l) => l.map((f) => (f.id === id ? { ...f, ...patch } : f)))
    expect(() => createCore(edit('franchise-handbook', { effect: 1e30, maxLevel: 20 }))).toThrow(ConfigError)
    expect(() => createCore(edit('sharper-tongs', { effect: 1e308, maxLevel: 10 }))).toThrow(ConfigError)
    expect(() => createCore(edit('open-late', { effect: 1e-30, maxLevel: 20 }))).toThrow(ConfigError)
    expect(() => createCore(edit('open-late', { costGrowth: 1e30, maxLevel: 20 }))).toThrow(ConfigError)
  })

  it('accepts a large effect on the additive upgrades, whose total is linear in the level', () => {
    const edit = (id: string, patch: object) =>
      withFranchise((l) => l.map((f) => (f.id === id ? { ...f, ...patch } : f)))
    // 1e40 ** 10 overflows, 1e40 x 10 does not.
    expect(() => createCore(edit('sharper-tongs', { effect: 1e40, maxLevel: 10 }))).not.toThrow()
    expect(() => createCore(edit('float-in-the-till', { effect: 1e40, maxLevel: 10 }))).not.toThrow()
  })

  it('starts every level at 0', () => {
    expect(core.initialState(1).franchiseLevels).toEqual({})
  })
})

describe('buying a Franchise upgrade (Story 5.4, AC 2)', () => {
  it('deducts base x growth^level Shares and raises the level, leaving Shares earned alone', () => {
    for (const id of ids) {
      const f = entry(id)
      for (const level of [0, 1, 3]) {
        const s = having(1e6, level === 0 ? {} : { [id]: level })
        const { state, result } = buyF(s, id)
        expect(result).toBe('ok')
        expect(toNumber(s.shares) - toNumber(state.shares)).toBeCloseTo(f.baseCost * f.costGrowth ** level, 6)
        expect(state.franchiseLevels[id]).toBe(level + 1)
        expect(state.sharesEarned).toBe(s.sharesEarned)
        expect(state.cash).toBe(s.cash)
      }
    }
  })

  it('leaves the other levels alone and bumps the revision', () => {
    const s = having(1e6, { 'open-late': 2 })
    const { state } = buyF(s, 'sharper-tongs')
    expect(state.franchiseLevels).toEqual({ 'open-late': 2, 'sharper-tongs': 1 })
    expect(state.revision).toBeGreaterThan(s.revision)
  })

  it('buys at exactly the price and refuses a Share short of it', () => {
    const price = entry('open-late').baseCost
    expect(buyF(having(price), 'open-late').result).toBe('ok')
    const short = having(price - 0.5)
    const refused = buyF(short, 'open-late')
    expect(refused.result).toBe('insufficient')
    expect(refused.state).toBe(short)
  })

  it('refuses an unknown id, whatever its type, with the state unchanged', () => {
    const s = having(1e6)
    for (const id of [
      'free-lunch',
      '',
      '__proto__',
      'constructor',
      'toString',
      'hasOwnProperty',
      7,
      null,
      undefined,
      {},
      ['open-late'],
    ]) {
      const refused = buyF(s, id)
      expect(refused.result).toBe('unknown')
      expect(refused.state).toBe(s)
    }
  })

  it('refuses a maxed level with the state unchanged', () => {
    for (const id of ids) {
      const s = having(1e30, { [id]: entry(id).maxLevel })
      const refused = buyF(s, id)
      expect(refused.result).toBe('maxed')
      expect(refused.state).toBe(s)
    }
  })

  it('can buy up to the limit and no further (property)', async () => {
    await fc.assert(
      fc.property(fc.constantFrom(...ids), fc.integer({ min: 0, max: 40 }), (id, tries) => {
        let s = having(1e30)
        let bought = 0
        for (let i = 0; i < tries; i++) {
          const r = buyF(s, id)
          if (r.result === 'ok') bought++
          s = r.state
        }
        expect(bought).toBe(Math.min(tries, entry(id).maxLevel))
        expect(s.franchiseLevels[id] ?? 0).toBe(bought)
      }),
    )
  })

  it('raises the buy event once', () => {
    const { state } = buyF(having(1e6), 'open-late')
    expect(state.outbox.filter((e) => e.type === 'buy')).toHaveLength(1)
  })
})

describe('the derived Franchise lines', () => {
  it('give each upgrade in config order with its level, limit, maxed flag and next cost', () => {
    const s = having(0, { 'open-late': 2, 'sharper-tongs': entry('sharper-tongs').maxLevel })
    const lines = core.derive(s, ctx).franchise
    expect(lines.map((l) => l.id)).toEqual(ids)
    const open = lines.find((l) => l.id === 'open-late')!
    expect([open.level, open.maxLevel, open.maxed]).toEqual([2, entry('open-late').maxLevel, false])
    expect(toNumber(open.cost)).toBeCloseTo(15 * 2.4 ** 2, 9)
    expect(lines.find((l) => l.id === 'sharper-tongs')!.maxed).toBe(true)
    expect(lines.find((l) => l.id === 'franchise-handbook')!.level).toBe(0)
  })
})

describe('Franchise Handbook (Story 5.4, AC 3)', () => {
  const f = lazy('franchise-handbook')
  const at = (n: number, extra: Partial<GameState> = {}) =>
    having(0, n === 0 ? {} : { 'franchise-handbook': n }, { conquered: [record(0)], location: 1, ...extra })

  it('multiplies income by the config factor for each level', () => {
    const base = toNumber(core.derive(at(0), ctx).incomeBeforeEvents)
    for (const n of [1, 2, 5, f.maxLevel]) {
      const d = core.derive(at(n), ctx)
      expect(toNumber(d.incomeBeforeEvents) / base).toBeCloseTo(f.effect ** n, 9)
    }
  })

  it('scales the dividend line with it, which is a percentage of the location income', () => {
    const d0 = core.derive(at(0), ctx)
    const d3 = core.derive(at(3), ctx)
    expect(gt(d0.dividendIncome, ZERO)).toBe(true)
    expect(toNumber(d3.dividendIncome) / toNumber(d0.dividendIncome)).toBeCloseTo(f.effect ** 3, 9)
    expect(toNumber(d3.locationIncomeBeforeEvents) / toNumber(d0.locationIncomeBeforeEvents)).toBeCloseTo(
      f.effect ** 3,
      9,
    )
  })

  it('leaves the share of income dividends make, the Shares rate and the flat part of a click unscaled', () => {
    const d0 = core.derive(at(0), ctx)
    const d3 = core.derive(at(3), ctx)
    expect(toNumber(d3.dividendIncome) / toNumber(d3.incomeBeforeEvents)).toBeCloseTo(
      toNumber(d0.dividendIncome) / toNumber(d0.incomeBeforeEvents),
      12,
    )
    expect(toNumber(d3.sharesPerSecond)).toBe(toNumber(d0.sharesPerSecond))
    const share = core.config.balance.CLICK_INCOME_SHARE
    const flat = (d: ReturnType<typeof core.derive>) =>
      toNumber(d.clickValue) - toNumber(d.locationIncomeBeforeEvents) * share
    expect(flat(d3)).toBeCloseTo(flat(d0), 9)
  })

  it('raises the share the rival sees, which uses total income', () => {
    const one = core.rival.share(at(1), ctx)
    expect(one).toBeGreaterThan(core.rival.share(at(0), ctx))
  })

  it('is applied to the income a purchase pays out, at once (revision bump)', () => {
    const s = having(1e6, {}, { time: 1 })
    const before = toNumber(core.derive(s, ctx).incomePerSecond)
    const bought = buyF(s, 'franchise-handbook').state
    expect(toNumber(core.derive(bought, ctx).incomePerSecond) / before).toBeCloseTo(f.effect, 9)
  })

  it('runs the win check after a purchase that raises income', () => {
    // The rival's income is linear in RIVAL_REGION_BASE, so read it at 1 and place the rival 5% above ours:
    // one Handbook level (x1.1) then lifts the share from just under 0.5 to just over it.
    const probe = createCore(build({ RIVAL_REGION_BASE: 1, WIN_THRESHOLD: 0.5 }))
    const start = having(1e6, {}, {}, probe)
    const ours = toNumber(probe.derive(start, ctx).incomeBeforeEvents)
    const shareAtOne = probe.rival.share(start, ctx)
    const rivalAtOne = (ours * (1 - shareAtOne)) / shareAtOne
    const c = createCore(build({ RIVAL_REGION_BASE: (1.05 * ours) / rivalAtOne, WIN_THRESHOLD: 0.5 }))
    const s = having(1e6, {}, {}, c)
    expect(c.rival.share(s, ctx)).toBeLessThan(0.5)
    expect(c.rival.share(buyF(s, 'franchise-handbook', c).state, ctx)).toBeGreaterThanOrEqual(0.5)
    expect(s.win).toBeNull()
    const after = buyF(s, 'franchise-handbook', c).state
    expect(after.win).not.toBeNull()
    expect(after.outbox.some((e) => e.type === 'win')).toBe(true)
  })
})

describe('Sharper Tongs (Story 5.4, AC 5)', () => {
  const f = lazy('sharper-tongs')
  const level = (n: number) => having(0, n === 0 ? {} : { 'sharper-tongs': n })

  it('adds the per-level increase to counterStrength through the hook', () => {
    const base = core.derive(level(0), ctx).counterStrength
    for (const n of [1, 4, f.maxLevel])
      expect(core.derive(level(n), ctx).counterStrength / base).toBeCloseTo(1 + f.effect * n, 12)
  })

  it('leaves income and the Open Late factor alone', () => {
    const a = core.derive(level(0), ctx)
    const b = core.derive(level(5), ctx)
    expect(b.incomeBeforeEvents).toEqual(a.incomeBeforeEvents)
    expect(b.customerIntervalMultiplier).toBe(a.customerIntervalMultiplier)
  })

  it('still multiplies by a hook a caller passes to createCore', () => {
    const hooked = createCore(build(), {}, { counterStrength: () => 3 })
    expect(hooked.derive(level(0), ctx).counterStrength / core.derive(level(0), ctx).counterStrength).toBeCloseTo(3, 12)
    expect(hooked.derive(level(2), ctx).counterStrength / core.derive(level(2), ctx).counterStrength).toBeCloseTo(3, 12)
  })

  it('faces the harder counter with a faster fill: a click adds clickValue x counterStrength', () => {
    const s = deepFreeze({
      ...level(5),
      activeEvent: {
        id: 'rain-shower',
        target: 'yours' as const,
        multiplier: 0.5,
        counterFactor: 1e9,
        counter: ZERO,
        startedAt: 0,
        endsAt: 20,
      },
    })
    const d = core.derive(s, ctx)
    const clicked = core.apply(s, { type: 'click' })
    expect(toNumber(clicked.activeEvent!.counter)).toBeCloseTo(toNumber(d.clickValue) * d.counterStrength, 6)
    expect(d.counterStrength).toBeCloseTo(1 + f.effect * 5, 12)
  })
})

describe('Open Late (Story 5.4, AC 6, OD5)', () => {
  const f = lazy('open-late')
  const level = (n: number) => having(0, n === 0 ? {} : { 'open-late': n })

  it('multiplies the customer-interval factor by the config factor per level', () => {
    const base = core.derive(level(0), ctx).customerIntervalMultiplier
    expect(base).toBe(1)
    for (const n of [1, 3, f.maxLevel])
      expect(core.derive(level(n), ctx).customerIntervalMultiplier / base).toBeCloseTo(f.effect ** n, 12)
  })

  it('composes with the Condiment Station signature', () => {
    const s = (n: number) => deepFreeze({ ...level(n), owned: { 'bun-tray': 10, 'condiment-station': 1000 } })
    const sig = core.derive(s(0), ctx).customerIntervalMultiplier
    expect(sig).toBeLessThan(1)
    expect(core.derive(s(2), ctx).customerIntervalMultiplier).toBeCloseTo(sig * f.effect ** 2, 12)
  })

  it('changes no income and no cost', () => {
    const a = core.derive(level(0), ctx)
    const b = core.derive(level(4), ctx)
    expect(b.incomeBeforeEvents).toEqual(a.incomeBeforeEvents)
    expect(b.itemCosts).toEqual(a.itemCosts)
  })
})

describe('Float in the Till (Story 5.4, AC 4, OD5)', () => {
  const f = lazy('float-in-the-till')
  const won = (levels: Record<string, number>, patch: Partial<GameState> = {}, c = core): GameState =>
    having(0, levels, { win: { heldSince: 0, peakShare: 0.96 }, time: 100, ...patch }, c)
  const start = core.config.balance.START_CASH

  it('starts at START_CASH with no level', () => {
    expect(toNumber(core.apply(won({}), { type: 'moveOn' }).cash)).toBe(start)
  })

  it('adds the configured minutes of previous income per level to START_CASH', () => {
    for (const n of [1, 2, f.maxLevel]) {
      const s = won({ 'float-in-the-till': n })
      const income = toNumber(core.derive(s, ctx).incomeBeforeEvents)
      const moved = core.apply(s, { type: 'moveOn' })
      expect(toNumber(moved.cash) / (start + f.effect * 60 * n * income)).toBeCloseTo(1, 12)
    }
  })

  it('reads the total income of the location being left, dividend lines in, rival events out', () => {
    const s = won(
      { 'float-in-the-till': 1 },
      {
        location: 1,
        conquered: [record(0)],
        activeEvent: {
          id: 'rain-shower',
          target: 'yours',
          multiplier: 0.5,
          counterFactor: 1,
          counter: ZERO,
          startedAt: 90,
          endsAt: 110,
        },
      },
    )
    const d = core.derive(s, ctx)
    expect(gt(d.dividendIncome, ZERO)).toBe(true)
    expect(toNumber(d.incomePerSecond)).toBeLessThan(toNumber(d.incomeBeforeEvents))
    const moved = core.apply(s, { type: 'moveOn' })
    expect(toNumber(moved.cash) / (start + f.effect * 60 * toNumber(d.incomeBeforeEvents))).toBeCloseTo(1, 12)
  })

  it('counts Handbook levels in the income it reads', () => {
    const s = won({ 'float-in-the-till': 1, 'franchise-handbook': 2 })
    const income = toNumber(core.derive(s, ctx).incomeBeforeEvents)
    expect(toNumber(core.apply(s, { type: 'moveOn' }).cash)).toBeCloseTo(start + f.effect * 60 * income, 6)
  })

  it('gives nothing when Move on is refused', () => {
    const s = having(0, { 'float-in-the-till': 3 }, { win: null })
    expect(core.applyResult(s, { type: 'moveOn' }).state).toBe(s)
  })
})

describe('the levels persist (Story 5.4)', () => {
  it('survive Move on, and Shares and Shares earned are untouched by it', () => {
    const s = having(40, { 'sharper-tongs': 2, 'franchise-handbook': 1 }, { win: { heldSince: 0, peakShare: 0.96 } })
    const moved = core.apply(s, { type: 'moveOn' })
    expect(moved.franchiseLevels).toEqual({ 'sharper-tongs': 2, 'franchise-handbook': 1 })
    expect(moved.shares).toBe(s.shares)
    expect(moved.sharesEarned).toBe(s.sharesEarned)
  })

  it('are saved as plain JSON, and a copy, not the live object', () => {
    const s = having(40, { 'open-late': 3 })
    const saved = serializeState(s)
    expect(JSON.parse(JSON.stringify(saved)).franchiseLevels).toEqual({ 'open-late': 3 })
    expect(saved.franchiseLevels).not.toBe(s.franchiseLevels)
  })

  it('refuse to derive from a level that is not a whole number in range', () => {
    for (const bad of [-1, 1.5, Number.NaN, 11, 1e9])
      expect(() => core.derive(having(0, { 'open-late': bad }), ctx)).toThrow(StateError)
    expect(() => core.derive(having(0, { 'free-lunch': 1 }), ctx)).toThrow(StateError)
  })

  it('bump the memo: the same revision with other levels is not served stale', () => {
    const a = having(0, { 'franchise-handbook': 1 })
    const b = deepFreeze({ ...a, franchiseLevels: { 'franchise-handbook': 2 } })
    expect(core.derive(a, ctx).incomeBeforeEvents).not.toEqual(core.derive(b, ctx).incomeBeforeEvents)
  })
})
