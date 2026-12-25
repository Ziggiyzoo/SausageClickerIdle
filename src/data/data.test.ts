import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { validateConfig } from '../core/config/index.ts'
import { config } from './index.ts'

// GDD "Balance constants" keys, restated here so a key dropped from the schema or the data
// fails a test instead of disappearing.
const GDD_KEYS = [
  'CLICK_CAP',
  'CLICK_FLAT',
  'CLICK_FLAT_PER_LEVEL',
  'CLICK_INCOME_SHARE',
  'ITEM_COST_GROWTH',
  'MILESTONE_SMALL',
  'MILESTONE_BIG',
  'MILESTONE_BIG_GLOBAL',
  'SIG_BUN_GLOBAL',
  'DIVIDEND_UPGRADE_SECONDS',
  'DIVIDEND_UPGRADE_GROWTH',
  'DIVIDEND_STEP',
  'DIVIDEND_CAP',
  'SHARES_BASE',
  'SHARES_TIER_GROWTH',
  'DIM_SCALE',
  'DIM_REFERENCE',
  'DIM_EXPONENT',
  'EVENT_INTERVAL',
  'CUSTOMER_INTERVAL',
  'CUSTOMER_STAY_SECONDS',
  'MINIGAME_COOLDOWN',
  'MINIGAME_REWARD_CAP',
  'OFFLINE_RATE',
  'OFFLINE_CAP_HOURS',
  'BEFORE_YOU_GO_CAP_HOURS',
  'BEFORE_YOU_GO_RATE',
  'ACHIEVEMENT_BONUS',
  'FAMILY_BASE',
  'FAMILY_STEP',
  'GENERATED_BASE',
  'RIVAL_GROWTH',
  'RIVAL_OFFLINE_RATE',
  'COUNTER_STRENGTH_BASE',
  'SIG_GM_COUNTER',
  'SIG_GRIDDLE_SHARE',
  'SIG_CONDIMENT_INTERVAL',
  'SIG_URN_EVENT',
  'AUTO_COUNTER_RATE',
  'CUSTOMER_WEIGHT_CRITIC',
  'CUSTOMER_WEIGHT_BULK',
  'CUSTOMER_CRITIC_FREE_MULTIPLIER',
  'CUSTOMER_CRITIC_FREE_SECONDS',
  'CUSTOMER_BULK_FREE_SECONDS',
  'CUSTOMER_CRITIC_BIG_MULTIPLIER',
  'CUSTOMER_CRITIC_BIG_SECONDS',
  'CUSTOMER_BULK_BIG_SECONDS',
  'START_CASH',
  'HARNESS_MAX_JUMP',
  'MILESTONE_LOOKAHEAD',
  'STALL_RATIO',
  'RELAXED_TIME_SCALE',
  'NIGHT_SHIFT_MAX_LEVEL',
  'NIGHT_SHIFT_BASE_HOURS',
  'NIGHT_SHIFT_GROWTH',
  'NIGHT_SHIFT_RATE_STEP',
  'NIGHT_SHIFT_CAP_STEP_HOURS',
  'SC_SPAWN_INTERVAL',
  'SC_BURNT_SHARE',
  'SC_POINTS',
  'SC_BURNT_PENALTY',
  'INCOME_CURVE_HORIZON_S',
  'INCOME_CURVE_FIRST_PURCHASE_S',
  'WIN_THRESHOLD',
  'DOMINANCE_TIME_CAP',
  'DOMINANCE_SHARE_WEIGHT',
  'DOMINANCE_TIME_WEIGHT',
  'DIVIDEND_MIN',
  'DIVIDEND_MAX',
  'SHARES_DOMINANCE_MAX',
  'RIVAL_REGION_BASE',
  'RIVAL_REGION_STEP',
  'RIVAL_LOCATION_STEP',
  'RIVAL_LIMIT_RATIO',
  'LOCATION_MAX_SECONDS',
]
const LOOP_KEYS = [
  'TICK_MS',
  'MAX_STEPS_PER_FRAME',
  'PUBLISH_MS',
  'BACKGROUND_MAX_GAP_SECONDS',
  'MAX_BOUNDARIES_PER_STEP',
  'WELCOME_BACK_MIN_SECONDS',
  'CLOCK_JUMP_MAX_DAYS',
]

// Matches a balance key assigned a number, outside line comments.
const findOffences = (files: { path: string; text: string }[], keys: string[]): string[] =>
  files.flatMap(({ path, text }) => {
    const code = text.replace(/\/\/.*$/gm, '')
    return keys.filter((k) => new RegExp(`\\b${k}\\b\\s*[:=]\\s*-?[0-9.]`).test(code)).map((k) => `${path}: ${k}`)
  })

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return path === join('src', 'data') ? [] : sourceFiles(path)
    return /\.tsx?$/.test(name) && !/\.test\.ts$/.test(name) && path !== join('src', 'core', 'config', 'fixture.ts')
      ? [path]
      : []
  })

describe('shipped data', () => {
  it('passes validation', () => {
    expect(() => validateConfig(config)).not.toThrow()
  })

  it('holds every GDD balance key and every loop key', () => {
    expect(Object.keys(config.balance).sort()).toEqual(
      [...GDD_KEYS, ...LOOP_KEYS, 'GRILL_MASTER_BASE_COST', 'CLICK_BURST'].sort(),
    )
  })

  it('ships the wake-up keys at the architecture defaults (7.2, 8.3)', () => {
    expect(config.balance.WELCOME_BACK_MIN_SECONDS).toBe(60)
    expect(config.balance.CLOCK_JUMP_MAX_DAYS).toBe(365)
  })

  it('ships the before-you-go boost at the GDD placeholders (Story 6.4)', () => {
    expect(config.balance.BEFORE_YOU_GO_CAP_HOURS).toBe(4)
    expect(config.balance.BEFORE_YOU_GO_RATE).toBe(0.25)
  })

  it('ships the harness target keys at their confirmed values', () => {
    // The schema has no ceiling on these, so only this pin stops an edit from loosening a target.
    expect(config.balance.STALL_RATIO).toBe(3)
    expect(config.balance.INCOME_CURVE_FIRST_PURCHASE_S).toBe(60)
    expect(config.balance.LOCATION_MAX_SECONDS).toBe(5400)
  })

  it('gives the four region 1 items a cost and an output, and START_CASH a value', () => {
    const region1 = config.regions[0]!.itemIds.map((id) => config.items.find((i) => i.id === id))
    expect(region1.map((i) => i?.name)).toEqual(['Bun Tray', 'Condiment Station', 'Second Griddle', 'Tea Urn'])
    for (const item of region1) {
      expect(item!.baseCost).toBeGreaterThan(0)
      expect(item!.baseOutput).toBeGreaterThan(0)
    }
    expect(config.balance.START_CASH).toBeGreaterThanOrEqual(0)
  })

  it('ships the three rival events at the GDD "Rival events" values', () => {
    expect(config.events.map((e) => [e.id, e.target, e.multiplier, e.durationSeconds, e.counterFactor])).toEqual([
      ['fish-friday-rush', 'rival', 1.5, 30, 170],
      ['free-mushy-peas', 'yours', 0.7, 40, 220],
      ['rain-shower', 'yours', 0.5, 20, 58],
    ])
    expect(config.events.map((e) => e.name)).toEqual(['Fish Friday rush', 'Free mushy peas promotion', 'Rain shower'])
    expect(config.balance.EVENT_INTERVAL).toBe(105)
  })

  it('has region 1 to 3 items and 12 locations', () => {
    expect(config.items).toHaveLength(8)
    expect(config.regions.flatMap((r) => r.locations)).toHaveLength(12)
  })
})

describe('no tunable literals outside data', () => {
  it('never assigns a balance key a numeric literal in src', () => {
    const files = sourceFiles('src')
    expect(files.length).toBeGreaterThan(5)
    const offences = findOffences(
      files.map((path) => ({ path, text: readFileSync(path, 'utf8') })),
      Object.keys(config.balance),
    )
    expect(offences).toEqual([])
  })

  it('finds a planted offence and ignores a comment', () => {
    const keys = ['CLICK_CAP']
    expect(findOffences([{ path: 'x.ts', text: 'const x = { CLICK_CAP: 15 }' }], keys)).toHaveLength(1)
    expect(findOffences([{ path: 'x.ts', text: '// CLICK_CAP: 15' }], keys)).toHaveLength(0)
  })

  it('walks nested directories but skips src/data', () => {
    const files = sourceFiles('src')
    expect(files).toContain(join('src', 'core', 'config', 'schema.ts'))
    expect(files.some((f) => f.startsWith(join('src', 'data')))).toBe(false)
  })
})

describe('mini-game unlock rules (Story 9.3, OD7)', () => {
  it('unlocks Sausage Catch from the start (GDD "Mini-games")', () => {
    expect(config.minigames.find((g) => g.id === 'sausage-catch')!.unlock).toEqual({ kind: 'start' })
  })

  it('has an unlock rule on every game', () => {
    for (const game of config.minigames) expect(game.unlock).toBeDefined()
  })
})

describe('reward bands (Story 6.3)', () => {
  it("carries the GDD's band fractions, and a lowest band that starts at 0 so it is always paid", () => {
    for (const game of config.minigames) {
      expect(game.bands.map((b) => [b.id, b.bandFraction])).toEqual([
        ['bad', 0.4],
        ['ok', 0.6],
        ['good', 0.8],
        ['perfect', 1],
      ])
      expect(game.bands[0]!.minScore).toBe(0)
    }
  })

  it("carries the GDD's Sausage Catch band minimum scores, 0 / 10 / 16 / 22", () => {
    const game = config.minigames.find((g) => g.id === 'sausage-catch')
    expect(game!.bands.map((b) => [b.id, b.minScore])).toEqual([
      ['bad', 0],
      ['ok', 10],
      ['good', 16],
      ['perfect', 22],
    ])
  })
})
