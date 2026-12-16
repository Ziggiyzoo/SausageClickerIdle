import { describe, expect, it } from 'vitest'
import { fromNumber, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { applyOverrides, createCore } from '../index.ts'
import type { GameState } from './types.ts'
import { deepFreeze } from './freeze.ts'

// The fixture holds two items; Second Griddle needs an output to give the click share something to scale.
const withGriddle = () => {
  const cfg = tinyConfig()
  return {
    ...cfg,
    regions: [{ ...cfg.regions[0]!, itemIds: [...cfg.regions[0]!.itemIds, 'second-griddle'] }],
    items: [...cfg.items, { id: 'second-griddle', name: 'Second Griddle', baseCost: 1400, baseOutput: 12 }],
  }
}
const core = createCore(withGriddle())
const b = core.config.balance
const ctx = { entitlements: new Set<string>() }
const s0 = core.initialState(1)
const make = (owned: Record<string, number> = {}, grillMaster = 0): GameState =>
  deepFreeze({ ...s0, cash: fromNumber(0), owned, grillMaster })
const d = (owned: Record<string, number> = {}, gm = 0) => core.derive(make(owned, gm), ctx)
const neutral = {
  customerIntervalMultiplier: 1,
  eventDurationMultiplier: 1,
  eventImpactMultiplier: 1,
  counterStrength: 1,
}

describe('Story 2.5 acceptance: signature effects', () => {
  it('AC1: Bun Tray at 1000 multiplies all income by SIG_BUN_GLOBAL', () => {
    const base = core.derive(make({ 'bun-tray': 999, 'condiment-station': 5 }), ctx)
    const at = core.derive(make({ 'bun-tray': 1000, 'condiment-station': 5 }), ctx)
    const m = core.milestones
    const out = (id: string) => core.config.items.find((i) => i.id === id)!.baseOutput
    const expected =
      (1000 * out('bun-tray') * toNumber(m.multiplier(1000)) +
        5 * out('condiment-station') * toNumber(m.multiplier(5))) *
      b.MILESTONE_BIG_GLOBAL ** m.bigCount(1000) *
      b.SIG_BUN_GLOBAL
    expect(toNumber(at.incomePerSecond) / expected).toBeCloseTo(1, 9)
    expect(toNumber(base.incomePerSecond)).toBeLessThan(toNumber(at.incomePerSecond))
  })

  it('AC2: Second Griddle at 1000 doubles the effective click income share', () => {
    const share = (level: number) => {
      const dd = d({ 'second-griddle': level })
      return (toNumber(dd.clickValue) - b.CLICK_FLAT) / toNumber(dd.incomePerSecond)
    }
    expect(share(1000)).toBeCloseTo(b.CLICK_INCOME_SHARE * 2, 9)
    expect(share(999)).toBeCloseTo(b.CLICK_INCOME_SHARE, 9)
  })

  it('AC3: Condiment Station at 1000 halves the customer interval', () => {
    expect(d({ 'condiment-station': 1000 }).customerIntervalMultiplier).toBe(0.5)
  })

  it('AC4: Tea Urn at 1000 halves event duration and impact', () => {
    const x = d({ 'tea-urn': 1000 })
    expect(x.eventDurationMultiplier).toBe(0.5)
    expect(x.eventImpactMultiplier).toBe(0.5)
  })

  it('AC5: Grill Master at 1000 multiplies counterStrength by SIG_GM_COUNTER', () => {
    expect(d({}, 1000).counterStrength).toBe(b.SIG_GM_COUNTER)
  })

  it('AC6: below 1000 every signature value is neutral, and it does not stack above', () => {
    expect(d({ 'bun-tray': 999, 'condiment-station': 999, 'second-griddle': 999, 'tea-urn': 999 }, 999)).toMatchObject(
      neutral,
    )
    expect(d({ 'condiment-station': 2000, 'tea-urn': 3000 }, 2000)).toMatchObject({
      customerIntervalMultiplier: 0.5,
      eventDurationMultiplier: 0.5,
      counterStrength: b.SIG_GM_COUNTER,
    })
  })

  it('AC7: effects come from config', () => {
    const tuned = createCore(
      applyOverrides(withGriddle(), {
        SIG_GM_COUNTER: 3,
        SIG_CONDIMENT_INTERVAL: 0.25,
        SIG_URN_EVENT: 0.4,
        SIG_BUN_GLOBAL: 3,
        SIG_GRIDDLE_SHARE: 4,
      }),
    )
    const st = deepFreeze({ ...s0, owned: { 'condiment-station': 1000, 'tea-urn': 1000 }, grillMaster: 1000 })
    const x = tuned.derive(st, ctx)
    expect(x.counterStrength).toBe(3)
    expect(x.customerIntervalMultiplier).toBe(0.25)
    expect(x.eventImpactMultiplier).toBe(0.4)
    expect(x.eventDurationMultiplier).toBe(0.4)
    const ratio = (c: typeof core, owned: Record<string, number>) =>
      toNumber(c.derive(deepFreeze({ ...s0, owned }), ctx).incomePerSecond)
    expect(ratio(tuned, { 'bun-tray': 1000 }) / ratio(createCore(withGriddle()), { 'bun-tray': 1000 })).toBeCloseTo(
      3 / b.SIG_BUN_GLOBAL,
      9,
    )
    const g = { 'second-griddle': 1000 }
    const share = (c: typeof core) => {
      const dd = c.derive(deepFreeze({ ...s0, owned: g }), ctx)
      return (toNumber(dd.clickValue) - b.CLICK_FLAT) / toNumber(dd.incomePerSecond)
    }
    expect(share(tuned)).toBeCloseTo(b.CLICK_INCOME_SHARE * 4, 9)
  })

  it('AC6b: Bun Tray and Second Griddle apply once above 1000, and each effect is independent', () => {
    const at = (n: number) => d({ 'bun-tray': n })
    // Same level arithmetic at 1000 and 2000 differs only by milestones, so compare with the factor removed.
    const m = core.milestones
    const raw = (n: number) => n * 0.2 * toNumber(m.multiplier(n)) * b.MILESTONE_BIG_GLOBAL ** m.bigCount(n)
    expect(toNumber(at(2000).incomePerSecond) / raw(2000)).toBeCloseTo(b.SIG_BUN_GLOBAL, 9)
    const gr = d({ 'second-griddle': 2000 })
    expect((toNumber(gr.clickValue) - b.CLICK_FLAT) / toNumber(gr.incomePerSecond)).toBeCloseTo(
      b.CLICK_INCOME_SHARE * 2,
      9,
    )
    expect(d({ 'tea-urn': 1000 }).customerIntervalMultiplier).toBe(1)
    expect(d({ 'condiment-station': 1000 }).eventDurationMultiplier).toBe(1)
    expect(d({}, 999).counterStrength).toBe(1)
    expect(d({ 'condiment-station': 1001 }).customerIntervalMultiplier).toBe(0.5)
  })

  it('AC6c: Bun Tray and Second Griddle together compound: Bun income feeds the doubled click share', () => {
    const x = d({ 'bun-tray': 1000, 'second-griddle': 1000 })
    expect((toNumber(x.clickValue) - b.CLICK_FLAT) / toNumber(x.incomePerSecond)).toBeCloseTo(
      b.CLICK_INCOME_SHARE * b.SIG_GRIDDLE_SHARE,
      9,
    )
  })

  it('AC7b: the threshold follows the huge tier, not a literal', () => {
    const cfg = withGriddle()
    const tiers = cfg.milestoneTiers.map((tier) => (tier.id === 'huge' ? { ...tier, every: 500 } : tier))
    const c = createCore({ ...cfg, milestoneTiers: tiers })
    const st = (n: number) => deepFreeze({ ...s0, owned: { 'condiment-station': n } })
    expect(c.derive(st(499), ctx).customerIntervalMultiplier).toBe(1)
    expect(c.derive(st(500), ctx).customerIntervalMultiplier).toBe(0.5)
  })
})
