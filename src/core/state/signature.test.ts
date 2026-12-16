import { describe, expect, it } from 'vitest'
import { fromNumber, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { GRILL_MASTER_ID, applyOverrides, createCore } from '../index.ts'
import type { GameState } from './types.ts'
import { deepFreeze } from './freeze.ts'

const core = createCore(tinyConfig())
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
    const expected =
      (1000 * 0.2 * toNumber(m.multiplier(1000)) + 5 * 1.5 * toNumber(m.multiplier(5))) *
      b.MILESTONE_BIG_GLOBAL ** m.bigCount(1000) *
      b.SIG_BUN_GLOBAL
    expect(toNumber(at.incomePerSecond) / expected).toBeCloseTo(1, 9)
    expect(toNumber(base.incomePerSecond)).toBeLessThan(toNumber(at.incomePerSecond))
  })

  it('AC2: Second Griddle at 1000 doubles the effective click income share', () => {
    const owned = { 'second-griddle': 1000 }
    const dd = d(owned)
    const flat = b.CLICK_FLAT
    expect(toNumber(dd.clickValue)).toBeCloseTo(flat + toNumber(dd.incomePerSecond) * b.CLICK_INCOME_SHARE * 2, 6)
    const below = d({ 'second-griddle': 999 })
    expect(toNumber(below.clickValue)).toBeCloseTo(flat + toNumber(below.incomePerSecond) * b.CLICK_INCOME_SHARE, 6)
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
      applyOverrides(tinyConfig(), { SIG_GM_COUNTER: 3, SIG_CONDIMENT_INTERVAL: 0.25, SIG_URN_EVENT: 0.4 }),
    )
    const st = deepFreeze({ ...s0, owned: { 'condiment-station': 1000, 'tea-urn': 1000 }, grillMaster: 1000 })
    const x = tuned.derive(st, ctx)
    expect(x.counterStrength).toBe(3)
    expect(x.customerIntervalMultiplier).toBe(0.25)
    expect(x.eventImpactMultiplier).toBe(0.4)
    expect(GRILL_MASTER_ID).toBeTruthy()
  })
})
