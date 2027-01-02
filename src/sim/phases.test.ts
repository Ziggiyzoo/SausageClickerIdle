import { describe, expect, it } from 'vitest'
import { config } from '../data/index.ts'
import { PHASES } from './phases.ts'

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
