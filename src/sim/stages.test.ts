import { describe, expect, it } from 'vitest'
import { createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { stageDefs } from '../data/targets/phase1.ts'
import { PROFILES } from './profiles.ts'
import { buildReport } from './report.ts'
import { runOne } from './run.ts'

// A stage with no number, or a target that reads none, must fail here, not pass silently: the shape
// a producer must emit is pinned by a run, not only by hand-made facts.
const core = createCore(config)

// Kinds a single run does not produce. moveOn is the paired held run's (Story 5.2): `cli.test.ts` and
// `pair.test.ts` pin it. When a single run gains it this test fails: take the kind out of this list, and
// the run is then held to the same numeric rule as the others.
const NO_PRODUCER = ['moveOn']

describe.each(['idle', 'active'] as const)('every required stage kind on the shipped config (%s)', (name) => {
  const profile = PROFILES[name]!
  const result = runOne(core, profile, 1)
  const report = buildReport({
    core,
    profile,
    seed: 1,
    phase: 1,
    result,
    gameVersion: '0.0.0',
    nodeVersion: process.version,
    phaseExit: false,
    maxSimDays: 14,
  })
  const required = stageDefs.filter((d) => d.requiredAtPhase1Exit)

  it('covers the stage kinds the targets know', () => {
    expect(required.map((d) => d.kind)).toEqual([
      'firstPurchase',
      'incomeCurve',
      'location',
      'region',
      'dividend',
      'moveOn',
    ])
  })

  it.each(required.map((d) => d.kind))('%s yields a finite time, or has no producer yet', (kind) => {
    const stages = result.stages.filter((s) => s.kind === kind)
    if (NO_PRODUCER.includes(kind)) {
      expect(stages, `${kind} now has a producer: remove it from NO_PRODUCER`).toEqual([])
      expect(report.stageStatus.find((s) => s.kind === kind)!.status).toBe('not-yet-available')
      return
    }
    expect(stages.length, kind).toBeGreaterThan(0)
    for (const s of stages) {
      expect(Number.isFinite(s.reachedAtSec), `${kind} ${s.id} reachedAtSec`).toBe(true)
      expect(Number.isFinite(s.durationSec), `${kind} ${s.id} durationSec`).toBe(true)
    }
    expect(report.stageStatus.find((s) => s.kind === kind)!.status).toBe('reached')
  })

  it('gives every target that reads a produced stage a finite measurement, and the stall ratio too', () => {
    const readers = report.targets.filter((t) => t.status !== 'not-yet-available' && t.type !== 'check')
    expect(readers.map((t) => t.id)).toEqual(
      expect.arrayContaining(['first-location-win', 'first-region-complete', 'stall-ratio', 'dividend-band']),
    )
    for (const t of readers) {
      expect(typeof t.actual, t.id).toBe('number')
      expect(Number.isFinite(t.actual), t.id).toBe(true)
    }
    const income = report.targets.find((t) => t.id === 'income-curve')!
    expect(Number.isFinite(income.actual), 'income-curve').toBe(true)
  })

  it('passes the dividend band, the stall rule and the whole verdict (Story 5.2)', () => {
    const band = report.targets.find((t) => t.id === 'dividend-band')!
    expect(band.status).toBe('pass')
    expect(band.actual).toBeGreaterThanOrEqual(0.1)
    expect(band.actual).toBeLessThanOrEqual(0.4)
    expect(report.reasons).toEqual([])
    expect(report.verdict).toBe('pass')
  })

  it('leaves exactly the targets with no producer unmeasured', () => {
    const expected = ['milestone-1000-reachable']
    expect(
      report.targets
        .filter((t) => t.status === 'not-yet-available')
        .map((t) => t.id)
        .sort(),
    ).toEqual(expected)
  })
})
