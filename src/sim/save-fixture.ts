import { createCore } from '../core/index.ts'
import type { Core } from '../core/index.ts'
import { config } from '../data/index.ts'
import { PROFILES } from './profiles.ts'
import type { Profile } from './profiles.ts'
import { runOne } from './run.ts'

// The recipe for `tests/fixtures/saves/v<N>.json` (architecture 9.3, Story 7.3): a real run of the harness's `active`
// bot over the shipped config, then `core.save.encode`. Regenerate the fixture of a new schema version with
// `npm run fixture:save` (the script refuses to overwrite a fixture: those of released versions are frozen).
// The run is long enough to hold a conquered location, a win, a pending before-you-go boost, a boundary and Dividend and
// Franchise levels, because a field that is null or empty in the fixture is a field whose shape nothing checks. 7000 and
// not a target figure: `targets.test.ts` bans the harness's own target values as literals in `src/sim`.
export const SAVE_FIXTURE_SEED = 20_261_222
const META = { gameVersion: '0.0.0', savedAt: 1_765_470_000_000, highWater: 1_765_470_000_000 }
const RUN_SECONDS = 7000

// `seconds` exists so a test can rebuild the recipe cheaply, to check it is deterministic.
// The recipe's bot takes only the free customer rewards: a bigger reward (Story 9.5) starts the cooldown, and whether the
// end-of-run boost claim then finds it free depends on timing, so the fixture would only sometimes hold a pending boost.
const RECIPE_PROFILE: Profile = Object.fromEntries(
  Object.entries(PROFILES.active!).filter(([key]) => key !== 'miniGameBand'),
) as unknown as Profile

export const buildSaveFixture = (core: Core = createCore(config), seconds: number = RUN_SECONDS): string =>
  core.save.encode(runOne(core, RECIPE_PROFILE, SAVE_FIXTURE_SEED, { endTime: seconds }).finalState, META)

// The shape of a payload: its keys and the kinds of its values, not the values. A map from an id to a value (what is
// owned, the levels) is one shape whatever ids it holds. `initialState` has `win`, `conquered` and the like unset, so
// `covers` lets an unset field of the fresh state stand for the populated one of the fixture, and never the other way:
// a fixture field that is null or empty checks nothing, and a test requires every such field to be populated.
const MAP_FIELDS = ['owned', 'dividendLevels', 'franchiseLevels', 'familyCounts']

export type Shape =
  | { readonly kind: 'null' }
  | { readonly kind: 'leaf'; readonly type: string }
  | { readonly kind: 'object'; readonly fields: Readonly<Record<string, Shape>> }
  | { readonly kind: 'map'; readonly of: readonly Shape[] }
  // A list of records (`conquered`, `boundaries`).
  | { readonly kind: 'list'; readonly of: readonly Shape[] }
  // A fixed-length list of plain values (an RNG stream's four words): the length is part of the shape.
  | { readonly kind: 'tuple'; readonly of: readonly string[] }

const shapeOfValue = (value: unknown, isMap: boolean): Shape => {
  if (value === null) return { kind: 'null' }
  if (Array.isArray(value)) {
    if (value.length > 0 && value.every((x) => x === null || typeof x !== 'object'))
      return { kind: 'tuple', of: value.map((x) => typeof x) }
    return { kind: 'list', of: value.map((x) => shapeOfValue(x, false)) }
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value)
    if (isMap) return { kind: 'map', of: entries.map(([, x]) => shapeOfValue(x, false)) }
    return {
      kind: 'object',
      fields: Object.fromEntries(entries.map(([k, x]) => [k, shapeOfValue(x, false)])),
    }
  }
  return { kind: 'leaf', type: typeof value }
}

// A list of ids that varies in length (a tuple's length is part of its shape, so it would not do): one shape of its members.
const ID_LIST_FIELDS = ['achievements']

export const shapeOf = (payload: Record<string, unknown>): Shape => ({
  kind: 'object',
  fields: Object.fromEntries(
    Object.entries(payload).map(([k, x]) => [
      k,
      ID_LIST_FIELDS.includes(k) && Array.isArray(x)
        ? ({
            kind: 'list',
            of: [...new Set(x.map((id) => typeof id))].map((type) => ({ kind: 'leaf', type })),
          } as const)
        : shapeOfValue(x, MAP_FIELDS.includes(k)),
    ]),
  ),
})

const members = (a: Shape & { kind: 'map' | 'list' }, b: Shape & { kind: 'map' | 'list' }) =>
  a.of.every((x) => b.of.every((y) => covers(x, y)))

// Whether `fresh` has the shape `fixture` has. An unset `fresh` (null where the fixture holds a record, an empty list
// or map where it holds members) is accepted; nothing else is loose: a null fixture field matches only null, tuples
// match by length, and record members are compared with every member of the other side.
export const covers = (fixture: Shape, fresh: Shape): boolean => {
  if (fresh.kind === 'null') return fixture.kind === 'null' || fixture.kind === 'object'
  if (fixture.kind === 'null') return false
  if (fixture.kind === 'leaf') return fresh.kind === 'leaf' && fixture.type === fresh.type
  if (fixture.kind === 'tuple')
    return (
      fresh.kind === 'tuple' && fixture.of.length === fresh.of.length && fixture.of.every((t, i) => t === fresh.of[i])
    )
  if (fixture.kind === 'map') return fresh.kind === 'map' && members(fixture, fresh)
  if (fixture.kind === 'list') return fresh.kind === 'list' && members(fixture, fresh)
  if (fresh.kind !== 'object') return false
  const keys = Object.keys(fixture.fields)
  if (keys.length !== Object.keys(fresh.fields).length) return false
  return keys.every((k) => fresh.fields[k] !== undefined && covers(fixture.fields[k]!, fresh.fields[k]!))
}

// Both ways: the two shapes are the same, with nothing unset on either side.
export const sameShape = (a: Shape, b: Shape): boolean => covers(a, b) && covers(b, a)

// The fields of a payload that hold nothing: null, or an empty list or map.
export const unsetFields = (payload: Record<string, unknown>): string[] =>
  Object.entries(payload)
    .filter(([, x]) => x === null || (typeof x === 'object' && Object.keys(x).length === 0))
    .map(([key]) => key)
