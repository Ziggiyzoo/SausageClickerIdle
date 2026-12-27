import * as v from 'valibot'
import type { Big } from '../core/big/index.ts'
import type { Core, GameState } from '../core/index.ts'
import type { StorageAdapter } from '../core/ports/index.ts'
import { NUMBER_FORMATS, format } from '../ui/format/index.ts'
import { BUY_AMOUNTS, TIMING_LEVELS } from '../ui/settings-values.ts'
import type { SettingsValues } from '../ui/settings-values.ts'

export type { BuyAmount } from '../ui/settings-values.ts'
export type Settings = SettingsValues
export { TIMING_LEVELS }

// Device settings, in their own key and with their own small version, never in a save or an export, so importing a
// friend's game changes none of them (architecture 9.1, AR10).
export const SETTINGS_KEY = 'sc:settings'
export const SETTINGS_VERSION = 2
export const DEFAULT_SETTINGS: Settings = {
  numberFormat: 'named',
  buyAmount: 1,
  reducedMotion: false,
  sound: true,
  timing: 'standard',
  keyboardShortcuts: true,
}

// A value this size is not ours. Reading it would only spend time on something another page, build or hand wrote.
const MAX_STORED_CHARS = 4096
const FIELDS = Object.keys(DEFAULT_SETTINGS) as readonly (keyof Settings)[]
const STORED_KEYS: ReadonlySet<string> = new Set(['version', ...FIELDS])

const Stored = v.strictObject({
  version: v.literal(SETTINGS_VERSION),
  numberFormat: v.picklist(NUMBER_FORMATS),
  buyAmount: v.picklist(BUY_AMOUNTS),
  reducedMotion: v.boolean(),
  sound: v.boolean(),
  timing: v.picklist(TIMING_LEVELS),
  keyboardShortcuts: v.boolean(),
})

// Version 1 held a Relaxed timing switch; Story 10.6 (D36) replaced it with the three-level Timing setting.
const StoredV1 = v.strictObject({
  version: v.literal(1),
  numberFormat: v.picklist(NUMBER_FORMATS),
  buyAmount: v.picklist(BUY_AMOUNTS),
  reducedMotion: v.boolean(),
  sound: v.boolean(),
  relaxedTiming: v.boolean(),
  keyboardShortcuts: v.boolean(),
})
const V1_KEYS: ReadonlySet<string> = new Set([
  'version',
  'numberFormat',
  'buyAmount',
  'reducedMotion',
  'sound',
  'relaxedTiming',
  'keyboardShortcuts',
])

// Built field by field, so nothing but the six settings can come out of a value that passed.
const fromStored = (value: v.InferOutput<typeof Stored>): Settings => ({
  numberFormat: value.numberFormat,
  buyAmount: value.buyAmount,
  reducedMotion: value.reducedMotion,
  sound: value.sound,
  timing: value.timing,
  keyboardShortcuts: value.keyboardShortcuts,
})
const fromV1 = (value: v.InferOutput<typeof StoredV1>): Settings => ({
  numberFormat: value.numberFormat,
  buyAmount: value.buyAmount,
  reducedMotion: value.reducedMotion,
  sound: value.sound,
  timing: value.relaxedTiming ? 'relaxed' : 'standard',
  keyboardShortcuts: value.keyboardShortcuts,
})

// Strict on read (ASVS 14.3.3: this text is client-side storage and may be anything). The own property names are checked
// before the schema as defense in depth: the schema's strict object refuses an unknown key too, but this check does not
// depend on how that library walks a prototype chain. A version 1 value is migrated in memory, never rewritten by a read.
export const parseSettings = (text: string | null): Settings => {
  if (text === null || text.length > MAX_STORED_CHARS) return DEFAULT_SETTINGS
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return DEFAULT_SETTINGS
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return DEFAULT_SETTINGS
  const names = Object.getOwnPropertyNames(raw)
  const version = (raw as { version?: unknown }).version
  const keys = version === 1 ? V1_KEYS : STORED_KEYS
  if (names.length !== keys.size || names.some((name) => !keys.has(name))) return DEFAULT_SETTINGS
  if (version === 1) {
    const old = v.safeParse(StoredV1, raw)
    return old.success ? fromV1(old.output) : DEFAULT_SETTINGS
  }
  const result = v.safeParse(Stored, raw)
  return result.success ? fromStored(result.output) : DEFAULT_SETTINGS
}

export const serializeSettings = (settings: Settings): string =>
  JSON.stringify({ version: SETTINGS_VERSION, ...settings })

// Never throws and never writes: an invalid value is left where it is until the player changes a setting, so a newer build's
// value is not destroyed by an older one that only looked at it.
export const readSettings = async (storage: Pick<StorageAdapter, 'read'>): Promise<Settings> => {
  try {
    return parseSettings(await storage.read(SETTINGS_KEY))
  } catch {
    return DEFAULT_SETTINGS
  }
}

// What a customer's stay and a mini-game's time are multiplied by (D19): 1 at Standard, `RELAXED_TIME_SCALE` otherwise. At
// Customers wait the core ignores it for a customer, which has no stay, and a mini-game still uses it.
export const timeScale = (settings: Settings, balance: { readonly RELAXED_TIME_SCALE: number }): number => {
  if (settings.timing === 'standard') return 1
  return balance.RELAXED_TIME_SCALE
}

// Whether a customer stays until it is served or dismissed (D36). It does not touch a mini-game's clock, which `timeScale`
// lengthens under the 2.2.1 essential exception.
export const customersWait = (settings: Settings): boolean => settings.timing === 'wait'

// Bulk-buy is the unlock that Fete Worse Than Death carries (Story 8.5, owner decision OD8). It is read from the saved
// achievements, so it follows the game that is loaded, and an imported save changes it with the rest of that game.
export const bulkBuyUnlocked = (core: Pick<Core, 'achievements'>, state: GameState): boolean =>
  core.achievements.unlocked(state, 'bulk-buy')

export type SetOutcome = 'stored' | 'refused' | 'failed'

export type SettingsStore = {
  get(): Settings
  // 'stored' when the settings are stored; 'refused' for a value outside the schema (nothing changes); 'failed' when the
  // write did not succeed (the in-memory settings do change, for this visit).
  set(patch: Partial<Settings>): Promise<SetOutcome>
  subscribe(listener: () => void): () => void
  timeScale(): number
  customersWait(): boolean
  // The multiplier Relaxed timing applies, whether or not it is on: the settings screen says how much it adds.
  relaxedScale(): number
  // `format` with the stored number format: the one way a screen turns a `Big` into text.
  format(value: Big): string
}
export type SettingsStoreDeps = {
  readonly storage: Pick<StorageAdapter, 'write'>
  readonly initial: Settings
  readonly balance: { readonly RELAXED_TIME_SCALE: number }
  readonly reportError: (error: unknown) => void
}

export const createSettingsStore = ({ storage, initial, balance, reportError }: SettingsStoreDeps): SettingsStore => {
  let current = initial
  // True after a write failed: memory is then ahead of storage, so even an unchanged value is written again.
  let unsaved = false
  const listeners = new Set<() => void>()
  // One write after another, so that the last change is the one stored whatever order an adapter finishes in.
  let writing: Promise<unknown> = Promise.resolve()

  const notify = () => {
    for (const listener of [...listeners]) {
      try {
        listener()
      } catch (error) {
        reportError(error)
      }
    }
  }

  return {
    get: () => current,
    set: async (patch) => {
      const next: Record<string, unknown> = { ...current }
      for (const field of FIELDS) if (Object.hasOwn(patch, field)) next[field] = patch[field]
      const checked = v.safeParse(Stored, { version: SETTINGS_VERSION, ...next })
      if (!checked.success) return 'refused'
      const settings = fromStored(checked.output)
      const unchanged = FIELDS.every((field) => settings[field] === current[field])
      if (unchanged && !unsaved) return 'stored'
      current = settings
      if (!unchanged) notify()
      const text = serializeSettings(settings)
      const stored = writing.then(() => storage.write(SETTINGS_KEY, text))
      writing = stored.catch(() => undefined)
      try {
        await stored
        unsaved = false
        return 'stored'
      } catch {
        unsaved = true
        return 'failed'
      }
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    timeScale: () => timeScale(current, balance),
    customersWait: () => customersWait(current),
    relaxedScale: () => balance.RELAXED_TIME_SCALE,
    format: (value) => format(value, { numberFormat: current.numberFormat }),
  }
}
