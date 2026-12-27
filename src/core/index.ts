import { createAchievements } from './achievements/achievements.ts'
import { configHash, validateConfig } from './config/index.ts'
import type { GameConfig } from './config/index.ts'
import { createDominance, createEvents, createRival, createWinCheck } from './rival/index.ts'
import { createApply } from './state/apply.ts'
import { createBulk } from './state/bulk.ts'
import { createAutoCounter } from './state/auto-counter.ts'
import { EMPTY_ENTITLEMENTS, createContextSource } from './state/context.ts'
import { isLevel } from './state/night-shift.ts'
import { createDerive } from './state/derive.ts'
import { createFranchise } from './state/franchise.ts'
import type { DeriveHooks } from './state/derive.ts'
import { deepFreeze } from './state/freeze.ts'
import { createSettle } from './offline/settle.ts'
import { createClockGuard } from './offline/guard.ts'
import { createCustomers } from './customers/customers.ts'
import type { CustomersWait, TimeScale } from './customers/customers.ts'
import { createSave } from './save/index.ts'
import type { MigrationChain } from './save/migrations/index.ts'
import { createBands } from './rewards/bands.ts'
import type { BandId } from './rewards/bands.ts'
import { createMilestones } from './state/milestone.ts'
import { DIMENSION_SCOPE_KEYS, UNSAVED_BOUNDARY_KINDS, initialDimensionScope, initialState } from './state/state.ts'
import { createStep } from './state/step.ts'
import type { BoundaryHandler } from './state/step.ts'
import type { CustomerType, DeriveContext, DimensionScope, GameState, WinCheck } from './state/types.ts'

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
export { SAVE_FORMAT, SCHEMA_VERSION, SaveError } from './save/index.ts'
export type { LoadedSave, SaveErrorCode, SaveMeta } from './save/index.ts'
export type { Migration, MigrationChain } from './save/migrations/index.ts'
export { MAX_BATCH, MAX_MILESTONE_EVENTS } from './state/apply.ts'
export { BUY_AMOUNTS } from './state/bulk.ts'
export type { BuyAmount } from './state/bulk.ts'
export { SECONDS_PER_HOUR, SECONDS_PER_MINUTE } from './state/time-units.ts'
export type { Action, ApplyResult } from './state/apply.ts'
export { StateError } from './state/error.ts'
export {
  CUSTOMER_BOOST_BOUNDARY_KINDS,
  CUSTOMER_BOUNDARY_KINDS,
  DIMENSION_SCOPE_KEYS,
  EVENT_BOUNDARY_KINDS,
  UNSAVED_BOUNDARY_KINDS,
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
export type { CustomersWait, TimeScale } from './customers/customers.ts'
export type {
  ActiveCustomer,
  ActiveEvent,
  Boundary,
  Conquered,
  CustomerBoost,
  CustomerSession,
  CustomerType,
  Derived,
  DeriveContext,
  DimensionScope,
  DividendLine,
  FranchiseLine,
  GameEvent,
  GameState,
  NightShiftLine,
  OfflineRoute,
  OfflineSession,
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
  // The price of several levels at once and how many a sum of Cash buys, the arithmetic `buy` itself uses (Story 8.5), so the
  // screen can show the cost of the amount it will buy without a second formula.
  readonly bulk: ReturnType<typeof createBulk>
  readonly step: ReturnType<typeof createStep>
  readonly derive: ReturnType<typeof createDerive>
  readonly context: () => DeriveContext
  // Tier and multiplier rules, for UI and harness; derive applies them.
  readonly milestones: ReturnType<typeof createMilestones>
  // Rival income and market share. Not part of `derive`: they change with time, not with revision.
  readonly rival: Rival
  // Dominance at departure: `score` for the formulas, `conquer` for the record Move on stores.
  readonly dominance: ReturnType<typeof createDominance>
  // The win check apply and step run after an income change, for a caller that changes income itself.
  // It also evaluates the achievements, since an unlock lifts income and an income change may win.
  readonly checkWin: (state: GameState) => GameState
  readonly achievements: Pick<ReturnType<typeof createAchievements>, 'unlocked' | 'list' | 'families' | 'generated'>
  // `awaySeconds` has already passed the clock guard.
  readonly settleOffline: ReturnType<typeof createSettle>
  readonly clockGuard: ReturnType<typeof createClockGuard>
  readonly bands: ReturnType<typeof createBands>
  // Throws for a game that is not in the config or a score that is not a finite number of at least 0.
  readonly customerReward: (
    type: CustomerType,
    gameId: string,
    score: number,
  ) => { readonly band: BandId; readonly multiplier: number | null; readonly seconds: number }
  // Run by `save.decode`; exposed for a caller that builds a loaded state some other way.
  readonly normalizeLoaded: (state: GameState) => GameState
  // A screen shows a `SaveError`'s `message` only: the object still has a `.stack`, which must not reach the player.
  readonly save: ReturnType<typeof createSave>
}

// The most rounds one achievement settle runs. Shipped play needs a handful (the hand-made unlocks and a family or two);
// 64 is far above that, and the cap bounds the cost of one settle.
export const MAX_SETTLE_ROUNDS = 64

// Validates once; an invalid config is a boot failure, never a silent default (architecture 6.5).
// `extraHandlers` lets a test register a boundary kind before a story ships one.
// `hooks` lets a caller fold more into derived values; the Franchise tree's own are built in.
// `entitlements` is the shell's current set of owned skus (architecture 8): it is read at every derive call, and must
// return the same Set object until an entitlement changes, because derive memoizes on its identity. Nothing in Phase 1
// reads it, so the default is an empty set.
export const createCore = (
  input: unknown,
  extraHandlers: Readonly<Record<string, BoundaryHandler>> = {},
  hooks: DeriveHooks = {},
  entitlements: () => ReadonlySet<string> = () => EMPTY_ENTITLEMENTS,
  // `saveChain` lets a test run a save through a migration before the game has a second schema version.
  saveChain?: MigrationChain,
  // What Relaxed timing multiplies a customer's stay by (D19): read at each arrival, and it must return a finite number
  // above 0. The default is 1, for a caller with no such setting.
  timeScale: TimeScale = () => 1,
  // Whether customers wait until served or dismissed, read at each arrival (D36). The default is false, so the harness never waits.
  customersWait: CustomersWait = () => false,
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
  const customers = createCustomers(config, derive, timeScale, context, customersWait)
  const achievements = createAchievements(config, derive)
  // Evaluates until nothing more unlocks. An unlock raises income, which may win a location, and a win may be what the
  // next achievement waits for, so the win check runs between rounds. A config whose unlocks each lift income past the
  // next threshold (a family step near its 1.01 floor) can run many rounds, so MAX_SETTLE_ROUNDS is what guarantees the
  // loop ends. What is held is consistent, and the next action or boundary evaluates again from there, so a long
  // cascade finishes over a few evaluations. Known limit: a win stamped in the last round is evaluated at that next
  // boundary or action, late by at most one step (Story 8.1 Q4), not at once.
  // `withWin` is false offline: a settle never records a win (A-1) and never advances the highest income (OD6).
  const settleAchievements =
    (withWin: boolean) =>
    (state: GameState, ctx: DeriveContext, awayFor?: number): GameState => {
      let current = state
      for (let round = 0; round < MAX_SETTLE_ROUNDS; round++) {
        const next = achievements.evaluate(current, ctx, withWin, awayFor)
        if (next.achievements === current.achievements && next.familyCounts === current.familyCounts) return next
        current = withWin ? winCheck(next, ctx) : next
      }
      return current
    }
  const evaluate = settleAchievements(true)
  const check: WinCheck = (state, ctx) => evaluate(winCheck(state, ctx), ctx)
  const { apply, applyResult, buyable } = createApply(
    config,
    derive,
    winCheck,
    dominance.conquer,
    context,
    evaluate,
    (state) => achievements.unlocked(state, 'bulk-buy'),
    customers.dismiss,
    customers.serve,
    { claim: customers.claim, open: customers.openSession, end: customers.endSession },
  )
  const autoCounter = createAutoCounter(
    config,
    derive,
    (state) => achievements.unlocked(state, 'auto-counter'),
    context,
  )
  // A restored cooldown that is not a finite time would never block (NaN) or block for good (Infinity or a far
  // future), so it is reset or capped to what a claim could have set.
  const normalizeLoaded = (state: GameState): GameState => {
    const latest = state.time + config.balance.MINIGAME_COOLDOWN
    const ready = Number.isFinite(state.minigameReadyAt) ? Math.min(state.minigameReadyAt, latest) : 0
    const boost = state.beforeYouGo
    const boostOk =
      boost === null ||
      (typeof boost === 'object' &&
        !Array.isArray(boost) &&
        bands.fractionOf(boost.band) !== undefined &&
        bands.fractionOf(boost.band) === boost.fraction)
    const boostTidy = boost === null || !boostOk || Object.keys(boost).length === 2
    // A scope that is missing (a save from before Story 6.5) or malformed is reset, as a bad boost is dropped: a level
    // that is not a whole number would make every later derive throw. A level above the maximum (a retune lowered
    // it) is capped, not wiped, since the player paid for it. The scope is rebuilt from the registry so a stray key
    // is not saved back.
    const scope = state.dimensionScope as unknown
    const level = (scope as { nightShift?: unknown } | null)?.nightShift
    const valid = typeof scope === 'object' && scope !== null && !Array.isArray(scope) && isLevel(level)
    const rebuilt: DimensionScope = valid
      ? { nightShift: Math.min(level, config.balance.NIGHT_SHIFT_MAX_LEVEL) }
      : initialDimensionScope()
    const scopeOk = valid && Object.keys(scope).length === DIMENSION_SCOPE_KEYS.length && rebuilt.nightShift === level
    return state.welcomeBack === null && ready === state.minigameReadyAt && boostOk && boostTidy && scopeOk
      ? state
      : deepFreeze({
          ...state,
          welcomeBack: null,
          minigameReadyAt: ready,
          // Only the band and the fraction are copied, so a stray key in a save is not written back.
          beforeYouGo: boostOk && boost !== null ? { band: boost.band, fraction: boost.fraction } : null,
          dimensionScope: rebuilt,
        })
  }
  const handlers = { ...events.handlers, ...customers.handlers, ...extraHandlers }
  const handlerKinds = Object.keys(handlers)
  const save = createSave(config, {
    configHash: configHash(config),
    boundaryKinds: handlerKinds.filter((k) => !UNSAVED_BOUNDARY_KINDS.includes(k)),
    // A restored state has no running event, so its share may differ from the one it was saved with: the win check
    // records a win the save lacks, as `step` would have (Epic 4 retro F14).
    finish: (state) => check(normalizeLoaded(state), context()),
    ...(saveChain === undefined ? {} : { chain: saveChain }),
  })
  return Object.freeze({
    config,
    configHash: configHash(config),
    initialState: (seed: number) => initialState(config, seed),
    apply,
    applyResult,
    buyable,
    bulk: createBulk(config),
    step: createStep(
      config,
      derive,
      handlers,
      check,
      (state, rng) => customers.prepare(events.prepare(state, rng), rng),
      context,
      evaluate,
      autoCounter,
    ),
    derive,
    context,
    milestones: createMilestones(config),
    rival,
    dominance,
    checkWin: (state: GameState) => check(state, context()),
    achievements: {
      unlocked: achievements.unlocked,
      list: achievements.list,
      families: achievements.families,
      generated: achievements.generated,
    },
    settleOffline: createSettle(config, derive, rival, context, settleAchievements(false)),
    clockGuard: createClockGuard(config),
    bands,
    customerReward: (type, gameId, score) => {
      const band = bands.resolveBand(gameId, score)
      return { band, ...customers.bigGrant(type, bands.fractionOf(band)!) }
    },
    normalizeLoaded,
    save,
  })
}

export { RngError, STREAM_NAMES, createRng, restoreRng } from './rng/index.ts'
export type { Rng, RngSnapshot, RngState, Stream, StreamName } from './rng/index.ts'
