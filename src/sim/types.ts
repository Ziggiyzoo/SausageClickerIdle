import type { StageKind } from '../data/targets/phase1.ts'

// Shared by the runner and the evaluator, which would otherwise import each other.
export type Stage = {
  readonly kind: StageKind | 'dimension'
  readonly id: string
  readonly reachedAtSec: number
  readonly reachedAtGameSec?: number
  readonly sessionIndex?: number | null
  readonly durationSec: number
  readonly ratioToPrevious: number | null
  // A measured quantity a stage carries besides time (dividend share, move-on ratio).
  readonly value?: number
}

export type FormulaCount = { readonly count: number; readonly of: number }
export type Formulas = Readonly<Record<string, FormulaCount>>

// One absence of an offline profile (Story 6.6). Cash and Shares are encoded Bigs: they reach past double range.
export type AbsenceRecord = {
  // On the wall clock (play plus time away) when the player left.
  readonly leftAtSec: number
  readonly awaySeconds: number
  readonly creditedSeconds: number
  readonly capped: boolean
  readonly cashEarned: string
  readonly sharesEarned: string
  // The band the boost was claimed with just before leaving; null when no claim was made or it was refused.
  readonly boostBand: string | null
  readonly boostCashEarned: string
  readonly welcomeBonus: string | null
  readonly shareBefore: number
  readonly shareAfter: number
  // Share the rival took while the player was away, so the cost of RIVAL_OFFLINE_RATE at its configured value.
  readonly shareLost: number
}

export type OfflineStats = {
  readonly absences: readonly AbsenceRecord[]
  readonly awaySeconds: number
  readonly shareLost: number
  readonly cashEarned: string
  readonly boostCashEarned: string
  readonly welcomeBonus: string
  // Start to region 1's last win, null when the run did not complete region 1. The wall clock includes the time
  // away; the game clock is play alone.
  readonly regionComplete: { readonly wallSeconds: number; readonly playSeconds: number } | null
}

// The Big counters are encoded: they can pass double range.
export type AchievementStats = {
  readonly unlocked: number
  readonly total: number
  readonly ids: readonly string[]
  // Unlocked thresholds of the generated families (Story 8.4), by family id in config order, and their total.
  readonly families: { readonly total: number; readonly byFamily: Readonly<Record<string, number>> }
  readonly counters: {
    readonly clicks: number
    readonly eventsCountered: number
    readonly customersServed: number
    readonly locationsConquered: number
    readonly cashEarned: string
    readonly sharesEarned: string
    readonly highestIncomePerSecond: string
  }
}
