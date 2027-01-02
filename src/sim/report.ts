import type { Bounds } from '../data/targets/phase1.ts'
import { decodeBig, toNumber } from '../core/big/index.ts'
import type { Core } from '../core/index.ts'
import { PHASES } from './phases.ts'
import type { PhaseTargetData } from './phases.ts'
import { hasDividendWindow, isNightShiftPurchaseStage } from './recorder.ts'
import type { Profile } from './profiles.ts'
import type { RunResult, Sample, Stage } from './run.ts'
import type { OfflineStats } from './types.ts'
import { evaluate } from './targets.ts'
import type { StageStatus, TargetResult } from './targets.ts'

// Bump when a field changes meaning; `compare` refuses to mix versions.
// 2: targets carry nominal and effective bounds; stageStatus, reasons and stats.formulas added;
// meta carries maxSimDays and phaseExit. Version 2 is not yet released, so it absorbs these.
// 3: stats.events.counterSeconds (mean, max and per-type seconds from an event's start to the click
// that countered it), so the counterFactor retune is measured; the Rival events table gains columns.
// 4: each sample carries `dividendIncome` and `dividendShare` (Story 5.1), as the owner asked for a bump
// at the next report-shape change (2026-12-18).
// 5: each sample carries `shares` and `sharesPerSecond` (Story 5.3), and the Markdown gains a Shares section.
// 6: each sample carries `sharesEarned` and `stats.franchise` holds the Franchise levels bought (Story 5.4); the Shares
// section's columns change, and `shares` now falls when the bot spends.
// 7: a run of a profile with absences carries `offline` (Story 6.6): each absence, the share it cost, the boost and x2
// earnings, and the time to region complete on the wall and game clocks. Stage times are on the wall clock (play plus
// time away), which is the game clock for every profile without an absence; the Markdown gains an Offline absences section.
// 8: `stats.achievements` holds the unlocked achievements and the counters they read at the end of a run (Story 8.1,
// owner decision OD4); the Markdown gains an Achievements section.
// 9: `stats.achievements.families` holds the unlocked thresholds of each generated family and their total (Story 8.4); the
// Achievements section gains a Family unlocks column.
// 10: a target's `status` can be `pass (tolerance)` (D35), and `mixed` and `longAbsence` carry two regression-band targets
// (post-Epic-9 balance fix, P5).
// 11: progression wins carry both clocks and the absence session. Stage statuses identify concrete stages and
// expose the per-phase `requiredAtPhaseExit` flag. Phase 2 reports the first Night Shift purchase (Story 11.2).
export const REPORT_VERSION = 11

export type Report = {
  readonly reportVersion: typeof REPORT_VERSION
  readonly meta: {
    readonly gameVersion: string
    readonly configHash: string
    readonly node: string
    readonly seed: number
    readonly profile: string
    readonly phase: number
    readonly maxSimDays: number
    readonly phaseExit: boolean
    // Present only for a run started with the auto-counter unlocked (Story 8.5), so every other report keeps its bytes.
    readonly autoCounter?: true
  }
  readonly stages: readonly Stage[]
  readonly stageStatus: readonly StageStatus[]
  readonly samples: readonly Sample[]
  readonly stats: RunResult['stats']
  // Absent from every other report, so their golden bytes stay as they were.
  readonly offline?: OfflineStats
  readonly firstNightShiftPurchase?: { readonly wallSeconds: number; readonly gameSeconds: number } | null
  readonly targets: readonly TargetResult[]
  // Why the verdict is fail: failed targets and, in an exit run, stages that are not-yet-available.
  readonly reasons: readonly string[]
  // Failures that are not a target: an early stop fails the run (owner decision, PR 33), whatever the targets say.
  readonly failures: readonly string[]
  readonly verdict: 'pass' | 'fail'
}

// Must equal the "End income" column.
const endIncome = (samples: readonly Sample[]): number | null => {
  const last = samples[samples.length - 1]
  return last === undefined ? null : toNumber(decodeBig(last.income))
}

// `startedAt` is left out on purpose: the determinism self-check compares whole reports.
export const buildReport = (input: {
  core: Core
  profile: Profile
  seed: number
  phase: number
  targetData?: PhaseTargetData
  result: RunResult
  gameVersion: string
  nodeVersion: string
  phaseExit: boolean
  maxSimDays: number
  // Whether the paired run completed region 1; left out for a profile with no pair.
  partnerCompletedRegion?: boolean
  autoCounter?: boolean
}): Report => {
  const { core, phase, profile, result } = input
  const targetData = input.targetData ?? PHASES.get(phase)?.targetData
  if (targetData === undefined) throw new Error(`No target data for phase ${phase}`)
  const stages = result.stages.filter((stage) => !isNightShiftPurchaseStage(stage))
  const firstNightShift = result.stages.find(isNightShiftPurchaseStage)
  const reportsNightShift = phase === 2 && (profile.name === 'baseline' || profile.name === 'mixed')
  const evaluation = evaluate({
    targets: targetData.targetsFor(core.config.balance),
    profileGroups: targetData.profileGroups,
    stageDefs: targetData.stageDefsFor(core.config),
    phase,
    profile: profile.name,
    facts: {
      stages,
      finished: result.finished,
      stoppedEarly: result.stats.stoppedEarly,
      incomeFinite: result.incomeFinite,
      incomeNonDecreasing: result.incomeNonDecreasing,
      formulas: result.stats.formulas,
      regionHasDividendWindow: hasDividendWindow(input.core.config.regions[0]?.locations.length ?? 0),
      regionPlaySeconds: result.offline?.regionComplete?.playSeconds ?? null,
      endIncomePerSecond: endIncome(result.samples),
      ...(input.partnerCompletedRegion === undefined ? {} : { partnerCompletedRegion: input.partnerCompletedRegion }),
    },
    phaseExit: input.phaseExit,
  })
  const failures = result.stats.stoppedEarly === null ? [] : [`stopped early: ${result.stats.stoppedEarly}`]
  return {
    reportVersion: REPORT_VERSION,
    meta: {
      gameVersion: input.gameVersion,
      configHash: input.core.configHash,
      node: input.nodeVersion,
      seed: input.seed,
      profile: profile.name,
      phase: input.phase,
      maxSimDays: input.maxSimDays,
      phaseExit: input.phaseExit,
      ...(input.autoCounter === true ? { autoCounter: true as const } : {}),
    },
    stages:
      profile.absence === undefined
        ? stages
        : stages.map((stage) => (stage.sessionIndex === null ? { ...stage, sessionIndex: 1 } : stage)),
    stageStatus: evaluation.stageStatus,
    samples: result.samples,
    stats: result.stats,
    ...(result.offline === null ? {} : { offline: result.offline }),
    ...(reportsNightShift
      ? {
          firstNightShiftPurchase:
            firstNightShift === undefined
              ? null
              : { wallSeconds: firstNightShift.reachedAtSec, gameSeconds: firstNightShift.reachedAtGameSec },
        }
      : {}),
    targets: evaluation.targets,
    reasons: evaluation.reasons,
    failures,
    verdict: evaluation.verdict === 'pass' && failures.length === 0 ? 'pass' : 'fail',
  }
}

// A profile name or stop reason may hold a pipe or newline, which would split or break a table row.
const cell = (value: string | number): string => String(value).replaceAll('|', '\\|').replace(/\r?\n/g, ' ')
const row = (cells: readonly (string | number)[]) => `| ${cells.map(cell).join(' | ')} |`
const bounds = (b: Bounds): string => {
  if (b.min !== undefined && b.max !== undefined) return `${b.min} to ${b.max}`
  if (b.max !== undefined) return `at most ${b.max}`
  if (b.min !== undefined) return `at least ${b.min}`
  return 'n/a'
}
const measured = (t: TargetResult): string =>
  typeof t.actual === 'number' && Number.isFinite(t.actual) ? `${Number(t.actual.toPrecision(6))} ${t.unit}` : 'n/a'

// One decimal place: a wall time past 1e6 s must not print in exponent form or lose its whole seconds.
const seconds = (n: number): string => String(Number(n.toFixed(1)))

const phase2Readings = (reports: readonly Report[]): string[] => {
  const readings = reports.filter((report) => report.firstNightShiftPurchase !== undefined)
  if (readings.length === 0) return []
  const lines = [
    '',
    '## Phase 2 readings',
    '',
    row(['Profile', 'Seed', 'Reading', 'Wall time (s)', 'Game time (s)', 'Session']),
    row(['---', '---', '---', '---', '---', '---']),
  ]
  for (const { meta, firstNightShiftPurchase, stages } of readings) {
    lines.push(
      row([
        meta.profile,
        meta.seed,
        'First Night Shift purchase',
        firstNightShiftPurchase ? seconds(firstNightShiftPurchase.wallSeconds) : 'never bought',
        firstNightShiftPurchase ? seconds(firstNightShiftPurchase.gameSeconds) : '—',
        '—',
      ]),
    )
    if (meta.profile === 'mixed') {
      const finish = stages.find(({ kind, id }) => kind === 'region' && id === '3')
      if (finish?.reachedAtGameSec !== undefined) {
        lines.push(
          row([
            meta.profile,
            meta.seed,
            'Region 3 finish',
            seconds(finish.reachedAtSec),
            seconds(finish.reachedAtGameSec),
            finish.sessionIndex ?? '—',
          ]),
        )
      }
    }
  }
  return lines
}

const offlineSection = (reports: readonly Report[]): string[] => {
  const away = reports.filter((r) => r.offline !== undefined)
  if (away.length === 0) return []
  const cash = (encoded: string): string => {
    const n = toNumber(decodeBig(encoded))
    return Number.isFinite(n) ? String(Number(n.toPrecision(6))) : encoded
  }
  const share = (n: number): string => (Number.isFinite(n) ? n.toFixed(4) : 'n/a')
  const lines = [
    '',
    '## Offline absences',
    '',
    'D22: these profiles have no design target; they must finish without a stall, a non-finite state or a location won while away, and stay inside their regression bands (owner placeholders, P5). Share lost is the share the rival took during the absences at RIVAL_OFFLINE_RATE. Times are on the wall clock (play plus time away); the game clock is play alone.',
    '',
    row([
      'Profile',
      'Seed',
      'Absences',
      'Away (s)',
      'Share lost',
      'Cash earned away',
      'Boost added',
      'x2 paid',
      'Region complete, wall (s)',
      'Region complete, game (s)',
    ]),
    row(['---', '---', '---', '---', '---', '---', '---', '---', '---', '---']),
  ]
  for (const r of away) {
    const o = r.offline!
    lines.push(
      row([
        r.meta.profile,
        r.meta.seed,
        o.absences.length,
        seconds(o.awaySeconds),
        share(o.shareLost),
        cash(o.cashEarned),
        cash(o.boostCashEarned),
        cash(o.welcomeBonus),
        o.regionComplete === null ? 'not complete' : seconds(o.regionComplete.wallSeconds),
        o.regionComplete === null ? 'not complete' : seconds(o.regionComplete.playSeconds),
      ]),
    )
  }
  lines.push(
    '',
    row([
      'Profile',
      'Seed',
      'Absence',
      'Left at (s)',
      'Away (s)',
      'Credited (s)',
      'Share before',
      'Share after',
      'Share lost',
      'Cash earned',
      'Boost added',
      'x2 paid',
    ]),
    row(['---', '---', '---', '---', '---', '---', '---', '---', '---', '---', '---', '---']),
  )
  for (const r of away)
    for (const [i, a] of r.offline!.absences.entries())
      lines.push(
        row([
          r.meta.profile,
          r.meta.seed,
          i + 1,
          seconds(a.leftAtSec),
          seconds(a.awaySeconds),
          seconds(a.creditedSeconds),
          share(a.shareBefore),
          share(a.shareAfter),
          share(a.shareLost),
          cash(a.cashEarned),
          cash(a.boostCashEarned),
          a.welcomeBonus === null ? 'none' : cash(a.welcomeBonus),
        ]),
      )
  return lines
}

export const toMarkdown = (reports: readonly Report[]): string => {
  const lines = ['# Balance harness report', '']
  if (reports.length === 0) return `${lines.join('\n')}No runs.\n`
  const first = reports[0]!.meta
  lines.push(
    `Config \`${first.configHash}\`, game ${first.gameVersion}, Node ${first.node}, phase ${first.phase}.`,
    '',
    row([
      'Profile',
      'Seed',
      'First purchase (s)',
      'Decisions',
      'Clicks',
      'Refused clicks',
      'End income (/s)',
      'Stopped early',
      'Verdict',
    ]),
    row(['---', '---', '---', '---', '---', '---', '---', '---', '---']),
  )
  for (const r of reports) {
    const last = r.samples[r.samples.length - 1]
    lines.push(
      row([
        r.meta.profile,
        r.meta.seed,
        r.stages.find((s) => s.kind === 'firstPurchase')?.reachedAtSec.toFixed(1) ?? 'none',
        r.stats.decisions,
        r.stats.clicks,
        r.stats.refusedClicks,
        last?.income ?? 'n/a',
        r.stats.stoppedEarly ?? 'no',
        r.verdict,
      ]),
    )
  }
  lines.push(
    '',
    '## Progression wins',
    '',
    row(['Profile', 'Seed', 'Stage', 'Wall time (s)', 'Game time (s)', 'Session']),
    row(['---', '---', '---', '---', '---', '---']),
  )
  for (const r of reports) {
    for (const s of r.stages) {
      if (s.reachedAtGameSec === undefined) continue
      lines.push(
        row([
          r.meta.profile,
          r.meta.seed,
          `${s.kind} ${s.id}`,
          seconds(s.reachedAtSec),
          seconds(s.reachedAtGameSec),
          s.sessionIndex ?? '—',
        ]),
      )
    }
  }
  lines.push(...phase2Readings(reports))
  lines.push(
    '',
    '## Targets',
    '',
    'A target with no producer yet is not-yet-available. A missing stage can fail a run if that stage is expected. A result between the nominal and effective bounds is shown as pass (tolerance) and needs an owner decision (D35).',
    '',
    row(['Profile', 'Seed', 'Target', 'Status', 'Nominal', 'Effective', 'Measured']),
    row(['---', '---', '---', '---', '---', '---', '---']),
  )
  for (const r of reports)
    for (const t of r.targets)
      lines.push(
        row([r.meta.profile, r.meta.seed, t.id, t.status, bounds(t.nominal), bounds(t.effective), measured(t)]),
      )
  lines.push(
    '',
    '## Formulas exercised',
    '',
    'Items, Grill Master and milestones are counted from play. Click cap and signature effects are probed on the real core (level 1000 is out of reach by play, R-02).',
    '',
    row(['Profile', 'Seed', 'Items', 'Grill Master', 'Click cap', 'Milestones', 'Signature effects']),
    row(['---', '---', '---', '---', '---', '---', '---']),
  )
  const count = (r: Report, name: string): string => {
    const f = r.stats.formulas[name]
    return f === undefined ? 'n/a' : f.of > 1 ? `${f.count}/${f.of}` : String(f.count)
  }
  for (const r of reports)
    lines.push(
      row([
        r.meta.profile,
        r.meta.seed,
        ...['items', 'grillMaster', 'clickCap', 'milestones', 'signatureEffects'].map((n) => count(r, n)),
      ]),
    )
  lines.push(
    '',
    '## Market share',
    '',
    "Share of the current location against its rival; the full series is in the JSON report. The highest sampled share is the largest of the log-spaced samples, so it can sit below the true peak; each location's exact peak is in the Dominance table.",
    '',
    row(['Profile', 'Seed', 'End share', 'Highest sampled share']),
    row(['---', '---', '---', '---']),
  )
  const shares = (r: Report) => r.samples.map((s) => s.share)
  const fixed = (n: number | undefined) => (typeof n === 'number' && Number.isFinite(n) ? n.toFixed(4) : 'n/a')
  for (const r of reports)
    lines.push(
      row([
        r.meta.profile,
        r.meta.seed,
        fixed(shares(r).at(-1)),
        fixed(shares(r).length > 0 ? Math.max(...shares(r)) : undefined),
      ]),
    )
  lines.push(
    '',
    '## Shares',
    '',
    'Shares held (after the bot spends them on the Franchise) and every Share earned, the rate at the end of each run from the conquered locations, and the Franchise levels the bot bought; the full series is in the JSON report.',
    '',
    row(['Profile', 'Seed', 'End Shares held', 'End Shares earned', 'End Shares per second', 'Franchise levels']),
    row(['---', '---', '---', '---', '---', '---']),
  )
  // Past double range the number is Infinity, so the encoded form is printed instead.
  const figure = (encoded: string | undefined) => {
    if (encoded === undefined) return 'n/a'
    const n = toNumber(decodeBig(encoded))
    return Number.isFinite(n) ? Number(n.toPrecision(6)) : encoded
  }
  for (const r of reports) {
    const end = r.samples.at(-1)
    const levels = Object.entries(r.stats.franchise)
      .filter(([, n]) => n > 0)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([id, n]) => `${id} ${n}`)
    lines.push(
      row([
        r.meta.profile,
        r.meta.seed,
        figure(end?.shares),
        figure(end?.sharesEarned),
        figure(end?.sharesPerSecond),
        levels.length === 0 ? 'none' : levels.join(', '),
      ]),
    )
  }
  lines.push(
    '',
    '## Rival events',
    '',
    "Events that started in each run, how many of them clicks countered (ended early), the seconds from an event's start to the countering click (countered events only; late by at most 0.25 s), and the events by type. Seeds change when events start, which changes the whole run.",
    '',
    row([
      'Profile',
      'Seed',
      'Started',
      'Countered',
      'Mean s to counter',
      'Max s to counter',
      'By type',
      'Mean s to counter by type',
    ]),
    row(['---', '---', '---', '---', '---', '---', '---', '---']),
  )
  for (const r of reports) {
    const { started, countered, byId, counterSeconds } = r.stats.events
    const byName = <T>(entries: Record<string, T>) => Object.entries(entries).sort(([a], [b]) => (a < b ? -1 : 1))
    const list = (items: readonly string[]) => (items.length === 0 ? 'none' : items.join(', '))
    const seconds = (n: number | null) => (n === null ? 'n/a' : Number(n.toPrecision(4)))
    lines.push(
      row([
        r.meta.profile,
        r.meta.seed,
        started,
        countered,
        seconds(counterSeconds.mean),
        seconds(counterSeconds.max),
        list(byName(byId).map(([id, n]) => `${id} ${n}`)),
        list(byName(counterSeconds.byId).map(([id, t]) => `${id} ${seconds(t.mean)}`)),
      ]),
    )
  }
  lines.push(
    '',
    '## Dominance',
    '',
    'Each location conquered: the peak share and the seconds held after the win, and what they earn. The last location of the region is conquered at its win and held 0 s.',
    '',
    row(['Profile', 'Seed', 'Location', 'Peak share', 'Held (s)', 'Dominance', 'Start dividend', 'Shares bonus']),
    row(['---', '---', '---', '---', '---', '---', '---', '---']),
  )
  for (const r of reports) {
    const { conquered } = r.stats
    if (conquered.length === 0) lines.push(row([r.meta.profile, r.meta.seed, 'none', '-', '-', '-', '-', '-']))
    for (const c of conquered)
      lines.push(
        row([
          r.meta.profile,
          r.meta.seed,
          `${c.region + 1}.${c.location + 1}`,
          fixed(c.peakShare),
          Number(c.secondsHeld.toPrecision(6)),
          fixed(c.dominance),
          fixed(c.startDividendPct),
          fixed(c.dominanceBonus),
        ]),
      )
  }
  lines.push(
    '',
    '## Achievements',
    '',
    'Achievements unlocked of those in the config, the generated family unlocks (Story 8.4), and the counters they read at the end of each run (Story 8.1).',
    '',
    row([
      'Profile',
      'Seed',
      'Unlocked',
      'Total',
      'Clicks',
      'Events countered',
      'Customers served',
      'Locations conquered',
      'Cash earned',
      'Shares earned',
      'Highest income (/s)',
      'Family unlocks',
    ]),
    row(['---', '---', '---', '---', '---', '---', '---', '---', '---', '---', '---', '---']),
  )
  for (const r of reports) {
    const a = r.stats.achievements
    lines.push(
      row([
        r.meta.profile,
        r.meta.seed,
        a.unlocked,
        a.total,
        a.counters.clicks,
        a.counters.eventsCountered,
        a.counters.customersServed,
        a.counters.locationsConquered,
        figure(a.counters.cashEarned),
        figure(a.counters.sharesEarned),
        figure(a.counters.highestIncomePerSecond),
        a.families.total,
      ]),
    )
  }
  lines.push(...offlineSection(reports))
  const failing = reports.filter((r) => r.failures.length > 0 || r.reasons.length > 0)
  if (failing.length > 0) {
    lines.push('', '## Failures', '')
    for (const r of failing)
      for (const reason of [...r.failures, ...r.reasons])
        lines.push(`- ${cell(r.meta.profile)} seed ${r.meta.seed}: ${cell(reason)}`)
  }
  const overall = reports.every((r) => r.verdict === 'pass') ? 'pass' : 'fail'
  lines.push('', `Overall verdict: ${overall}`, '')
  return lines.join('\n')
}
