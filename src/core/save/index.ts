import * as v from 'valibot'
import { canonical } from '../config/index.ts'
import type { GameConfig } from '../config/index.ts'
import { deepFreeze } from '../state/freeze.ts'
import { serializeState } from '../state/state.ts'
import type { GameState } from '../state/types.ts'
import { crc32Hex } from './crc32.ts'
import { SaveError } from './error.ts'
import { SCHEMA_VERSION, migratePayload, migrations } from './migrations/index.ts'
import type { MigrationChain } from './migrations/index.ts'
import { createPayloadReader } from './payload.ts'
import { EXPORT_PREFIX, toBase64Url, unwrapTransfer } from './transfer.ts'

export { SaveError } from './error.ts'
export type { SaveErrorCode } from './error.ts'

export { SCHEMA_VERSION } from './migrations/index.ts'
export { EXPORT_PREFIX } from './transfer.ts'

export const SAVE_FORMAT = 'sausage-clicker-save'
// Characters (UTF-16 units, `text.length`), not bytes. Text over this is refused before it is parsed (architecture 9.4:
// a save is a few kilobytes).
export const MAX_SAVE_CHARS = 1024 * 1024

export type SaveMeta = {
  readonly gameVersion: string
  // Epoch milliseconds, from the wall clock; core has none, so the caller passes it.
  readonly savedAt: number
  // The clock guard's high-water mark (architecture 8.3).
  readonly highWater: number
}

export type LoadedSave = {
  readonly state: GameState
  readonly meta: SaveMeta & { readonly schemaVersion: number; readonly configHash: string }
}

const time = v.pipe(v.number(), v.finite(), v.minValue(0))
// Both strings come back in `meta` and reach a screen, so they are restricted to what this game writes (a version such as
// `0.1.0` or `1.2.3-rc.1+build5`, a hex hash) and never carry markup, spaces or control characters (ASVS 1.5.2). The
// message says what is allowed and does not echo the value.
const metaSchema = {
  gameVersion: v.pipe(
    v.string(),
    v.regex(/^[0-9A-Za-z][0-9A-Za-z._+-]{0,63}$/, 'must be 1 to 64 letters, digits or . _ + -'),
  ),
  configHash: v.pipe(v.string(), v.regex(/^[0-9a-f]{1,64}$/, 'must be 1 to 64 lower-case hex digits')),
  savedAt: time,
  highWater: time,
}
const envelopeSchema = v.strictObject({
  format: v.literal(SAVE_FORMAT),
  schemaVersion: v.pipe(v.number(), v.integer(), v.minValue(1)),
  ...metaSchema,
  checksum: v.pipe(v.string(), v.regex(/^crc32:[0-9a-f]{8}$/)),
  payload: v.custom<Record<string, unknown>>(
    (x) => typeof x === 'object' && x !== null && !Array.isArray(x),
    'must be an object',
  ),
})

// Keys that only an attack or a damaged file would carry; no field of the payload is named so (ASVS 2.2.1).
const FORBIDDEN_KEYS = ['__proto__', 'constructor', 'prototype']

const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max)}...` : text)

const describe = (issue: v.BaseIssue<unknown>): string => {
  const path = (issue.path ?? []).map((p) => String(p.key)).join('.')
  return clip(`${path === '' ? 'the envelope' : path}: ${issue.message}`, 160)
}

// The checksum is over the parsed payload in canonical form, not the raw text: it catches truncation and damaged values,
// but spelling changes that parse to the same values (key order, `1.0` for `1`, duplicate keys keeping the last) verify.
const checksumOf = (payload: unknown): string => `crc32:${crc32Hex(canonical(payload))}`

// The save envelope and its reader (architecture 9.1). Pure: no storage, no clock. Storage, backups and autosave are
// Story 7.2; export and import text is Story 7.4 (`exportText`, `importText`). `finish` is the core's load-time normalizer and win check,
// run last; `boundaryKinds` are the non-event boundary kinds the core has handlers for. `chain` is the migration chain
// (Story 7.3): the game's own unless a test needs a version the game does not have yet.
export const createSave = (
  config: GameConfig,
  deps: {
    readonly configHash: string
    readonly boundaryKinds: readonly string[]
    readonly finish: (state: GameState) => GameState
    readonly chain?: MigrationChain
  },
) => {
  const chain: MigrationChain = deps.chain ?? { current: SCHEMA_VERSION, steps: migrations }
  const readPayload = createPayloadReader(config, deps.boundaryKinds)

  const encode = (state: GameState, meta: SaveMeta): string => {
    const head = v.safeParse(v.object(metaSchema), { ...meta, configHash: deps.configHash })
    if (!head.success) throw new SaveError('invalid', `This save cannot be written: ${describe(head.issues[0]!)}.`)
    const payload = serializeState(state)
    return JSON.stringify({
      format: SAVE_FORMAT,
      schemaVersion: chain.current,
      gameVersion: meta.gameVersion,
      configHash: deps.configHash,
      savedAt: meta.savedAt,
      highWater: meta.highWater,
      checksum: checksumOf(payload),
      payload,
    })
  }

  const decode = (text: string): LoadedSave => {
    if (typeof text !== 'string') throw new SaveError('unreadable', 'This save is not text.')
    if (text.length > MAX_SAVE_CHARS)
      throw new SaveError('too-large', 'This save is longer than the limit of 1,048,576 characters.')
    let raw: unknown
    try {
      raw = JSON.parse(text, (key, value: unknown) => {
        if (FORBIDDEN_KEYS.includes(key))
          throw new SaveError('invalid', 'This save contains a key that is not allowed.')
        return value
      })
    } catch (error) {
      if (error instanceof SaveError) throw error
      throw new SaveError('unreadable', 'This save is not valid JSON; it is truncated or damaged.')
    }
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new SaveError('format', 'This is not a Sausage Clicker save.')
    }
    const head = raw as Record<string, unknown>
    if (head.format !== SAVE_FORMAT) throw new SaveError('format', 'This is not a Sausage Clicker save.')
    const version = head.schemaVersion
    if (typeof version === 'number' && Number.isInteger(version) && version > chain.current) {
      throw new SaveError(
        'newer-version',
        `This save was made by a newer version of the game (save format ${version}; this build reads up to ${chain.current}).`,
      )
    }
    const envelope = v.safeParse(envelopeSchema, raw, { abortEarly: true })
    if (!envelope.success) {
      throw new SaveError('format', `This save's envelope is not valid (${describe(envelope.issues[0]!)}).`)
    }
    const e = envelope.output
    // `canonical` recurses. On V8 `JSON.parse` overflows first, so this catch is unreachable there; stack limits differ
    // by engine (Safari), and an overflow here must be a damaged save, not a bug shown to the player.
    let sum: string
    try {
      sum = checksumOf(e.payload)
    } catch (error) {
      if (error instanceof RangeError) throw new SaveError('invalid', 'This save is nested too deeply to be real.')
      throw error
    }
    if (e.checksum !== sum) {
      throw new SaveError('checksum', 'This save failed its checksum; it is truncated or damaged.')
    }
    // The checksum is on the payload as saved, before migration.
    let migrated: unknown
    try {
      migrated = migratePayload(chain, e.schemaVersion, e.payload)
    } catch (error) {
      // A step's input schema can throw too (a custom check); the player sees a typed refusal, never the raw error.
      if (error instanceof SaveError) throw error
      throw new SaveError('migration', 'This save could not be upgraded to this version of the game.')
    }
    const saved = readPayload(migrated)
    let state: GameState
    try {
      state = deps.finish(
        deepFreeze({
          ...saved,
          revision: 0,
          // The bucket is not saved: a load starts full, as of the loaded time (architecture 6.4).
          clickTokens: config.balance.CLICK_BURST,
          clickTokenAt: saved.time,
          welcomeBack: null,
          activeEvent: null,
          attention: false,
          outbox: [],
        }),
      )
    } catch {
      // The schema keeps `finish` from throwing today; if a rule it relies on ever slips, the player sees a typed refusal.
      throw new SaveError('invalid', 'This save could not be loaded.')
    }
    return {
      state,
      meta: {
        schemaVersion: e.schemaVersion,
        gameVersion: e.gameVersion,
        configHash: e.configHash,
        savedAt: e.savedAt,
        highWater: e.highWater,
      },
    }
  }

  // The text a player copies: the same envelope as the file, wrapped.
  const exportText = (state: GameState, meta: SaveMeta): string =>
    EXPORT_PREFIX + toBase64Url(new TextEncoder().encode(encode(state, meta)))

  // Everything between pasted text or a file's text and a loaded state: size, unwrap, `decode`'s parse, key, envelope,
  // migration, payload and semantic checks. It writes nothing; the preview and the commit are the caller's.
  const importText = (input: string): LoadedSave => decode(unwrapTransfer(input, MAX_SAVE_CHARS))

  return Object.freeze({ encode, decode, exportText, importText, schemaVersion: chain.current })
}
