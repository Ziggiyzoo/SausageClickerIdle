import { ZERO, add, decodeBig, encodeBig, gte, isFinite, sub, toNumber } from '../core/big/index.ts'
import { restoreRng } from '../core/index.ts'
import { deepFreeze } from '../core/state/freeze.ts'
import type { Conquered, Core, GameState } from '../core/index.ts'
import { createDriver } from './driver.ts'
import type { Driver } from './driver.ts'
import { PHASE_1, phaseWinCheck } from './phases.ts'
import type { Phase } from './phases.ts'
import { DIVIDEND_PURCHASE, FRANCHISE_PURCHASE, NIGHT_SHIFT_PURCHASE, createRecorder } from './recorder.ts'
import type { CounterSeconds, Live, Recorder, Sample } from './recorder.ts'
import { createPaybackPolicy } from './policy.ts'
import type { Choice } from './policy.ts'
import type { Profile } from './profiles.ts'
import type { AbsenceRecord, AchievementStats, Formulas, OfflineStats, Stage } from './types.ts'

export { MAX_PENDING_PASSES } from './driver.ts'
export type { Sample, Stage }

export type RunResult = {
  readonly stages: Stage[]
  readonly samples: Sample[]
  readonly stats: {
    decisions: number
    purchases: Record<string, number>
    clicks: number
    endTime: number
    // Why the bot stopped buying before endTime (nothing eligible, or no income), else null.
    stoppedEarly: string | null
    // Click batches the core refused (for example a rate-limited bucket); they are not counted in clicks.
    refusedClicks: number
    // How often each Epic 2 formula was exercised, for the income-curve target (R-14).
    formulas: Formulas
    // The locations the bot left, and the region's last from its win.
    conquered: readonly Conquered[]
    franchise: Readonly<Record<string, number>>
    achievements: AchievementStats
    // Rival events that started, in all and by config id, and how many clicks ended early. Seeds change these,
    // nothing else in a report.
    events: {
      started: number
      countered: number
      byId: Record<string, number>
      // Seconds from an event's start to the click that countered it, for the countered ones only; null
      // when none was. A batch is dated at the end of its step and steps are at most EVENT_SLICE_SECONDS
      // while a clicking profile can meet an event, so each figure is late by at most that.
      counterSeconds: CounterSeconds
    }
  }
  // Not in `stats`, so the report is unchanged.
  readonly welcomeBackClaims: number
  // Boosts claimed over the run: one before each absence, and one as the run ends unless the cooldown, a boost already
  // waiting, a fault or an early stop prevents it.
  readonly beforeYouGoClaims: number
  // The absences of a profile that takes them, with the share they cost and the time to region complete; null otherwise.
  readonly offline: OfflineStats | null
  readonly finalState: GameState
  // The run covered its whole window inside the sim-time cap.
  readonly finished: boolean
  readonly incomeFinite: boolean
  readonly incomeNonDecreasing: boolean
  // Why the run stopped early, or null. A fault is exit code 3.
  readonly fault: string | null
}

// Backstop against a policy that stops making progress.
const MAX_DECISIONS = 2_000_000
// Closing-loop hops that may leave the clock where it was before the run is called stuck.
const MAX_STALLED_HOPS = 100
// The CLI's --max-sim-days default, for a caller that gives no cap.
const DEFAULT_MAX_SIM_SECONDS = 14 * 86_400

// Wait until the target is affordable in one jump; only timed work (scheduled boundaries, or an open
// game, which makes events possible) makes the bot jump in short hops so timers fire at their own times.
export const jumpLength = (wait: number, timedWork: boolean, maxJump: number): number =>
  timedWork ? Math.min(wait, maxJump) : wait

export const findFault = (core: Core, state: GameState): string | null => {
  if (!Number.isFinite(state.time)) return `time is not finite (${String(state.time)})`
  if (!isFinite(state.cash)) return 'cash is not finite'
  const d = core.derive(state, core.context())
  if (!isFinite(d.incomePerSecond)) return 'income is not finite'
  if (!isFinite(d.clickValue)) return 'click value is not finite'
  if (!isFinite(state.shares) || !isFinite(state.sharesEarned) || !isFinite(d.sharesPerSecond))
    return 'shares are not finite'
  // Derive reads the rate only for the locations conquered so far, so a tier growth that overflows at a later
  // region would first show deep in a run; check the top bonus at every region the config has.
  const { SHARES_BASE, SHARES_TIER_GROWTH, SHARES_DOMINANCE_MAX } = core.config.balance
  for (let region = 0; region < core.config.regions.length; region++)
    if (!Number.isFinite(SHARES_BASE * SHARES_TIER_GROWTH ** region * (1 + SHARES_DOMINANCE_MAX)))
      return `the Shares rate is not finite at region ${region + 1}`
  if (!Number.isFinite(core.rival.share(state, core.context()))) return 'share is not finite'
  if (!isFinite(state.cashEarned) || !isFinite(state.highestIncome)) return 'an achievement counter is not finite'
  if (!Number.isFinite(state.clicks)) return `clicks is not finite (${String(state.clicks)})`
  return null
}

export const achievementStats = (state: GameState, total: number, familyIds: readonly string[]): AchievementStats => ({
  unlocked: state.achievements.length,
  total,
  ids: [...state.achievements],
  families: {
    total: familyIds.reduce((n, id) => n + (state.familyCounts[id] ?? 0), 0),
    byFamily: Object.fromEntries(familyIds.map((id) => [id, state.familyCounts[id] ?? 0])),
  },
  counters: {
    clicks: state.clicks,
    eventsCountered: state.eventsCountered,
    customersServed: state.customersServed,
    locationsConquered: state.conquered.length,
    cashEarned: encodeBig(state.cashEarned),
    sharesEarned: encodeBig(state.sharesEarned),
    highestIncomePerSecond: encodeBig(state.highestIncome),
  },
})

// A run lasts until the phase's final location is won and at least
// INCOME_CURVE_HORIZON_S has passed so the income curve is read to its horizon. `endTime` fixes the
// window instead. Both run types stay at the phase's final location once won.
export type RunOptions = {
  readonly phase?: Phase
  readonly endTime?: number
  // Stop here if the run is not finished by then (--max-sim-days); the run counts as a stall.
  // Without it a run is capped at 14 days, or at `endTime` when that is later, so one that can never end still stops.
  readonly maxSimSeconds?: number
  // Replaces the payback policy; tests use it to prove a broken bot fails the targets.
  readonly policy?: (state: GameState) => Choice | null
  readonly maxDecisions?: number
  // A state to start from instead of a new game (a test that begins just after an absence). The game is open, and
  // the seed argument then only labels the run: the streams are the state's own.
  readonly start?: GameState
  // Start with Not Today, Chippy held, so the auto-counter runs from the first event (Story 8.5, owner decision OD7).
  // The achievement needs 50 countered events, which Phase 1 does not reach at the placeholder EVENT_INTERVAL, so this
  // is test setup. The unlock is the real one: it also adds the achievement's 1% income bonus.
  readonly autoCounter?: boolean
}

// How the run ended early, if it did. A step that sets either field ends the main loop.
type Outcome = { fault: string | null; stoppedEarly: string | null }

type Parts = {
  readonly core: Core
  readonly profile: Profile
  readonly live: Live
  readonly recorder: Recorder
  readonly driver: Driver
  readonly outcome: Outcome
  readonly endAt: () => number
  readonly effectiveCps: number
}

// The policy's pick is affordable: buy it. Returns false when the run must stop.
const buy = ({ live, recorder, driver, outcome }: Parts, choice: Choice): boolean => {
  const next = driver.apply(
    choice.nightShift === true
      ? { type: 'buyNightShift' }
      : choice.franchise !== undefined
        ? { type: 'buyFranchise', id: choice.franchise }
        : choice.dividend === undefined
          ? { type: 'buy', item: choice.item }
          : { type: 'buyDividend', region: choice.dividend.region, location: choice.dividend.location },
  )
  if (next === live.state) {
    outcome.fault = `a buy of ${choice.item} that the policy judged affordable was refused`
    return false
  }
  live.state = next
  recorder.notePurchase(
    choice.nightShift === true
      ? NIGHT_SHIFT_PURCHASE
      : choice.franchise !== undefined
        ? FRANCHISE_PURCHASE
        : choice.dividend === undefined
          ? choice.item
          : DIVIDEND_PURCHASE,
  )
  recorder.track()
  return true
}

// The policy's pick is not affordable yet: wait for the cash (income plus clicks), landing on Move on's
// due time if that comes first. Returns false when the run must stop.
const waitFor = (parts: Parts, choice: Choice): boolean => {
  const { core, profile, live, driver, outcome, endAt, effectiveCps } = parts
  const state = live.state
  const d = core.derive(state, core.context())
  const perSecond = toNumber(d.incomePerSecond) + toNumber(d.clickValue) * effectiveCps
  if (!Number.isFinite(perSecond)) {
    outcome.fault = `income for the wait on ${choice.item} is not finite`
    return false
  }
  if (!(perSecond > 0)) {
    outcome.stoppedEarly = `${choice.item} is unaffordable and income is zero`
    return false
  }
  const need = toNumber(sub(choice.cost, state.cash))
  let wait = Math.max(need / perSecond, effectiveCps > 0 ? 1 / profile.clicksPerSecond : 1e-6)
  if (!Number.isFinite(wait)) {
    outcome.fault = `the wait for ${choice.item} is not finite`
    return false
  }
  wait = jumpLength(wait, state.attention || state.boundaries.length > 0, core.config.balance.HARNESS_MAX_JUMP)
  const due = driver.moveOnAt()
  const dt = Math.min(wait, endAt() - state.time, due === null ? Infinity : Math.max(due - state.time, 0))
  const landsOnMoveOn = due !== null && dt === due - state.time
  // Below the float resolution of the clock a jump cannot move time; finish the run instead.
  if (state.time + dt === state.time) {
    outcome.stoppedEarly = 'jump below clock resolution'
    driver.advance(endAt() - state.time)
    outcome.fault = findFault(core, live.state)
    return false
  }
  driver.advance(dt)
  // Not at the end of the run: the last sample and the report would read the reset location.
  if (landsOnMoveOn && live.state.time < endAt()) driver.pressMoveOn(true)
  return true
}

// Buy, or wait for, what the policy picks until the run ends or stops.
const decisionLoop = (
  parts: Parts,
  policy: (state: GameState) => Choice | null,
  maxDecisions: number,
  decisionsSoFar: number,
): number => {
  const { core, live, driver, outcome, endAt } = parts
  let decisions = decisionsSoFar
  while (live.state.time < endAt()) {
    if (++decisions > maxDecisions) {
      outcome.fault = 'decision limit reached without finishing'
      break
    }
    driver.pressMoveOn()
    driver.claimWelcomeBack()
    const choice = policy(live.state)
    if (choice === null) {
      outcome.stoppedEarly = 'no eligible purchase'
      break
    }
    // A Franchise choice is only made when the Shares are there, so it is never waited for.
    const go =
      choice.franchise !== undefined || gte(live.state.cash, choice.cost) ? buy(parts, choice) : waitFor(parts, choice)
    if (!go) break
    outcome.fault = findFault(core, live.state)
    if (outcome.fault !== null) break
  }
  return decisions
}

// Nothing left to buy or earn: let the clock run out so every run covers the same window,
// in capped hops while timed work is pending. Returns the decisions it used.
const closeOut = (parts: Parts, decisionsSoFar: number, maxDecisions: number): number => {
  const { core, live, driver, outcome, endAt } = parts
  let decisions = decisionsSoFar
  let stalled = 0
  while (live.state.time < endAt()) {
    if (++decisions > maxDecisions) {
      outcome.fault = 'decision limit reached without finishing'
      break
    }
    driver.claimWelcomeBack()
    const state = live.state
    const dt = jumpLength(
      endAt() - state.time,
      state.attention || state.boundaries.length > 0,
      core.config.balance.HARNESS_MAX_JUMP,
    )
    const before = state.time
    driver.advance(state.time + dt > state.time ? dt : endAt() - state.time)
    // Backstop: a core whose step stops moving the clock would otherwise spin to the decision limit.
    stalled = live.state.time > before ? 0 : stalled + 1
    if (stalled === MAX_STALLED_HOPS)
      throw new Error(
        `the clock did not advance in ${MAX_STALLED_HOPS} hops of the closing loop (time ${String(live.state.time)})`,
      )
    outcome.fault = findFault(core, live.state)
    if (outcome.fault !== null) break
  }
  return decisions
}

const sumOf = (values: readonly string[]): string => encodeBig(values.reduce((n, v) => add(n, decodeBig(v)), ZERO))

// Null for a profile that takes no absence, so the report of every other profile keeps its shape.
const offlineStats = (
  profile: Profile,
  absences: readonly AbsenceRecord[],
  recorder: Recorder,
): OfflineStats | null => {
  if (profile.absence === undefined) return null
  const region = recorder.stages.find((s) => s.kind === 'region')
  const play = recorder.regionPlaySeconds()
  return {
    absences: [...absences],
    awaySeconds: absences.reduce((n, a) => n + a.awaySeconds, 0),
    shareLost: absences.reduce((n, a) => n + a.shareLost, 0),
    cashEarned: sumOf(absences.map((a) => a.cashEarned)),
    boostCashEarned: sumOf(absences.map((a) => a.boostCashEarned)),
    welcomeBonus: sumOf(absences.flatMap((a) => (a.welcomeBonus === null ? [] : [a.welcomeBonus]))),
    regionComplete:
      region === undefined || play === null ? null : { wallSeconds: region.durationSec, playSeconds: play },
  }
}

const withAutoCounter = (core: Core, state: GameState): GameState => {
  const ids = core.config.achievements.filter((a) => a.unlock === 'auto-counter').map((a) => a.id)
  // A report marked autoCounter must come from a run that had it.
  if (ids.length === 0)
    throw new Error('--auto-counter needs an achievement that unlocks the auto-counter in the config')
  const fresh = ids.filter((id) => !state.achievements.includes(id))
  return fresh.length === 0
    ? state
    : deepFreeze({ ...state, achievements: [...state.achievements, ...fresh], revision: state.revision + 1 })
}

export const runOne = (core: Core, profile: Profile, seed: number, options: RunOptions = {}): RunResult => {
  const { balance } = core.config
  const phase = options.phase ?? PHASE_1
  const phaseWin = phaseWinCheck(core, phase)
  const stopAtPhaseWin = phase.finalRegion === 'dimensionUnlockRegion' && options.endTime === undefined
  const cap = options.maxSimSeconds ?? Math.max(DEFAULT_MAX_SIM_SECONDS, options.endTime ?? 0)
  const maxDecisions = options.maxDecisions ?? MAX_DECISIONS
  const policy = options.policy ?? createPaybackPolicy(core, profile)
  const moveOnDelay =
    profile.moveOnDelaySeconds === 'dominanceCap' ? balance.DOMINANCE_TIME_CAP : profile.moveOnDelaySeconds

  // The game is open for the whole run: rival events only start while `attention` is true.
  const first = options.start ?? core.initialState(seed)
  const live: Live = {
    state: core.apply(options.autoCounter === true ? withAutoCounter(core, first) : first, {
      type: 'setAttention',
      on: true,
    }),
  }
  // Phase 1 collects income through its horizon even if region 1 was won sooner.
  const naturalEnd = (): number => {
    if (options.endTime !== undefined) return options.endTime
    if (phaseWin(live.state) === null) return Infinity
    return stopAtPhaseWin ? live.state.time : balance.INCOME_CURVE_HORIZON_S
  }
  const finalEnd = (): number => Math.min(naturalEnd(), cap)
  // A run is cut into sessions at each absence, so the loops below stop where the player leaves. After an early stop no
  // absence is taken, so the clock closes out to the end of the window and every run covers the same time.
  const endAt = (): number =>
    outcome.stoppedEarly === null ? Math.min(finalEnd(), driver.nextAbsenceAt()) : finalEnd()
  const rng = restoreRng(live.state.rng)
  const recorder = createRecorder(core, live, live.state.time, phaseWin)
  const driver = createDriver(core, live, rng, profile, recorder, moveOnDelay, phaseWin, stopAtPhaseWin)
  const outcome: Outcome = { fault: null, stoppedEarly: null }
  const parts: Parts = {
    core,
    profile,
    live,
    recorder,
    driver,
    outcome,
    endAt,
    effectiveCps: Math.min(profile.clicksPerSecond, balance.CLICK_CAP),
  }

  recorder.sample()
  let decisions = 0
  for (;;) {
    decisions = decisionLoop(parts, policy, maxDecisions, decisions)
    if (outcome.fault === null && live.state.time < endAt()) decisions = closeOut(parts, decisions, maxDecisions)
    if (
      outcome.fault !== null ||
      outcome.stoppedEarly !== null ||
      live.state.time >= finalEnd() ||
      !driver.absenceDue()
    )
      break
    try {
      outcome.fault = driver.takeAbsence() ?? findFault(core, live.state)
    } catch (error) {
      outcome.fault = error instanceof Error ? error.message : String(error)
    }
    if (outcome.fault !== null) break
  }
  recorder.finishSamples()

  const state = live.state
  // Reached its own end, not the cap's.
  const reachedEnd = state.time >= naturalEnd()
  if (outcome.fault === null && reachedEnd) recorder.noteIncomeCurve()
  const { incomeFinite, incomeNonDecreasing } = recorder.incomeFlags()
  const result: RunResult = {
    stages: recorder.stages,
    samples: recorder.samples,
    stats: {
      decisions,
      purchases: recorder.purchases,
      clicks: state.clicks,
      endTime: state.time,
      stoppedEarly: outcome.stoppedEarly,
      refusedClicks: driver.refusedClicks(),
      formulas: recorder.formulas(),
      conquered: state.conquered,
      franchise: { ...state.franchiseLevels },
      achievements: achievementStats(
        state,
        core.config.achievements.length,
        core.config.families.map((f) => f.id),
      ),
      events: recorder.events(),
    },
    // An early stop is a failed run (Story 3.1), so it never counts as finished.
    finished: reachedEnd && outcome.stoppedEarly === null,
    welcomeBackClaims: driver.claims(),
    beforeYouGoClaims: driver.boosts(),
    offline: offlineStats(profile, driver.absences(), recorder),
    finalState: state,
    incomeFinite,
    incomeNonDecreasing,
    fault: outcome.fault,
  }
  // Trap: the claim settles, which can step the clock, so every measured figure above is read first.
  if (outcome.fault !== null || outcome.stoppedEarly !== null) return result
  try {
    driver.claimBeforeYouGo()
  } catch (error) {
    return { ...result, fault: error instanceof Error ? error.message : String(error) }
  }
  return { ...result, beforeYouGoClaims: driver.boosts(), finalState: live.state }
}
