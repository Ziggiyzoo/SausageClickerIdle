// Story 7.3, AC 3 and 4: the committed save fixtures under the shipped config. Core tests may not import src/data, so
// these live in sim/. A fixture is frozen once a version is released; the recipe in `save-fixture.ts` regenerates the
// current one (`npm run fixture:save`).
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { SCHEMA_VERSION, createCore, serializeState } from '../core/index.ts'
import { restoreRng } from '../core/rng/index.ts'
import { config } from '../data/index.ts'
import { SAVE_FIXTURE_SEED, buildSaveFixture, sameShape, shapeOf } from './save-fixture.ts'

const core = createCore(config)
const dir = fileURLToPath(new URL('../../tests/fixtures/saves/', import.meta.url))
const versions = Array.from({ length: SCHEMA_VERSION }, (_, i) => i + 1)
const read = (version: number): string => readFileSync(`${dir}v${version}.json`, 'utf8')
type Envelope = { schemaVersion: number; payload: Record<string, unknown> }

const minute = (state: Parameters<typeof core.step>[0]) => {
  let s = state
  for (let t = 0; t < 60; t++) s = core.step(s, 1, restoreRng(s.rng))
  return s
}

describe('every released schema version keeps a fixture (AC 3)', () => {
  it('has v1.json to v<current>.json committed, and no file for a version that does not exist', () => {
    const files = readdirSync(dir).filter((f) => /^v\d+\.json$/.test(f))
    expect(files.sort()).toEqual(versions.map((n) => `v${n}.json`).sort())
  })

  it.each(versions)('v%i.json is a save of that version', (version) => {
    expect((JSON.parse(read(version)) as Envelope).schemaVersion).toBe(version)
  })

  // Each fixture goes through the whole load: envelope, checksum, chain, current reader, load rules, then play.
  it.each(versions)('v%i.json migrates, validates, loads and plays a minute without throwing', (version) => {
    const loaded = core.save.decode(read(version))
    expect(loaded.meta.schemaVersion).toBe(version)
    const after = minute(loaded.state)
    expect(after.time).toBeGreaterThan(loaded.state.time)
    expect(() =>
      core.save.decode(core.save.encode(after, { gameVersion: '0.0.0', savedAt: 1, highWater: 1 })),
    ).not.toThrow()
  })
})

describe('the current fixture is a real run, not a stub (AC 3)', () => {
  const state = core.save.decode(read(SCHEMA_VERSION)).state

  it('holds play: items bought, clicks, time passed and drawn random numbers', () => {
    expect(Object.keys(state.owned).length).toBeGreaterThan(0)
    expect(state.clicks).toBeGreaterThan(0)
    expect(state.time).toBeGreaterThan(60)
    expect(state.rng).not.toEqual(core.initialState(state.seed).rng)
  })

  it('is what the recipe in sim/save-fixture.ts makes, up to the values play can change', () => {
    const made = JSON.parse(buildSaveFixture(core)) as Envelope
    expect(core.save.decode(JSON.stringify(made)).meta.schemaVersion).toBe(SCHEMA_VERSION)
    expect(sameShape(shapeOf(made.payload), shapeOf((JSON.parse(read(SCHEMA_VERSION)) as Envelope).payload))).toBe(true)
    expect(buildSaveFixture(core)).toBe(buildSaveFixture(core))
  })
})

describe('a payload shape change needs a migration and a new fixture (AC 4)', () => {
  const fresh = () => {
    let s = core.initialState(SAVE_FIXTURE_SEED)
    s = core.step(s, 1, restoreRng(s.rng))
    return serializeState(s) as unknown as Record<string, unknown>
  }
  const committed = () => (JSON.parse(read(SCHEMA_VERSION)) as Envelope).payload

  it('matches the shape of initialState plus a second of play', () => {
    expect(sameShape(shapeOf(committed()), shapeOf(fresh()))).toBe(true)
  })

  it('fails for a field the code has gained, lost or retyped since the fixture was made', () => {
    const base = fresh()
    const lost = Object.fromEntries(Object.entries(base).filter(([key]) => key !== 'clicks'))
    for (const changed of [{ ...base, extra: 0 }, lost, { ...base, clicks: 'many' }, { ...base, dimensionScope: {} }]) {
      expect(sameShape(shapeOf(committed()), shapeOf(changed))).toBe(false)
    }
  })

  it('does not mind the values play changes: item counts, the places a run has been, null against set', () => {
    const base = fresh()
    const played = {
      ...base,
      owned: { 'bun-tray': 3, grill: 1 },
      win: { heldSince: 3, peakShare: 0.5 },
      conquered: [],
      clicks: 99,
    }
    expect(sameShape(shapeOf(base), shapeOf(played))).toBe(true)
  })
})
