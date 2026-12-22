import { createCore } from '../core/index.ts'
import type { Core, GameState } from '../core/index.ts'
import { restoreRng } from '../core/rng/index.ts'
import { config } from '../data/index.ts'

// The recipe for `tests/fixtures/saves/v<N>.json` (architecture 9.3, Story 7.3): a real run of the real core over the
// shipped config, then `core.save.encode`. Regenerate the fixture of a new schema version with `npm run fixture:save`
// (the script refuses to overwrite a fixture: those of released versions are frozen). Everything is fixed (seed, play
// pattern, metadata), so the same code writes the same text.
export const SAVE_FIXTURE_SEED = 20_261_222
const META = { gameVersion: '0.0.0', savedAt: 1_765_470_000_000, highWater: 1_765_470_000_000 }
// Four minutes at one step a second: long enough to buy, click and have drawn random numbers, short enough to read.
const RUN_SECONDS = 250

const advance = (core: Core, from: GameState, seconds: number): GameState => {
  let s = core.step(from, seconds, restoreRng(from.rng))
  for (let i = 0; s.pending > 0 && i < 1000; i++) s = core.step(s, 0, restoreRng(s.rng))
  return s
}

// Buys what it can afford, the last item in the config first (the items run from cheap to dear). A refused buy returns the
// state it was given.
const spend = (core: Core, from: GameState): GameState => {
  let s = from
  for (const item of [...core.config.items].reverse()) {
    for (let i = 0; i < 25; i++) {
      const next = core.apply(s, { type: 'buy', item: item.id })
      if (next === s) break
      s = next
    }
  }
  return s
}

export const buildSaveFixture = (core: Core = createCore(config)): string => {
  let state = core.apply(core.initialState(SAVE_FIXTURE_SEED), { type: 'setAttention', on: true })
  for (let t = 0; t < RUN_SECONDS; t++) {
    state = advance(core, state, 1)
    if (t % 10 === 0) state = core.apply(state, { type: 'clickBatch', count: 5, window: 1 })
    state = spend(core, state)
  }
  return core.save.encode(state, META)
}

// The shape of a payload: its keys and the kinds of its values, not the values. Fields that are maps from an id to a
// value (what is owned, the levels) are one shape whatever ids they hold; a null stands for any shape, because a field
// that is null early in a run is an object later. A test compares the shape of the fixture with that of
// `initialState` plus a second of play, so a payload that gains, loses or retypes a field without a migration and a new
// fixture is caught (architecture 9.3).
const MAP_FIELDS = ['owned', 'dividendLevels', 'franchiseLevels']

export type Shape =
  | { readonly kind: 'null' }
  | { readonly kind: 'leaf'; readonly type: string }
  | { readonly kind: 'object'; readonly fields: Readonly<Record<string, Shape>> }
  | { readonly kind: 'many'; readonly of: readonly Shape[] }

const shapeOfValue = (value: unknown, isMap: boolean): Shape => {
  if (value === null) return { kind: 'null' }
  if (Array.isArray(value)) return { kind: 'many', of: value.map((x) => shapeOfValue(x, false)) }
  if (typeof value === 'object') {
    const entries = Object.entries(value)
    if (isMap) return { kind: 'many', of: entries.map(([, x]) => shapeOfValue(x, false)) }
    return {
      kind: 'object',
      fields: Object.fromEntries(entries.map(([k, x]) => [k, shapeOfValue(x, false)])),
    }
  }
  return { kind: 'leaf', type: typeof value }
}

export const shapeOf = (payload: Record<string, unknown>): Shape => ({
  kind: 'object',
  fields: Object.fromEntries(Object.entries(payload).map(([k, x]) => [k, shapeOfValue(x, MAP_FIELDS.includes(k))])),
})

export const sameShape = (a: Shape, b: Shape): boolean => {
  if (a.kind === 'null' || b.kind === 'null') return true
  if (a.kind === 'leaf') return b.kind === 'leaf' && a.type === b.type
  if (a.kind === 'many') {
    if (b.kind !== 'many') return false
    // Every member against every member; an empty list or map has none, so it matches anything.
    return a.of.every((x) => b.of.every((y) => sameShape(x, y)))
  }
  if (b.kind !== 'object') return false
  const keys = Object.keys(a.fields)
  if (keys.length !== Object.keys(b.fields).length) return false
  return keys.every((k) => b.fields[k] !== undefined && sameShape(a.fields[k]!, b.fields[k]!))
}
