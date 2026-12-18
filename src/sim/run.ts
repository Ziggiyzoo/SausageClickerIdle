import { encodeBig, gte, isFinite, lt, sub, toNumber } from '../core/big/index.ts'
import { GRILL_MASTER_ID, drainOutbox, restoreRng } from '../core/index.ts'
import type { Action, Conquered, Core, GameState } from '../core/index.ts'
import { probeFormulas } from './exercise.ts'
import { createPaybackPolicy } from './policy.ts'
import type { Choice } from './policy.ts'
import type { Profile } from './profiles.ts'
import type { Formulas, Stage } from './types.ts'

export type { Stage }

export type Sample = {
  readonly t: number
  readonly cash: string
  readonly income: string
  readonly grillMaster: number
  readonly share: number
}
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
    // Rival events that started, in all and by config id, and how many clicks ended early. Seeds change these,
    // nothing else in a report.
    events: { started: number; countered: number; byId: Record<string, number> }
  }
  // The run covered its whole window inside the sim-time cap.
  readonly finished: boolean
  readonly incomeFinite: boolean
  readonly incomeNonDecreasing: boolean
  // Why the run stopped early, or null. A fault is exit code 3.
  readonly fault: string | null
}

// Samples sit at powers of 10^(1/SAMPLES_PER_DECADE) seconds, so a 14-day run stays near 100 points.
const SAMPLES_PER_DECADE = 20
// One batch is at most MAX_BATCH clicks (core/state/apply.ts); a sub-step keeps well under it.
const MAX_CLICKS_PER_BATCH = 500_000
// Backstop against a policy that stops making progress.
const MAX_DECISIONS = 2_000_000
// The runtime's limit on finishing carried time before an action (MAX_PENDING_PASSES in runtime.ts):
// past it a boundary chain is a runaway handler, not work to finish. sim may not import runtime, so a
// test in app/ asserts the two agree.
export const MAX_PENDING_PASSES = 100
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
  const d = core.derive(state, { entitlements: new Set() })
  if (!isFinite(d.incomePerSecond)) return 'income is not finite'
  if (!isFinite(d.clickValue)) return 'click value is not finite'
  if (!Number.isFinite(core.rival.share(state, { entitlements: new Set() }))) return 'share is not finite'
  if (!Number.isFinite(state.clicks)) return `clicks is not finite (${String(state.clicks)})`
  return null
}

// A run lasts until the slice ends: the final location of region 1 is won, and at least
// INCOME_CURVE_HORIZON_S has passed so the income curve is read to its horizon. `endTime` fixes the
// window instead (tests use it for short runs).
export type RunOptions = {
  readonly endTime?: number
  // Stop here if the run is not finished by then (--max-sim-days); the run counts as a stall.
  // Without it a run is capped at 14 days, or at `endTime` when that is later, so one that can never end still stops.
  readonly maxSimSeconds?: number
  // Replaces the payback policy; tests use it to prove a broken bot fails the targets.
  readonly policy?: (state: GameState) => Choice | null
  readonly maxDecisions?: number
}

export const runOne = (core: Core, profile: Profile, seed: number, options: RunOptions = {}): RunResult => {
  const { balance } = core.config
  const cap = options.maxSimSeconds ?? Math.max(DEFAULT_MAX_SIM_SECONDS, options.endTime ?? 0)
  const maxDecisions = options.maxDecisions ?? MAX_DECISIONS
  const policy = options.policy ?? createPaybackPolicy(core, profile)
  const ctx = { entitlements: new Set<string>() }
  const moveOnDelay =
    profile.moveOnDelaySeconds === 'dominanceCap' ? balance.DOMINANCE_TIME_CAP : profile.moveOnDelaySeconds
  const effectiveCps = Math.min(profile.clicksPerSecond, balance.CLICK_CAP)

  // The game is open for the whole run: rival events only start while `attention` is true.
  let state = core.apply(core.initialState(seed), { type: 'setAttention', on: true })
  // Where the run ends if nothing stops it: a fixed window, or the horizon once the slice has ended.
  const naturalEnd = (): number => options.endTime ?? (state.endOfSlice ? balance.INCOME_CURVE_HORIZON_S : Infinity)
  const endAt = (): number => Math.min(naturalEnd(), cap)
  const startedAt = state.time
  const rng = restoreRng(state.rng)
  const stages: Stage[] = []
  const samples: Sample[] = []
  const purchases: Record<string, number> = {}
  let decisions = 0
  let clickCarry = 0
  let refusedClicks = 0
  let nextSample = 1
  let stoppedEarly: string | null = null
  let milestones = 0
  let lastIncome = core.derive(state, ctx).incomeBeforeEvents
  let incomeNonDecreasing = true
  let incomeFinite = true
  let firstBought = false
  // The location whose win has a stage, whether the region has one, and whether Move on was refused
  // there for good (the region's last).
  let wonKey: string | null = null
  let regionDone = false
  let stayed = false
  const eventsStarted: Record<string, number> = {}
  let eventCount = 0
  let counteredCount = 0

  // What `dispatch` does before every action: finish time the step cap carried over, so an action
  // meets the state at the end of that time (architecture 7.1). Without it the harness would model
  // a different clock than the runtime once a boundary chain reaches the cap.
  const settle = () => {
    for (let pass = 0; state.pending > 0; pass++) {
      if (pass === MAX_PENDING_PASSES)
        throw new Error(`pending time did not clear after ${MAX_PENDING_PASSES} steps; no action applied`)
      state = core.step(state, 0, rng)
    }
  }
  const apply = (action: Action): GameState => {
    settle()
    return core.apply(state, action)
  }

  const sample = () => {
    const d = core.derive(state, ctx)
    samples.push({
      t: state.time,
      cash: encodeBig(state.cash),
      income: encodeBig(d.incomePerSecond),
      grillMaster: state.grillMaster,
      share: core.rival.share(state, ctx),
    })
  }
  const sampleDue = () => {
    if (state.time < nextSample) return
    sample()
    while (nextSample <= state.time) nextSample *= 10 ** (1 / SAMPLES_PER_DECADE)
  }

  // Counts what the outbox holds and empties it. A long wait drains per slice: every boundary copies
  // the outbox, so two million undrained click events would make each one cost a copy of them all.
  const drain = () => {
    const drained = drainOutbox(state)
    state = drained.state
    for (const e of drained.events) {
      if (e.type === 'milestone') milestones++
      if (e.type === 'eventCountered') counteredCount++
      if (e.type === 'eventStart') {
        eventCount++
        eventsStarted[e.id] = (eventsStarted[e.id] ?? 0) + 1
      }
    }
  }
  // Milestone events are counted as they are emitted; income is checked after every change.
  // The income-curve check is per location (D25): Move on resets income to 0, and that is not a
  // decrease. It reads income before timed event effects, so an event that cuts income is not a fall.
  const track = () => {
    drain()
    const derived = core.derive(state, ctx)
    const income = derived.incomeBeforeEvents
    if (!isFinite(income) || !isFinite(derived.incomePerSecond)) incomeFinite = false
    else if (lt(income, lastIncome)) incomeNonDecreasing = false
    lastIncome = income
    const key = `${state.region}.${state.location}`
    if (state.win !== null && wonKey !== key) {
      wonKey = key
      stages.push({
        kind: 'location',
        id: `${state.region + 1}.${state.location + 1}`,
        reachedAtSec: state.win.heldSince,
        durationSec: state.win.heldSince - state.arrivedAt,
        ratioToPrevious: null,
      })
    }
    if (state.endOfSlice && !regionDone) {
      regionDone = true
      const at = state.win?.heldSince ?? state.time
      stages.push({
        kind: 'region',
        id: `${state.region + 1}`,
        reachedAtSec: at,
        durationSec: at - startedAt,
        ratioToPrevious: null,
      })
    }
  }

  // `force`: a wait cut short to land on the due time may be a hair early through float rounding.
  const moveOnAt = (): number | null =>
    state.win === null || stayed || state.endOfSlice ? null : state.win.heldSince + moveOnDelay
  const pressMoveOn = (force = false) => {
    const due = moveOnAt()
    if (due === null || (!force && state.time < due)) return
    settle()
    const moved = core.applyResult(state, { type: 'moveOn' })
    if (moved.result === 'noNext') stayed = true
    else if (moved.result === 'ok') {
      state = moved.state
      lastIncome = core.derive(state, ctx).incomeBeforeEvents
      track()
    }
  }

  // Step exactly dt, then dispatch the clicks the profile makes in that window through the real
  // bucket. Long waits are split so one batch never nears the payload bound.
  const advance = (dt: number) => {
    let left = dt
    const slice = profile.clicksPerSecond > 0 ? MAX_CLICKS_PER_BATCH / profile.clicksPerSecond : Infinity
    while (left > 0) {
      const part = Math.min(left, slice)
      state = core.step(state, part, rng)
      settle()
      clickCarry += profile.clicksPerSecond * part
      const count = Math.floor(clickCarry)
      clickCarry -= count
      if (count > 0) {
        const next = apply({ type: 'clickBatch', count, window: part })
        if (next === state) refusedClicks++
        state = next
      }
      drain()
      left -= part
    }
    track()
    sampleDue()
  }

  sample()
  let fault: string | null = null
  while (state.time < endAt()) {
    if (++decisions > maxDecisions) {
      fault = 'decision limit reached without finishing'
      break
    }
    pressMoveOn()
    const choice = policy(state)
    if (choice === null) {
      stoppedEarly = 'no eligible purchase'
      break
    }
    if (gte(state.cash, choice.cost)) {
      const next = apply({ type: 'buy', item: choice.item })
      if (next === state) {
        fault = `a buy of ${choice.item} that the policy judged affordable was refused`
        break
      }
      state = next
      purchases[choice.item] = (purchases[choice.item] ?? 0) + 1
      if (!firstBought) {
        firstBought = true
        stages.push({
          kind: 'firstPurchase',
          id: choice.item,
          reachedAtSec: state.time,
          durationSec: state.time,
          ratioToPrevious: null,
        })
      }
      track()
    } else {
      const d = core.derive(state, ctx)
      const perSecond = toNumber(d.incomePerSecond) + toNumber(d.clickValue) * effectiveCps
      if (!Number.isFinite(perSecond)) {
        fault = `income for the wait on ${choice.item} is not finite`
        break
      }
      if (!(perSecond > 0)) {
        stoppedEarly = `${choice.item} is unaffordable and income is zero`
        break
      }
      const need = toNumber(sub(choice.cost, state.cash))
      let wait = Math.max(need / perSecond, effectiveCps > 0 ? 1 / profile.clicksPerSecond : 1e-6)
      if (!Number.isFinite(wait)) {
        fault = `the wait for ${choice.item} is not finite`
        break
      }
      wait = jumpLength(wait, state.attention || state.boundaries.length > 0, balance.HARNESS_MAX_JUMP)
      const due = moveOnAt()
      const dt = Math.min(wait, endAt() - state.time, due === null ? Infinity : Math.max(due - state.time, 0))
      const landsOnMoveOn = due !== null && dt === due - state.time
      // Below the float resolution of the clock a jump cannot move time; finish the run instead.
      if (state.time + dt === state.time) {
        stoppedEarly = 'jump below clock resolution'
        advance(endAt() - state.time)
        fault = findFault(core, state)
        break
      }
      advance(dt)
      // Not at the end of the run: the last sample and the report would read the reset location.
      if (landsOnMoveOn && state.time < endAt()) pressMoveOn(true)
    }
    fault = findFault(core, state)
    if (fault !== null) break
  }
  if (fault === null && state.time < endAt()) {
    // Nothing left to buy or earn: let the clock run out so every run covers the same window,
    // in capped hops while timed work is pending.
    let stalled = 0
    while (state.time < endAt()) {
      if (++decisions > maxDecisions) {
        fault = 'decision limit reached without finishing'
        break
      }
      const dt = jumpLength(
        endAt() - state.time,
        state.attention || state.boundaries.length > 0,
        balance.HARNESS_MAX_JUMP,
      )
      const before = state.time
      advance(state.time + dt > state.time ? dt : endAt() - state.time)
      // Backstop: a core whose step stops moving the clock would otherwise spin to the decision limit.
      stalled = state.time > before ? 0 : stalled + 1
      if (stalled === MAX_STALLED_HOPS)
        throw new Error(
          `the clock did not advance in ${MAX_STALLED_HOPS} hops of the closing loop (time ${String(state.time)})`,
        )
      fault = findFault(core, state)
      if (fault !== null) break
    }
  }
  if (samples[samples.length - 1]!.t !== state.time) sample()
  // Reached its own end, not the cap's.
  const reachedEnd = state.time >= naturalEnd()
  if (fault === null && reachedEnd)
    stages.push({
      kind: 'incomeCurve',
      id: 'income-curve',
      reachedAtSec: state.time,
      durationSec: state.time,
      ratioToPrevious: null,
    })
  const bought = Object.entries(purchases)
  const probe = probeFormulas(core)
  const formulas: Formulas = {
    items: { count: bought.filter(([id]) => id !== GRILL_MASTER_ID).reduce((n, [, c]) => n + c, 0), of: 1 },
    grillMaster: { count: purchases[GRILL_MASTER_ID] ?? 0, of: 1 },
    milestones: { count: milestones, of: 1 },
    ...probe,
  }
  return {
    stages,
    samples,
    stats: {
      decisions,
      purchases,
      clicks: state.clicks,
      endTime: state.time,
      stoppedEarly,
      refusedClicks,
      formulas,
      conquered: state.conquered,
      events: { started: eventCount, countered: counteredCount, byId: eventsStarted },
    },
    // An early stop is a failed run (Story 3.1), so it never counts as finished.
    finished: reachedEnd && stoppedEarly === null,
    incomeFinite,
    incomeNonDecreasing,
    fault,
  }
}
