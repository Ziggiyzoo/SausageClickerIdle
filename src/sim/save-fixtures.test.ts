// Story 7.3, AC 3 and 4: the committed save fixtures under the shipped config. Core tests may not import src/data, so
// these live in sim/. A fixture is frozen once a version is released; the recipe in `save-fixture.ts` regenerates the
// current one (`npm run fixture:save`).
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { ZERO, encodeBig, gt, gte } from '../core/big/index.ts'
import { SCHEMA_VERSION, createCore, serializeState } from '../core/index.ts'
import { restoreRng } from '../core/rng/index.ts'
import { config } from '../data/index.ts'
import { SAVE_FIXTURE_SEED, buildSaveFixture, covers, sameShape, shapeOf, unsetFields } from './save-fixture.ts'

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
    expect(files).toContain('v5.json')
    expect(files.sort()).toEqual(versions.map((n) => `v${n}.json`).sort())
  })

  it.each(versions)('v%i.json is a save of that version', (version) => {
    expect((JSON.parse(read(version)) as Envelope).schemaVersion).toBe(version)
  })

  // Each fixture goes through the whole load. The chain is empty at version 1, so no step runs yet: this proves the
  // fixture loads and plays, and starts proving a migration when a second version adds one.
  it.each(versions)('v%i.json loads and plays a minute without throwing, through the chain', (version) => {
    const loaded = core.save.decode(read(version))
    expect(loaded.meta.schemaVersion).toBe(version)
    const after = minute(loaded.state)
    expect(after.time).toBeGreaterThan(loaded.state.time)
    expect(() =>
      core.save.decode(core.save.encode(after, { gameVersion: '0.0.0', savedAt: 1, highWater: 1 })),
    ).not.toThrow()
  })
})

describe('v1.json under the current reader (Stories 8.1 and 8.3)', () => {
  it('migrates, takes the defaults for the fields it lacks, and plays a minute', () => {
    expect(Object.keys((JSON.parse(read(1)) as Envelope).payload)).not.toContain('achievements')
    const loaded = core.save.decode(read(1))
    expect(loaded.meta.schemaVersion).toBe(1)
    expect(core.save.schemaVersion).toBe(5)
    // The v1 save has no unlock list, but the load evaluates the state it holds, so what its play had earned unlocks.
    expect(loaded.state.achievements).toEqual([
      'hot-off-the-grill',
      'mustard-keen',
      'fete-worse-than-death',
      'dividend-day',
    ])
    expect(loaded.state.customersServed).toBe(0)
    expect(encodeBig(loaded.state.cashEarned)).toBe(encodeBig(ZERO))
    const after = minute(loaded.state)
    expect(after.time).toBe(loaded.state.time + 60)
    // The load's evaluation lifts the highest income to what the saved state earns, and play only raises it.
    expect(gt(loaded.state.highestIncome, ZERO)).toBe(true)
    expect(gte(after.highestIncome, loaded.state.highestIncome)).toBe(true)
    expect(gt(after.cashEarned, ZERO)).toBe(true)
  })
})

describe('v2.json under the v3 reader (Story 8.3)', () => {
  const payload = (JSON.parse(read(2)) as Envelope).payload

  it('migrates, sets the per-location click count to the total clicks, and keeps what it held', () => {
    expect(Object.keys(payload)).not.toContain('locationClicks')
    const loaded = core.save.decode(read(2))
    expect(loaded.meta.schemaVersion).toBe(2)
    expect(loaded.state.clicks).toBeGreaterThan(0)
    expect(loaded.state.locationClicks).toBe(loaded.state.clicks)
    expect(loaded.state.achievements).toEqual(expect.arrayContaining(payload.achievements as string[]))
  })

  it('cannot earn Cod Almighty for the location it was saved in, a won one included', () => {
    const loaded = core.save.decode(read(2)).state
    expect(loaded.win).not.toBeNull()
    expect(loaded.achievements).not.toContain('cod-almighty')
    expect(minute(loaded).achievements).not.toContain('cod-almighty')
  })
})

describe('Phase 1 fixtures resume at the Village Fête (Story 11.1, AC7)', () => {
  it.each([1, 2, 3, 4])('preserves the v%i win and re-scores its record on tier-up', (version) => {
    const text = read(version)
    const { payload } = JSON.parse(text) as Envelope
    expect(payload).toMatchObject({ region: 0, location: 3, endOfSlice: true })
    const { state } = core.save.decode(text)
    expect(state).toMatchObject({ region: 0, location: 3, win: payload.win, endOfSlice: false })
    expect(state.conquered).toEqual(payload.conquered)
    if (Array.isArray(payload.achievements)) {
      expect(state.achievements).toEqual(expect.arrayContaining(payload.achievements))
    }

    const atFete = ({ region, location }: { region: number; location: number }) => region === 0 && location === 3
    const departure = core.dominance.conquer(state)
    expect(departure).toMatchObject({
      peakShare: state.win!.peakShare,
      secondsHeld: state.time - state.win!.heldSince,
    })
    expect(departure).not.toEqual(state.conquered.find(atFete))

    const moved = core.applyResult(state, { type: 'moveOn' })
    expect(moved.result).toBe('ok')
    expect(moved.state).toMatchObject({ region: 1, location: 0, win: null, endOfSlice: false })
    expect(moved.state.conquered).toEqual(state.conquered.map((record) => (atFete(record) ? departure : record)))
    expect(moved.state.conquered.filter(atFete)).toEqual([departure])
  })
})

describe('the current fixture is a real run, not a stub (AC 3)', () => {
  const state = core.save.decode(read(SCHEMA_VERSION)).state
  const payload = (JSON.parse(read(SCHEMA_VERSION)) as Envelope).payload

  it('holds play: items bought, clicks, time passed and drawn random numbers', () => {
    expect(Object.keys(state.owned).length).toBeGreaterThan(0)
    expect(state.clicks).toBeGreaterThan(0)
    expect(state.time).toBeGreaterThan(60)
    expect(state.rng).not.toEqual(core.initialState(state.seed).rng)
  })

  // A field that is null or empty is a field whose shape nothing compares, so none may be, bar the one a real run cannot
  // fill: no handler owns a saved boundary kind yet (the reader refuses one), so a boundary has its own test below.
  it('has no field that is null or empty, so every nested shape is in it, bar boundaries', () => {
    expect([...unsetFields(payload)].sort()).toEqual(['boundaries'])
  })

  // The full 7,000 s recipe is built once, with room for a slower hosted runner. A second full build is not worth its
  // time: the determinism test below rebuilds the same recipe, seed and encode over a short run instead.
  let text = ''
  beforeAll(() => {
    text = buildSaveFixture(core)
  }, 10_000)

  // `npm run fixture:save` is only reproducible if the recipe is. `run.test.ts` covers seed 3, not this seed or `encode`.
  it('rebuilds the same text from the recipe at its own seed (short run)', () => {
    expect(buildSaveFixture(core, 600)).toBe(buildSaveFixture(core, 600))
  })

  it('is what the recipe in sim/save-fixture.ts makes, up to the values play can change', () => {
    const made = JSON.parse(text) as Envelope
    expect(core.save.decode(text).meta.schemaVersion).toBe(SCHEMA_VERSION)
    expect(sameShape(shapeOf(made.payload), shapeOf(payload))).toBe(true)
  })

  // The strict reader refuses a field the payload lost, gained or renamed anywhere inside, and writing what it read gives
  // the fixture back: a change to what is saved, or to how, fails here until a migration and a new fixture answer it.
  it('is what the current reader and writer give back, field for field (any nested change fails)', () => {
    expect(serializeState(state)).toEqual(payload)
  })
})

describe('a payload shape change needs a migration and a new fixture (AC 4)', () => {
  const fresh = () => {
    let s = core.initialState(SAVE_FIXTURE_SEED)
    s = core.step(s, 1, restoreRng(s.rng))
    return serializeState(s) as unknown as Record<string, unknown>
  }
  const committed = () => (JSON.parse(read(SCHEMA_VERSION)) as Envelope).payload
  const fixtureShape = () => shapeOf(committed())
  const clone = <T>(x: T): T => structuredClone(x)
  const nested = (payload: Record<string, unknown>, field: string): Record<string, unknown> => {
    const value = payload[field]
    return (Array.isArray(value) ? value[0] : value) as Record<string, unknown>
  }
  const levelOf = (payload: Record<string, unknown>, field: string): Record<string, unknown> =>
    payload[field] as Record<string, unknown>

  it('matches the shape of initialState plus a second of play', () => {
    expect(covers(fixtureShape(), shapeOf(fresh()))).toBe(true)
  })

  it('fails for a field the code has gained, lost or retyped at the top', () => {
    const base = fresh()
    const lost = Object.fromEntries(Object.entries(base).filter(([key]) => key !== 'clicks'))
    for (const changed of [{ ...base, extra: 0 }, lost, { ...base, clicks: 'many' }, { ...base, dimensionScope: {} }]) {
      expect(covers(fixtureShape(), shapeOf(changed))).toBe(false)
    }
  })

  it.each(['win', 'conquered', 'beforeYouGo'])('fails for a key renamed inside %s', (field) => {
    const changed = clone(committed())
    const record = nested(changed, field)
    const [key] = Object.keys(record)
    record.renamed = record[key!]
    delete record[key!]
    expect(sameShape(fixtureShape(), shapeOf(changed))).toBe(false)
  })

  it.each(['win', 'conquered', 'beforeYouGo'])('fails for a key added inside %s', (field) => {
    const changed = clone(committed())
    nested(changed, field).extra = 0
    expect(sameShape(fixtureShape(), shapeOf(changed))).toBe(false)
  })

  it('saves a boundary as exactly its time and kind (no real run holds one yet)', () => {
    const withHandler = createCore(config, { 'fixture-kind': (state) => state })
    const state = withHandler.initialState(1)
    const saved = serializeState({ ...state, boundaries: [{ at: 5, kind: 'fixture-kind' }] })
    expect(saved.boundaries).toEqual([{ at: 5, kind: 'fixture-kind' }])
    expect(Object.keys(saved.boundaries[0]!).sort()).toEqual(['at', 'kind'])
    const text = withHandler.save.encode(
      { ...state, boundaries: [{ at: 5, kind: 'fixture-kind' }] },
      {
        gameVersion: '0.0.0',
        savedAt: 1,
        highWater: 1,
      },
    )
    expect(withHandler.save.decode(text).state.boundaries).toEqual([{ at: 5, kind: 'fixture-kind' }])
  })

  it('fails for a level retyped inside dividendLevels or franchiseLevels', () => {
    for (const field of ['dividendLevels', 'franchiseLevels']) {
      const changed = clone(committed())
      const levels = levelOf(changed, field)
      levels[Object.keys(levels)[0]!] = 'one'
      expect(sameShape(fixtureShape(), shapeOf(changed))).toBe(false)
    }
  })

  it('fails for an RNG stream of another length', () => {
    const changed = clone(committed())
    ;(levelOf(changed, 'rng').events as number[]).push(0)
    expect(sameShape(fixtureShape(), shapeOf(changed))).toBe(false)
    // A longer list is refused on its own, not only through the reverse comparison that `sameShape` adds.
    expect(covers(fixtureShape(), shapeOf(changed))).toBe(false)
  })

  it('fails for a field that was a record and is null, or was null and is set, or turned into a list', () => {
    for (const field of ['win', 'beforeYouGo']) {
      const changed = { ...clone(committed()), [field]: 'text' }
      expect(sameShape(fixtureShape(), shapeOf(changed))).toBe(false)
      expect(covers(fixtureShape(), shapeOf({ ...clone(committed()), [field]: [] }))).toBe(false)
    }
    expect(covers(fixtureShape(), shapeOf({ ...clone(committed()), owned: [] }))).toBe(false)
    expect(sameShape(fixtureShape(), shapeOf({ ...clone(committed()), conquered: null }))).toBe(false)
  })

  it('does not mind the values play changes: item counts, the places a run has been, null against set', () => {
    const base = clone(committed())
    const played = { ...base, owned: { 'bun-tray': 3, grill: 1 }, clicks: 99 }
    expect(sameShape(shapeOf(base), shapeOf(played))).toBe(true)
    expect(covers(shapeOf(base), shapeOf({ ...base, win: null, conquered: [], boundaries: [] }))).toBe(true)
  })

  it('takes the achievement list as a list of ids of any length, and refuses one that holds another kind of value', () => {
    const base = clone(committed())
    expect(sameShape(shapeOf(base), shapeOf({ ...base, achievements: ['a'] }))).toBe(true)
    expect(covers(shapeOf(base), shapeOf({ ...base, achievements: [] }))).toBe(true)
    expect(covers(shapeOf(base), shapeOf({ ...base, achievements: [1] }))).toBe(false)
    expect(covers(shapeOf(base), shapeOf({ ...base, achievements: null }))).toBe(false)
  })

  it('does not let an unset field of the fixture stand for a populated one', () => {
    expect(covers(shapeOf({ ...fresh() }), shapeOf(committed()))).toBe(false)
  })
})

// Story 8.2 (deferred from the 8.1 review): with the hand-made list shipped, the recipe's run unlocks achievements, so the
// current fixture holds a non-empty `achievements` and the real decode reads it. `v2.json` is on `main` (Story 8.1) but v2 was
// never deployed (the deploy of that merge waits for the owner), so it was regenerated; the owner confirms this on the PR.
describe('the current fixture holds unlocked achievements (Story 8.2)', () => {
  const text = read(SCHEMA_VERSION)
  const payload = (JSON.parse(text) as Envelope).payload

  it('lists shipped achievement ids and the counters that earned them, and decodes to the same list', () => {
    const ids = payload.achievements as string[]
    expect(ids.length).toBeGreaterThan(0)
    expect(ids.every((id) => config.achievements.some((a) => a.id === id))).toBe(true)
    expect(core.save.decode(text).state.achievements).toEqual(ids)
    expect(ids).toEqual(expect.arrayContaining(['hot-off-the-grill', 'dividend-day']))
  })

  it('keeps them across a minute of play and a re-encode', () => {
    const loaded = core.save.decode(text).state
    const after = minute(loaded)
    expect(after.achievements.slice(0, loaded.achievements.length)).toEqual(loaded.achievements)
    const again = core.save.decode(core.save.encode(after, { gameVersion: '0.0.0', savedAt: 1, highWater: 1 }))
    expect(again.state.achievements).toEqual(after.achievements)
  })

  it('refuses a save that lists an id the config does not have, through the real reader', () => {
    const state = core.save.decode(text).state
    const bad = core.save.encode(
      { ...state, achievements: [...state.achievements, 'no-such-achievement'] },
      {
        gameVersion: '0.0.0',
        savedAt: 1,
        highWater: 1,
      },
    )
    expect(() => core.save.decode(bad)).toThrow(/an id is not an achievement of this game/)
  })
})
