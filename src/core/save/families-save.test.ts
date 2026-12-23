// Story 8.4, the save AC: the payload gains `familyCounts` (the unlocked thresholds per family), SCHEMA_VERSION goes
// 3 -> 4, and `migrations[3]` sets the default in the step. Generated ids never enter the stored `achievements` list.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { encodeBig, fromNumber, fromString } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { canonical } from '../config/index.ts'
import type { GameConfig } from '../config/index.ts'
import { SCHEMA_VERSION, SaveError, createCore, serializeState } from '../index.ts'
import type { GameState } from '../index.ts'
import { deepFreeze } from '../state/freeze.ts'
import { crc32Hex } from './crc32.ts'
import { migratePayload, migrations } from './migrations/index.ts'

type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const META = { gameVersion: '0.1.0', savedAt: 1_765_470_000_000, highWater: 1_765_470_001_000 }
const dir = fileURLToPath(new URL('../../../tests/fixtures/saves/', import.meta.url))
const v3Text = readFileSync(`${dir}v3.json`, 'utf8')
const v3Payload = () => (JSON.parse(v3Text) as Json).payload as Json

const families: GameConfig['families'] = [
  { id: 'clicks', name: 'Clicks', counter: 'clicks', base: 10, step: 10, names: ['Tap'] },
  { id: 'cash', name: 'Cash', counter: 'cashEarned', base: 1e6, step: 1000, names: ['Till'] },
]
const core = createCore({ ...tinyConfig(), families })
const reseal = (text: string, edit: (payload: Json, envelope: Json) => void): string => {
  const envelope = JSON.parse(text) as Json
  edit(envelope.payload, envelope)
  envelope.checksum = `crc32:${crc32Hex(canonical(envelope.payload))}`
  return JSON.stringify(envelope)
}
const played = (): GameState =>
  deepFreeze({
    ...core.initialState(3),
    clicks: 1000,
    cashEarned: fromNumber(2e9),
    familyCounts: { clicks: 3, cash: 2 },
  })
const refusal = (text: string): SaveError => {
  try {
    core.save.decode(text)
  } catch (error) {
    if (error instanceof SaveError) return error
    throw error
  }
  throw new Error('expected a refusal')
}

describe('the schema version: SCHEMA_VERSION 3 to 4 (decision stated in the spec and PR)', () => {
  it('is 4, with a step for 1, 2 and 3', () => {
    expect(SCHEMA_VERSION).toBe(4)
    expect(Object.keys(migrations)).toEqual(['1', '2', '3'])
    expect(core.save.schemaVersion).toBe(4)
  })

  it('leaves v3.json exactly as it was released', () => {
    expect(createHash('sha256').update(v3Text).digest('hex')).toBe(
      '03616f90c28342839e3902fff30ff8251ada05b871b9c5b5b2704a375a9ea15b',
    )
  })
})

describe('migrations[3]: v3 payload to v4', () => {
  const chain = { current: 4, steps: migrations }

  it('adds familyCounts as an empty record and changes nothing else', () => {
    const old = v3Payload()
    expect(old).not.toHaveProperty('familyCounts')
    const up = migratePayload(chain, 3, old) as Json
    expect(up.familyCounts).toEqual({})
    expect(Object.fromEntries(Object.entries(up).filter(([key]) => key !== 'familyCounts'))).toEqual(old)
  })

  it('reads its input strictly: a stray key, or a payload already holding the new field, is a migration refusal', () => {
    for (const bad of [
      { ...v3Payload(), extra: 1 },
      { ...v3Payload(), familyCounts: {} },
    ]) {
      try {
        migratePayload(chain, 3, bad)
        throw new Error('expected a refusal')
      } catch (error) {
        expect(error).toBeInstanceOf(SaveError)
        expect((error as SaveError).code).toBe('migration')
      }
    }
  })

  it('does not change the object it was handed', () => {
    const old = v3Payload()
    const copy = structuredClone(old)
    migratePayload(chain, 3, old)
    expect(old).toEqual(copy)
  })

  it('carries a v1 payload through all three steps', () => {
    const v1 = (JSON.parse(readFileSync(`${dir}v1.json`, 'utf8')) as Json).payload as Json
    const up = migratePayload(chain, 1, v1) as Json
    expect(up.familyCounts).toEqual({})
    expect(up.locationClicks).toBe(v1.clicks)
  })
})

describe('the v4 payload', () => {
  it('saves the counts beside the counters and writes no generated id into achievements', () => {
    const saved = serializeState(played())
    expect(saved.familyCounts).toEqual({ clicks: 3, cash: 2 })
    expect(saved.achievements).toEqual([])
    expect(Object.keys(saved)).toHaveLength(Object.keys(v3Payload()).length + 1)
  })

  it('persists the counts through a save and a load, and the bonus does not change on a second round trip', () => {
    const loaded = core.save.decode(core.save.encode(played(), META)).state
    expect(loaded.familyCounts).toEqual({ clicks: 3, cash: 2 })
    expect(loaded.achievements).toEqual([])
    const again = core.save.decode(core.save.encode(loaded, META)).state
    expect(again.familyCounts).toEqual(loaded.familyCounts)
    const bonus = (s: GameState) => core.derive(s, core.context()).achievementMultiplier
    expect(bonus(again)).toBe(bonus(loaded))
  })

  it('refuses a generated id in the stored list: it holds hand-made ids only', () => {
    const text = reseal(core.save.encode(played(), META), (p) => (p.achievements = ['family:clicks:0']))
    expect(refusal(text).message).toContain('achievements')
  })

  it('accepts an empty record and a count equal to what the counters justify, with the catch-up raising the rest', () => {
    // The first evaluation of a load catches the counts up, so the stored record is what the reader sees, not the end state.
    for (const counts of [{}, { clicks: 3 }, { clicks: 3, cash: 2 }]) {
      const text = reseal(core.save.encode(played(), META), (p) => (p.familyCounts = counts))
      const loaded = core.save.decode(text).state
      expect(loaded.familyCounts).toEqual({ clicks: 3, cash: 2 })
      const raised = loaded.outbox.filter((e) => e.type === 'achievementUnlocked').length
      expect(raised, JSON.stringify(counts)).toBe(5 - Object.values(counts).reduce((n, c) => n + c, 0))
    }
  })

  // Each Big counter reads the relative 1e-9 slack: just inside it loads, just outside it is refused.
  it.each([
    ['cashEarned', 'cash-big', (p: Json, x: number) => (p.cashEarned = encodeBig(fromNumber(x)))],
    ['sharesEarned', 'shares-big', (p: Json, x: number) => (p.sharesEarned = encodeBig(fromNumber(x)))],
    ['highestIncomePerSecond', 'income-big', (p: Json, x: number) => (p.highestIncome = encodeBig(fromNumber(x)))],
  ] as const)('gives the %s counter a relative 1e-9 slack under its threshold, and no more', (counter, id, set) => {
    const big = createCore({
      ...tinyConfig(),
      families: [{ id, name: id, counter, base: 1e6, step: 1000, names: ['Big'] }],
    })
    const at = (x: number) =>
      reseal(big.save.encode(deepFreeze({ ...big.initialState(3), familyCounts: { [id]: 1 } }), META), (p) => {
        set(p, x)
        p.familyCounts = { [id]: 1 }
        if (counter === 'sharesEarned') p.shares = encodeBig(fromNumber(0))
      })
    expect(big.save.decode(at(1e6 * (1 - 5e-10))).state.familyCounts[id]).toBe(1)
    expect(() => big.save.decode(at(1e6 * (1 - 2e-9)))).toThrow(SaveError)
  })

  it('gives a whole-number counter no slack: 999,999,999 clicks do not reach a threshold of 1e9', () => {
    const big = createCore({
      ...tinyConfig(),
      families: [{ id: 'many', name: 'Many', counter: 'clicks', base: 1e9, step: 10, names: ['Lots'] }],
    })
    const state = (clicks: number, count: number) =>
      deepFreeze({ ...big.initialState(3), clicks, locationClicks: 0, familyCounts: { many: count } })
    expect(big.save.decode(big.save.encode(state(1e9, 1), META)).state.familyCounts.many).toBe(1)
    expect(() => big.save.decode(big.save.encode(state(999_999_999, 1), META))).toThrow(SaveError)
  })

  it.each([
    ['a family the config does not list', (p: Json) => (p.familyCounts = { nope: 1 })],
    ['a fractional count', (p: Json) => (p.familyCounts = { clicks: 1.5 })],
    ['a negative count', (p: Json) => (p.familyCounts = { clicks: -1 })],
    ['a count that is not a number', (p: Json) => (p.familyCounts = { clicks: '2' })],
    ['a missing field (a refusal, never a default)', (p: Json) => delete p.familyCounts],
    ['a count above what the counters justify', (p: Json) => (p.familyCounts = { clicks: 4 })],
    ['a count with no counter behind it', (p: Json) => ((p.clicks = 0), (p.locationClicks = 0))],
  ])('refuses %s as invalid', (_name, edit) => {
    const error = refusal(reseal(core.save.encode(played(), META), edit))
    expect(error.code).toBe('invalid')
    expect(error.message).toContain('familyCounts')
  })
})

describe('a save from before the families catches up once, on its first evaluation', () => {
  // A v3 payload is the v4 one without `familyCounts`, made under the same envelope with schemaVersion 3.
  const v3Like = (counters: (p: Json) => void): string =>
    reseal(core.save.encode(played(), META), (p, envelope) => {
      delete p.familyCounts
      counters(p)
      envelope.schemaVersion = 3
    })

  it('unlocks what the saved counters justify, each threshold once', () => {
    const loaded = core.save.decode(v3Like(() => {}))
    expect(loaded.meta.schemaVersion).toBe(3)
    expect(loaded.state.familyCounts).toEqual({ clicks: 3, cash: 2 })
    expect(loaded.state.achievements).toEqual([])
  })

  it('pays the same on a second load: the bonus is read from the stored count, not added per load', () => {
    const first = core.save.decode(v3Like(() => {})).state
    const second = core.save.decode(core.save.encode(first, META)).state
    const bonus = (s: GameState) => core.derive(s, core.context()).achievementMultiplier
    expect(bonus(second)).toBeCloseTo(1 + 5 * core.config.balance.ACHIEVEMENT_BONUS, 12)
    expect(bonus(second)).toBe(bonus(first))
    expect(second.familyCounts).toEqual(first.familyCounts)
  })

  it('a save whose counters justify nothing holds no family unlock', () => {
    const quiet = core.save.decode(
      v3Like((p) => {
        p.clicks = 0
        p.locationClicks = 0
        p.cashEarned = encodeBig(fromNumber(5))
      }),
    )
    expect(quiet.state.familyCounts).toEqual({})
  })

  it('catches up a counter of 1e3000000001 by logarithm without refusing the load', () => {
    const huge = core.save.decode(
      v3Like((p) => {
        p.cashEarned = encodeBig(fromString('1e3000000001'))
      }),
    )
    expect(huge.state.familyCounts.cash).toBe(999_999_999)
  })
})
