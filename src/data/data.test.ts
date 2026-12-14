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
  'SIG_GM_COUNTER',
  'AUTO_COUNTER_RATE',
  'CUSTOMER_WEIGHT_CRITIC',
  'CUSTOMER_WEIGHT_BULK',
  'START_CASH',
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
]

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === 'data' ? [] : sourceFiles(path)
    return /\.tsx?$/.test(name) && !/\.test\.ts$/.test(name) && name !== 'fixture.ts' ? [path] : []
  })

describe('shipped data', () => {
  it('passes validation', () => {
    expect(() => validateConfig(config)).not.toThrow()
  })

  it('holds every GDD balance key and every loop key', () => {
    expect(Object.keys(config.balance).sort()).toEqual([...GDD_KEYS, ...LOOP_KEYS, 'GRILL_MASTER_BASE_COST'].sort())
  })

  it('has region 1 to 3 items and 12 locations', () => {
    expect(config.items).toHaveLength(8)
    expect(config.regions.flatMap((r) => r.locations)).toHaveLength(12)
  })
})

describe('no tunable literals outside data', () => {
  it('never assigns a balance key a numeric literal in src', () => {
    const keys = Object.keys(config.balance)
    const offences = sourceFiles('src').flatMap((file) => {
      const text = readFileSync(file, 'utf8')
      return keys.filter((k) => new RegExp(`\\b${k}\\b\\s*[:=]\\s*-?[0-9.]`).test(text)).map((k) => `${file}: ${k}`)
    })
    expect(offences).toEqual([])
  })

  it('detects an offence when one is planted', () => {
    const planted = 'const x = { CLICK_CAP: 15 }'
    expect(new RegExp('\\bCLICK_CAP\\b\\s*[:=]\\s*-?[0-9.]').test(planted)).toBe(true)
  })
})
