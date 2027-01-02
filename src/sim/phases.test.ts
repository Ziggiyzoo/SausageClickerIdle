import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { applyOverrides, createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { PHASE_1, PHASES, phaseWinCheck } from './phases.ts'
import { PROFILES } from './profiles.ts'
import { runOne } from './run.ts'
import type { Stage } from './run.ts'

describe('phaseWinCheck', () => {
  it('checks the configured final location of the overridden Phase 2 region', () => {
    const core = createCore(applyOverrides(config, { dimensionUnlockRegion: 2 }))
    const win = { heldSince: 100, peakShare: 0.95 }
    const state = { ...core.initialState(1), time: 100, location: 3, win }
    const phase2Win = phaseWinCheck(core, PHASES.get(2)!)
    const final = { ...state, region: 1, location: core.config.regions[1]!.locations.length - 1 }

    expect(phaseWinCheck(core, PHASE_1)(state)).toBe(win)
    expect(phase2Win(state)).toBeNull()
    expect(phase2Win({ ...final, location: final.location - 1 })).toBeNull()
    expect(phase2Win({ ...final, win: null })).toBeNull()
    expect(phase2Win(final)).toBe(win)
  })
})

describe('Phase 2 stage data', () => {
  it('defines a required stage for each location, region and dividend window past region 1', () => {
    const phase = PHASES.get(2)!
    const stages = phase.targetData.stageDefsFor(config)
    const live = stages.filter((s) => s.failsIfAbsent)
    expect(live.filter((s) => s.kind === 'location').map((s) => s.id)).toEqual([
      '2.1',
      '2.2',
      '2.3',
      '2.4',
      '3.1',
      '3.2',
      '3.3',
      '3.4',
    ])
    expect(live.filter((s) => s.kind === 'region').map((s) => s.id)).toEqual(['2', '3'])
    expect(live.filter((s) => s.kind === 'dividend').map((s) => s.id)).toEqual(['2', '3'])
    expect(live.every((s) => s.requiredAtPhase1Exit)).toBe(true)
  })
})

describe('P0-58 phase parity', () => {
  it('uses the same shipped config and applies the same CLI override in both phases', () => {
    const changes = [{}, { START_CASH: config.balance.START_CASH + 1 }]
    const hashes = changes.map((overrides) => {
      const expected = createCore(applyOverrides(config, overrides)).configHash
      for (const phase of ['1', '2']) {
        const args = ['src/sim/cli.ts', 'run', '--phase', phase, '--profile', 'idle', '--seeds', '1']
        args.push('--max-sim-days', '0.0001')
        for (const [key, value] of Object.entries(overrides)) args.push('--set', `${key}=${value}`)
        const run = spawnSync(process.execPath, args, { encoding: 'utf8' })

        expect(run.status, run.stderr).toBe(1)
        expect(run.stdout).toContain(`Config \`${expected}\``)
        expect(run.stdout).toContain(`phase ${phase}.`)
      }
      return expected
    })
    expect(new Set(hashes).size).toBe(changes.length)
  })

  it('records identical region 1 stages and times for the same shipped idle seed', () => {
    const core = createCore(config)
    const profile = PROFILES.idle!
    const phase1 = runOne(core, profile, 1, { phase: PHASE_1 })
    const phase2 = runOne(core, profile, 1, {
      phase: PHASES.get(2)!,
      endTime: phase1.stats.endTime + 1,
    })
    const regionOneStages = (result: typeof phase1): Stage[] =>
      result.stages.filter(
        (s) =>
          (s.kind === 'location' && s.id.startsWith('1.')) ||
          ((s.kind === 'region' || s.kind === 'dividend') && s.id === '1'),
      )

    expect(phase1.finished).toBe(true)
    expect(phase2.fault).toBeNull()
    expect(regionOneStages(phase1).map(({ kind, id }) => [kind, id])).toEqual([
      ['location', '1.1'],
      ['location', '1.2'],
      ['location', '1.3'],
      ['dividend', '1'],
      ['location', '1.4'],
      ['region', '1'],
    ])
    expect(regionOneStages(phase2)).toEqual(regionOneStages(phase1))
  })
})
