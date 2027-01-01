// Story 8.1, the save AC: the payload gains achievements and counters, SCHEMA_VERSION goes 1 -> 2, and `migrations[1]`
// turns a v1 payload into v2 with every default set in the step.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { ZERO, encodeBig, fromNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import type { GameConfig } from '../config/index.ts'
import { SCHEMA_VERSION, SaveError, createCore, serializeState } from '../index.ts'
import type { GameState } from '../index.ts'
import { deepFreeze } from '../state/freeze.ts'
import { crc32Hex } from './crc32.ts'
import { migratePayload, migrations } from './migrations/index.ts'
import { canonical } from '../config/index.ts'

type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const META = { gameVersion: '0.1.0', savedAt: 1_765_470_000_000, highWater: 1_765_470_001_000 }
const fixtureDir = fileURLToPath(new URL('../../../tests/fixtures/saves/', import.meta.url))
const v1Text = readFileSync(`${fixtureDir}v1.json`, 'utf8')
const v1Payload = () => (JSON.parse(v1Text) as Json).payload as Json

const achievements = (): GameConfig['achievements'] => [
  { id: 'a', name: 'A', condition: { kind: 'counter', counter: 'clicks', threshold: 1 } },
  { id: 'b', name: 'B', condition: { kind: 'counter', counter: 'clicks', threshold: 2 } },
]
const core = createCore({ ...tinyConfig(), achievements: achievements() })
const reseal = (text: string, edit: (payload: Json) => void): string => {
  const envelope = JSON.parse(text) as Json
  edit(envelope.payload)
  envelope.checksum = `crc32:${crc32Hex(canonical(envelope.payload))}`
  return JSON.stringify(envelope)
}
const played = (): GameState =>
  deepFreeze({
    ...core.initialState(3),
    achievements: ['b', 'a'],
    cashEarned: fromNumber(1234.5),
    highestIncome: fromNumber(42),
    customersServed: 7,
    clicks: 9,
  })

describe('the schema version', () => {
  it('is 5 (Story 11.1), and the chain has steps from 1 through 4', () => {
    expect(SCHEMA_VERSION).toBe(5)
    expect(Object.keys(migrations)).toEqual(['1', '2', '3', '4'])
    expect(core.save.schemaVersion).toBe(5)
  })

  it('leaves v1.json exactly as it was released', () => {
    expect(createHash('sha256').update(v1Text).digest('hex')).toBe(
      'ecdba14123ee1f48b6f8b54efdd0779e6a5bddab2eaeb6996ef8185f4365c137',
    )
  })
})

describe('migrations[1]: v1 payload to v2', () => {
  const chain = { current: 2, steps: migrations }

  it('adds each new field with its default and changes nothing else', () => {
    const old = v1Payload()
    expect(old).not.toHaveProperty('achievements')
    const up = migratePayload(chain, 1, old) as Json
    expect(up.achievements).toEqual([])
    expect(up.cashEarned).toBe(encodeBig(ZERO))
    expect(up.highestIncome).toBe(encodeBig(ZERO))
    expect(up.customersServed).toBe(0)
    const added = ['achievements', 'cashEarned', 'highestIncome', 'customersServed']
    const rest = Object.fromEntries(Object.entries(up).filter(([key]) => !added.includes(key)))
    expect(rest).toEqual(old)
  })

  it('reads its input strictly: a v1 payload with a stray key, or one already holding a v2 field, is a migration refusal', () => {
    for (const bad of [
      { ...v1Payload(), extra: 1 },
      { ...v1Payload(), achievements: [] },
    ]) {
      try {
        migratePayload(chain, 1, bad)
        throw new Error('expected a refusal')
      } catch (error) {
        expect(error).toBeInstanceOf(SaveError)
        expect((error as SaveError).code).toBe('migration')
      }
    }
  })

  it('does not change the object it was handed', () => {
    const old = v1Payload()
    const copy = structuredClone(old)
    migratePayload(chain, 1, old)
    expect(old).toEqual(copy)
  })
})

describe('the v2 fields in the current payload', () => {
  it('saves the four Story 8.1 fields, the Story 8.3 field and the Story 8.4 field beside the old ones', () => {
    const saved = serializeState(played())
    expect(saved.achievements).toEqual(['b', 'a'])
    expect(saved.cashEarned).toBe(encodeBig(fromNumber(1234.5)))
    expect(saved.highestIncome).toBe(encodeBig(fromNumber(42)))
    expect(saved.customersServed).toBe(7)
    expect(Object.keys(saved)).toHaveLength(Object.keys(v1Payload()).length + 6)
  })

  it('persists achievements and counters through a save and a load', () => {
    const loaded = core.save.decode(core.save.encode(played(), META)).state
    expect(loaded.achievements).toEqual(['b', 'a'])
    expect(encodeBig(loaded.cashEarned)).toBe(encodeBig(fromNumber(1234.5)))
    expect(encodeBig(loaded.highestIncome)).toBe(encodeBig(fromNumber(42)))
    expect([loaded.customersServed, loaded.clicks]).toEqual([7, 9])
    expect(loaded.outbox.filter((e) => e.type === 'achievementUnlocked')).toEqual([])
  })

  it.each([
    ['an id the config does not have', (p: Json) => (p.achievements = ['nope'])],
    ['the same id twice', (p: Json) => (p.achievements = ['a', 'a'])],
    ['an id that is not a string', (p: Json) => (p.achievements = [1])],
    ['achievements that are not a list', (p: Json) => (p.achievements = 'a')],
    ['a negative Cash total', (p: Json) => (p.cashEarned = encodeBig(fromNumber(-1)))],
    ['a Cash total that is not a number string', (p: Json) => (p.cashEarned = 'lots')],
    ['a Cash total of Infinity', (p: Json) => (p.cashEarned = 'Infinity')],
    ['a Cash total of NaN', (p: Json) => (p.cashEarned = 'NaN')],
    ['a highest income of Infinity', (p: Json) => (p.highestIncome = 'Infinity')],
    ['a highest income of NaN', (p: Json) => (p.highestIncome = 'NaN')],
    ['an id longer than 64 characters', (p: Json) => (p.achievements = ['a'.repeat(65)])],
    ['more ids than the config has achievements', (p: Json) => (p.achievements = ['a', 'b', 'c'])],
    ['a negative highest income', (p: Json) => (p.highestIncome = encodeBig(fromNumber(-1)))],
    ['a fractional customer count', (p: Json) => (p.customersServed = 1.5)],
    ['a negative customer count', (p: Json) => (p.customersServed = -1)],
    ['a missing field (a refusal, never a default)', (p: Json) => delete p.customersServed],
  ])('refuses %s as invalid', (_name, edit) => {
    const text = reseal(core.save.encode(played(), META), edit)
    try {
      core.save.decode(text)
      throw new Error('expected a refusal')
    } catch (error) {
      expect(error).toBeInstanceOf(SaveError)
      expect((error as SaveError).code).toBe('invalid')
    }
  })
})
