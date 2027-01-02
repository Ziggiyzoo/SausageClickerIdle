import { describe, expect, it } from 'vitest'
import { applyOverrides, createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { PHASE_1, PHASES, phaseWinCheck } from './phases.ts'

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
