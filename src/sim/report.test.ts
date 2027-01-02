import { describe, expect, it } from 'vitest'
import { encodeBig } from '../core/big/index.ts'
import { applyOverrides, createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { PHASES } from './phases.ts'
import { PROFILES } from './profiles.ts'
import { createRecorder, NIGHT_SHIFT_PURCHASE } from './recorder.ts'
import { buildReport, toMarkdown } from './report.ts'
import { runOne } from './run.ts'
import type { Stage } from './types.ts'

const core = createCore(config)
const report = () =>
  buildReport({
    core,
    profile: PROFILES.active!,
    seed: 2,
    phase: 1,
    result: runOne(core, PROFILES.active!, 2, { endTime: 300 }),
    gameVersion: '0.0.0',
    nodeVersion: 'v26.0.0',
    phaseExit: false,
    maxSimDays: 14,
  })

describe('report dividend guard', () => {
  const region = { kind: 'region' as const, id: '1', reachedAtSec: 4000, durationSec: 4000, ratioToPrevious: null }
  const reasonsFor = (locations: number): string => {
    const shipped = config.regions[0]!
    const c = createCore({
      ...config,
      regions: [{ ...shipped, locations: shipped.locations.slice(0, locations) }, ...config.regions.slice(1)],
    })
    const result = runOne(c, PROFILES.idle!, 2, { endTime: 300 })
    const input = {
      core: c,
      profile: PROFILES.idle!,
      seed: 2,
      phase: 1,
      gameVersion: '0.0.0',
      nodeVersion: 'v26',
      phaseExit: false,
      maxSimDays: 14,
    }
    return buildReport({ ...input, result: { ...result, stages: [...result.stages, region] } }).reasons.join('\n')
  }

  it('asks a completed region 1 of three or more locations for the dividend stage, and a shorter one not', () => {
    expect(reasonsFor(3)).toMatch(/dividend-band cannot be measured/)
    expect(reasonsFor(2)).not.toMatch(/dividend-band cannot be measured/)
  })
})

describe('achievement counts in the report (Story 8.1, OD4)', () => {
  const withList = createCore({
    ...config,
    achievements: [
      { id: 'first-click', name: 'First click', condition: { kind: 'counter', counter: 'clicks', threshold: 1 } },
      { id: 'never', name: 'Never', condition: { kind: 'counter', counter: 'eventsCountered', threshold: 1_000_000 } },
    ],
  })
  const reportOf = (c: typeof core) =>
    buildReport({
      core: c,
      profile: PROFILES.active!,
      seed: 2,
      phase: 1,
      result: runOne(c, PROFILES.active!, 2, { endTime: 300 }),
      gameVersion: '0.0.0',
      nodeVersion: 'v26.0.0',
      phaseExit: false,
      maxSimDays: 14,
    })

  it('counts the unlocked achievements, names them and carries each counter as the run ended', () => {
    const c = withList
    const result = runOne(c, PROFILES.active!, 2, { endTime: 300 })
    const r = buildReport({
      core: c,
      profile: PROFILES.active!,
      seed: 2,
      phase: 1,
      result,
      gameVersion: '0.0.0',
      nodeVersion: 'v26.0.0',
      phaseExit: false,
      maxSimDays: 14,
    })
    const a = r.stats.achievements
    const end = result.finalState
    expect([a.unlocked, a.total, a.ids]).toEqual([1, 2, ['first-click']])
    expect(a.counters).toEqual({
      clicks: end.clicks,
      eventsCountered: end.eventsCountered,
      customersServed: end.customersServed,
      locationsConquered: end.conquered.length,
      cashEarned: encodeBig(end.cashEarned),
      sharesEarned: encodeBig(end.sharesEarned),
      highestIncomePerSecond: encodeBig(end.highestIncome),
    })
    expect(a.counters.clicks).toBeGreaterThan(0)
    expect(Number(a.counters.cashEarned)).toBeGreaterThan(0)
    expect(Number(a.counters.highestIncomePerSecond)).toBeGreaterThan(0)
    expect(JSON.parse(JSON.stringify(r))).toEqual(r)
  })

  it('reports the family unlocks: every family of the config by id, zero when none, and their total (Story 8.4)', () => {
    const result = runOne(withList, PROFILES.active!, 2, { endTime: 300 })
    const r = buildReport({
      core: withList,
      profile: PROFILES.active!,
      seed: 2,
      phase: 1,
      result,
      gameVersion: '0.0.0',
      nodeVersion: 'v26.0.0',
      phaseExit: false,
      maxSimDays: 14,
    })
    const { families } = r.stats.achievements
    expect(Object.keys(families.byFamily)).toEqual(withList.config.families.map((f) => f.id))
    expect(families.total).toBe(Object.values(families.byFamily).reduce((n, x) => n + x, 0))
    expect(families.byFamily).toEqual(
      Object.fromEntries(withList.config.families.map((f) => [f.id, result.finalState.familyCounts[f.id] ?? 0])),
    )
    expect(r.stats.achievements.unlocked).toBe(result.finalState.achievements.length)
  })

  it('carries the counters when the shipped list is empty', () => {
    expect(report().stats.achievements.counters.clicks).toBeGreaterThan(0)
  })

  it("prints an Achievements section with each run's counts", () => {
    const md = toMarkdown([reportOf(withList)])
    expect(md).toContain('## Achievements')
    expect(md).toMatch(/\| active \| 2 \| 1 \| 2 \|/)
  })

  it('prints the Family unlocks column last, with its separator and the run total', () => {
    const r = reportOf(withList)
    const lines = toMarkdown([r]).split('\n')
    const head = lines.findIndex((l) => l.includes('Family unlocks'))
    expect(lines[head]).toMatch(/\| Family unlocks \|$/)
    expect(lines[head + 1]).toBe(`|${' --- |'.repeat(12)}`)
    expect(lines[head + 2]).toMatch(new RegExp(`\\| ${r.stats.achievements.families.total} \\|$`))
  })

  it('is the same on a second run of the same seed (determinism)', () => {
    expect(reportOf(withList).stats.achievements).toEqual(reportOf(withList).stats.achievements)
  })
})

describe('report', () => {
  it('carries version, meta, stages, samples and verdict', () => {
    const r = report()
    expect(r.reportVersion).toBe(11)
    expect(r.meta).toEqual({
      gameVersion: '0.0.0',
      configHash: core.configHash,
      node: 'v26.0.0',
      seed: 2,
      profile: 'active',
      phase: 1,
      maxSimDays: 14,
      phaseExit: false,
    })
    expect(r.stages.length).toBeGreaterThan(0)
    expect(r.samples.length).toBeGreaterThan(1)
    expect(r.verdict).toBe('pass')
    expect(JSON.parse(JSON.stringify(r))).toEqual(r)
  })

  it('renders Markdown with the profile, seed, config hash and verdict', () => {
    const md = toMarkdown([report()])
    expect(md).toContain('# Balance harness report')
    expect(md).toContain('active')
    expect(md).toContain(core.configHash)
    expect(md).toMatch(/verdict.*pass/i)
  })

  it('reports each Phase 2 win on both clocks and uses one-based absence sessions', () => {
    const profile = PROFILES.mixed!
    const c = createCore(applyOverrides(config, { dimensionUnlockRegion: 1 }))
    const r = buildReport({
      core: c,
      profile,
      seed: 1,
      phase: 2,
      result: runOne(c, profile, 1, { phase: PHASES.get(2)! }),
      gameVersion: '0.0.0',
      nodeVersion: 'v26',
      phaseExit: false,
      maxSimDays: 14,
    })
    const stages = r.stages.filter(({ kind }) => ['location', 'region', 'dimension'].includes(kind))
    expect(stages.map(({ kind, id }) => `${kind} ${id}`)).toEqual([
      'location 1.1',
      'location 1.2',
      'location 1.3',
      'location 1.4',
      'region 1',
      'dimension 1',
    ])
    const md = toMarkdown([r])
    expect(md).toContain('| Stage | Wall time (s) | Game time (s) | Session |')
    for (const stage of stages) {
      const absences = r.offline!.absences.filter(({ leftAtSec }) => leftAtSec < stage.reachedAtSec)
      const away = absences.reduce((sum, { awaySeconds }) => sum + awaySeconds, 0)
      expect(stage.sessionIndex).toBe(absences.length + 1)
      expect(stage.reachedAtGameSec).toBeCloseTo(stage.reachedAtSec - away, 8)
      const display = (seconds: number) => Number(seconds.toFixed(1))
      expect(md).toContain(
        `| mixed | 1 | ${stage.kind} ${stage.id} | ${display(stage.reachedAtSec)} | ${display(stage.reachedAtGameSec!)} | ${stage.sessionIndex} |`,
      )
    }
    const finish = stages.at(-1)!
    expect(finish.sessionIndex).toBeGreaterThan(1)
    expect(finish.reachedAtSec).toBe(r.offline!.regionComplete!.wallSeconds)
    expect(finish.reachedAtGameSec).toBe(r.offline!.regionComplete!.playSeconds)
  })

  // D35 (owner, 2026-12-26): a result between the nominal and the effective bound passes but is shown as such, in the
  // table and in the golden report, so a reader never mistakes it for a nominal pass.
  it('shows a tolerance-only pass as pass (tolerance) in the Targets table, and gives no failure reason (D35)', () => {
    const result = runOne(core, PROFILES.active!, 2, { endTime: 300 })
    const region = { kind: 'region' as const, id: '1', reachedAtSec: 3500, durationSec: 3500, ratioToPrevious: null }
    const r = buildReport({
      core,
      profile: PROFILES.active!,
      seed: 2,
      phase: 1,
      result: { ...result, stages: [...result.stages, region] },
      gameVersion: '0.0.0',
      nodeVersion: 'v26.0.0',
      phaseExit: false,
      maxSimDays: 14,
    })
    const target = r.targets.find((t) => t.id === 'first-region-complete')!
    expect(target.status).toBe('pass (tolerance)')
    expect(r.reasons.join('\n')).not.toContain('first-region-complete')
    const md = toMarkdown([r])
    expect(md).toContain(
      '| active | 2 | first-region-complete | pass (tolerance) | 3600 to 10800 | 3240 to 11880 | 3500 s |',
    )
  })

  it('prints Shares over time: a Shares section with Shares held, earned, the end rate and the Franchise levels', () => {
    const base = report()
    const last = base.samples[base.samples.length - 1]!
    const r = {
      ...base,
      samples: [
        ...base.samples.slice(0, -1),
        { ...last, shares: '1.2345678e3', sharesEarned: '2.5e3', sharesPerSecond: '5e-2' },
      ],
      stats: { ...base.stats, franchise: { 'franchise-handbook': 2, 'float-in-the-till': 1 } },
    }
    const md = toMarkdown([r])
    expect(md).toContain('## Shares')
    expect(md).toMatch(
      /\| Profile \| Seed \| End Shares held \| End Shares earned \| End Shares per second \| Franchise levels \|/,
    )
    expect(md).toContain('| active | 2 | 1234.57 | 2500 | 0.05 | float-in-the-till 1, franchise-handbook 2 |')
    expect(md).not.toContain('feed no income')
  })

  it('says none when no Franchise level was bought', () => {
    const base = report()
    expect(toMarkdown([{ ...base, stats: { ...base.stats, franchise: {} } }])).toMatch(/\| none \|\n/)
  })

  it('prints Shares beyond double range in their encoded form, not as Infinity', () => {
    const base = report()
    const last = base.samples[base.samples.length - 1]!
    const r = {
      ...base,
      samples: [
        ...base.samples.slice(0, -1),
        { ...last, shares: '1.5e400', sharesEarned: '3e400', sharesPerSecond: '2e350' },
      ],
    }
    const md = toMarkdown([r])
    expect(md).toContain('| active | 2 | 1.5e400 | 3e400 | 2e350 |')
    expect(md).not.toContain('Infinity')
  })

  it('carries Shares on every sample, as encoded Big strings', () => {
    for (const s of report().samples) {
      expect(typeof s.shares).toBe('string')
      expect(typeof s.sharesEarned).toBe('string')
      expect(typeof s.sharesPerSecond).toBe('string')
    }
  })

  it('prints share over time: a Market share section with the end share and the highest sampled share', () => {
    const base = report()
    const shares = [0, 0.8, 0.5]
    const r = { ...base, samples: shares.map((share, i) => ({ ...base.samples[i]!, share })) }
    const md = toMarkdown([r])
    expect(md).toContain('## Market share')
    // Sampled, not the per-location peak (that is the Dominance table's), so the heading says so.
    expect(md).toMatch(/\| Profile \| Seed \| End share \| Highest sampled share \|/)
    expect(md).not.toMatch(/\| End share \| Peak share \|/)
    expect(md).toContain('| active | 2 | 0.5000 | 0.8000 |')
  })

  it('prints how many rival events started and were countered, how long a counter took, and by type', () => {
    const base = report()
    const r = {
      ...base,
      stats: {
        ...base.stats,
        events: {
          started: 5,
          countered: 4,
          byId: { 'rain-shower': 3, 'fish-friday-rush': 2 },
          counterSeconds: {
            mean: 12.5,
            max: 21.25,
            byId: {
              'fish-friday-rush': { count: 1, mean: 21.25, max: 21.25 },
              'rain-shower': { count: 3, mean: 9.5, max: 11 },
            },
          },
        },
      },
    }
    const md = toMarkdown([r])
    expect(md).toContain('## Rival events')
    expect(md).toMatch(
      /\| Profile \| Seed \| Started \| Countered \| Mean s to counter \| Max s to counter \| By type \| Mean s to counter by type \|/,
    )
    expect(md).toContain(
      '| active | 2 | 5 | 4 | 12.5 | 21.25 | fish-friday-rush 2, rain-shower 3 | fish-friday-rush 21.25, rain-shower 9.5 |',
    )
    expect(md).not.toContain('Nobody counters')
    const none = { started: 0, countered: 0, byId: {}, counterSeconds: { mean: null, max: null, byId: {} } }
    expect(toMarkdown([{ ...r, stats: { ...r.stats, events: none } }])).toContain(
      '| active | 2 | 0 | 0 | n/a | n/a | none | none |',
    )
  })

  it('prints seconds to counter to four significant figures', () => {
    const base = report()
    const events = {
      started: 1,
      countered: 1,
      byId: { 'rain-shower': 1 },
      counterSeconds: {
        mean: 15.15234,
        max: 15.15234,
        byId: { 'rain-shower': { count: 1, mean: 15.15234, max: 15.15234 } },
      },
    }
    const md = toMarkdown([{ ...base, stats: { ...base.stats, events } }])
    expect(md).toContain('| active | 2 | 1 | 1 | 15.15 | 15.15 | rain-shower 1 | rain-shower 15.15 |')
  })

  it('prints each conquered location with its dominance, and says so when there is none', () => {
    const base = report()
    const record = {
      region: 0,
      location: 1,
      peakShare: 0.97,
      secondsHeld: 600,
      dominance: 0.75,
      startDividendPct: 0.05,
      dominanceBonus: 0.375,
    }
    const md = toMarkdown([{ ...base, stats: { ...base.stats, conquered: [record] } }])
    expect(md).toContain('## Dominance')
    expect(md).toMatch(
      /\| Profile \| Seed \| Location \| Peak share \| Held \(s\) \| Dominance \| Start dividend \| Shares bonus \|/,
    )
    expect(md).toContain('| active | 2 | 1.2 | 0.9700 | 600 | 0.7500 | 0.0500 | 0.3750 |')
    expect(toMarkdown([{ ...base, stats: { ...base.stats, conquered: [] } }])).toContain(
      '| active | 2 | none | - | - | - | - | - |',
    )
  })

  it('prints n/a for both share cells when there are no samples', () => {
    const md = toMarkdown([{ ...report(), samples: [] }])
    expect(md).toContain('| active | 2 | n/a | n/a |')
  })

  it('escapes pipes and newlines in table cells', () => {
    const r = { ...report(), meta: { ...report().meta, profile: 'a|b\nc' } }
    const line = toMarkdown([r])
      .split('\n')
      .find((l) => l.startsWith('| a'))!
    expect(line).toContain('a\\|b c')
    expect(line.split(/(?<!\\)\|/).length).toBe(11)
  })

  it('prints n/a, not a crash or NaN, for a measurement that is not a finite number', () => {
    const r = report()
    for (const bad of [NaN, Infinity, undefined, '7']) {
      const odd = { ...r, targets: r.targets.map((t, i) => (i === 0 ? { ...t, actual: bad } : t)) } as typeof r
      const md = toMarkdown([odd])
      expect(md).not.toMatch(/NaN|Infinity|undefined/)
    }
  })

  it('shows a fail verdict as the overall verdict', () => {
    expect(toMarkdown([{ ...report(), verdict: 'fail' }])).toContain('Overall verdict: fail')
  })

  it('reports an early stop as the cause of the no-stall failure', () => {
    const base = runOne(core, PROFILES.active!, 2, { endTime: 300 })
    const report = buildReport({
      core,
      profile: PROFILES.active!,
      seed: 2,
      phase: 1,
      gameVersion: '0.0.0',
      nodeVersion: 'v26.0.0',
      phaseExit: false,
      maxSimDays: 14,
      result: { ...base, finished: false, stats: { ...base.stats, stoppedEarly: 'no eligible purchase' } },
    })
    const detail = report.targets.find((t) => t.id === 'no-stall')?.detail
    expect(detail).toContain('no eligible purchase')
    expect(detail).not.toContain('--max-sim-days')
  })

  it('fails a run that stopped early and states the reason as a failure', () => {
    const base = runOne(core, PROFILES.active!, 2, { endTime: 300 })
    const input = {
      core,
      profile: PROFILES.active!,
      seed: 2,
      phase: 1,
      gameVersion: '0.0.0',
      nodeVersion: 'v26.0.0',
      phaseExit: false,
      maxSimDays: 14,
    }
    const stopped = buildReport({
      ...input,
      result: { ...base, stats: { ...base.stats, stoppedEarly: 'no eligible purchase' } },
    })
    expect(stopped.verdict).toBe('fail')
    expect(stopped.failures).toEqual(['stopped early: no eligible purchase'])
    const md = toMarkdown([stopped])
    expect(md).toContain('no eligible purchase')
    expect(md).toContain('## Failures')
    expect(md).toContain('Overall verdict: fail')
    const clean = buildReport({ ...input, result: base })
    expect(clean.verdict).toBe('pass')
    expect(clean.failures).toEqual([])
    expect(toMarkdown([clean])).not.toContain('## Failures')
  })

  it('lists an early stop beside the target failures it also causes, in one Failures section', () => {
    const r = buildReport({
      core,
      profile: PROFILES.active!,
      seed: 1,
      phase: 1,
      result: runOne(core, PROFILES.active!, 1, { endTime: 300, policy: () => null }),
      gameVersion: '0.0.0',
      nodeVersion: 'v26.0.0',
      phaseExit: false,
      maxSimDays: 14,
    })
    expect(r.failures).toEqual(['stopped early: no eligible purchase'])
    expect(r.reasons.join()).toMatch(/income-curve/)
    const md = toMarkdown([r])
    const section = md.split('## Failures')[1] ?? ''
    expect(section).toContain('stopped early: no eligible purchase')
    expect(section).toContain('target income-curve failed')
    expect(md).not.toContain('## Warnings')
  })

  it('shows refused clicks', () => {
    const r = report()
    expect(toMarkdown([{ ...r, stats: { ...r.stats, refusedClicks: 7 } }])).toMatch(/Refused clicks/)
    expect(toMarkdown([{ ...r, stats: { ...r.stats, refusedClicks: 7 } }])).toContain('| 7 |')
  })

  it('renders a Failures section with the failure lines escaped', () => {
    const base = report()
    const md = toMarkdown([{ ...base, verdict: 'fail', failures: ['stopped early: a|b\nc'] }])
    expect(md).toContain('## Failures')
    expect(md).toContain('- active seed 2: stopped early: a\\|b c')
    expect(toMarkdown([base])).not.toContain('## Failures')
  })
})

describe('report targets (Story 3.2)', () => {
  it('carries each target with nominal and effective bounds and the measured value', () => {
    const r = report()
    const curve = r.targets.find((t) => t.id === 'income-curve')!
    expect(curve.nominal).toEqual({ max: 60 })
    expect(curve.effective.max).toBeCloseTo(66, 9)
    expect(curve.actual).toBe(r.stages[0]!.reachedAtSec)
    expect(r.stageStatus.find((s) => s.kind === 'location')!.status).toBe('not-yet-available')
    expect(r.stats.formulas.signatureEffects).toEqual({ count: 5, of: 5 })
  })

  it('records the run window and exit mode in meta', () => {
    const r = report()
    expect(r.meta.maxSimDays).toBe(14)
    expect(r.meta.phaseExit).toBe(false)
  })

  it('follows balance overrides in the nominal and effective bounds', () => {
    const tuned = createCore(applyOverrides(config, { INCOME_CURVE_FIRST_PURCHASE_S: 100, STALL_RATIO: 5 }))
    const r = buildReport({
      core: tuned,
      profile: PROFILES.active!,
      seed: 2,
      phase: 1,
      result: runOne(tuned, PROFILES.active!, 2, { endTime: 300 }),
      gameVersion: '0.0.0',
      nodeVersion: 'v26.0.0',
      phaseExit: false,
      maxSimDays: 14,
    })
    const curve = r.targets.find((t) => t.id === 'income-curve')!
    expect(curve.nominal).toEqual({ max: 100 })
    expect(curve.effective.max).toBeCloseTo(110, 9)
    const stall = r.targets.find((t) => t.id === 'stall-ratio')!
    expect(stall.nominal).toEqual({ max: 5 })
    expect(stall.effective.max).toBeCloseTo(5.5, 9)
  })

  it('takes its verdict from the targets and keeps the reasons', () => {
    const r = buildReport({
      core,
      profile: PROFILES.active!,
      seed: 1,
      phase: 1,
      result: runOne(core, PROFILES.active!, 1, { endTime: 300, policy: () => null }),
      gameVersion: '0.0.0',
      nodeVersion: 'v26.0.0',
      phaseExit: false,
      maxSimDays: 14,
    })
    expect(r.verdict).toBe('fail')
    expect(r.reasons.join()).toMatch(/income-curve/)
  })

  it('shows milestone-1000-reachable as a row in JSON and in the Targets table', () => {
    const r = report()
    const row = r.targets.find((t) => t.id === 'milestone-1000-reachable')!
    expect(row.status).toBe('not-yet-available')
    expect(r.verdict).toBe('pass')
    expect(toMarkdown([r])).toMatch(/milestone-1000-reachable \| not-yet-available \|/)
  })

  it('prints nominal bounds, effective bounds, the measured value and not-yet-available targets', () => {
    const md = toMarkdown([report()])
    expect(md).toContain('## Targets')
    expect(md).toMatch(/income-curve \| pass \| at most 60 \| at most 66 \|/)
    expect(md).toContain('not-yet-available')
    expect(md).toContain('## Formulas exercised')
  })
})

describe('Phase 2 report targets', () => {
  const stage = (kind: Stage['kind'], id: string, durationSec: number, value?: number): Stage => ({
    kind,
    id,
    reachedAtSec: durationSec,
    durationSec,
    ratioToPrevious: null,
    value,
  })
  const earlier = [stage('location', '1.3', 10), stage('location', '1.4', 100), stage('region', '1', 120)]
  const expected = [2, 3].flatMap((region) => [
    ...[1, 2, 3, 4].map((location) => stage('location', `${region}.${location}`, 100)),
    stage('region', `${region}`, 400),
    stage('dividend', `${region}`, 200, 0.2),
  ])
  const profile = PROFILES.idle!
  const result = runOne(core, profile, 1, { endTime: 300 })
  const withStages = (stages: readonly Stage[], phaseExit = false) =>
    buildReport({
      core,
      profile,
      seed: 1,
      phase: 2,
      result: { ...result, finished: true, stages: [...stages] },
      gameVersion: '0.0.0',
      nodeVersion: 'v26',
      phaseExit,
      maxSimDays: 14,
    })

  it.each(expected)('fails when the $kind stage $id is missing despite other stages of that kind', ({ kind, id }) => {
    const stages = [...earlier, ...expected.filter((s) => s.kind !== kind || s.id !== id)]
    const normal = withStages(stages)
    expect(normal.stageStatus).toContainEqual({ kind, id, status: 'not-yet-available', requiredAtPhaseExit: true })
    expect(normal.verdict).toBe('fail')
    expect(normal.reasons.join('\n')).toContain(`stage ${kind} ${id}`)
    expect(withStages(stages, true).reasons.join('\n')).toContain(`stage ${kind} ${id} is required at the Phase 2 exit`)
  })

  it('excludes Phase 1 ratios while comparing each Phase 2 stage to its predecessor', () => {
    const r = withStages([...earlier.map((s) => (s.kind === 'region' ? { ...s, durationSec: 200 } : s)), ...expected])
    expect(r.targets.find(({ id }) => id === 'stall-ratio')).toMatchObject({ status: 'pass', actual: 2 })
    const acrossRegions = withStages([...earlier, ...expected])
    expect(acrossRegions.targets.find(({ id }) => id === 'stall-ratio')).toMatchObject({
      status: 'fail',
      actual: 400 / 120,
    })
  })

  it.each([0.08, 0.45])('fails when the second dividend window is %s', (value) => {
    const stages = [...earlier, ...expected.map((s) => (s.kind === 'dividend' && s.id === '3' ? { ...s, value } : s))]
    expect(withStages(stages).targets.find(({ id }) => id === 'dividend-band')).toMatchObject({
      status: 'fail',
      actual: value,
    })
  })
})

describe('Phase 2 report-only readings', () => {
  const options = {
    core,
    seed: 1,
    phase: 2,
    gameVersion: '0.0.0',
    nodeVersion: 'v26',
    phaseExit: false,
    maxSimDays: 14,
  }

  it('prints never bought for a baseline run and leaves Phase 1 reports alone', () => {
    const profile = PROFILES.baseline!
    const result = runOne(core, profile, 1, { endTime: 30, phase: PHASES.get(2)! })
    const r = buildReport({ ...options, profile, result })

    expect(JSON.parse(JSON.stringify(r)).firstNightShiftPurchase).toBeNull()
    expect(toMarkdown([r])).toContain('| baseline | 1 | First Night Shift purchase | never bought | — | — |')
    expect(report()).not.toHaveProperty('firstNightShiftPurchase')
    expect(toMarkdown([report()])).not.toContain('## Phase 2 readings')
  })

  it('shows both clocks and the mixed region 3 session without changing target results', () => {
    const profile = PROFILES.mixed!
    const result = runOne(core, profile, 1, { endTime: 30, phase: PHASES.get(2)! })
    const live = { state: core.initialState(1) }
    const recorder = createRecorder(core, live, live.state.time)
    recorder.notePurchase(config.items[0]!.id)
    recorder.noteAway(28_800)
    live.state = { ...live.state, time: 1_500 }
    recorder.notePurchase(NIGHT_SHIFT_PURCHASE)
    const finish: Stage = {
      kind: 'region',
      id: '3',
      reachedAtSec: 60_290,
      reachedAtGameSec: 2_690,
      sessionIndex: 3,
      durationSec: 725,
      ratioToPrevious: null,
    }
    const stages = [...result.stages, finish]
    const withoutPurchase = buildReport({ ...options, profile, result: { ...result, stages } })
    const r = buildReport({ ...options, profile, result: { ...result, stages: [...stages, ...recorder.stages] } })

    expect(JSON.parse(JSON.stringify(r)).firstNightShiftPurchase).toEqual({ wallSeconds: 30_300, gameSeconds: 1_500 })
    expect(r.stages).toContainEqual(finish)
    expect(r.targets).toEqual(withoutPurchase.targets)
    expect(r.verdict).toBe(withoutPurchase.verdict)
    const section = toMarkdown([r]).split('## Phase 2 readings\n')[1]?.split('\n## ')[0]
    expect(section).toContain('| mixed | 1 | First Night Shift purchase | 30300 | 1500 | — |')
    expect(section).toContain('| mixed | 1 | Region 3 finish | 60290 | 2690 | 3 |')
    expect(section).not.toMatch(/status|verdict|pass|fail/i)
    expect(buildReport({ ...options, profile: PROFILES.active!, result }).firstNightShiftPurchase).toBeUndefined()
  })
})
