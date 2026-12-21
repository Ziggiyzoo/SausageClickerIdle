import { ZERO, div, encodeBig, isFinite, lt, toNumber, gt } from '../core/big/index.ts'
import { GRILL_MASTER_ID, drainOutbox } from '../core/index.ts'
import type { Core, GameState } from '../core/index.ts'
import { probeFormulas } from './exercise.ts'
import type { Formulas, Stage } from './types.ts'

// The run's game state, held where the recorder and the driver both see the latest value.
export type Live = { state: GameState }
export type Ctx = { readonly entitlements: Set<string> }
export type Sample = {
  readonly t: number
  readonly cash: string
  readonly income: string
  readonly grillMaster: number
  readonly share: number
  // Cash per second from conquered locations and its part of total income, both before rival events
  // (so unlike `income` an event does not scale them); the share is 0 with no dividend or no income.
  readonly dividendIncome: string
  readonly dividendShare: number
}

// How long countered events lasted before their click countered them, over the run and by event type.
export type CounterSeconds = {
  readonly mean: number | null
  readonly max: number | null
  readonly byId: Record<string, { readonly count: number; readonly mean: number; readonly max: number }>
}

// Samples sit at powers of 10^(1/SAMPLES_PER_DECADE) seconds, so a 14-day run stays near 100 points.
const SAMPLES_PER_DECADE = 20

// What a run writes down as it goes: samples, stages, purchase and event counts, and the income checks.
// It reads `live.state` and never changes it, except that `drain` empties the outbox.
export const createRecorder = (core: Core, live: Live, ctx: Ctx, startedAt: number) => {
  const stages: Stage[] = []
  const samples: Sample[] = []
  const purchases: Record<string, number> = {}
  const eventsStarted: Record<string, number> = {}
  let eventCount = 0
  let counteredCount = 0
  // One event runs at a time, so the last start is the one a counter ends.
  let startedEventAt = 0
  const counterTimes: Record<string, { count: number; sum: number; max: number }> = {}
  let milestones = 0
  let nextSample = 1
  let lastIncome = core.derive(live.state, ctx).incomeBeforeEvents
  let incomeNonDecreasing = true
  let incomeFinite = true
  let firstBought = false
  // The location whose win has a stage, and whether the region has one.
  let wonKey: string | null = null
  let regionDone = false

  const sample = () => {
    const state = live.state
    const d = core.derive(state, ctx)
    samples.push({
      t: state.time,
      cash: encodeBig(state.cash),
      income: encodeBig(d.incomePerSecond),
      grillMaster: state.grillMaster,
      share: core.rival.share(state, ctx),
      dividendIncome: encodeBig(d.dividendIncome),
      // Both sides are before events, so a rival event does not move the ratio.
      dividendShare: gt(d.incomeBeforeEvents, ZERO) ? toNumber(div(d.dividendIncome, d.incomeBeforeEvents)) : 0,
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
  // Milestone events are counted as they are emitted; income is checked after every change.
  // The income-curve check is per location (D25): Move on resets income to 0, and that is not a
  // decrease. It reads income before timed event effects, so an event that cuts income is not a fall.
  const track = () => {
    drain()
    const state = live.state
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

  // After Move on income starts again at 0; that is a new location, not a fall.
  const rebaseIncome = () => {
    lastIncome = core.derive(live.state, ctx).incomeBeforeEvents
  }
  // Called after a successful buy, before `track`.
  const notePurchase = (item: string) => {
    purchases[item] = (purchases[item] ?? 0) + 1
    if (!firstBought) {
      firstBought = true
      stages.push({
        kind: 'firstPurchase',
        id: item,
        reachedAtSec: live.state.time,
        durationSec: live.state.time,
        ratioToPrevious: null,
      })
    }
  }
  const finishSamples = () => {
    if (samples[samples.length - 1]!.t !== live.state.time) sample()
  }
  const noteIncomeCurve = () => {
    stages.push({
      kind: 'incomeCurve',
      id: 'income-curve',
      reachedAtSec: live.state.time,
      durationSec: live.state.time,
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
      items: { count: bought.filter(([id]) => id !== GRILL_MASTER_ID).reduce((n, [, c]) => n + c, 0), of: 1 },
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
    incomeFlags: () => ({ incomeFinite, incomeNonDecreasing }),
  }
}
export type Recorder = ReturnType<typeof createRecorder>
