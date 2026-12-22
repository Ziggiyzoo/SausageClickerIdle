import * as v from 'valibot'
import { deepFreeze } from '../../state/freeze.ts'
import { SaveError } from '../error.ts'

// The payload version this build writes and reads (architecture 9.1). It bumps with every payload change, and a change to
// what a saved value may be (a retune that a saved value could break) counts: the step is in `migrations` below, and the
// bump commits the fixture of the new version beside the one it leaves (architecture 9.3).
export const SCHEMA_VERSION = 1

// One step, from the payload of version N to that of N+1. `input` describes version N only (it is the schema of that
// version, frozen with it), so a later change to the current schema cannot loosen what an old save must look like.
export type Migration = {
  readonly input: v.GenericSchema
  readonly up: (old: unknown) => unknown
}
export type MigrationChain = {
  // The version the chain ends at; the current reader validates what it returns.
  readonly current: number
  // `steps[N]` carries version N to N + 1.
  readonly steps: Readonly<Record<number, Migration>>
}

// Typed `old`, so a step reads the version it was written for with the types its own schema gives.
export const migration = <S extends v.GenericSchema>(input: S, up: (old: v.InferOutput<S>) => unknown): Migration => ({
  input,
  up: up as (old: unknown) => unknown,
})

// The steps of the game's own chain. None yet: version 1 is the first schema, and no save from before it exists.
// A new field gets its default here, in the step that adds it, never as a `?? default` where the field is read; a
// stream added to the RNG gets its words derived from the saved seed here (owner decision OD5).
export const migrations: Readonly<Record<number, Migration>> = {}

const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max)}...` : text)

// Carries a payload saved at version `from` to the chain's current version, one step at a time. Pure: nothing is
// changed in `payload`, and a step is handed a frozen copy, so one that writes to its input fails instead of changing
// what the caller still holds. Every failure is a `SaveError('migration')` whose message names the step and carries no
// stack and nothing the step threw; a failed input check adds valibot's own short message and the key path, clipped.
export const migratePayload = (chain: MigrationChain, from: number, payload: unknown): unknown => {
  if (from > chain.current) {
    throw new SaveError(
      'newer-version',
      `This save was made by a newer version of the game (save format ${from}; this build reads up to ${chain.current}).`,
    )
  }
  if (!Number.isInteger(from)) throw new SaveError('migration', 'This save has no usable format number.')
  let value = payload
  for (let n = from; n < chain.current; n++) {
    const step = chain.steps[n] as Migration | undefined
    if (step === undefined) {
      throw new SaveError('migration', `This save is in save format ${n}, and this build has no step to upgrade it.`)
    }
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
    try {
      // A copy: a loose input schema (`v.unknown()`) returns the caller's own object, which freezing would change.
      value = step.up(deepFreeze(structuredClone(parsed.output)))
    } catch {
      throw new SaveError('migration', `This save could not be upgraded from save format ${n} to ${n + 1}.`)
    }
  }
  return value
}
