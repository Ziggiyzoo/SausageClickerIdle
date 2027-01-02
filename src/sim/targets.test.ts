import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { balance } from '../data/balance.ts'
import { config } from '../data/index.ts'
import { TOLERANCE, profileGroups, stageDefs, targetsFor } from '../data/targets/phase1.ts'
import type { StageKind } from '../data/targets/phase1.ts'
import ts from 'typescript'
import { PHASES } from './phases.ts'
import { evaluate, widen } from './targets.ts'
import type { RunFacts } from './targets.ts'
import type { Stage } from './types.ts'

const targets = targetsFor(balance)
const byId = (id: string) => targets.find((t) => t.id === id)!
const stage = (kind: StageKind, reachedAtSec: number, durationSec = reachedAtSec, value?: number): Stage => ({
  kind,
  id: `${kind}-${reachedAtSec}`,
  reachedAtSec,
  durationSec,
  ratioToPrevious: null,
  ...(value === undefined ? {} : { value }),
})
const ALL_FORMULAS = {
  items: { count: 40, of: 1 },
  grillMaster: { count: 10, of: 1 },
  clickCap: { count: 3, of: 1 },
  milestones: { count: 5, of: 1 },
  signatureEffects: { count: 5, of: 5 },
}
const facts = (over: Partial<RunFacts> = {}): RunFacts => ({
  stages: [stage('firstPurchase', 0), stage('incomeCurve', 3600, 3600)],
  finished: true,
  incomeFinite: true,
  incomeNonDecreasing: true,
  formulas: ALL_FORMULAS,
  ...over,
})
const run = (profile: string, f: RunFacts, phaseExit = false) => evaluate({ targets, profile, facts: f, phaseExit })
const result = (r: ReturnType<typeof run>, id: string) => r.targets.find((t) => t.id === id)!

describe('phase 2 targets as data', () => {
  const runPhase2 = (profile: string, f: RunFacts) => {
    const { targetData } = PHASES.get(2)!
    return evaluate({
      targets: targetData.targetsFor(balance),
      profileGroups: targetData.profileGroups,
      stageDefs: targetData.stageDefsFor(config),
      profile,
      facts: f,
      phaseExit: false,
    })
  }

  it.each([
    ['idle', ['stall-ratio', 'location-attainable', 'dividend-band', 'no-stall']],
    ['active', ['stall-ratio', 'dividend-band', 'no-stall']],
    ['baseline', ['stall-ratio', 'dividend-band', 'no-stall']],
    ['activeHeld', ['no-stall']],
    ['mixed', ['no-stall']],
    ['longAbsence', ['no-stall']],
    ['longRun', ['no-stall']],
  ] as const)('assigns the expected targets to %s', (profile, ids) => {
    expect(runPhase2(profile, facts()).targets.map((t) => t.id)).toEqual(ids)
    expect(result(runPhase2(profile, facts({ finished: false })), 'no-stall').status).toBe('fail')
  })

  it.each([
    {
      id: 'stall-ratio',
      kind: 'location',
      stageId: '2.1',
      min: undefined,
      max: 3,
      lo: undefined,
      hi: 3.3,
      cases: [
        [3, 'pass'],
        [3.3, 'pass (tolerance)'],
        [3.31, 'fail'],
      ],
    },
    {
      id: 'location-attainable',
      kind: 'location',
      stageId: '2.1',
      min: undefined,
      max: 5400,
      lo: undefined,
      hi: 5940,
      cases: [
        [5400, 'pass'],
        [5940, 'pass (tolerance)'],
        [5941, 'fail'],
      ],
    },
    {
      id: 'dividend-band',
      kind: 'dividend',
      stageId: '2',
      min: 0.1,
      max: 0.4,
      lo: 0.09,
      hi: 0.44,
      cases: [
        [0.1, 'pass'],
        [0.4, 'pass'],
        [0.09, 'pass (tolerance)'],
        [0.44, 'pass (tolerance)'],
        [0.089, 'fail'],
        [0.441, 'fail'],
      ],
    },
  ] as const)('uses the nominal and effective boundaries for $id', ({ id, kind, stageId, min, max, lo, hi, cases }) => {
    for (const [value, status] of cases) {
      const prior = { ...stage('location', 100), id: '1.4' }
      const current = {
        ...stage(kind, 1000, id === 'stall-ratio' ? value * prior.durationSec : value, value),
        id: stageId,
      }
      const target = result(runPhase2('idle', facts({ stages: [prior, current] })), id)
      expect(target.nominal).toEqual({ min, max })
      expect(target.effective).toEqual({ min: lo, max: hi })
      expect(target.status, `${id} at ${value}`).toBe(status)
    }
  })
})

describe('phase 1 targets as data', () => {
  it('holds the nominal bounds of test-design-qa.md', () => {
    expect(TOLERANCE).toBe(0.1)
    expect(byId('first-location-win').profiles).toEqual({
      active: { min: 300, max: 900 },
      idle: { min: 300, max: 1800 },
    })
    expect(byId('first-region-complete').profiles).toEqual({
      active: { min: 3600, max: 10800 },
      idle: { min: 3600, max: 21600 },
    })
    expect(byId('dividend-band').profiles).toEqual({ active: { min: 0.1, max: 0.4 }, idle: { min: 0.1, max: 0.4 } })
    expect(byId('stall-ratio').profiles.active).toEqual({ max: balance.STALL_RATIO })
    expect(balance.STALL_RATIO).toBe(3)
    expect(byId('move-on-delay').profiles).toEqual({ held: { min: 0.9 } })
    expect(byId('stall-ratio').profiles.held).toEqual({ max: balance.STALL_RATIO })
    expect(byId('location-attainable').profiles).toEqual({ idle: { max: balance.LOCATION_MAX_SECONDS } })
    expect(byId('income-curve').profiles.idle).toEqual({ max: balance.INCOME_CURVE_FIRST_PURCHASE_S })
    expect(byId('first-location-win').type).toBe('range')
    expect(byId('stall-ratio').type).toBe('ratioLimit')
    expect(byId('dividend-band').type).toBe('band')
  })

  it('makes baseline use the active targets and gives longRun none', () => {
    expect(profileGroups.baseline).toBe('active')
    expect(run('longRun', facts()).targets).toEqual([])
  })

  // Owner decision 2026-12-21 (OD3): a held run waits at every win on purpose, so timing targets do not
  // judge it. It is held to the move-on ratio it exists to measure and to the stall rule. Not a weakening.
  it('judges the held profile only on the move-on ratio and the stall rule (owner decision OD3)', () => {
    expect(profileGroups.activeHeld).toBe('held')
    expect(run('activeHeld', facts()).targets.map((t) => t.id)).toEqual(['stall-ratio', 'no-stall', 'move-on-delay'])
  })

  it('has no target value as a literal in src/sim', () => {
    // Every bound the data holds, its widened form, the tolerance and the three balance keys the
    // targets read, taken from the data so the list cannot go stale. 0.1, 60 and 3 are named
    // because the tolerance and two balance keys share those values.
    const values = new Set<number>([TOLERANCE, 0.1, 60, 3, 1 - TOLERANCE, 1 + TOLERANCE])
    for (const t of targets)
      for (const group of Object.values(t.profiles))
        for (const bound of [group, widen(group, TOLERANCE)])
          for (const v of [bound.min, bound.max]) if (v !== undefined) values.add(v)
    // Known innocent uses of a shared value: exit code 3 (harness fault), the 3x overshoot the
    // click-cap probe asks for. Anything else with these values is a copied target.
    const innocent: Record<string, number[]> = { 'cli.ts': [3], 'exercise.ts': [3] }
    const used = new Set<string>()
    for (const file of readdirSync(new URL('.', import.meta.url))) {
      if (!file.endsWith('.ts') || file.endsWith('.test.ts')) continue
      // The parser skips comments and strings, so a `//` inside a string cannot hide a literal.
      const source = ts.createSourceFile(
        file,
        readFileSync(new URL(file, import.meta.url), 'utf8'),
        ts.ScriptTarget.Latest,
      )
      const found: number[] = []
      const walk = (node: ts.Node): void => {
        if (ts.isNumericLiteral(node)) found.push(Number(node.text))
        ts.forEachChild(node, walk)
      }
      walk(source)
      for (const n of found) {
        if (innocent[file]?.includes(n)) used.add(`${file}:${n}`)
        else expect(values.has(n), `${file} holds ${n}`).toBe(false)
      }
    }
    // An exemption nothing uses is stale and would hide a copied target later.
    const listed = Object.entries(innocent).flatMap(([file, ns]) => ns.map((n) => `${file}:${n}`))
    expect([...used].sort()).toEqual(listed.sort())
  })
})

describe('range boundaries', () => {
  const region = (sec: number) =>
    result(run('active', facts({ stages: [stage('region', sec)] })), 'first-region-complete').status
  it('widens first-region-complete by 10 percent each way for the active profile', () => {
    expect(region(3600)).toBe('pass')
    expect(region(10800)).toBe('pass')
    expect(region(3240)).toBe('pass (tolerance)')
    expect(region(3239)).toBe('fail')
    expect(region(11880)).toBe('pass (tolerance)')
    expect(region(11881)).toBe('fail')
  })
  const attain = (...durations: number[]) =>
    result(
      run('idle', facts({ stages: durations.map((d, i) => stage('location', 1000 * (i + 1), d)) })),
      'location-attainable',
    )
  it('widens location-attainable by 10 percent and takes the longest arrival-to-win', () => {
    const limit = Math.round(balance.LOCATION_MAX_SECONDS * 1.1)
    expect(attain(balance.LOCATION_MAX_SECONDS).status).toBe('pass')
    expect(attain(limit).status).toBe('pass (tolerance)')
    expect(attain(limit + 1).status).toBe('fail')
    expect(attain(100, limit + 1).status).toBe('fail')
    expect(attain(limit + 1, 100).status).toBe('fail')
    expect(attain(100, limit).status).toBe('pass (tolerance)')
  })
})

describe('tolerance and reporting', () => {
  const at = (sec: number) => run('active', facts({ stages: [stage('location', sec)] }))
  it('widens each bound outwards by 10 percent, relative', () => {
    expect(result(at(900), 'first-location-win').status).toBe('pass')
    expect(result(at(990), 'first-location-win').status).toBe('pass (tolerance)')
    expect(result(at(991), 'first-location-win').status).toBe('fail')
    expect(result(at(300), 'first-location-win').status).toBe('pass')
    expect(result(at(270), 'first-location-win').status).toBe('pass (tolerance)')
    expect(result(at(269), 'first-location-win').status).toBe('fail')
  })
  it('uses the idle bounds for idle', () => {
    expect(result(run('idle', facts({ stages: [stage('location', 1800)] })), 'first-location-win').status).toBe('pass')
    expect(result(run('idle', facts({ stages: [stage('location', 1980)] })), 'first-location-win').status).toBe(
      'pass (tolerance)',
    )
    expect(result(run('idle', facts({ stages: [stage('location', 1981)] })), 'first-location-win').status).toBe('fail')
  })
  // D35 (owner, 2026-12-26): a pass that needs the tolerance is reported as such and still passes the run, so CI stays green
  // while the Markdown and the golden report show it.
  it('labels a value between the nominal and the effective bound pass (tolerance) and keeps the verdict pass', () => {
    const inside = run(
      'active',
      facts({ stages: [stage('firstPurchase', 0), stage('incomeCurve', 3600), stage('location', 950)] }),
    )
    expect(result(inside, 'first-location-win').status).toBe('pass (tolerance)')
    expect(inside.verdict).toBe('pass')
    expect(inside.reasons).toEqual([])
  })
  it('labels a stall ratio between the limit and the effective limit, and never a value inside the nominal bound', () => {
    const ratio = (second: number) =>
      result(
        run('active', facts({ stages: [stage('location', 100, 100), stage('location', 100 + second, second)] })),
        'stall-ratio',
      )
    expect(ratio(300).status).toBe('pass')
    expect(ratio(330).status).toBe('pass (tolerance)')
    expect(ratio(331).status).toBe('fail')
  })
  it('prints nominal and effective bounds and the measured value', () => {
    const r = result(at(500), 'first-location-win')
    expect(r.nominal).toEqual({ min: 300, max: 900 })
    expect(r.effective.min).toBeCloseTo(270, 9)
    expect(r.effective.max).toBeCloseTo(990, 9)
    expect(r.actual).toBe(500)
    expect(r.unit).toBe('s')
  })
  it('checks a band over a window and a move-on ratio limit', () => {
    const band = (v: number) => result(run('active', facts({ stages: [stage('dividend', 1, 1, v)] })), 'dividend-band')
    expect(band(0.1).status).toBe('pass')
    expect(band(0.09).status).toBe('pass (tolerance)')
    expect(band(0.0899).status).toBe('fail')
    expect(band(0.4).status).toBe('pass')
    expect(band(0.44).status).toBe('pass (tolerance)')
    expect(band(0.45).status).toBe('fail')
    const ratio = (v: number) =>
      result(run('activeHeld', facts({ stages: [stage('moveOn', 1, 1, v)] })), 'move-on-delay')
    expect(ratio(0.9).status).toBe('pass')
    expect(ratio(0.81).status).toBe('pass (tolerance)')
    expect(ratio(0.8).status).toBe('fail')
  })
})

// With --phase-exit off in CI (owner decision OD4(d)) a producer that stopped producing would leave its
// target not-yet-available and the verdict green.
describe('a stage that has a producer is not allowed to vanish from a normal run', () => {
  // A run that completed region 1, which is when the stages below are owed.
  const done = facts({ stages: [...facts().stages, stage('region', 5000)] })
  const reasons = (profile: string, f = done) => run(profile, f).reasons.join('\n')

  it('guards exactly the dividend and move-on stages, which Story 5.2 gave producers', () => {
    expect(stageDefs.filter((d) => d.failsIfAbsent).map((d) => d.kind)).toEqual(['dividend', 'moveOn'])
  })

  it.each(['idle', 'active', 'baseline'])('fails %s when the dividend stage is absent', (profile) => {
    const r = run(profile, done)
    expect(r.verdict).toBe('fail')
    expect(reasons(profile)).toMatch(/dividend-band.*dividend/)
    expect(result(r, 'dividend-band').status).toBe('not-yet-available')
  })

  it('fails the held profile when the move-on stage is absent, and only for its own target', () => {
    expect(run('activeHeld', done).verdict).toBe('fail')
    expect(reasons('activeHeld')).toMatch(/move-on-delay.*moveOn/)
    // The held group has no dividend-band target, so it is not asked for a dividend stage.
    expect(reasons('activeHeld')).not.toMatch(/dividend/)
    for (const profile of ['idle', 'active', 'baseline']) expect(reasons(profile)).not.toMatch(/move-on-delay/)
  })

  it('passes once the stages are there, and never fails for a stage with no producer', () => {
    const plus = (...extra: Stage[]) => facts({ stages: [...done.stages, ...extra] })
    expect(reasons('idle', plus(stage('dividend', 600, 600, 0.2)))).toBe('')
    expect(reasons('activeHeld', plus(stage('moveOn', 5000, 5000, 1.2)))).toBe('')
    expect(result(run('idle', done), 'milestone-1000-reachable').status).toBe('not-yet-available')
    expect(reasons('idle', plus(stage('dividend', 600, 600, 0.2)))).not.toMatch(/milestone/)
  })

  it('does not ask a run that never completed region 1, which had no reason to make them', () => {
    for (const profile of ['idle', 'active', 'baseline', 'activeHeld']) expect(reasons(profile, facts())).toBe('')
  })

  it('exempts a region of fewer than three locations, which has no dividend window to measure', () => {
    for (const profile of ['idle', 'active', 'baseline'])
      expect(reasons(profile, { ...done, regionHasDividendWindow: false }), profile).toBe('')
    // The exemption is for the dividend stage only: the held profile is still asked for its move-on stage.
    expect(reasons('activeHeld', { ...done, regionHasDividendWindow: false })).toMatch(/move-on-delay.*moveOn/)
  })

  it('says the partner is at fault, not the producer, when the paired run never completed region 1', () => {
    const r = run('activeHeld', { ...done, partnerCompletedRegion: false })
    expect(r.verdict).toBe('fail')
    expect(reasons('activeHeld', { ...done, partnerCompletedRegion: false })).toMatch(
      /move-on-delay cannot be measured: the paired run did not complete region 1/,
    )
    expect(reasons('activeHeld', { ...done, partnerCompletedRegion: false })).not.toMatch(/made none/)
  })

  it('does not repeat itself in an exit run, which already asks for the stage', () => {
    const exit = run('idle', done, true).reasons.filter((r) => /dividend/.test(r))
    expect(exit).toEqual(['stage dividend is required at the Phase 1 exit and is not-yet-available (H-1)'])
  })
})

describe('not-yet-available stages and the Phase 1 exit (H-1)', () => {
  it('reports targets without a producer as not-yet-available and does not fail them', () => {
    const r = run('active', facts())
    for (const id of ['first-location-win', 'first-region-complete', 'stall-ratio', 'dividend-band'])
      expect(result(r, id).status).toBe('not-yet-available')
    expect(result(run('activeHeld', facts()), 'move-on-delay').status).toBe('not-yet-available')
    expect(r.targets.map((t) => t.id)).not.toContain('move-on-delay')
    expect(result(run('idle', facts()), 'location-attainable').status).toBe('not-yet-available')
    expect(r.verdict).toBe('pass')
    expect(r.stageStatus.find((s) => s.kind === 'location')!.status).toBe('not-yet-available')
    expect(r.stageStatus.find((s) => s.kind === 'firstPurchase')!.status).toBe('reached')
  })
  it('fails the exit run when a required stage is not-yet-available', () => {
    const r = run('active', facts(), true)
    expect(r.verdict).toBe('fail')
    expect(r.reasons.join('\n')).toMatch(/location.*not-yet-available/)
  })
  // Only the paired held run can produce the move-on stage, so only it is asked for one at exit.
  it('requires the moveOn stage at exit of the held profile only', () => {
    expect(stageDefs.find((s) => s.kind === 'moveOn')!.groups).toEqual(['held'])
    const other = (kind: string) => (kind === 'firstPurchase' ? 0 : kind === 'region' ? 5000 : 600)
    const stages = stageDefs
      .filter((d) => d.requiredAtPhase1Exit && d.kind !== 'moveOn')
      .map((d) => stage(d.kind, other(d.kind), other(d.kind), d.kind === 'dividend' ? 0.2 : undefined))
    const withLocations = [...stages, stage('location', 1200, 600)]
    for (const profile of ['idle', 'active', 'baseline'])
      expect(run(profile, facts({ stages: withLocations }), true).reasons.join('\n'), profile).not.toMatch(/moveOn/)
    expect(run('activeHeld', facts({ stages: withLocations }), true).reasons.join('\n')).toMatch(/moveOn.*required/)
  })
  it('does not require milestone-1000-reachable at exit', () => {
    expect(stageDefs.find((s) => s.kind === 'milestone1000')!.requiredAtPhase1Exit).toBe(false)
    const r = run('active', facts(), true)
    expect(r.reasons.join('\n')).not.toMatch(/milestone1000/)
  })
  it('shows milestone-1000-reachable as a not-yet-available row that never fails a run, exit run included (H-1)', () => {
    for (const profile of ['idle', 'active', 'baseline']) {
      const normal = result(run(profile, facts()), 'milestone-1000-reachable')
      expect(normal.status).toBe('not-yet-available')
      expect(normal.actual).toBeNull()
      const exit = run(profile, facts(), true)
      expect(result(exit, 'milestone-1000-reachable').status).toBe('not-yet-available')
      expect(exit.reasons.join('\n')).not.toMatch(/milestone/i)
    }
    const at = (kind: string) => (kind === 'firstPurchase' ? 0 : kind === 'region' ? 5000 : 600)
    const all = stageDefs
      .filter((d) => d.requiredAtPhase1Exit)
      .map((d) =>
        stage(d.kind, at(d.kind), at(d.kind), d.kind === 'dividend' ? 0.2 : d.kind === 'moveOn' ? 1 : undefined),
      )
    const exit = run('active', facts({ stages: [...all, stage('location', 1200, 600)] }), true)
    expect(result(exit, 'milestone-1000-reachable').status).toBe('not-yet-available')
    expect(exit.verdict).toBe('pass')
  })
  it('measures milestone-1000-reachable once the stage has a producer', () => {
    const r = run('active', facts({ stages: [...facts().stages, stage('milestone1000', 5000, 5000)] }))
    expect(result(r, 'milestone-1000-reachable').status).toBe('pass')
    expect(result(r, 'milestone-1000-reachable').actual).toBe(5000)
    expect(r.stageStatus.find((s) => s.kind === 'milestone1000')!.status).toBe('reached')
  })
  it('fails an exit run for a profile that has no targets, so it cannot pass vacuously', () => {
    const r = run('longRun', facts(), true)
    expect(r.verdict).toBe('fail')
    expect(r.reasons.join('\n')).toMatch(/location.*not-yet-available/)
  })
  it('passes the exit run when every required stage exists', () => {
    const value = (kind: string) => (kind === 'dividend' ? 0.2 : kind === 'moveOn' ? 1 : undefined)
    const at = (kind: string) => (kind === 'firstPurchase' ? 0 : kind === 'region' ? 5000 : 600)
    const all = stageDefs
      .filter((d) => d.requiredAtPhase1Exit)
      .map((d) => stage(d.kind, at(d.kind), at(d.kind), value(d.kind)))
    const r = run('active', facts({ stages: [...all, stage('location', 1200, 600)] }), true)
    expect(r.reasons).toEqual([])
    expect(r.verdict).toBe('pass')
  })
  // A missing stall ratio must not slip through an exit run.
  it('fails an exit run when the stall ratio cannot be measured, though every required stage exists', () => {
    const value = (kind: string) => (kind === 'dividend' ? 0.2 : kind === 'moveOn' ? 1 : undefined)
    const at = (kind: string) => (kind === 'firstPurchase' ? 0 : kind === 'region' ? 5000 : 600)
    const all = stageDefs
      .filter((d) => d.requiredAtPhase1Exit)
      .map((d) => stage(d.kind, at(d.kind), at(d.kind), value(d.kind)))
    for (const profile of ['idle', 'active']) {
      const exit = run(profile, facts({ stages: all }), true)
      expect(exit.verdict, profile).toBe('fail')
      expect(exit.reasons.join('\n'), profile).toMatch(/stall-ratio.*cannot be measured/)
      // Outside an exit run it is still just not-yet-available.
      const normal = run(profile, facts({ stages: all }))
      expect(result(normal, 'stall-ratio').status, profile).toBe('not-yet-available')
      expect(normal.reasons, profile).toEqual([])
    }
  })
})

describe('stall detection', () => {
  const locs = (a: number, b: number) => [stage('location', a, a), stage('location', a + b, b)]
  it('fails a stage longer than the ratio times the previous comparable stage', () => {
    const r = run('active', facts({ stages: locs(100, 331) }))
    expect(result(r, 'stall-ratio').status).toBe('fail')
    expect(result(r, 'stall-ratio').actual).toBeCloseTo(3.31, 9)
    expect(r.verdict).toBe('fail')
  })
  it('passes at the effective ratio of 3.3, labeled as a tolerance pass', () => {
    expect(result(run('active', facts({ stages: locs(100, 330) })), 'stall-ratio').status).toBe('pass (tolerance)')
  })
  it('treats a zero-length previous stage as a stall rather than hiding it', () => {
    const r = run('active', facts({ stages: [stage('location', 0, 0), stage('location', 50, 50)] }))
    expect(result(r, 'stall-ratio').status).toBe('fail')
  })
  it('compares like with like: a region is not compared with a location', () => {
    const r = run('active', facts({ stages: [stage('location', 100, 100), stage('region', 5000, 5000)] }))
    expect(result(r, 'stall-ratio').status).toBe('not-yet-available')
  })
  it('keeps an unbounded ratio visible: a finite capped value that survives JSON, with a reason', () => {
    const r = run('active', facts({ stages: [stage('location', 0, 0), stage('location', 50, 50)] }))
    const t = JSON.parse(JSON.stringify(result(r, 'stall-ratio'))) as { actual: number; detail: string }
    expect(t.actual).toBe(Number.MAX_VALUE)
    expect(t.detail).toMatch(/zero length/)
  })
  it('fails no-stall when the run did not finish in time', () => {
    const r = run('active', facts({ finished: false }))
    expect(result(r, 'no-stall').status).toBe('fail')
    expect(r.verdict).toBe('fail')
  })
  it('names the real cause when a run stopped early, not the day cap', () => {
    const r = run('active', facts({ finished: false, stoppedEarly: 'no eligible purchase' }))
    const t = result(r, 'no-stall')
    expect(t.status).toBe('fail')
    expect(t.detail).toContain('no eligible purchase')
    expect(t.detail).not.toContain('--max-sim-days')
  })
  it('still blames the day cap when the run did not stop early', () => {
    const r = run('active', facts({ finished: false, stoppedEarly: null }))
    expect(result(r, 'no-stall').detail).toContain('--max-sim-days')
  })
})

describe('a stage without a measurement', () => {
  it('fails rather than reporting not-yet-available when the stage exists but carries no value', () => {
    const r = result(run('active', facts({ stages: [stage('dividend', 1, 1)] })), 'dividend-band')
    expect(r.status).toBe('fail')
    expect(r.detail).toBe('stage produced without a measurement')
  })
  it('fails a present stage whose measurement is missing, even for a check target', () => {
    const noTime = { ...stage('milestone1000', 1, 1), reachedAtSec: undefined } as unknown as Stage
    const r = result(run('active', facts({ stages: [noTime] })), 'milestone-1000-reachable')
    expect(r.status).toBe('fail')
    expect(r.detail).toBe('stage produced without a measurement')
  })
  it.each([
    ['NaN', NaN],
    ['-Infinity', -Infinity],
    ['Infinity', Infinity],
  ])('fails a measurement of %s as non-finite, on a range target', (_name, bad) => {
    const r = result(run('active', facts({ stages: [stage('location', bad, 100)] })), 'first-location-win')
    expect(r.status).toBe('fail')
    expect(r.detail).toBe('non-finite measurement')
  })
  it('fails a non-finite measurement on a check target too', () => {
    const r = result(run('active', facts({ stages: [stage('milestone1000', NaN, 1)] })), 'milestone-1000-reachable')
    expect(r.status).toBe('fail')
    expect(r.detail).toBe('non-finite measurement')
  })
  it('stays not-yet-available when the stage is absent', () => {
    expect(result(run('active', facts()), 'dividend-band').status).toBe('not-yet-available')
  })
})

describe('failure reasons carry the numbers', () => {
  it('names the actual and the effective bound for a failed range target', () => {
    const r = run('active', facts({ stages: [stage('location', 99999, 100)] }))
    expect(r.reasons.join('\n')).toMatch(
      /first-location-win failed: outside the effective bounds \(actual 99999 s, effective [^)]*\d/,
    )
  })
  it('names the actual and the effective limit for a failed ratio', () => {
    const r = run('active', facts({ stages: [stage('location', 100, 100), stage('location', 531, 431)] }))
    expect(r.reasons.join('\n')).toMatch(/stall-ratio failed:.*actual 4\.31 ratio, effective at most 3\.3\)/)
  })
  it('names the actual and the effective band for a failed band', () => {
    const r = run('active', facts({ stages: [stage('dividend', 1, 1, 0.9)] }))
    expect(r.reasons.join('\n')).toMatch(/dividend-band failed:.*actual 0\.9 fraction, effective 0\.09 to 0\.44\)/)
  })
})

describe('income-curve target', () => {
  it('passes a finite, non-decreasing run that exercises every formula', () => {
    expect(result(run('active', facts()), 'income-curve').status).toBe('pass')
    expect(result(run('idle', facts()), 'income-curve').status).toBe('pass')
  })
  it('bounds the first purchase with the tolerance', () => {
    const at = (s: number) => run('idle', facts({ stages: [stage('firstPurchase', s), stage('incomeCurve', 3600)] }))
    expect(result(at(60), 'income-curve').status).toBe('pass')
    expect(result(at(66), 'income-curve').status).toBe('pass (tolerance)')
    expect(result(at(67), 'income-curve').status).toBe('fail')
  })
  it('fails a run that never reached the horizon, even with a first purchase', () => {
    const r = run('idle', facts({ stages: [stage('firstPurchase', 0)] }))
    expect(result(r, 'income-curve').status).toBe('fail')
    expect(result(r, 'income-curve').detail).toMatch(/horizon/)
  })
  it('fails without a first purchase, with falling or non-finite income', () => {
    expect(result(run('idle', facts({ stages: [stage('incomeCurve', 3600)] })), 'income-curve').status).toBe('fail')
    expect(result(run('idle', facts({ incomeNonDecreasing: false })), 'income-curve').detail).toMatch(/non-decreasing/)
    expect(result(run('idle', facts({ incomeFinite: false })), 'income-curve').status).toBe('fail')
  })
  it('fails when a formula was not exercised, naming it', () => {
    const f = facts({ formulas: { ...ALL_FORMULAS, milestones: { count: 0, of: 1 } } })
    const r = result(run('idle', f), 'income-curve')
    expect(r.status).toBe('fail')
    expect(r.detail).toMatch(/milestones/)
    const sig = facts({ formulas: { ...ALL_FORMULAS, signatureEffects: { count: 4, of: 5 } } })
    expect(result(run('idle', sig), 'income-curve').detail).toMatch(/signatureEffects/)
  })
  it('asks only the clicking profiles to exercise Grill Master', () => {
    const f = facts({ formulas: { ...ALL_FORMULAS, grillMaster: { count: 0, of: 1 } } })
    expect(result(run('idle', f), 'income-curve').status).toBe('pass')
    expect(result(run('active', f), 'income-curve').status).toBe('fail')
  })
})

describe('regression bands of the offline profiles (P5, owner placeholders)', () => {
  const regionId = 'regression-region-complete'
  const incomeId = 'regression-end-income'
  const offlineFacts = (over: Partial<RunFacts> = {}) =>
    facts({ regionPlaySeconds: 2400, endIncomePerSecond: 1e6, ...over })
  const band = (id: string, profile: 'mixed' | 'longAbsence') => byId(id).profiles[profile]!

  it('puts mixed and longAbsence in groups of their own, each with a band on both measures', () => {
    expect(profileGroups.mixed).toBe('mixed')
    expect(profileGroups.longAbsence).toBe('longAbsence')
    for (const profile of ['mixed', 'longAbsence'] as const) {
      expect(run(profile, offlineFacts()).targets.map((t) => t.id)).toEqual(['no-stall', regionId, incomeId])
      for (const id of [regionId, incomeId]) {
        const b = band(id, profile)
        expect(b.min, `${profile} ${id}`).toBeGreaterThan(0)
        expect(b.max, `${profile} ${id}`).toBeGreaterThan(b.min!)
      }
    }
  })

  it('judges the bands exactly: the 10% tolerance does not widen a regression band', () => {
    for (const id of [regionId, incomeId]) {
      const { min, max } = band(id, 'mixed')
      const at = (value: number) => {
        const f = id === regionId ? { regionPlaySeconds: value } : { endIncomePerSecond: value }
        return result(run('mixed', offlineFacts(f)), id)
      }
      expect(at(min!).status).toBe('pass')
      expect(at(max!).status).toBe('pass')
      expect(at(min! * 0.99).status).toBe('fail')
      expect(at(max! * 1.01).status).toBe('fail')
      expect(result(run('mixed', offlineFacts()), id).effective).toEqual(band(id, 'mixed'))
    }
  })

  it('fails the run, which makes sim:nightly exit non-zero, when a value leaves its band', () => {
    const out = run('longAbsence', offlineFacts({ endIncomePerSecond: band(incomeId, 'longAbsence').max! * 2 }))
    expect(result(out, incomeId).status).toBe('fail')
    expect(out.verdict).toBe('fail')
    expect(out.reasons.join('\n')).toMatch(new RegExp(`target ${incomeId} failed`))
  })

  it('fails, rather than reporting not-yet-available, a run that never completed region 1', () => {
    const out = run('mixed', offlineFacts({ regionPlaySeconds: null }))
    expect(result(out, regionId).status).toBe('fail')
    expect(result(out, regionId).detail).toMatch(/region 1/)
    expect(out.verdict).toBe('fail')
  })

  it('fails, rather than reporting not-yet-available, a run with no end income', () => {
    const out = run('longAbsence', offlineFacts({ endIncomePerSecond: null }))
    expect(result(out, incomeId).status).toBe('fail')
    expect(out.verdict).toBe('fail')
  })

  it('keeps the per-PR profiles free of the regression targets', () => {
    for (const profile of ['idle', 'active', 'baseline', 'activeHeld'])
      expect(run(profile, facts()).targets.map((t) => t.id)).not.toContain(regionId)
  })
})
