import type { NumberFormat } from './format/index.ts'

export const BUY_AMOUNTS = [1, 10, 100, 'max'] as const
// The Timing setting (D36, WCAG 2.2.1): Customers wait turns a customer's time limit off, and a mini-game keeps the Relaxed
// factor at both of the other levels.
export const TIMING_LEVELS = ['standard', 'relaxed', 'wait'] as const
export type TimingLevel = (typeof TIMING_LEVELS)[number]
export type BuyAmount = (typeof BUY_AMOUNTS)[number]
// What the settings screen shows. `app/settings.ts` owns the stored form; it is declared here because `ui` cannot import `app`.
export type SettingsValues = Readonly<{
  numberFormat: NumberFormat
  buyAmount: BuyAmount
  reducedMotion: boolean
  sound: boolean
  timing: TimingLevel
  keyboardShortcuts: boolean
}>
