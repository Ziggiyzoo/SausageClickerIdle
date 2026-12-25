// Story 9.1, AC 4: the active customer is not saved. Payload unchanged, so SCHEMA_VERSION stays 4 (the spec says why).
// The checksum oracle is written here, as in save.test.ts, so a wrong canonical form in the code cannot agree with itself.
import { crc32 as nodeCrc32 } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { tinyConfig } from '../config/fixture.ts'
import { SCHEMA_VERSION, createCore, drainOutbox, restoreRng } from '../index.ts'
import type { GameState } from '../index.ts'

const META = { gameVersion: '0.1.0', savedAt: 1_765_470_000_000, highWater: 1_765_470_001_000 }
const core = createCore(tinyConfig())

const sorted = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sorted)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, x]) => [k, sorted(x)]),
    )
  }
  return value
}
const checksumOf = (payload: unknown): string =>
  `crc32:${nodeCrc32(Buffer.from(JSON.stringify(sorted(payload)), 'utf8'))
    .toString(16)
    .padStart(8, '0')}`

type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

const withCustomer = (): GameState => {
  let s = core.apply(core.initialState(3), { type: 'setAttention', on: true })
  const rng = restoreRng(s.rng)
  while (s.customer === null) s = core.step(s, 1, rng)
  return drainOutbox(s).state
}

describe('the active customer is never saved (Story 9.1, AC 4)', () => {
  it('keeps the schema version at 4: no field was added, removed or re-typed', () => {
    expect(SCHEMA_VERSION).toBe(4)
  })

  it('writes no customer and no customer boundary, though the state holds both', () => {
    const state = withCustomer()
    expect(state.customer).not.toBeNull()
    expect(state.boundaries.some((b) => b.kind.startsWith('customer'))).toBe(true)
    const envelope = JSON.parse(core.save.encode(state, META)) as Json
    expect(Object.keys(envelope.payload)).not.toContain('customer')
    expect((envelope.payload.boundaries as { kind: string }[]).filter((b) => b.kind.startsWith('customer'))).toEqual([])
    expect(JSON.stringify(envelope)).not.toMatch(/food-critic|bulk-order/)
  })

  it('loads with no customer, and the next step schedules afresh so a customer arrives', () => {
    const state = withCustomer()
    const loaded = core.save.decode(core.save.encode(state, META)).state
    expect(loaded.customer).toBeNull()
    expect(loaded.boundaries.some((b) => b.kind.startsWith('customer'))).toBe(false)
    expect(loaded.rng.customers).toEqual(state.rng.customers)
    let s = core.apply(loaded, { type: 'setAttention', on: true })
    const rng = restoreRng(s.rng)
    let arrived = false
    for (let i = 0; i < 400 && !arrived; i++) {
      s = core.step(s, 1, rng)
      arrived = drainOutbox(s).events.some((e) => e.type === 'customerArrived')
      s = drainOutbox(s).state
    }
    expect(arrived).toBe(true)
  })

  it('skips a customer boundary a payload holds, as it skips an event boundary (this game never writes one)', () => {
    const text = core.save.encode(core.initialState(1), META)
    const envelope = JSON.parse(text) as Json
    envelope.payload.boundaries = [
      { at: 5, kind: 'customerSpawn' },
      { at: 9, kind: 'customerLeave' },
      { at: 12, kind: 'customerBoostEnd' },
    ]
    envelope.checksum = checksumOf(envelope.payload)
    const loaded = core.save.decode(JSON.stringify(envelope)).state
    expect(loaded.boundaries).toEqual([])
    expect(loaded.customer).toBeNull()
  })
})
