import type { BalanceConfig } from '../../core/config/index.ts'

// Owner-confirmed balance targets (test-design-qa.md, "Confirmed balance targets"). Bounds are
// nominal; one relative tolerance widens each outwards at evaluation, never in the data.
// Tune by changing these values or config, never by editing the evaluator in src/sim.
export const TOLERANCE = 0.1

export type Bounds = { readonly min?: number; readonly max?: number }
export type TargetType = 'range' | 'ratioLimit' | 'band' | 'check'

// What the harness measures; src/sim/targets.ts maps each to a value from a run.
export type Measure =
  | 'firstLocationWin'
  | 'firstRegionComplete'
  | 'stallRatio'
  | 'dividendShare'
  | 'moveOnRatio'
  | 'locationArrivalToWin'
  | 'incomeCurve'
  | 'noStall'
  | 'milestone1000'
  | 'regionPlaySeconds'
  | 'endIncome'

export type StageKind =
  'firstPurchase' | 'incomeCurve' | 'location' | 'region' | 'dividend' | 'moveOn' | 'milestone1000'

export type StageDef = {
  readonly kind: StageKind
  readonly description: string
  // At the Phase 1 exit run a required stage that is `not-yet-available` fails the run (H-1).
  readonly requiredAtPhase1Exit: boolean
  // The profile groups whose runs produce the stage, when not all of them do: only they are asked for it at exit.
  readonly groups?: readonly string[]
  // The harness produces this stage once its run has completed region 1 (Story 5.2; the dividend stage needs a
  // region of at least three locations, as the D21 window skips the first and the last). A target that reads
  // it and finds it absent from such a run fails the run even without --phase-exit, which CI leaves off
  // (owner decision OD4(d)); otherwise a producer that broke would leave the target not-yet-available and green.
  readonly failsIfAbsent?: true
}

export type Target = {
  readonly id: string
  readonly description: string
  readonly unit: string
  readonly type: TargetType
  readonly measure: Measure
  // The stage that must exist for the target to be measurable; null when the run itself is the evidence.
  readonly stage: StageKind | null
  // Nominal bounds by profile group (see profileGroups).
  readonly profiles: Readonly<Record<string, Bounds>>
  // Replaces TOLERANCE for this target (0: the bounds are exact). Only the offline regression bands set it.
  readonly tolerance?: number
  // Epic 2 formulas the run must exercise, by profile group (income-curve only).
  readonly requiredFormulas?: Readonly<Record<string, readonly string[]>>
}

// baseline is `active` with no ads and no entitlements, so it uses the active targets (NFR9).
// activeHeld waits at every win on purpose, so timing targets do not judge it: its group `held` has the
// move-on ratio it exists to measure and the stall rule (owner decision 2026-12-21, OD3; not a weakening).
// A profile with no group (longRun) has no targets. `mixed` and `longAbsence` run nightly, not per PR.
export const profileGroups: Readonly<Record<string, string>> = {
  idle: 'idle',
  active: 'active',
  baseline: 'active',
  activeHeld: 'held',
  // The offline profiles (D22) have no design target in Phase 1: they must finish, and a non-finite state or a location won
  // while away stops the run as a fault. Each has regression bands of its own (P5), so each has its own group.
  mixed: 'mixed',
  longAbsence: 'longAbsence',
}

export const stageDefs: readonly StageDef[] = [
  { kind: 'firstPurchase', description: 'First purchase', requiredAtPhase1Exit: true },
  { kind: 'incomeCurve', description: 'Income curve to the horizon', requiredAtPhase1Exit: true },
  { kind: 'location', description: 'Location won', requiredAtPhase1Exit: true },
  { kind: 'region', description: 'Region completed', requiredAtPhase1Exit: true },
  { kind: 'dividend', description: 'Dividend share window', requiredAtPhase1Exit: true, failsIfAbsent: true },
  {
    kind: 'moveOn',
    description: 'Move-on delay comparison',
    requiredAtPhase1Exit: true,
    groups: ['held'],
    failsIfAbsent: true,
  },
  {
    kind: 'milestone1000',
    description: 'Bun Tray at level 1000 in a long run (R-02; needs later regions)',
    requiredAtPhase1Exit: false,
  },
]

const ALL_FORMULAS = ['items', 'milestones', 'clickCap', 'signatureEffects'] as const

// Values the owner marked as config keys come from `balance`, so an override changes the target.
export const targetsFor = (b: BalanceConfig): readonly Target[] => [
  {
    id: 'first-location-win',
    description: 'Time from start to the first location won',
    unit: 's',
    type: 'range',
    measure: 'firstLocationWin',
    stage: 'location',
    profiles: { active: { min: 300, max: 900 }, idle: { min: 300, max: 1800 } },
  },
  {
    id: 'first-region-complete',
    description: 'Time from start to the final location of region 1 won',
    unit: 's',
    type: 'range',
    measure: 'firstRegionComplete',
    stage: 'region',
    profiles: { active: { min: 3600, max: 10800 }, idle: { min: 3600, max: 21600 } },
  },
  {
    id: 'stall-ratio',
    description: 'Each stage duration over the previous comparable stage',
    unit: 'ratio',
    type: 'ratioLimit',
    measure: 'stallRatio',
    stage: null,
    profiles: { active: { max: b.STALL_RATIO }, idle: { max: b.STALL_RATIO }, held: { max: b.STALL_RATIO } },
  },
  {
    id: 'dividend-band',
    description: 'Dividend share of income across every location of a region except its first and last (D21)',
    unit: 'fraction',
    type: 'band',
    measure: 'dividendShare',
    stage: 'dividend',
    profiles: { active: { min: 0.1, max: 0.4 }, idle: { min: 0.1, max: 0.4 } },
  },
  {
    id: 'no-stall',
    description: 'The run finishes within --max-sim-days',
    unit: 'n/a',
    type: 'check',
    measure: 'noStall',
    stage: null,
    profiles: { active: {}, idle: {}, held: {}, mixed: {}, longAbsence: {} },
  },
  {
    id: 'income-curve',
    description:
      'Income per second is finite and non-decreasing within each location to the horizon (it restarts at each Move on and is read before timed event effects), every Epic 2 formula is exercised, and the first purchase comes in time (placeholder bounds)',
    unit: 's',
    type: 'check',
    measure: 'incomeCurve',
    stage: 'incomeCurve',
    profiles: { active: { max: b.INCOME_CURVE_FIRST_PURCHASE_S }, idle: { max: b.INCOME_CURVE_FIRST_PURCHASE_S } },
    requiredFormulas: { active: [...ALL_FORMULAS, 'grillMaster'], idle: ALL_FORMULAS },
  },
  {
    // Covers the idle profile only (D23): the other profiles carry no attainability bound.
    id: 'location-attainable',
    description: 'Each location is won within LOCATION_MAX_SECONDS of arriving (D23, placeholder)',
    unit: 's',
    type: 'range',
    measure: 'locationArrivalToWin',
    stage: 'location',
    profiles: { idle: { max: b.LOCATION_MAX_SECONDS } },
  },
  {
    // Informational until Epics 4 and 5 produce the stage: shown, never failing, never required at exit (H-1, H-4).
    id: 'milestone-1000-reachable',
    description: 'Bun Tray reaches level 1000 in a late location of a long multi-location run (R-02)',
    unit: 's',
    type: 'check',
    measure: 'milestone1000',
    stage: 'milestone1000',
    profiles: { active: {}, idle: {} },
  },
  {
    id: 'move-on-delay',
    description:
      'Region 1 time with a wait of DOMINANCE_TIME_CAP at each win over the time with none (waiting may finish at most 10% faster)',
    unit: 'ratio',
    type: 'ratioLimit',
    measure: 'moveOnRatio',
    stage: 'moveOn',
    profiles: { held: { min: 0.9 } },
  },
  // Regression bands (sprint change proposal 2026-12-26 P5, B3; owner placeholders, set by the post-Epic-9 balance fix). Each
  // is the range over seeds 1 to 5 widened by 25% on each side and rounded outward to three figures. They catch movement and
  // are not design targets; moving one follows D35. Region time is the game clock, since the wall clock is mostly time away.
  // Re-derived by that rule for issue #133 (dividends priced on the best income), owner to confirm. The mixed end-income
  // max rose because seed 2's last sample fell inside a Food critic's x2 boost (end income is read after boosts), while
  // its income before events fell 24%; the owner's 2026-12-30 decision re-sets the bands in Phase 2 on income before
  // events.
  {
    id: 'regression-region-complete',
    description: 'Game-clock time to complete region 1, held to a regression band (owner placeholder)',
    unit: 's',
    type: 'range',
    measure: 'regionPlaySeconds',
    stage: null,
    tolerance: 0,
    profiles: { mixed: { min: 1800, max: 3000 }, longAbsence: { min: 2280, max: 3900 } },
  },
  {
    id: 'regression-end-income',
    description: 'Income per second at the end of the run, held to a regression band (owner placeholder)',
    unit: '/s',
    type: 'range',
    measure: 'endIncome',
    stage: null,
    tolerance: 0,
    profiles: { mixed: { min: 523000, max: 2630000 }, longAbsence: { min: 129000, max: 562000 } },
  },
]
