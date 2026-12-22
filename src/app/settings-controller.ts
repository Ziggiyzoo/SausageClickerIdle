import type { SettingsPanelProps } from '../ui/SettingsPanel.tsx'
import type { SettingsStore } from './settings.ts'

export type SettingsControllerDeps = {
  readonly store: SettingsStore
  readonly bulkBuyUnlocked: () => boolean
  readonly redraw: () => void
}

export const createSettingsController = (_deps: SettingsControllerDeps) => ({
  props: (): SettingsPanelProps => {
    throw new Error('not implemented')
  },
})
