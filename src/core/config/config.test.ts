import { describe, expect, it } from 'vitest'
import { createCore } from '../index.ts'
import { ConfigError } from './error.ts'
import { tinyConfig } from './fixture.ts'
import { configHash } from './hash.ts'
import { applyOverrides, parseOverridePairs } from './overrides.ts'

const failure = (config: unknown): ConfigError => {
  try {
    createCore(config)
  } catch (e) {
    if (e instanceof ConfigError) return e
    throw e
  }
  throw new Error('expected createCore to throw ConfigError')
}

describe('createCore validation', () => {
  it('accepts a valid config and returns it with its hash', () => {
    const core = createCore(tinyConfig())
    expect(core.config.balance.TICK_MS).toBe(100)
    expect(core.configHash).toMatch(/^[0-9a-f]{16}$/)
  })

  it('freezes the validated config', () => {
    expect(Object.isFrozen(createCore(tinyConfig()).config)).toBe(true)
  })

  it('reports a negative cost with its path', () => {
    const c = tinyConfig()
    c.items[0]!.baseCost = -1
    expect(failure(c).path).toBe('items.0.baseCost')
  })

  it('reports unordered milestone tiers', () => {
    const c = tinyConfig()
    c.milestoneTiers = [
      { id: 'big', every: 100 },
      { id: 'small', every: 10 },
    ]
    expect(failure(c).path).toBe('milestoneTiers.1.every')
  })

  it('reports an unknown item id in a region', () => {
    const c = tinyConfig()
    c.regions[0]!.itemIds = ['bun-tray', 'nope']
    expect(failure(c).path).toBe('regions.0.itemIds.1')
  })

  it('reports a probability outside [0, 1]', () => {
    const c = tinyConfig()
    c.balance.SC_BURNT_SHARE = 1.5
    expect(failure(c).path).toBe('balance.SC_BURNT_SHARE')
  })

  it('rejects NaN and Infinity', () => {
    const c = tinyConfig()
    c.balance.CLICK_CAP = Number.NaN
    expect(failure(c).path).toBe('balance.CLICK_CAP')
    const d = tinyConfig()
    d.balance.CLICK_CAP = Number.POSITIVE_INFINITY
    expect(failure(d).path).toBe('balance.CLICK_CAP')
  })

  it('rejects a missing key', () => {
    const c: Record<string, unknown> = { ...tinyConfig().balance }
    delete c['START_CASH']
    expect(failure({ ...tinyConfig(), balance: c }).path).toBe('balance.START_CASH')
  })

  it('rejects duplicate item ids', () => {
    const c = tinyConfig()
    c.items[1]!.id = 'bun-tray'
    expect(failure(c).path).toBe('items.1.id')
  })

  it('rejects a non-object config', () => {
    expect(failure(null).path).toBe('')
  })

  it('rejects an unknown key rather than ignoring it', () => {
    const c = { ...tinyConfig(), extra: 1 }
    expect(failure(c).path).toBe('extra')
  })
})

describe('required loop keys', () => {
  it('exposes the five runtime keys', () => {
    const b = createCore(tinyConfig()).config.balance
    for (const k of [
      'TICK_MS',
      'MAX_STEPS_PER_FRAME',
      'PUBLISH_MS',
      'BACKGROUND_MAX_GAP_SECONDS',
      'MAX_BOUNDARIES_PER_STEP',
    ] as const) {
      expect(b[k]).toBeGreaterThan(0)
    }
  })
})

describe('overrides', () => {
  it('parses KEY=value pairs', () => {
    expect(parseOverridePairs(['RIVAL_REGION_STEP=12', 'items.0.baseCost=11'])).toEqual({
      RIVAL_REGION_STEP: 12,
      'items.0.baseCost': 11,
    })
  })

  it('rejects a pair without an equals sign, naming it', () => {
    expect(() => parseOverridePairs(['RIVAL_REGION_STEP'])).toThrow(ConfigError)
  })

  it('merges a balance key and re-validates', () => {
    const merged = applyOverrides(tinyConfig(), { RIVAL_REGION_STEP: 12 })
    expect(merged.balance.RIVAL_REGION_STEP).toBe(12)
    expect(createCore(merged).config.balance.RIVAL_REGION_STEP).toBe(12)
  })

  it('merges a dotted path', () => {
    const merged = applyOverrides(tinyConfig(), { 'items.0.baseCost': 11 })
    expect(merged.items[0]!.baseCost).toBe(11)
  })

  it('merges a nested JSON object', () => {
    const merged = applyOverrides(tinyConfig(), { balance: { CLICK_CAP: 20 } })
    expect(merged.balance.CLICK_CAP).toBe(20)
    expect(merged.balance.CLICK_FLAT).toBe(1)
  })

  it('does not mutate the base config', () => {
    const base = tinyConfig()
    applyOverrides(base, { CLICK_CAP: 99 })
    expect(base.balance.CLICK_CAP).toBe(15)
  })

  it('reports an invalid override with its key', () => {
    try {
      applyOverrides(tinyConfig(), { SC_BURNT_SHARE: 2 })
      expect.unreachable()
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError)
      expect((e as ConfigError).path).toBe('balance.SC_BURNT_SHARE')
      expect((e as ConfigError).message).toContain('SC_BURNT_SHARE')
    }
  })

  it('rejects an unknown key', () => {
    expect(() => applyOverrides(tinyConfig(), { NOPE: 1 })).toThrow(/NOPE/)
  })

  it('rejects a dotted path that leaves the config', () => {
    expect(() => applyOverrides(tinyConfig(), { 'items.9.baseCost': 1 })).toThrow(ConfigError)
  })

  it.each(['__proto__', 'constructor', 'prototype'])('rejects the %s key', (key) => {
    expect(() => applyOverrides(tinyConfig(), JSON.parse(`{"${key}": {"x": 1}}`))).toThrow(ConfigError)
    expect(() => applyOverrides(tinyConfig(), { [`balance.${key}`]: 1 })).toThrow(ConfigError)
    expect(({} as Record<string, unknown>)['x']).toBeUndefined()
  })
})

describe('configHash', () => {
  it('is identical for the same config and for shuffled key order', () => {
    const a = tinyConfig()
    const b = tinyConfig()
    b.balance = Object.fromEntries(Object.entries(b.balance).reverse()) as typeof b.balance
    expect(configHash(a)).toBe(configHash(b))
    expect(configHash(a)).toBe(configHash(tinyConfig()))
  })

  it('changes when any value changes', () => {
    const base = configHash(tinyConfig())
    const c = tinyConfig()
    c.balance.CLICK_CAP = 16
    expect(configHash(c)).not.toBe(base)
    const d = tinyConfig()
    d.items[0]!.name = 'Bun Tray 2'
    expect(configHash(d)).not.toBe(base)
    const e = tinyConfig()
    e.regions[0]!.itemIds = ['condiment-station', 'bun-tray']
    expect(configHash(e)).not.toBe(base)
  })
})
