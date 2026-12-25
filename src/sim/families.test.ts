// Story 8.4: the generated families of the shipped config (core tests may not import src/data, so these live in sim/).
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { fromNumber, fromString, toNumber } from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { deepFreeze } from '../core/state/freeze.ts'
import { config } from '../data/index.ts'
import { FAMILY_CONSTANTS } from '../data/achievements.ts'
import { PROFILES } from './profiles.ts'
import { runOne } from './run.ts'

const core = createCore(config)
const dir = fileURLToPath(new URL('../../tests/fixtures/saves/', import.meta.url))
const familyOf = (id: string) => config.families.find((f) => f.id === id)!
const base = (patch: Partial<GameState> = {}): GameState => {
  const s = core.initialState(7)
  return deepFreeze({ ...s, time: 400, revision: s.revision + 1, ...patch })
}

describe('AC1 and AC2: the seven Phase 1 families, each a counter with its own base and step as keys', () => {
  it('ships the seven, in order, on the counters the epic names', () => {
    expect(config.families.map((f) => [f.id, f.counter])).toEqual([
      ['cash-earned', 'cashEarned'],
      ['highest-income', 'highestIncomePerSecond'],
      ['total-clicks', 'clicks'],
      ['locations-conquered', 'locationsConquered'],
      ['events-countered', 'eventsCountered'],
      ['customers-served', 'customersServed'],
      ['shares-earned', 'sharesEarned'],
    ])
  })

  it('takes the Cash family from FAMILY_BASE and FAMILY_STEP (GDD) and the others from their keys (owner decision OD2)', () => {
    const cash = familyOf('cash-earned')
    expect([cash.base, cash.step]).toEqual([config.balance.FAMILY_BASE, config.balance.FAMILY_STEP])
    expect([cash.base, cash.step]).toEqual([1e6, 1000])
    expect(FAMILY_CONSTANTS).toEqual({
      'highest-income': { base: 1e3, step: 1000 },
      'total-clicks': { base: 1e5, step: 10 },
      'locations-conquered': { base: 5, step: 2 },
      'events-countered': { base: 100, step: 10 },
      'customers-served': { base: 50, step: 10 },
      'shares-earned': { base: 1e3, step: 1000 },
    })
    for (const [id, { base: b, step }] of Object.entries(FAMILY_CONSTANTS)) {
      expect([familyOf(id).base, familyOf(id).step], id).toEqual([b, step])
    }
  })

  it('reads Shares earned from `sharesEarned`, never the Shares held', () => {
    expect(familyOf('shares-earned').counter).toBe('sharesEarned')
  })

  it('derives the threshold n as base * step^n from index 0, for each family', () => {
    for (const f of config.families) {
      for (const n of [0, 1, 2, 5]) {
        const t = toNumber(core.achievements.generated(f.id, n).threshold)
        expect(t / (f.base * f.step ** n), `${f.id} ${n}`).toBeCloseTo(1, 9)
      }
    }
  })

  it('gives each family a name pool, so every generated name is non-empty and the first lap has no number', () => {
    for (const f of config.families) {
      expect(f.names.length, f.id).toBeGreaterThanOrEqual(1)
      expect(new Set(f.names).size, f.id).toBe(f.names.length)
      expect(core.achievements.generated(f.id, 0).name).toBe(f.names[0])
      expect(core.achievements.generated(f.id, f.names.length).name).not.toBe(f.names[0])
    }
  })
})

describe('AC3: every crossed threshold of a shipped family unlocks', () => {
  it.each([
    ['total-clicks', { clicks: 1000 }, 0],
    ['total-clicks', { clicks: 99_999 }, 0],
    ['total-clicks', { clicks: 100_000 }, 1],
    ['total-clicks', { clicks: 999_999 }, 1],
    ['total-clicks', { clicks: 1_000_000 }, 2],
    ['total-clicks', { clicks: 10_000_000 }, 3],
    ['events-countered', { eventsCountered: 100 }, 1],
    ['customers-served', { customersServed: 49 }, 0],
    ['customers-served', { customersServed: 5000 }, 3],
    ['cash-earned', { cashEarned: fromNumber(1e6) }, 1],
    ['cash-earned', { cashEarned: fromNumber(1e12) }, 3],
    ['highest-income', { highestIncome: fromNumber(999) }, 0],
    ['highest-income', { highestIncome: fromNumber(1e3) }, 1],
    ['highest-income', { highestIncome: fromNumber(999_999) }, 1],
    ['highest-income', { highestIncome: fromNumber(1e6) }, 2],
    ['shares-earned', { sharesEarned: fromNumber(1e6) }, 2],
    ['shares-earned', { shares: fromNumber(1e9), sharesEarned: fromNumber(10) }, 0],
  ])('%s with %j holds %i', (id, patch, expected) => {
    const s = core.checkWin(base(patch as Partial<GameState>))
    expect(s.familyCounts[id] ?? 0).toBe(expected)
  })

  it('counts the locations conquered by the records: nothing at 4, one at 5, two at 10 (base 5, step 2)', () => {
    const record = (location: number) => ({
      region: 0,
      location,
      peakShare: 0.96,
      secondsHeld: 0,
      dominance: 0.4,
      startDividendPct: 0.05,
      dominanceBonus: 0,
    })
    const held = (n: number) =>
      core.checkWin(base({ conquered: Array.from({ length: n }, (_, i) => record(i)) })).familyCounts[
        'locations-conquered'
      ] ?? 0
    expect([4, 5, 9, 10].map(held)).toEqual([0, 1, 1, 2])
  })
})

describe('AC5: a very large counter on the shipped config', () => {
  it('finds the count by logarithm, so the work does not grow with the counter', () => {
    const s = core.checkWin(base({ cashEarned: fromString('1e3000000001') }))
    expect(s.familyCounts['cash-earned']).toBe(999_999_999)
  })
})

describe('AC4: a v3 save under the shipped config', () => {
  const v3 = readFileSync(`${dir}v3.json`, 'utf8')

  it('catches up what its saved counters justify on load, once, and holds no generated id', () => {
    const loaded = core.save.decode(v3)
    expect(loaded.meta.schemaVersion).toBe(3)
    const s = loaded.state
    for (const f of config.families) {
      const t = (n: number) => toNumber(core.achievements.generated(f.id, n).threshold)
      const have = s.familyCounts[f.id] ?? 0
      const value = core.achievements.families(s).find((l) => l.id === f.id)!.value
      expect(toNumber(value) >= (have === 0 ? 0 : t(have - 1)), f.id).toBe(true)
      expect(toNumber(value) < t(have), f.id).toBe(true)
    }
    expect(s.achievements.every((id) => config.achievements.some((a) => a.id === id))).toBe(true)
    const again = core.save.decode(core.save.encode(s, { gameVersion: '0.0.0', savedAt: 1, highWater: 1 })).state
    expect(again.familyCounts).toEqual(s.familyCounts)
    // Paid once: the multiplier counts each unlock a single time, on the first load and on the second.
    const owed = (state: GameState) =>
      1 +
      (state.achievements.length + Object.values(state.familyCounts).reduce((n, c) => n + c, 0)) *
        config.balance.ACHIEVEMENT_BONUS
    expect(core.derive(s, core.context()).achievementMultiplier).toBeCloseTo(owed(s), 12)
    expect(core.derive(again, core.context()).achievementMultiplier).toBeCloseTo(owed(s), 12)
    expect(Object.values(s.familyCounts).reduce((n, c) => n + c, 0)).toBeGreaterThan(0)
  })
})

describe('the harness: family unlocks are reported and the run plays on', () => {
  it('reports the count of an active run beside the hand-made unlocks, and the bonus counts both', () => {
    const result = runOne(core, PROFILES.active!, 1, {})
    const { families, unlocked } = result.stats.achievements
    expect(Object.keys(families.byFamily)).toEqual(config.families.map((f) => f.id))
    expect(families.total).toBeGreaterThan(0)
    const d = core.derive(result.finalState, core.context())
    expect(d.achievementMultiplier).toBeCloseTo(1 + (unlocked + families.total) * config.balance.ACHIEVEMENT_BONUS, 12)
  }, 60_000)
})
