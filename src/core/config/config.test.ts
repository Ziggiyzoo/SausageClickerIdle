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

  it('carries the harness keys (Story 3.1)', () => {
    const { balance } = createCore(tinyConfig()).config
    expect(balance.HARNESS_MAX_JUMP).toBe(5)
    expect(balance.MILESTONE_LOOKAHEAD).toBe(10)
  })

  it('carries the stall ratio (Story 3.2)', () => {
    expect(createCore(tinyConfig()).config.balance.STALL_RATIO).toBe(3)
  })

  it('freezes the core and the config at every depth, leaving the input alone', () => {
    const input = tinyConfig()
    const core = createCore(input)
    expect(Object.isFrozen(core)).toBe(true)
    expect(Object.isFrozen(core.config.balance)).toBe(true)
    expect(Object.isFrozen(core.config.items)).toBe(true)
    expect(Object.isFrozen(core.config.items[0])).toBe(true)
    expect(Object.isFrozen(core.config.regions[0]!.locations[0])).toBe(true)
    expect(Object.isFrozen(input)).toBe(false)
  })

  it('carries each rival event with its target, multiplier, duration and counterFactor', () => {
    const { events } = createCore(tinyConfig()).config
    expect(events.map((e) => e.id)).toEqual(['fish-friday-rush', 'free-mushy-peas', 'rain-shower'])
    expect(events.map((e) => [e.target, e.multiplier, e.durationSeconds, e.counterFactor])).toEqual([
      ['rival', 1.5, 30, 0.25],
      ['yours', 0.7, 40, 0.3],
      ['yours', 0.5, 20, 0.15],
    ])
  })

  it.each([
    ['target', 'both', 'events.0.target'],
    ['multiplier', 0, 'events.0.multiplier'],
    ['multiplier', -1, 'events.0.multiplier'],
    ['multiplier', Number.NaN, 'events.0.multiplier'],
    ['durationSeconds', 0, 'events.0.durationSeconds'],
    ['durationSeconds', Number.POSITIVE_INFINITY, 'events.0.durationSeconds'],
    ['counterFactor', 0, 'events.0.counterFactor'],
    ['counterFactor', -0.1, 'events.0.counterFactor'],
    ['id', '', 'events.0.id'],
  ])('refuses an event with %s %s, naming its path', (key, value, path) => {
    const c = tinyConfig()
    ;(c.events[0] as Record<string, unknown>)[key] = value
    expect(failure(c).path).toBe(path)
  })

  it('refuses no events, a duplicate event id, and a missing events list', () => {
    const none = tinyConfig()
    none.events = []
    expect(failure(none).path).toBe('events')
    const twice = tinyConfig()
    twice.events[1]!.id = twice.events[0]!.id
    expect(failure(twice).path).toBe('events.1.id')
    const missing = tinyConfig() as Partial<ReturnType<typeof tinyConfig>>
    delete missing.events
    expect(failure(missing).path).toBe('events')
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
    c.regions[0]!.itemIds = [...c.regions[0]!.itemIds, 'nope']
    expect(failure(c).path).toBe('regions.0.itemIds.4')
  })

  it('requires a dimension unlock region', () => {
    const input: Record<string, unknown> = { ...tinyConfig() }
    delete input.dimensionUnlockRegion
    expect(failure(input).path).toBe('dimensionUnlockRegion')
  })

  it('accepts a dimension unlock region from 1 through the number of regions', () => {
    const base = tinyConfig()
    expect(createCore(base).config.dimensionUnlockRegion).toBe(1)
    const regions = [...base.regions, { ...base.regions[0]!, id: 'high-street', itemIds: [] }]
    for (const dimensionUnlockRegion of [1, 2]) {
      const { config } = createCore({ ...base, regions, dimensionUnlockRegion })
      expect(config.dimensionUnlockRegion).toBe(dimensionUnlockRegion)
    }
    expect(failure({ ...base, regions, dimensionUnlockRegion: 3 }).path).toBe('dimensionUnlockRegion')
    expect(failure({ ...base, dimensionUnlockRegion: 2 }).path).toBe('dimensionUnlockRegion')
  })

  it('refuses a dimension unlock region that is zero, negative, fractional, non-finite or the wrong type', () => {
    const base = tinyConfig()
    expect(createCore({ ...base, dimensionUnlockRegion: 1 }).config.dimensionUnlockRegion).toBe(1)
    for (const dimensionUnlockRegion of [0, -1, 1.5, NaN, Infinity, '1', null]) {
      expect(failure({ ...base, dimensionUnlockRegion }).path).toBe('dimensionUnlockRegion')
    }
  })

  it('requires an existing one-based region for regionComplete', () => {
    const base = tinyConfig()
    const regions = [...base.regions, { ...base.regions[0]!, id: 'high-street', itemIds: [] }]
    const withSelector = (selector: { region?: number }) => ({
      ...base,
      regions,
      achievements: [{ id: 'regional-win', name: 'Regional win', condition: { kind: 'regionComplete', ...selector } }],
    })
    const lastRegion = withSelector({ region: regions.length })
    expect(createCore(lastRegion).config.achievements).toEqual(lastRegion.achievements)
    for (const selector of [{}, { region: 0 }, { region: 1.5 }, { region: regions.length + 1 }]) {
      expect(failure(withSelector(selector)).path).toBe('achievements.0.condition.region')
    }
  })

  it('requires a non-blank tier label on each region', () => {
    const base = tinyConfig()
    const region: Record<string, unknown> = { ...base.regions[0] }
    delete region.tierLabel
    expect(failure({ ...base, regions: [region] }).path).toBe('regions.0.tierLabel')
    expect(failure({ ...base, regions: [{ ...region, tierLabel: '   ' }] }).path).toBe('regions.0.tierLabel')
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

  it('rejects NaN and Infinity in item and location numbers', () => {
    const item = tinyConfig()
    item.items[0]!.baseCost = Number.NaN
    expect(failure(item).path).toBe('items.0.baseCost')
    const output = tinyConfig()
    output.items[0]!.baseOutput = Number.POSITIVE_INFINITY
    expect(failure(output).path).toBe('items.0.baseOutput')
    const location = tinyConfig()
    location.regions[0]!.locations[0]!.rivalGrowthScale = Number.NaN
    expect(failure(location).path).toBe('regions.0.locations.0.rivalGrowthScale')
  })

  it('requires a rival branch name on every location', () => {
    const missing = tinyConfig()
    delete (missing.regions[0]!.locations[0] as { rivalName?: string }).rivalName
    expect(failure(missing).path).toBe('regions.0.locations.0.rivalName')
    const blank = tinyConfig()
    blank.regions[0]!.locations[0]!.rivalName = ''
    expect(failure(blank).path).toBe('regions.0.locations.0.rivalName')
    const spaces = tinyConfig()
    spaces.regions[0]!.locations[0]!.rivalName = '  \t '
    expect(failure(spaces).path).toBe('regions.0.locations.0.rivalName')
  })

  it('stores a padded rival branch name trimmed', () => {
    const padded = tinyConfig()
    padded.regions[0]!.locations[0]!.rivalName = '  Fete Rival \t'
    expect(createCore(padded).config.regions[0]!.locations[0]!.rivalName).toBe('Fete Rival')
  })

  it('rejects an override that makes a number NaN or Infinity', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => applyOverrides(tinyConfig(), { CLICK_CAP: bad })).toThrow(ConfigError)
    }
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

  it('reserves the Grill Master id', () => {
    const c = tinyConfig()
    c.items[1]!.id = 'grill-master'
    c.regions[0]!.itemIds = c.regions[0]!.itemIds.map((id) => (id === 'condiment-station' ? 'grill-master' : id))
    expect(failure(c).path).toBe('items.1.id')
    expect(failure(c).message).toContain('reserved')
  })

  it('rejects a non-object config', () => {
    expect(failure(null).path).toBe('')
  })

  it('rejects an unknown key rather than ignoring it', () => {
    const c = { ...tinyConfig(), extra: 1 }
    expect(failure(c).path).toBe('extra')
  })
})

describe('range classes', () => {
  const bad = (key: keyof ReturnType<typeof tinyConfig>['balance'], value: number) => {
    const c = tinyConfig()
    c.balance[key] = value
    return failure(c).path
  }
  it.each([
    ['TICK_MS', 0],
    ['TICK_MS', 0.5],
    ['MAX_STEPS_PER_FRAME', 0],
    ['MAX_BOUNDARIES_PER_STEP', 1.5],
    ['PUBLISH_MS', -1],
    ['BACKGROUND_MAX_GAP_SECONDS', 0],
    ['WELCOME_BACK_MIN_SECONDS', -1],
    ['CLOCK_JUMP_MAX_DAYS', 0],
    ['CLOCK_JUMP_MAX_DAYS', -365],
    ['CLICK_CAP', 0],
    ['CLICK_BURST', 0.5],
    ['COUNTER_STRENGTH_BASE', 0],
    ['COUNTER_STRENGTH_BASE', -1],
    ['SIG_GM_COUNTER', 0],
    ['SIG_GM_COUNTER', -1],
    ['ITEM_COST_GROWTH', 0],
    ['START_CASH', -1],
    ['DIVIDEND_CAP', 1.1],
    ['OFFLINE_RATE', -0.1],
    ['NIGHT_SHIFT_MAX_LEVEL', 1.5],
    ['RIVAL_LIMIT_RATIO', 0.5],
    ['FAMILY_STEP', 0.5],
    ['HARNESS_MAX_JUMP', 0],
    ['MILESTONE_LOOKAHEAD', 0],
    ['MILESTONE_LOOKAHEAD', 2.5],
    ['STALL_RATIO', 1],
    ['STALL_RATIO', 0.5],
    // 0 wins at the first share; 1 makes dominance divide by zero (0 / 0 = NaN, scored as no dominance).
    ['WIN_THRESHOLD', 0],
    ['WIN_THRESHOLD', 1],
    ['WIN_THRESHOLD', 1.5],
  ] as const)('rejects %s = %s', (key, value) => {
    expect(bad(key, value)).toBe(`balance.${key}`)
  })

  it.each([
    ['DIVIDEND_MIN', 'DIVIDEND_MIN', 0.5],
    ['DIVIDEND_MAX', 'DIVIDEND_MAX', 0.9],
    ['DIVIDEND_STEP', 'DIVIDEND_STEP', 0.5],
    ['DOMINANCE_TIME_WEIGHT', 'DOMINANCE_TIME_WEIGHT', 0.9],
    ['INCOME_CURVE_FIRST_PURCHASE_S', 'INCOME_CURVE_FIRST_PURCHASE_S', 9999],
  ] as const)('rejects a broken relation at %s', (path, key, value) => {
    expect(bad(key, value)).toBe(`balance.${path}`)
  })

  it('rejects both customer weights being zero', () => {
    const c = tinyConfig()
    c.balance.CUSTOMER_WEIGHT_CRITIC = 0
    c.balance.CUSTOMER_WEIGHT_BULK = 0
    expect(failure(c).path).toBe('balance.CUSTOMER_WEIGHT_CRITIC')
  })
})

describe('mini-game unlock rules and Relaxed timing (Story 9.3, OD7)', () => {
  const game = (c: ReturnType<typeof tinyConfig>) => c.minigames[0] as unknown as Record<string, unknown>

  it('carries an unlock rule on every game', () => {
    expect(createCore(tinyConfig()).config.minigames.map((g) => g.unlock)).toEqual([{ kind: 'start' }])
  })

  it('rejects a game with no unlock rule, naming its path', () => {
    const c = tinyConfig()
    delete game(c).unlock
    expect(failure(c).path).toBe('minigames.0.unlock')
  })

  it.each([
    { kind: 'whenever' },
    { kind: 'dimension' },
    { kind: 'dimension', dimension: 1 },
    { kind: 'dimension', dimension: 2.5 },
    { kind: 'dimension', dimension: Infinity },
    { kind: 'dimension', dimension: '2' },
    { kind: 'start', x: 1 },
  ])('rejects the unlock rule %j', (rule) => {
    const c = tinyConfig()
    game(c).unlock = rule
    expect(failure(c).path).toMatch(/^minigames\.0\.unlock/)
  })

  it('accepts a dimension rule from dimension 2', () => {
    const c = tinyConfig()
    game(c).unlock = { kind: 'dimension', dimension: 2 }
    expect(() => createCore(c)).not.toThrow()
  })

  it('requires Relaxed timing to lengthen, never shorten (RELAXED_TIME_SCALE at least 1)', () => {
    for (const bad of [0.5, 0.99]) {
      const c = tinyConfig()
      c.balance.RELAXED_TIME_SCALE = bad
      expect(failure(c).path).toBe('balance.RELAXED_TIME_SCALE')
    }
    const one = tinyConfig()
    one.balance.RELAXED_TIME_SCALE = 1
    expect(() => createCore(one)).not.toThrow()
  })
})

describe('structure rules', () => {
  it('rejects a mini-game that does not have exactly the four bands', () => {
    const c = tinyConfig()
    c.minigames[0]!.bands.pop()
    expect(failure(c).path).toBe('minigames.0.bands')
  })

  it('rejects a tier that is not a multiple of the one before', () => {
    const c = tinyConfig()
    c.milestoneTiers = [
      { id: 'a', every: 10 },
      { id: 'b', every: 25 },
    ]
    expect(failure(c).path).toBe('milestoneTiers.1.every')
  })

  it('rejects milestone tier ids other than small, big, huge in order', () => {
    const renamed = tinyConfig()
    renamed.milestoneTiers[2]!.id = 'giant'
    expect(failure(renamed).path).toBe('milestoneTiers.2.id')
    const swapped = tinyConfig()
    swapped.milestoneTiers = [
      { id: 'big', every: 10 },
      { id: 'small', every: 100 },
      { id: 'huge', every: 1000 },
    ]
    expect(failure(swapped).path).toBe('milestoneTiers.0.id')
    const short = tinyConfig()
    short.milestoneTiers.pop()
    expect(failure(short).path).toBe('milestoneTiers')
  })

  it('rejects equal tiers', () => {
    const c = tinyConfig()
    c.milestoneTiers = [
      { id: 'a', every: 10 },
      { id: 'b', every: 10 },
    ]
    expect(failure(c).path).toBe('milestoneTiers.1.every')
  })

  it('rejects duplicate region, tier and location ids and a repeated item in a region', () => {
    const r = tinyConfig()
    r.regions.push({ ...structuredClone(r.regions[0]!), itemIds: [] })
    expect(failure(r).path).toBe('regions.1.id')
    const t = tinyConfig()
    t.milestoneTiers[1]!.id = 'small'
    expect(failure(t).path).toBe('milestoneTiers.1.id')
    const l = tinyConfig()
    l.regions[0]!.locations.push({ ...l.regions[0]!.locations[0]! })
    expect(failure(l).path).toBe('regions.0.locations.1.id')
    const i = tinyConfig()
    i.regions[0]!.itemIds = ['bun-tray', 'bun-tray', 'condiment-station', 'second-griddle', 'tea-urn']
    expect(failure(i).path).toBe('regions.0.itemIds.1')
  })

  it('rejects an item that no region lists', () => {
    const c = tinyConfig()
    c.regions[0]!.itemIds = ['bun-tray']
    expect(failure(c).path).toBe('items.1.id')
  })

  it('rejects a free item', () => {
    const c = tinyConfig()
    c.items[0]!.baseCost = 0
    expect(failure(c).path).toBe('items.0.baseCost')
  })
})

describe('clock guard keys', () => {
  const withBalance = (patch: Record<string, number>) => {
    const c = tinyConfig()
    return { ...c, balance: { ...c.balance, ...patch } }
  }

  it('rejects a jump bound shorter than the away limit, which would make every absence a bad clock', () => {
    // 1 day is 86400 s, so a 100000 s away limit can never be reached.
    const c = withBalance({ BACKGROUND_MAX_GAP_SECONDS: 100_000, CLOCK_JUMP_MAX_DAYS: 1 })
    expect(failure(c).path).toBe('balance.CLOCK_JUMP_MAX_DAYS')
  })

  it('accepts a jump bound just above the away limit', () => {
    expect(() => createCore(withBalance({ BACKGROUND_MAX_GAP_SECONDS: 86_399, CLOCK_JUMP_MAX_DAYS: 1 }))).not.toThrow()
  })

  it('rejects a jump bound a century or more ahead, which would defeat the bound', () => {
    expect(failure(withBalance({ CLOCK_JUMP_MAX_DAYS: 1e9 })).path).toBe('balance.CLOCK_JUMP_MAX_DAYS')
    expect(() => createCore(withBalance({ CLOCK_JUMP_MAX_DAYS: 36_500 }))).not.toThrow()
    expect(failure(withBalance({ CLOCK_JUMP_MAX_DAYS: 36_501 })).path).toBe('balance.CLOCK_JUMP_MAX_DAYS')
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

  it('rejects an unknown key, naming it', () => {
    try {
      applyOverrides(tinyConfig(), { NOPE: 1 })
      expect.unreachable()
    } catch (e) {
      expect((e as ConfigError).path).toBe('NOPE')
    }
  })

  it('changes the hash', () => {
    const base = configHash(tinyConfig())
    expect(configHash(applyOverrides(tinyConfig(), { RIVAL_REGION_STEP: 12 }))).not.toBe(base)
  })

  it('names the nested key when a nested override is invalid', () => {
    expect(() => applyOverrides(tinyConfig(), { balance: { SC_BURNT_SHARE: 2 } })).toThrow(/SC_BURNT_SHARE/)
  })

  it.each(['items.length', 'items.toString', 'items.-1.baseCost', 'balance.toString'])(
    'rejects the inherited or invalid path %s',
    (key) => {
      expect(() => applyOverrides(tinyConfig(), { [key]: 1 })).toThrow(ConfigError)
    },
  )

  it('rejects blocked keys nested inside a value', () => {
    const nested = JSON.parse('{"balance":{"__proto__":{"x":1}}}')
    expect(() => applyOverrides(tinyConfig(), nested)).toThrow(ConfigError)
  })

  it('rejects blocked keys and repeats in KEY=value pairs', () => {
    expect(() => parseOverridePairs(['__proto__={"x":1}'])).toThrow(ConfigError)
    expect(() => parseOverridePairs(['balance.constructor=1'])).toThrow(ConfigError)
    expect(() => parseOverridePairs(['CLICK_CAP=1', 'CLICK_CAP=2'])).toThrow(/twice/)
  })

  it('rejects two override keys that name the same value', () => {
    const e = (() => {
      try {
        applyOverrides(tinyConfig(), { CLICK_CAP: 1, 'balance.CLICK_CAP': 2 })
      } catch (err) {
        return err as ConfigError
      }
      throw new Error('expected a ConfigError')
    })()
    expect(e).toBeInstanceOf(ConfigError)
    expect(e.detail).toMatch(/twice/)
  })

  it('rejects a nested override and a dotted path that overlap', () => {
    const nested = { balance: { CLICK_CAP: 1 } }
    expect(() => applyOverrides(tinyConfig(), { ...nested, 'balance.CLICK_CAP': 2 })).toThrow(/twice/)
    expect(() => applyOverrides(tinyConfig(), { 'balance.CLICK_CAP': 2, ...nested })).toThrow(/twice/)
    expect(() => applyOverrides(tinyConfig(), { balance: { CLICK_CAP: 1 }, CLICK_CAP: 2 })).toThrow(/twice/)
  })

  it('accepts sibling paths that merely share a prefix', () => {
    expect(() => applyOverrides(tinyConfig(), { CLICK_CAP: 5, CLICK_INCOME_SHARE: 0.5 })).not.toThrow()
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

describe('signature items and SIG_* bounds', () => {
  const SIGNATURE_IDS = ['bun-tray', 'condiment-station', 'second-griddle', 'tea-urn']

  it('the fixture has every signature item', () => {
    expect(tinyConfig().items.map((i) => i.id)).toEqual(expect.arrayContaining(SIGNATURE_IDS))
  })

  it.each(SIGNATURE_IDS)('rejects a config missing "%s", naming the id and the items path', (missing) => {
    const c = tinyConfig()
    c.items = c.items.filter((i) => i.id !== missing)
    c.regions[0]!.itemIds = c.regions[0]!.itemIds.filter((i) => i !== missing)
    const e = failure(c)
    expect(e.path).toBe('items')
    expect(e.detail).toContain(missing)
  })

  it.each(['SIG_CONDIMENT_INTERVAL', 'SIG_URN_EVENT'] as const)('%s must be in (0, 1]', (key) => {
    for (const bad of [0, -0.5, 1.5]) {
      const c = tinyConfig()
      c.balance[key] = bad
      expect(failure(c).path).toBe(`balance.${key}`)
    }
    const c = tinyConfig()
    c.balance[key] = 1
    expect(() => createCore(c)).not.toThrow()
  })

  it('CLICK_INCOME_SHARE * SIG_GRIDDLE_SHARE must not exceed 1', () => {
    const c = tinyConfig()
    c.balance.CLICK_INCOME_SHARE = 0.5
    c.balance.SIG_GRIDDLE_SHARE = 2.5
    expect(failure(c).path).toBe('balance.SIG_GRIDDLE_SHARE')
    c.balance.SIG_GRIDDLE_SHARE = 2
    expect(() => createCore(c)).not.toThrow()
  })
})

// Bounds the shipped data never hits, so only a test sees them.
describe('Franchise cost, dividend price and reserved purchase keys', () => {
  const franchiseWith = (id: string, patch: object) => {
    const c = tinyConfig()
    c.franchise = c.franchise.map((f) => (f.id === id ? { ...f, ...patch } : f))
    return c
  }
  const indexOf = (id: string) => tinyConfig().franchise.findIndex((f) => f.id === id)

  it('refuses a Franchise cost growth below 1, a price that would fall, on the costGrowth path', () => {
    const i = indexOf('open-late')
    expect(failure(franchiseWith('open-late', { costGrowth: 0.5 })).path).toBe(`franchise.${i}.costGrowth`)
    expect(() => createCore(franchiseWith('open-late', { costGrowth: 1 }))).not.toThrow()
  })

  it('reports a cost that overflows at the level limit on the costGrowth path, not the effect path', () => {
    const i = indexOf('open-late')
    const e = failure(franchiseWith('open-late', { costGrowth: 1e30, maxLevel: 20 }))
    expect(e.path).toBe(`franchise.${i}.costGrowth`)
    expect(e.detail).toContain('cost')
  })

  it('reports an effect that overflows at the level limit on the effect path', () => {
    const i = indexOf('franchise-handbook')
    expect(failure(franchiseWith('franchise-handbook', { effect: 1e30, maxLevel: 20 })).path).toBe(
      `franchise.${i}.effect`,
    )
  })

  it.each([
    ['DIVIDEND_UPGRADE_SECONDS', 0],
    ['DIVIDEND_UPGRADE_SECONDS', -1],
    ['DIVIDEND_UPGRADE_GROWTH', 0.9],
    ['DIVIDEND_UPGRADE_GROWTH', 0],
  ] as const)('rejects %s = %s, a price the dividend purchase would refuse', (key, value) => {
    const c = tinyConfig()
    c.balance[key] = value
    expect(failure(c).path).toBe(`balance.${key}`)
  })

  it('accepts a dividend price growth of exactly 1 and a tiny positive price in seconds', () => {
    const c = tinyConfig()
    c.balance.DIVIDEND_UPGRADE_GROWTH = 1
    c.balance.DIVIDEND_UPGRADE_SECONDS = 0.0001
    expect(() => createCore(c)).not.toThrow()
  })

  // The harness counts dividend, Franchise and Night Shift purchases under these keys beside item ids.
  it.each(['dividend', 'franchise', 'night-shift'])(
    'reserves the id "%s" so no item shares its purchase key',
    (reserved) => {
      const c = tinyConfig()
      c.items.push({ id: reserved, name: 'Reserved', baseCost: 50, baseOutput: 1 })
      c.regions[0]!.itemIds = [...c.regions[0]!.itemIds, reserved]
      const e = failure(c)
      expect(e.path).toBe(`items.${c.items.length - 1}.id`)
      expect(e.detail).toContain('reserved')
    },
  )

  // Trap: the reserved-id lookup must not see Object.prototype names, or `constructor` would be refused.
  it.each(['constructor', 'to-string'])('accepts the item id "%s", which is not reserved', (name) => {
    const c = tinyConfig()
    c.items.push({ id: name, name: 'Plain', baseCost: 50, baseOutput: 1 })
    c.regions[0]!.itemIds = [...c.regions[0]!.itemIds, name]
    expect(() => createCore(c)).not.toThrow()
  })
})

describe('welcome-back minimum against the offline cap', () => {
  const withBalance = (patch: Record<string, number>) => {
    const c = tinyConfig()
    return { ...c, balance: { ...c.balance, ...patch } }
  }
  const CAP_SECONDS = tinyConfig().balance.OFFLINE_CAP_HOURS * 3600

  it('rejects a minimum equal to the base cap, since the minimum must sit strictly below it', () => {
    const err = failure(withBalance({ WELCOME_BACK_MIN_SECONDS: CAP_SECONDS }))
    expect(err.path).toBe('balance.WELCOME_BACK_MIN_SECONDS')
    expect(err.message).toContain('strictly below the base cap (OFFLINE_CAP_HOURS converted to seconds)')
  })

  it('accepts a minimum one second below the base cap', () => {
    expect(() => createCore(withBalance({ WELCOME_BACK_MIN_SECONDS: CAP_SECONDS - 1 }))).not.toThrow()
  })

  it('rejects a cap of 0 hours with the shipped minimum, and a minimum above the cap', () => {
    expect(failure(withBalance({ OFFLINE_CAP_HOURS: 0 })).path).toBe('balance.WELCOME_BACK_MIN_SECONDS')
    expect(failure(withBalance({ WELCOME_BACK_MIN_SECONDS: CAP_SECONDS + 1 })).path).toBe(
      'balance.WELCOME_BACK_MIN_SECONDS',
    )
  })

  it('rejects a cap of 0 hours even with a minimum of 0, and accepts a minimum of 0 under a positive cap', () => {
    // The base cap is judged on purpose, ignoring boosts, so a cap of 0 is refused by the strict < even when a boost could lift it.
    expect(failure(withBalance({ OFFLINE_CAP_HOURS: 0, WELCOME_BACK_MIN_SECONDS: 0 })).path).toBe(
      'balance.WELCOME_BACK_MIN_SECONDS',
    )
    expect(() => createCore(withBalance({ WELCOME_BACK_MIN_SECONDS: 0 }))).not.toThrow()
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

  it('matches a pinned value, so a change to the canonical form is deliberate', () => {
    expect(configHash(tinyConfig())).toBe('ef9ca6ad8ebbbe9e')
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
