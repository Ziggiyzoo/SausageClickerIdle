import type { Big } from '../../core/big/index.ts'

export type NumberFormat = 'named' | 'scientific' | 'logarithmic'
export type FormatSettings = Readonly<{ numberFormat: NumberFormat }>

// Red phase: the tests are written first (AGENTS.md, How to test).
export const NAMES: readonly string[] = []
export const unitName = (_n: number): string | undefined => {
  throw new Error('not implemented')
}
export const format = (_value: Big, _settings: FormatSettings): string => {
  throw new Error('not implemented')
}
