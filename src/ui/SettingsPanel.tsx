import type { NumberFormat } from './format/index.ts'
import type { SettingsValues } from './settings-values.ts'

export type SettingsPanelProps = {
  readonly settings: SettingsValues
  // The control is not drawn while bulk-buy is locked (Epic 8 unlocks it); the stored value is kept.
  readonly bulkBuyUnlocked: boolean
  // One sample number in each format, so the choice can be seen before it is made.
  readonly examples: Readonly<Record<NumberFormat, string>>
  // What Relaxed timing multiplies customer stay and mini-game time by.
  readonly relaxedScale: number
  readonly notice: string | null
  readonly onNumberFormat: (value: string) => void
  readonly onBuyAmount: (value: string) => void
  readonly onReducedMotion: (on: boolean) => void
  readonly onSound: (on: boolean) => void
  readonly onRelaxedTiming: (on: boolean) => void
  readonly onKeyboardShortcuts: (on: boolean) => void
}

export function SettingsPanel(_props: SettingsPanelProps) {
  return null
}
