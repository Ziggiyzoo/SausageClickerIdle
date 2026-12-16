import { describe, expect, it } from 'vitest'
import { fromString } from '../core/big/index.ts'
import { applyOverrides, createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { PROFILES } from './profiles.ts'
import { findFault, jumpLength, runOne } from './run.ts'

const core = createCore(config)

describe('jumpLength', () => {
  it('jumps the whole wait when nothing is scheduled', () => {
    expect(jumpLength(1234, false, 5)).toBe(1234)
  })
  it('caps the jump while boundaries are pending', () => {
    expect(jumpLength(1234, true, 5)).toBe(5)
    expect(jumpLength(2, true, 5)).toBe(2)
  })
})

describe('findFault', () => {
  it('reports a non-finite cash value and passes a finite state', () => {
    const state = core.initialState(1)
    expect(findFault(core, state)).toBeNull()
    expect(findFault(core, { ...state, cash: fromString('NaN') })).toMatch(/cash/)
  })
})

describe('runOne long waits and early stops', () => {
  const dear = createCore(
    applyOverrides(core.config, {
      START_CASH: 0,
      GRILL_MASTER_BASE_COST: 1e300,
      'items.0.baseCost': 1e300,
      'items.1.baseCost': 1e300,
      'items.2.baseCost': 1e300,
      'items.3.baseCost': 1e300,
    }),
  )

  it('splits a very long wait so click batches stay within the payload bound', () => {
    // 8 clicks per second over 2.5e5 s is 2e6 clicks, over one batch of 1e6.
    const r = runOne(dear, PROFILES.active!, 1, { endTime: 2.5e5 })
    expect(r.fault).toBeNull()
    expect(r.stats.clicks).toBeGreaterThan(1_900_000)
  })

  it('says so when the bot stops buying early', () => {
    const r = runOne(dear, PROFILES.idle!, 1, { endTime: 100 })
    expect(r.stats.stoppedEarly).toMatch(/income is zero/)
    expect(r.stats.endTime).toBe(100)
    expect(runOne(core, PROFILES.idle!, 1, { endTime: 100 }).stats.stoppedEarly).toBeNull()
  })
})

describe('runOne', () => {
  it('is deterministic for a seed and profile', () => {
    const a = runOne(core, PROFILES.active!, 3, { endTime: 600 })
    const b = runOne(core, PROFILES.active!, 3, { endTime: 600 })
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
    expect(a.fault).toBeNull()
  })

  it('costs decisions, not virtual seconds', () => {
    const r = runOne(core, PROFILES.idle!, 1, { endTime: 3600 })
    expect(r.stats.endTime).toBe(3600)
    expect(r.stats.decisions).toBeLessThan(3000)
    expect(r.stages[0]?.kind).toBe('firstPurchase')
  })

  it('spends only on region 1 items and Grill Master', () => {
    const r = runOne(core, PROFILES.active!, 1, { endTime: 3600 })
    const allowed = new Set(['grill-master', 'bun-tray', 'condiment-station', 'second-griddle', 'tea-urn'])
    for (const id of Object.keys(r.stats.purchases)) expect(allowed.has(id)).toBe(true)
  })

  it('counts clicks through the real bucket, so 30 per second is truncated to CLICK_CAP', () => {
    const fast = { name: 'fast', clicksPerSecond: 30 }
    const { CLICK_CAP, CLICK_BURST } = core.config.balance
    const r = runOne(core, fast, 1, { endTime: 600 })
    expect(r.stats.clicks).toBeLessThanOrEqual(CLICK_CAP * 600 + CLICK_BURST)
    expect(r.stats.clicks).toBeGreaterThan(CLICK_CAP * 600 * 0.9)
  })

  it('does not click when idle', () => {
    expect(runOne(core, PROFILES.idle!, 1, { endTime: 600 }).stats.clicks).toBe(0)
  })

  it('takes log-spaced samples that stay few for long runs', () => {
    const r = runOne(core, PROFILES.idle!, 1, { endTime: 86400 })
    const times = r.samples.map((s) => s.t)
    expect(times).toEqual([...times].sort((x, y) => x - y))
    expect(times.length).toBeLessThan(500)
    expect(times.length).toBeGreaterThan(20)
    expect(typeof r.samples[0]!.cash).toBe('string')
  })
})
