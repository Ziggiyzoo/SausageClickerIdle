import {
  TOLERANCE,
  profileGroups as phase1ProfileGroups,
  stageDefs as phase1StageDefs,
} from '../data/targets/phase1.ts'
import type { Bounds, Target } from '../data/targets/phase1.ts'
import type { ExpectedStage } from '../data/targets/phase2.ts'
import type { Formulas, Stage } from './types.ts'

// What a run offers the evaluator.
export type RunFacts = {
  readonly stages: readonly Stage[]
  // The run reached the end of its window inside --max-sim-days.
  readonly finished: boolean
  // Why the run stopped before the end of its window, when it did; names the cause no-stall reports.
  readonly stoppedEarly?: string | null
  readonly incomeFinite: boolean
  readonly incomeNonDecreasing: boolean
  readonly formulas: Formulas
  // False when region 1 has under three locations: the dividend window skips its first and last, so the
  // stage can never be made. Absent means the shipped shape.
  readonly regionHasDividendWindow?: boolean
  // False when the paired run never completed region 1, so the move-on ratio had nothing to compare with.
  readonly partnerCompletedRegion?: boolean
  // Trap: regionPlaySeconds is game-clock time; a profile's stage time is wall clock, mostly time away.
  readonly regionPlaySeconds?: number | null
  readonly endIncomePerSecond?: number | null
}

// `pass (tolerance)` is a pass that needs the tolerance (D35): between the nominal and the effective bound.
export type TargetStatus = 'pass' | 'pass (tolerance)' | 'fail' | 'not-yet-available'
export type TargetResult = {
  readonly id: string
  readonly description: string
  readonly type: Target['type']
  readonly unit: string
  readonly status: TargetStatus
  readonly nominal: Bounds
  readonly effective: Bounds
  readonly actual: number | null
  readonly detail: string
}
export type StageStatus = {
  readonly kind: ExpectedStage['kind']
  readonly status: 'reached' | 'not-yet-available'
  readonly requiredAtPhase1Exit: boolean
}
export type Evaluation = {
  readonly targets: TargetResult[]
  readonly stageStatus: StageStatus[]
  readonly reasons: string[]
  readonly verdict: 'pass' | 'fail'
}

// A lower bound passes down to lo * (1 - tolerance), an upper bound up to hi * (1 + tolerance).
// Trap: 0.1 * 0.9 is 0.09000000000000001 in floating point, which would fail the documented
// effective bound of 0.09; rounding to 12 significant digits removes only that noise.
const tidy = (x: number): number => Number(x.toPrecision(12))
export const widen = (b: Bounds, tolerance: number): Bounds => ({
  ...(b.min === undefined ? {} : { min: tidy(b.min * (1 - tolerance)) }),
  ...(b.max === undefined ? {} : { max: tidy(b.max * (1 + tolerance)) }),
})
const within = (value: number, b: Bounds): boolean =>
  (b.min === undefined || value >= b.min) && (b.max === undefined || value <= b.max)

const describe = (b: Bounds): string => {
  if (b.min !== undefined && b.max !== undefined) return `${b.min} to ${b.max}`
  return b.max !== undefined ? `at most ${b.max}` : `at least ${b.min ?? 'n/a'}`
}

const ofKind = (stages: readonly Stage[], kind: string): Stage[] => stages.filter((s) => s.kind === kind)

// The largest duration ratio between consecutive stages of one kind (location to location, region
// to region); null when no kind has two stages.
const stallRatio = (stages: readonly Stage[]): number | null => {
  let worst: number | null = null
  for (const kind of ['location', 'region']) {
    const list = ofKind(stages, kind)
    for (let i = 1; i < list.length; i++) {
      const before = list[i - 1]!.durationSec
      const now = list[i]!.durationSec
      // A zero-length previous stage makes any longer stage a stall; two zero-length ones are no ratio.
      const ratio = before > 0 ? now / before : now > 0 ? Infinity : null
      if (ratio === null) continue
      if (worst === null || ratio > worst) worst = ratio
    }
  }
  return worst
}

type Measured = { actual: number | null; detail?: string; failure?: string }

const measure = (target: Target, facts: RunFacts, group: string): Measured => {
  const { stages } = facts
  switch (target.measure) {
    case 'firstLocationWin':
      return { actual: ofKind(stages, 'location')[0]?.reachedAtSec ?? null }
    case 'firstRegionComplete':
      return { actual: ofKind(stages, 'region')[0]?.reachedAtSec ?? null }
    case 'locationArrivalToWin': {
      const d = ofKind(stages, 'location').map((s) => s.durationSec)
      return { actual: d.length === 0 ? null : Math.max(...d) }
    }
    case 'dividendShare':
      return { actual: ofKind(stages, 'dividend')[0]?.value ?? null }
    case 'moveOnRatio':
      return { actual: ofKind(stages, 'moveOn')[0]?.value ?? null }
    case 'stallRatio':
      return { actual: stallRatio(stages) }
    case 'regionPlaySeconds': {
      const seconds = facts.regionPlaySeconds ?? null
      return seconds === null
        ? { actual: null, failure: 'region 1 was not completed, so its time has no value to hold to the band' }
        : { actual: seconds }
    }
    case 'endIncome': {
      const income = facts.endIncomePerSecond ?? null
      return income === null
        ? { actual: null, failure: 'the run has no sample, so its end income has no value to hold to the band' }
        : { actual: income }
    }
    case 'milestone1000':
      return { actual: ofKind(stages, 'milestone1000')[0]?.reachedAtSec ?? null }
    case 'noStall':
      if (facts.finished) return { actual: null }
      return {
        actual: null,
        failure:
          facts.stoppedEarly == null
            ? 'the run did not finish within --max-sim-days'
            : `the run stopped early (${facts.stoppedEarly}) before reaching its horizon`,
      }
    case 'incomeCurve': {
      const first = ofKind(stages, 'firstPurchase')[0]
      const problems: string[] = []
      if (first === undefined) problems.push('no purchase was made')
      if (ofKind(stages, 'incomeCurve').length === 0) problems.push('the run did not reach the horizon')
      if (!facts.incomeFinite) problems.push('income was not finite')
      if (!facts.incomeNonDecreasing) problems.push('income was not non-decreasing')
      for (const name of target.requiredFormulas?.[group] ?? []) {
        const f = facts.formulas[name]
        if (f === undefined || f.count < f.of) problems.push(`formula ${name} not fully exercised`)
      }
      return { actual: first?.reachedAtSec ?? null, failure: problems.length > 0 ? problems.join('; ') : undefined }
    }
  }
}

// Pure: the same facts always give the same results. Targets without a producer are
// not-yet-available and fail only an exit run (H-1).
export const evaluate = (input: {
  targets: readonly Target[]
  profile: string
  facts: RunFacts
  phaseExit: boolean
  phase?: number
  profileGroups?: Readonly<Record<string, string>>
  stageDefs?: readonly ExpectedStage[]
  tolerance?: number
}): Evaluation => {
  const { phase = 1, profileGroups = phase1ProfileGroups } = input
  const stageDefs: readonly ExpectedStage[] = input.stageDefs ?? phase1StageDefs
  const tolerance = input.tolerance ?? TOLERANCE
  const group = Object.hasOwn(profileGroups, input.profile) ? profileGroups[input.profile]! : null
  const produced = new Set(input.facts.stages.map((s) => s.kind))
  const results: TargetResult[] = []
  if (group !== null) {
    for (const target of input.targets) {
      const nominal = Object.hasOwn(target.profiles, group) ? target.profiles[group]! : undefined
      if (nominal === undefined) continue
      // A regression band is exact: it already carries its own 25% margin (P5), so the 10% would widen it twice.
      const effective = widen(nominal, target.tolerance ?? tolerance)
      const base = {
        id: target.id,
        description: target.description,
        type: target.type,
        unit: target.unit,
        nominal,
        effective,
      }
      const m = measure(target, input.facts, group)
      // The income curve is a check on a stage the run always makes when it finishes: a run that
      // did not is a failure, not an absence.
      const stageAbsent = target.stage !== null && !produced.has(target.stage)
      const nothingToCompare =
        target.stage === null && m.actual === null && m.failure === undefined && target.type !== 'check'
      if (target.measure !== 'incomeCurve' && (stageAbsent || nothingToCompare)) {
        results.push({ ...base, status: 'not-yet-available', actual: null, detail: 'no producer for this stage yet' })
        continue
      }
      // The stage is there but gave no number: a producer bug, not an absence.
      if (target.measure !== 'incomeCurve' && m.actual === null && target.stage !== null && m.failure === undefined) {
        results.push({ ...base, status: 'fail', actual: null, detail: 'stage produced without a measurement' })
        continue
      }
      if (m.failure !== undefined) {
        results.push({ ...base, status: 'fail', actual: m.actual, detail: m.failure })
        continue
      }
      // Only the stall ratio is unbounded on purpose (a zero-length previous stage); anywhere else a
      // non-finite number is a producer bug, and JSON would turn it into null.
      const unbounded = target.measure === 'stallRatio' && m.actual === Infinity
      if (m.actual !== null && !Number.isFinite(m.actual) && !unbounded) {
        results.push({ ...base, status: 'fail', actual: null, detail: 'non-finite measurement' })
        continue
      }
      const ok = m.actual === null || within(m.actual, effective)
      const onTolerance = ok && m.actual !== null && !within(m.actual, nominal)
      // JSON turns Infinity into null, which would hide the worst stall; report the largest finite number.
      results.push({
        ...base,
        status: !ok ? 'fail' : onTolerance ? 'pass (tolerance)' : 'pass',
        actual: unbounded ? Number.MAX_VALUE : m.actual,
        detail: ok
          ? ''
          : `outside the effective bounds${unbounded ? ' (the previous stage had zero length, so the ratio is unbounded)' : ''}`,
      })
    }
  }
  const stageStatus: StageStatus[] = stageDefs.map((d) => {
    const reached = input.facts.stages.some(
      (stage) => stage.kind === d.kind && (d.id === undefined || stage.id === d.id),
    )
    return {
      kind: d.kind,
      status: reached ? 'reached' : 'not-yet-available',
      requiredAtPhase1Exit: d.requiredAtPhase1Exit,
    }
  })
  const reasons: string[] = []
  for (const r of results)
    if (r.status === 'fail')
      reasons.push(
        `target ${r.id} failed: ${r.detail}` +
          (r.actual !== null && r.detail.startsWith('outside')
            ? ` (actual ${Number(r.actual.toPrecision(6))} ${r.unit}, effective ${describe(r.effective)})`
            : ''),
      )
  // Only the targets this profile carries are asked, so the held profile is not asked for a dividend stage.
  // A run that never completed region 1 (a short window, or one that stopped) had no reason to make the stage:
  // no-stall and the region targets speak for it. An exit run reports the same absence through its stage rule below.
  if (!input.phaseExit && produced.has('region'))
    for (const r of results) {
      const stage = input.targets.find((t) => t.id === r.id)?.stage
      if (r.status !== 'not-yet-available' || !stageDefs.some((d) => d.kind === stage && d.failsIfAbsent)) continue
      if (stage === 'dividend' && input.facts.regionHasDividendWindow === false) continue
      reasons.push(
        stage === 'moveOn' && input.facts.partnerCompletedRegion === false
          ? `target ${r.id} cannot be measured: the paired run did not complete region 1`
          : `target ${r.id} cannot be measured: the ${stage} stage has a producer and this run made none`,
      )
    }
  // An exit run needs no target group: a profile with none must not pass it vacuously.
  if (input.phaseExit) {
    const exit = `Phase ${phase} exit`
    for (const [i, s] of stageStatus.entries()) {
      const { groups, id } = stageDefs[i]!
      if (groups !== undefined && (group === null || !groups.includes(group))) continue
      if (s.requiredAtPhase1Exit && s.status === 'not-yet-available') {
        const stage = id === undefined ? s.kind : `${s.kind} ${id}`
        reasons.push(
          `stage ${stage} is required at the ${exit} and is not-yet-available (${phase === 1 ? 'H-1' : 'H-6'})`,
        )
      }
    }
    // A stall check that had nothing to compare would otherwise pass the exit run unseen: no stage
    // stands behind it, so the stage rule above cannot catch it.
    for (const r of results)
      if (r.status === 'not-yet-available' && input.targets.find((t) => t.id === r.id)?.measure === 'stallRatio')
        reasons.push(
          `target ${r.id} cannot be measured: it needs two stages of one kind to compare, and the ${exit} requires it`,
        )
  }
  return { targets: results, stageStatus, reasons, verdict: reasons.length === 0 ? 'pass' : 'fail' }
}
