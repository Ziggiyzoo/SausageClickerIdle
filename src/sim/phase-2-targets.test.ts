import { beforeAll, describe, expect, it } from 'vitest'
import { tinyConfig } from '../core/config/fixture.ts'
import { createCore } from '../core/index.ts'
import type { GameConfig } from '../core/index.ts'
import { PHASES } from './phases.ts'
import { PROFILES } from './profiles.ts'
import { buildReport } from './report.ts'
import type { Report } from './report.ts'
import { runOne } from './run.ts'
import type { RunResult } from './run.ts'

const miniConfigPhase2 = (): GameConfig => {
  const base = tinyConfig()
  const tierItems = [base.items.slice(0, 1), base.items.slice(1, 2), base.items.slice(2)]
  return {
    ...base,
    balance: {
      ...base.balance,
      WIN_THRESHOLD: 0.8,
      RIVAL_REGION_STEP: 3,
      RIVAL_LOCATION_STEP: 2,
      RIVAL_GROWTH: 0.00001,
      // Earlier conquests carry forward, so both later windows need room below the dividend ceiling.
      DIVIDEND_MIN: 0.035,
      DIVIDEND_MAX: 0.035,
    },
    items: base.items.map((item) => ({ ...item, baseCost: 3, baseOutput: 1.5 })),
    dimensionUnlockRegion: 3,
    regions: tierItems.map((items, index) => {
      const region = index + 1
      return {
        id: `region-${region}`,
        name: `Region ${region}`,
        tierLabel: `Tier ${region}`,
        itemIds: items.map(({ id }) => id),
        locations: [1, 2, 3, 4].map((location) => ({
          id: `location-${region}-${location}`,
          name: `Location ${location}`,
          rivalName: 'Rival',
          rivalGrowthScale: 1,
        })),
      }
    }),
  }
}

const phase = PHASES.get(2)!
const profile = PROFILES.idle!
const seed = 1
const maxSimSeconds = 150
const expectedStages = ['2', '3'].flatMap((id) => [
  ...[1, 2, 3, 4].map((location) => ({ kind: 'location', id: `${id}.${location}` })),
  { kind: 'region', id },
  { kind: 'dividend', id },
])

const target = (report: Report, id: string) => report.targets.find((target) => target.id === id)

describe('Phase 2 mini-config', () => {
  let core: ReturnType<typeof createCore>
  let successfulRun: RunResult

  beforeAll(() => {
    core = createCore(miniConfigPhase2())
    successfulRun = runOne(core, profile, seed, { phase, maxSimSeconds })
  })

  const reportFor = (result: RunResult, phaseExit = true, cap = maxSimSeconds): Report =>
    buildReport({
      core,
      profile,
      seed,
      phase: 2,
      result,
      gameVersion: '0.0.0',
      nodeVersion: 'v26',
      phaseExit,
      maxSimDays: cap / 86400,
    })

  it('P0-57 passes each nominal target when the payback bot reaches the dimension 1 stop', () => {
    const report = reportFor(successfulRun)

    expect(successfulRun.finished).toBe(true)
    expect(successfulRun.fault).toBeNull()
    expect(successfulRun.stats.purchases).toHaveProperty('bun-tray', expect.any(Number))
    expect(successfulRun.stats.purchases).toHaveProperty('condiment-station', expect.any(Number))
    expect(successfulRun.stats.purchases).toHaveProperty('second-griddle', expect.any(Number))
    expect(report.stages.filter(({ kind }) => kind === 'dimension')).toMatchObject([{ id: '1' }])
    expect(report.stages.filter(({ kind, id }) => kind === 'dividend' && id !== '1')).toMatchObject([
      { id: '2', value: expect.any(Number) },
      { id: '3', value: expect.any(Number) },
    ])
    expect(report.verdict).toBe('pass')
    expect(report.targets.map(({ id, status }) => [id, status])).toEqual([
      ['stall-ratio', 'pass'],
      ['location-attainable', 'pass'],
      ['dividend-band', 'pass'],
      ['no-stall', 'pass'],
    ])
  })

  it.each(expectedStages)('P0-56 fails phase exit when only $kind $id is missing', ({ kind, id }) => {
    const result = {
      ...successfulRun,
      stages: successfulRun.stages.filter((stage) => stage.kind !== kind || stage.id !== id),
    }
    const report = reportFor(result)

    expect(report.verdict).toBe('fail')
    expect(report.stageStatus).toContainEqual({ kind, id, status: 'not-yet-available', requiredAtPhaseExit: true })
    expect(report.reasons).toContainEqual(
      expect.stringContaining(`stage ${kind} ${id} is required at the Phase 2 exit`),
    )
    expect(report.targets.every(({ status }) => status === 'pass')).toBe(true)
    expect(reportFor(result, false).verdict).toBe('fail')
  })

  it('P0-57 fails no-stall when the time cap interrupts region 3', () => {
    const cap = 80
    const result = runOne(core, profile, seed, { phase, maxSimSeconds: cap })
    const report = reportFor(result, false, cap)

    expect(result.finalState.region).toBe(2)
    expect(result.fault).toBeNull()
    expect(result.finished).toBe(false)
    expect(target(report, 'no-stall')).toMatchObject({
      status: 'fail',
      detail: expect.stringContaining('--max-sim-days'),
    })
    expect(report.verdict).toBe('fail')
  })

  it.each([
    [5400, 'pass'],
    [5401, 'pass (tolerance)'],
    [5940, 'pass (tolerance)'],
    [5941, 'fail'],
  ])('P0-57 evaluates a longest location of %s seconds as %s', (durationSec, status) => {
    const stages = successfulRun.stages
    const longest = Math.max(
      ...stages
        .filter(({ kind, id }) => kind === 'location' && !id.startsWith('1.'))
        .map(({ durationSec }) => durationSec),
    )
    // Scaling preserves the location ratios so only the attainable target can fail.
    const report = reportFor({
      ...successfulRun,
      stages: stages.map((stage) =>
        stage.kind === 'location' ? { ...stage, durationSec: (stage.durationSec / longest) * durationSec } : stage,
      ),
    })

    expect(target(report, 'location-attainable')).toMatchObject({ actual: durationSec, status })
    expect(target(report, 'stall-ratio')).toMatchObject({ status: 'pass' })
    expect(report.verdict).toBe(status === 'fail' ? 'fail' : 'pass')
  })

  it.each([
    ['1.4', '2.1', 30, 'pass'],
    ['1.4', '2.1', 31, 'pass (tolerance)'],
    ['1.4', '2.1', 33, 'pass (tolerance)'],
    ['1.4', '2.1', 34, 'fail'],
    ['2.4', '3.1', 34, 'fail'],
  ])('P0-57 rates the tier crossing %s to %s at %s seconds as %s', (previous, current, durationSec, status) => {
    const report = reportFor({
      ...successfulRun,
      stages: successfulRun.stages.map((stage) => {
        if (stage.kind !== 'location') return stage
        if (stage.id === previous) return { ...stage, durationSec: 10 }
        if (stage.id === current) return { ...stage, durationSec }
        return stage
      }),
    })

    expect(target(report, 'stall-ratio')).toMatchObject({ actual: durationSec / 10, status })
    expect(target(report, 'location-attainable')).toMatchObject({ status: 'pass' })
    expect(report.verdict).toBe(status === 'fail' ? 'fail' : 'pass')
  })

  it.each([
    [0.089, 'fail'],
    [0.09, 'pass (tolerance)'],
    [0.1, 'pass'],
    [0.4, 'pass'],
    [0.44, 'pass (tolerance)'],
    [0.441, 'fail'],
  ])('P0-57 evaluates a dividend share of %s as %s with another in-band window', (value, status) => {
    const report = reportFor({
      ...successfulRun,
      stages: successfulRun.stages.map((stage) =>
        stage.kind === 'dividend' && stage.id === '3' ? { ...stage, value } : stage,
      ),
    })

    expect(target(report, 'dividend-band')).toMatchObject({ status })
    if (status !== 'pass') expect(target(report, 'dividend-band')).toMatchObject({ actual: value })
    expect(report.verdict).toBe(status === 'fail' ? 'fail' : 'pass')
  })
})
