import type { Big } from '../core/big/index.ts'
import type { StorageAdapter } from '../core/ports/index.ts'
import type { SettingsValues } from '../ui/settings-values.ts'

export type { BuyAmount } from '../ui/settings-values.ts'
export type Settings = SettingsValues

export const SETTINGS_KEY = 'sc:settings'
export const SETTINGS_VERSION = 1
export const DEFAULT_SETTINGS: Settings = {
  numberFormat: 'named',
  buyAmount: 1,
  reducedMotion: false,
  sound: true,
  relaxedTiming: false,
  keyboardShortcuts: true,
}

export const serializeSettings = (_settings: Settings): string => ''
export const parseSettings = (_text: string | null): Settings => DEFAULT_SETTINGS
export const readSettings = (_storage: Pick<StorageAdapter, 'read'>): Promise<Settings> =>
  Promise.resolve(DEFAULT_SETTINGS)
export const timeScale = (_settings: Settings, _balance: { readonly RELAXED_TIME_SCALE: number }): number => 0
// Bulk-buy is unlocked by an Epic 8 achievement; until it exists nothing can unlock it (owner decision OD3c).
export const bulkBuyUnlocked = (): boolean => true

export type SettingsStore = {
  get(): Settings
  // Resolves true when the new settings are stored, false when the change was refused or could not be stored (the
  // in-memory settings still change in the second case).
  set(patch: Partial<Settings>): Promise<boolean>
  subscribe(listener: () => void): () => void
  timeScale(): number
  format(value: Big): string
}
export type SettingsStoreDeps = {
  readonly storage: Pick<StorageAdapter, 'write'>
  readonly initial: Settings
  readonly balance: { readonly RELAXED_TIME_SCALE: number }
  readonly reportError: (error: unknown) => void
}
export const createSettingsStore = (deps: SettingsStoreDeps): SettingsStore => ({
  get: () => deps.initial,
  set: () => Promise.resolve(false),
  subscribe: () => () => {},
  timeScale: () => 0,
  format: () => '',
})
