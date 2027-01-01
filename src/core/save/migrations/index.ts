import * as v from 'valibot'
import { deepFreeze } from '../../state/freeze.ts'
import { ZERO, encodeBig } from '../../big/index.ts'
import { SaveError } from '../error.ts'
import { v1PayloadSchema } from './v1.schema.ts'
import { v2PayloadSchema } from './v2.schema.ts'
import { v3PayloadSchema } from './v3.schema.ts'
import { v4PayloadSchema } from './v4.schema.ts'

// The payload version this build writes and reads (architecture 9.1). It bumps with every payload change, and a change to
// what a saved value may be (a retune that a saved value could break) counts: the step is in `migrations` below, and the
// bump commits the fixture of the new version beside the one it leaves (architecture 9.3).
export const SCHEMA_VERSION = 5

// `input` is the schema of version N, frozen with it: a later change to the current schema must not loosen what an old
// save has to look like.
export type Migration = {
  readonly input: v.GenericSchema
  readonly up: (old: unknown) => unknown
}
export type MigrationChain = {
  readonly current: number
  readonly steps: Readonly<Record<number, Migration>>
}

// Trap: `input` must be a strict schema (`v.strictObject`). A loose `v.object` strips the keys it does not list before
// `up` runs, which silently loses those fields, and `v.optional(..., default)` would put a default at the wrong layer:
// a new field's default is set in `up`.
export const migration = <S extends v.GenericSchema>(input: S, up: (old: v.InferOutput<S>) => unknown): Migration => ({
  input,
  up: up as (old: unknown) => unknown,
})

// The steps of the game's own chain. A new field gets its default here, in the step that adds it, never as a `?? default`
// where the field is read; a stream added to the RNG gets its words derived from the saved seed here (owner decision OD5).
// 1 -> 2 (Story 8.1) adds the achievements and their counters. A version 1 save holds no history of them: no achievement is
// unlocked, Cash earned starts at 0 (what was earned before is unknown, so it counts from here), the highest income starts
// at 0 and the load's first evaluation raises it to what the saved state earns, and no customer has been served (customers
// arrive in Epic 9). Zero is the starting value of each counter in a new game too.
// 2 -> 3 (Story 8.3) adds `locationClicks`, the counted clicks in the location being played, which Cod Almighty reads. A
// version 2 save does not say how many of its clicks fell in this location, so the step takes all of them: a count too high
// can only withhold Cod Almighty from the location the save was made in, while a count too low (0) would let a location
// that was clicked unlock it. A save with no click yet holds 0, which is exact. Move on resets it from there.
// 3 -> 4 (Story 8.4) adds `familyCounts`, the unlocked thresholds of each generated family. Every count starts at 0 (an
// empty record): the step has no config, so it cannot know the thresholds, and a copy of them here would drift from the
// config. The load's first evaluation raises each count to what the saved counters have reached, and each threshold is
// paid once, because the bonus is read from the stored count and not added per unlock.
// 4 -> 5 (Story 11.1) reopens Move on after the Village Fête. The old flag meant the Fête was won; the win and its
// conquered record already hold that history. The new flag is set when the player wins the unlock region's final location.
export const migrations: Readonly<Record<number, Migration>> = {
  1: migration(v1PayloadSchema, (old) => ({
    ...old,
    achievements: [],
    cashEarned: encodeBig(ZERO),
    highestIncome: encodeBig(ZERO),
    customersServed: 0,
  })),
  2: migration(v2PayloadSchema, (old) => ({ ...old, locationClicks: old.clicks })),
  3: migration(v3PayloadSchema, (old) => ({ ...old, familyCounts: {} })),
  4: migration(v4PayloadSchema, (old) => ({ ...old, endOfSlice: false })),
}

const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max)}...` : text)

// Carries a payload saved at version `from` to the chain's current version, one step at a time. Pure: nothing is
// changed in `payload`, and a step is handed a frozen copy, so one that writes to its input fails instead of changing
// what the caller still holds. Every failure is a `SaveError('migration')` whose message names the step and carries no
// stack and nothing the step threw; a failed input check adds valibot's own short message and the key path, clipped.
export const migratePayload = (chain: MigrationChain, from: number, payload: unknown): unknown => {
  if (!Number.isInteger(from)) throw new SaveError('migration', 'This save has no usable format number.')
  if (from > chain.current) {
    throw new SaveError(
      'newer-version',
      `This save was made by a newer version of the game (save format ${from}; this build reads up to ${chain.current}).`,
    )
  }
  let value = payload
  for (let n = from; n < chain.current; n++) {
    const step = chain.steps[n] as Migration | undefined
    if (step === undefined) {
      throw new SaveError('migration', `This save is in save format ${n}, and this build has no step to upgrade it.`)
    }
    try {
      const parsed = v.safeParse(step.input, value, { abortEarly: true })
      if (!parsed.success) {
        const first = parsed.issues[0]!
        const path = (first.path ?? []).map((p) => String(p.key)).join('.')
        const where = path === '' ? '' : ` at ${clip(path, 60)}`
        throw new SaveError(
          'migration',
          `This save does not match save format ${n}${where}: ${clip(first.message, 100)}.`,
        )
      }
      // A copy: a loose input schema (`v.unknown()`) returns the caller's own object, which freezing would change.
      value = step.up(deepFreeze(structuredClone(parsed.output)))
    } catch (error) {
      if (error instanceof SaveError) throw error
      throw new SaveError('migration', `This save could not be upgraded from save format ${n} to ${n + 1}.`)
    }
  }
  return value
}
