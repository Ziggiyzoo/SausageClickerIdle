import { ZERO, add, div, encodeBig, fromNumber, gt, isFinite, lt, mul, toNumber } from '../core/big/index.ts'
import {
  DIVIDEND_PURCHASE_KEY,
  FRANCHISE_PURCHASE_KEY,
  GRILL_MASTER_ID,
  NIGHT_SHIFT_PURCHASE_KEY,
  drainOutbox,
} from '../core/index.ts'
import type { Core, GameState } from '../core/index.ts'
import { probeFormulas } from './exercise.ts'
import { PHASE_1, phaseWinCheck } from './phases.ts'
import type { Formulas, Stage } from './types.ts'

// The run's game state, held where the recorder and the driver both see the latest value.
export type Live = { state: GameState }
export type Sample = {
  readonly t: number
  readonly cash: string
  readonly income: string
  readonly grillMaster: number
  readonly share: number
  // Both are before rival events, unlike `income` (after them): dividendIncome / income can exceed 1
  // while a `yours` event runs. The share divides by income before events, so it is not scaled by one.
  readonly dividendIncome: string
  readonly dividendShare: number
  readonly shares: string
  readonly sharesEarned: string
  readonly sharesPerSecond: string
}

// How long countered events lasted before their click countered them, over the run and by event type.
export type CounterSeconds = {
  readonly mean: number | null
  readonly max: number | null
  readonly byId: Record<string, { readonly count: number; readonly mean: number; readonly max: number }>
}

// How the bot's dividend upgrades are counted in `purchases` (one key, not per place), apart from items so
// the items formula is not credited for them. Config reserves the key, so no item id can collide with it.
export const DIVIDEND_PURCHASE = DIVIDEND_PURCHASE_KEY
// Likewise for Franchise upgrades, which are bought with Shares and are not items either.
export const FRANCHISE_PURCHASE = FRANCHISE_PURCHASE_KEY
export const NIGHT_SHIFT_PURCHASE = NIGHT_SHIFT_PURCHASE_KEY

type NightShiftPurchaseStage = Stage & { readonly reportOnly: true; readonly reachedAtGameSec: number }

export const isNightShiftPurchaseStage = (stage: Stage): stage is NightShiftPurchaseStage =>
  stage.kind === 'firstPurchase' &&
  stage.id === NIGHT_SHIFT_PURCHASE &&
  'reportOnly' in stage &&
  stage.reportOnly === true &&
  stage.reachedAtGameSec !== undefined

// The window skips a region's first and last location, so it needs a location between them.
export const hasDividendWindow = (locations: number): boolean => locations - 2 >= 1

// Samples sit at powers of 10^(1/SAMPLES_PER_DECADE) seconds, so a 14-day run stays near 100 points.
const SAMPLES_PER_DECADE = 20

// What a run writes down as it goes: samples, stages, purchase and event counts, and the income checks.
// It reads `live.state` and never changes it, except that `drain` empties the outbox. The entitlement context is read
// from the core at each use, so a set that changes mid-run is the one derive sees (Story 6.5 deferral).
//
// Stage times are on the wall clock: the game clock plus the seconds spent away (`noteAway`). The settle leaves `time`
// alone and moves `arrivedAt` and `win.heldSince` back, so neither is a timestamp after an absence; both are read here
// before a settle can shift them (`track` runs just before the player leaves) and dated with the away total of that
// moment. Samples stay on the game clock. With no absence the wall clock is the game clock exactly.
// Standalone callers default to Phase 1. Later-phase callers must pass their phase's predicate.
export const createRecorder = (core: Core, live: Live, startedAt: number, phaseWin = phaseWinCheck(core, PHASE_1)) => {
  const context = () => core.context()
  const stages: Stage[] = []
  const samples: Sample[] = []
  // No prototype: an item id such as `constructor` matches the id pattern and must start at 0.
  const purchases: Record<string, number> = Object.create(null)
  const eventsStarted: Record<string, number> = {}
  let eventCount = 0
  let counteredCount = 0
  // One event runs at a time, so the last start is the one a counter ends.
  let startedEventAt = 0
  const counterTimes: Record<string, { count: number; sum: number; max: number }> = {}
  let milestones = 0
  let nextSample = 1
  let lastIncome = core.derive(live.state, context()).incomeBeforeEvents
  let incomeNonDecreasing = true
  let incomeFinite = true
  let firstBought = false
  // Holding after a win keeps the same location and must not record a second completion.
  let wonKey: string | null = null
  // The dividend window (D21): the money earned in every location of a region except its first and last,
  // as dividend income and total income summed over time. Income before events changes only through an
  // action (each ends in `track`) or Move on, so the figures at the last `track` held until now.
  let lastTime = startedAt
  let lastRegion = live.state.region
  let lastLocation = live.state.location
  const initial = core.derive(live.state, context())
  let lastDividend = initial.dividendIncome
  let lastTotal = initial.incomeBeforeEvents
  let windowDividend = ZERO
  let windowTotal = ZERO
  let windowStart: number | null = null
  const dividendDone = new Set<number>()
  let awayTotal = 0
  let absences = 0
  const wall = (gameSeconds: number): number => gameSeconds + awayTotal
  const elapsedTime = (at: number) => ({
    reachedAtSec: wall(at) - startedAt,
    reachedAtGameSec: at - startedAt,
    // The report knows whether the profile has a schedule before its first absence.
    sessionIndex: absences === 0 ? null : absences + 1,
  })
  // The arrival is dated when the location is first seen, before any settle can move `arrivedAt`.
  let arrivalKey = `${live.state.region}.${live.state.location}`
  let arrivalWall = live.state.arrivedAt
  let regionArrivalWall = startedAt
  let regionPlaySeconds: number | null = null

  const sample = () => {
    const state = live.state
    const d = core.derive(state, context())
    samples.push({
      t: state.time,
      cash: encodeBig(state.cash),
      income: encodeBig(d.incomePerSecond),
      grillMaster: state.grillMaster,
      share: core.rival.share(state, context()),
      dividendIncome: encodeBig(d.dividendIncome),
      dividendShare: gt(d.incomeBeforeEvents, ZERO) ? toNumber(div(d.dividendIncome, d.incomeBeforeEvents)) : 0,
      shares: encodeBig(state.shares),
      sharesEarned: encodeBig(state.sharesEarned),
      sharesPerSecond: encodeBig(d.sharesPerSecond),
    })
  }
  const sampleDue = () => {
    if (live.state.time < nextSample) return
    sample()
    while (nextSample <= live.state.time) nextSample *= 10 ** (1 / SAMPLES_PER_DECADE)
  }

  // Counts what the outbox holds and empties it. A long wait drains per slice: every boundary copies
  // the outbox, so two million undrained click events would make each one cost a copy of them all.
  const drain = () => {
    const drained = drainOutbox(live.state)
    live.state = drained.state
    for (const e of drained.events) {
      if (e.type === 'milestone') milestones++
      if (e.type === 'eventCountered') {
        counteredCount++
        const seconds = e.at - startedEventAt
        const t = (counterTimes[e.id] ??= { count: 0, sum: 0, max: 0 })
        t.count++
        t.sum += seconds
        t.max = Math.max(t.max, seconds)
      }
      if (e.type === 'eventStart') {
        startedEventAt = e.at
        eventCount++
        eventsStarted[e.id] = (eventsStarted[e.id] ?? 0) + 1
      }
    }
  }
  const trackDividendWindow = (state: GameState, derived: ReturnType<Core['derive']>) => {
    const locations = core.config.regions[lastRegion]?.locations.length ?? 0
    const first = 1
    const last = locations - 2
    if (lastLocation >= first && lastLocation <= last && !dividendDone.has(lastRegion)) {
      const dt = fromNumber(state.time - lastTime)
      windowDividend = add(windowDividend, mul(lastDividend, dt))
      windowTotal = add(windowTotal, mul(lastTotal, dt))
    }
    if (state.region === lastRegion && state.location === first && lastLocation < first && windowStart === null)
      windowStart = arrivalWall
    // A region of fewer than three locations has no window.
    if (last >= first && lastLocation === last && (state.region !== lastRegion || state.location > last)) {
      if (!dividendDone.has(lastRegion) && windowStart !== null) {
        dividendDone.add(lastRegion)
        const closing = { dividend: windowDividend, total: windowTotal, start: windowStart }
        windowDividend = ZERO
        windowTotal = ZERO
        windowStart = null
        stages.push({
          kind: 'dividend',
          id: `${lastRegion + 1}`,
          reachedAtSec: wall(state.time),
          durationSec: wall(state.time) - closing.start,
          ratioToPrevious: null,
          value: gt(closing.total, ZERO) ? toNumber(div(closing.dividend, closing.total)) : 0,
        })
      }
    }
    lastTime = state.time
    lastRegion = state.region
    lastLocation = state.location
    lastDividend = derived.dividendIncome
    lastTotal = derived.incomeBeforeEvents
  }
  // Milestone events are counted as they are emitted; income is checked after every change.
  // The income-curve check is per location (D25): Move on resets income to 0, and that is not a
  // decrease. It reads income before timed event effects, so an event that cuts income is not a fall.
  const track = () => {
    drain()
    const state = live.state
    const arrival = `${state.region}.${state.location}`
    if (arrival !== arrivalKey) {
      arrivalKey = arrival
      arrivalWall = wall(state.arrivedAt)
      if (state.region !== lastRegion) regionArrivalWall = arrivalWall
    }
    const derived = core.derive(state, context())
    trackDividendWindow(state, derived)
    const income = derived.incomeBeforeEvents
    if (!isFinite(income) || !isFinite(derived.incomePerSecond)) incomeFinite = false
    else if (lt(income, lastIncome)) incomeNonDecreasing = false
    lastIncome = income
    if (state.win !== null && wonKey !== arrival) {
      wonKey = arrival
      const at = state.win.heldSince
      const timing = elapsedTime(at)
      stages.push({
        kind: 'location',
        id: `${state.region + 1}.${state.location + 1}`,
        ...timing,
        durationSec: wall(at) - arrivalWall,
        ratioToPrevious: null,
      })
      if (state.location === core.config.regions[state.region]!.locations.length - 1) {
        if (state.region === 0) regionPlaySeconds = timing.reachedAtGameSec
        stages.push({
          kind: 'region',
          id: `${state.region + 1}`,
          ...timing,
          durationSec: wall(at) - regionArrivalWall,
          ratioToPrevious: null,
        })
      }
      if (state.region + 1 === core.config.dimensionUnlockRegion && phaseWin(state) !== null) {
        stages.push({
          kind: 'dimension',
          id: '1',
          ...timing,
          durationSec: timing.reachedAtSec,
          ratioToPrevious: null,
        })
      }
    }
  }

  // After Move on income starts again at 0; that is a new location, not a fall.
  const rebaseIncome = () => {
    lastIncome = core.derive(live.state, context()).incomeBeforeEvents
  }
  // Called after a successful buy, before `track`.
  const notePurchase = (item: string) => {
    purchases[item] = (purchases[item] ?? 0) + 1
    if (!firstBought) {
      firstBought = true
      stages.push({
        kind: 'firstPurchase',
        id: item,
        reachedAtSec: wall(live.state.time),
        durationSec: wall(live.state.time),
        ratioToPrevious: null,
      })
    }
    if (item === NIGHT_SHIFT_PURCHASE && purchases[item] === 1) {
      const timing = elapsedTime(live.state.time)
      const stage: NightShiftPurchaseStage = {
        kind: 'firstPurchase',
        id: item,
        ...timing,
        durationSec: timing.reachedAtSec,
        ratioToPrevious: null,
        reportOnly: true,
      }
      stages.push(stage)
    }
  }
  const finishSamples = () => {
    if (samples[samples.length - 1]!.t !== live.state.time) sample()
  }
  const noteIncomeCurve = () => {
    stages.push({
      kind: 'incomeCurve',
      id: 'income-curve',
      reachedAtSec: wall(live.state.time),
      durationSec: wall(live.state.time),
      ratioToPrevious: null,
    })
  }
  const counterSeconds = (): CounterSeconds => {
    const byId: Record<string, { count: number; mean: number; max: number }> = {}
    let sum = 0
    let count = 0
    let max: number | null = null
    // Sorted so the report's key order does not depend on which event came first.
    for (const id of Object.keys(counterTimes).sort()) {
      const t = counterTimes[id]!
      byId[id] = { count: t.count, mean: t.sum / t.count, max: t.max }
      sum += t.sum
      count += t.count
      max = max === null ? t.max : Math.max(max, t.max)
    }
    return { mean: count === 0 ? null : sum / count, max, byId }
  }
  const formulas = (): Formulas => {
    const bought = Object.entries(purchases)
    return {
      items: {
        count: bought
          .filter(
            ([id]) =>
              id !== GRILL_MASTER_ID &&
              id !== DIVIDEND_PURCHASE &&
              id !== FRANCHISE_PURCHASE &&
              id !== NIGHT_SHIFT_PURCHASE,
          )
          .reduce((n, [, c]) => n + c, 0),
        of: 1,
      },
      grillMaster: { count: purchases[GRILL_MASTER_ID] ?? 0, of: 1 },
      milestones: { count: milestones, of: 1 },
      ...probeFormulas(core),
    }
  }

  return {
    stages,
    samples,
    purchases,
    sample,
    sampleDue,
    drain,
    track,
    rebaseIncome,
    notePurchase,
    finishSamples,
    noteIncomeCurve,
    formulas,
    events: () => ({
      started: eventCount,
      countered: counteredCount,
      byId: eventsStarted,
      counterSeconds: counterSeconds(),
    }),
    noteAway: (seconds: number) => {
      awayTotal += seconds
      absences++
    },
    wallNow: () => wall(live.state.time),
    regionPlaySeconds: () => regionPlaySeconds,
    incomeFlags: () => ({ incomeFinite, incomeNonDecreasing }),
  }
}
export type Recorder = ReturnType<typeof createRecorder>
