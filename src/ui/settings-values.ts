import type { NumberFormat } from './format/index.ts'

export const BUY_AMOUNTS = [1, 10, 100, 'max'] as const
export type BuyAmount = (typeof BUY_AMOUNTS)[number]
// What the settings screen shows. `app/settings.ts` owns the stored form; it is declared here because `ui` cannot import `app`.
export type SettingsValues = Readonly<{
  numberFormat: NumberFormat
  buyAmount: BuyAmount
  reducedMotion: boolean
  sound: boolean
  relaxedTiming: boolean
  keyboardShortcuts: boolean
}>
