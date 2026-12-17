import type { StageKind } from '../data/targets/phase1.ts'

// Shared by the runner and the evaluator, which would otherwise import each other.
export type Stage = {
  readonly kind: StageKind
  readonly id: string
  readonly reachedAtSec: number
  readonly durationSec: number
  readonly ratioToPrevious: number | null
  // A measured quantity a stage carries besides time (dividend share, move-on ratio).
  readonly value?: number
}

export type FormulaCount = { readonly count: number; readonly of: number }
export type Formulas = Readonly<Record<string, FormulaCount>>
