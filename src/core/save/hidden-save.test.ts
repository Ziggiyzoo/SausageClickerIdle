// Story 8.3, the save AC: the payload gains `locationClicks` (Cod Almighty needs a per-location counted-click count that
// survives a reload), SCHEMA_VERSION goes 2 -> 3, and `migrations[2]` sets the default in the step.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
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
const v2Text = readFileSync(`${dir}v2.json`, 'utf8')
const v2Payload = () => (JSON.parse(v2Text) as Json).payload as Json

const achievements: GameConfig['achievements'] = [
  { id: 'cod', name: 'Cod', condition: { kind: 'winWithoutClicks' }, hidden: true },
]
const core = createCore({ ...tinyConfig(), achievements })
const reseal = (text: string, edit: (payload: Json) => void): string => {
  const envelope = JSON.parse(text) as Json
  edit(envelope.payload)
  envelope.checksum = `crc32:${crc32Hex(canonical(envelope.payload))}`
  return JSON.stringify(envelope)
}
const played = (): GameState => deepFreeze({ ...core.initialState(3), clicks: 9, locationClicks: 4 })
const refusal = (text: string): SaveError => {
  try {
    core.save.decode(text)
  } catch (error) {
    if (error instanceof SaveError) return error
    throw error
  }
  throw new Error('expected a refusal')
}

describe('the schema version: SCHEMA_VERSION 2 to 3 (decision stated in the spec and PR)', () => {
  it('is 4 now (Story 8.4 added a step for 3)', () => {
    expect(SCHEMA_VERSION).toBe(4)
    expect(Object.keys(migrations)).toEqual(['1', '2', '3'])
  })

  it('leaves v2.json exactly as it was released', () => {
    expect(createHash('sha256').update(v2Text).digest('hex')).toBe(
      'fdd6de3325a9f30f858eb93e90130ecb8c22b6f1cbcaacbdaf08dfe7dd887f03',
    )
  })
})

describe('migrations[2]: v2 payload to v3', () => {
  const chain = { current: 3, steps: migrations }

  it('sets locationClicks to the total clicks, the most this location can hold, and changes nothing else', () => {
    const old = v2Payload()
    expect(old).not.toHaveProperty('locationClicks')
    expect(old.clicks).toBeGreaterThan(0)
    const up = migratePayload(chain, 2, old) as Json
    expect(up.locationClicks).toBe(old.clicks)
    expect(Object.fromEntries(Object.entries(up).filter(([key]) => key !== 'locationClicks'))).toEqual(old)
  })

  it('gives a save that never clicked 0, so a location won with no click so far can still earn Cod Almighty', () => {
    const up = migratePayload(chain, 2, { ...v2Payload(), clicks: 0 }) as Json
    expect(up.locationClicks).toBe(0)
  })

  it('keeps the clicks of a save that has not won yet, so winning later cannot earn Cod Almighty', () => {
    const old = { ...v2Payload(), win: null, endOfSlice: false, clicks: 5 }
    const up = migratePayload(chain, 2, old) as Json
    expect(up.locationClicks).toBe(5)
  })

  it('reads its input strictly: a stray key, or a payload already holding the new field, is a migration refusal', () => {
    for (const bad of [
      { ...v2Payload(), extra: 1 },
      { ...v2Payload(), locationClicks: 0 },
    ]) {
      try {
        migratePayload(chain, 2, bad)
        throw new Error('expected a refusal')
      } catch (error) {
        expect(error).toBeInstanceOf(SaveError)
        expect((error as SaveError).code).toBe('migration')
      }
    }
  })

  it('does not change the object it was handed', () => {
    const old = v2Payload()
    const copy = structuredClone(old)
    migratePayload(chain, 2, old)
    expect(old).toEqual(copy)
  })

  it('carries a v1 payload through both steps', () => {
    const v1 = (JSON.parse(readFileSync(`${dir}v1.json`, 'utf8')) as Json).payload as Json
    const up = migratePayload(chain, 1, v1) as Json
    expect(up.locationClicks).toBe(v1.clicks)
    expect(up.achievements).toEqual([])
  })
})

// The decode of v2.json against the shipped config, and that it earns no Cod Almighty, is in src/sim/save-fixtures.test.ts.
describe('the v2 fixture migrates to a location count that blocks a false Cod Almighty', () => {
  it('holds the clicks of its whole play as the location count, so a won location that was clicked never unlocks it', () => {
    const up = migratePayload({ current: 3, steps: migrations }, 2, v2Payload()) as Json
    expect(up.win).not.toBeNull()
    expect(up.locationClicks).toBeGreaterThan(0)
  })
})

describe('the v3 payload', () => {
  it('saves locationClicks beside the total clicks', () => {
    const saved = serializeState(played())
    expect(saved.locationClicks).toBe(4)
    expect(saved.clicks).toBe(9)
    expect(Object.keys(saved)).toHaveLength(Object.keys(v2Payload()).length + 2)
  })

  it('persists the count through a save and a load', () => {
    const loaded = core.save.decode(core.save.encode(played(), META)).state
    expect([loaded.clicks, loaded.locationClicks]).toEqual([9, 4])
  })

  it('starts a new game at 0', () => {
    expect(core.initialState(1).locationClicks).toBe(0)
  })

  it.each([
    ['more clicks in the location than were ever counted', (p: Json) => (p.locationClicks = p.clicks + 1)],
    ['a negative count', (p: Json) => (p.locationClicks = -1)],
    ['a fractional count', (p: Json) => (p.locationClicks = 1.5)],
    ['a count that is not a number', (p: Json) => (p.locationClicks = '4')],
    ['a missing field (a refusal, never a default)', (p: Json) => delete p.locationClicks],
  ])('refuses %s as invalid', (_name, edit) => {
    const error = refusal(reseal(core.save.encode(played(), META), edit))
    expect(error.code).toBe('invalid')
    expect(error.message).toContain('locationClicks')
  })

  it('accepts a count equal to the total, and 0', () => {
    for (const n of [0, 9]) {
      const text = reseal(core.save.encode(played(), META), (p) => (p.locationClicks = n))
      expect(core.save.decode(text).state.locationClicks).toBe(n)
    }
  })
})
