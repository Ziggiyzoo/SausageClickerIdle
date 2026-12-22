import { configHash, validateConfig } from './config/index.ts'
import type { GameConfig } from './config/index.ts'
import { createDominance, createEvents, createRival, createWinCheck } from './rival/index.ts'
import { createApply } from './state/apply.ts'
import { createContextSource } from './state/context.ts'
import { createDerive } from './state/derive.ts'
import { createFranchise } from './state/franchise.ts'
import type { DeriveHooks } from './state/derive.ts'
import { deepFreeze } from './state/freeze.ts'
import { createSettle } from './offline/settle.ts'
import { createClockGuard } from './offline/guard.ts'
import { createBands } from './rewards/bands.ts'
import { createMilestones } from './state/milestone.ts'
import { initialDimensionScope, initialState } from './state/state.ts'
import { createStep } from './state/step.ts'
import type { BoundaryHandler } from './state/step.ts'
import type { DeriveContext, GameState } from './state/types.ts'

export {
  ConfigError,
  DIVIDEND_PURCHASE_KEY,
  FRANCHISE_IDS,
  FRANCHISE_PURCHASE_KEY,
  GRILL_MASTER_ID,
  NIGHT_SHIFT_PURCHASE_KEY,
  SIGNATURE_ITEM_IDS,
  SIGNATURE_ITEMS,
  applyOverrides,
  configHash,
  parseOverridePairs,
  validateConfig,
} from './config/index.ts'
export type { BalanceConfig, GameConfig } from './config/index.ts'

export type { BandId } from './rewards/bands.ts'
export type { OfflineSummary } from './offline/settle.ts'
export type { WallReading } from './offline/guard.ts'
export { MAX_BATCH } from './state/apply.ts'
export { SECONDS_PER_MINUTE } from './state/franchise.ts'
export type { Action, ApplyResult } from './state/apply.ts'
export { StateError } from './state/error.ts'
export {
  DIMENSION_SCOPE_KEYS,
  EVENT_BOUNDARY_KINDS,
  bumpRevision,
  dividendKey,
  drainOutbox,
  emit,
  initialState,
  schedule,
  serializeState,
} from './state/state.ts'
export type { DeriveHooks } from './state/derive.ts'
export type { BoundaryHandler } from './state/step.ts'
export type {
  ActiveEvent,
  Boundary,
  Conquered,
  Derived,
  DeriveContext,
  DimensionScope,
  DividendLine,
  FranchiseLine,
  GameEvent,
  GameState,
  NightShiftLine,
  ShareLine,
  WelcomeBack,
  Win,
} from './state/types.ts'

export type Rival = ReturnType<typeof createRival>

export type Core = {
  readonly config: GameConfig
  readonly configHash: string
  readonly initialState: (seed: number) => GameState
  readonly apply: ReturnType<typeof createApply>['apply']
  // Same as apply, plus why a buy changed nothing.
  readonly applyResult: ReturnType<typeof createApply>['applyResult']
  // What `buy` accepts in the state's region: Grill Master, then that region's item ids.
  readonly buyable: ReturnType<typeof createApply>['buyable']
  readonly step: ReturnType<typeof createStep>
  readonly derive: ReturnType<typeof createDerive>
  // The entitlement context every derive call inside the core uses (Epic 2 retro F3). A caller that derives for the UI or
  // the harness passes this, so its figures are the ones `apply` charges.
  readonly context: () => DeriveContext
  // Tier and multiplier rules, for UI and harness; derive applies them.
  readonly milestones: ReturnType<typeof createMilestones>
  // Rival income and market share. Not part of `derive`: they change with time, not with revision.
  readonly rival: Rival
  // Dominance at departure: `score` for the formulas, `conquer` for the record Move on stores.
  readonly dominance: ReturnType<typeof createDominance>
  // The win check apply and step run after an income change, for a caller that changes income itself.
  readonly checkWin: (state: GameState) => GameState
  // `awaySeconds` has already passed the clock guard.
  readonly settleOffline: ReturnType<typeof createSettle>
  readonly clockGuard: ReturnType<typeof createClockGuard>
  readonly bands: ReturnType<typeof createBands>
  // Story 7.2 wires the call into the save load.
  readonly normalizeLoaded: (state: GameState) => GameState
}

// Validates once; an invalid config is a boot failure, never a silent default (architecture 6.5).
// `extraHandlers` lets a test register a boundary kind before a story ships one.
// `hooks` lets a caller fold more into derived values; the Franchise tree's own are built in.
// `entitlements` is the shell's current set of owned skus (architecture 8): it is read at every derive call, and must
// return the same Set object until an entitlement changes, because derive memoises on its identity. Nothing in Phase 1
// reads it, so the default is an empty set.
const NO_SKUS: ReadonlySet<string> = new Set()
export const createCore = (
  input: unknown,
  extraHandlers: Readonly<Record<string, BoundaryHandler>> = {},
  hooks: DeriveHooks = {},
  entitlements: () => ReadonlySet<string> = () => NO_SKUS,
): Core => {
  const config = deepFreeze(validateConfig(input))
  // A caller's counterStrength hook multiplies on top of Sharper Tongs.
  const franchise = createFranchise(config)
  const derive = createDerive(config, {
    ...hooks,
    counterStrength: (state) => franchise.counterStrength(state) * (hooks.counterStrength?.(state) ?? 1),
  })
  const context = createContextSource(entitlements)
  const rival = createRival(config, derive)
  const dominance = createDominance(config)
  const bands = createBands(config)
  const winCheck = createWinCheck(config, rival, dominance.conquer)
  const events = createEvents(config, derive, context)
  const { apply, applyResult, buyable } = createApply(config, derive, winCheck, dominance.conquer, context)
  return Object.freeze({
    config,
    configHash: configHash(config),
    initialState: (seed: number) => initialState(config, seed),
    apply,
    applyResult,
    buyable,
    step: createStep(config, derive, { ...events.handlers, ...extraHandlers }, winCheck, events.prepare, context),
    derive,
    context,
    milestones: createMilestones(config),
    rival,
    dominance,
    checkWin: (state: GameState) => winCheck(state, context()),
    settleOffline: createSettle(config, derive, rival, context),
    clockGuard: createClockGuard(config),
    bands,
    // A restored cooldown that is not a finite time would never block (NaN) or block for good (Infinity or a far
    // future), so it is reset or capped to what a claim could have set.
    normalizeLoaded: (state: GameState) => {
      const latest = state.time + config.balance.MINIGAME_COOLDOWN
      const ready = Number.isFinite(state.minigameReadyAt) ? Math.min(state.minigameReadyAt, latest) : 0
      const boost = state.beforeYouGo
      const boostOk =
        boost === null ||
        (typeof boost === 'object' &&
          !Array.isArray(boost) &&
          bands.fractionOf(boost.band) !== undefined &&
          bands.fractionOf(boost.band) === boost.fraction)
      // A scope that is missing (a save from before Story 6.5) or malformed is reset, as a bad boost is dropped: a
      // level outside 0 to the maximum would make every later derive throw and the game could not start.
      const scope = state.dimensionScope as unknown
      const level = (scope as { nightShift?: unknown } | null)?.nightShift
      const scoped =
        typeof scope === 'object' &&
        scope !== null &&
        !Array.isArray(scope) &&
        typeof level === 'number' &&
        Number.isInteger(level) &&
        level >= 0 &&
        level <= config.balance.NIGHT_SHIFT_MAX_LEVEL
      return state.welcomeBack === null && ready === state.minigameReadyAt && boostOk && scoped
        ? state
        : deepFreeze({
            ...state,
            welcomeBack: null,
            minigameReadyAt: ready,
            beforeYouGo: boostOk ? boost : null,
            dimensionScope: scoped ? state.dimensionScope : initialDimensionScope(),
          })
    },
  })
}

export { RngError, STREAM_NAMES, createRng, restoreRng } from './rng/index.ts'
export type { Rng, RngSnapshot, RngState, Stream, StreamName } from './rng/index.ts'
