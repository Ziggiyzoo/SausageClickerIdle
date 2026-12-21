import { describe, expect, it } from 'vitest'
import { moveOnStage } from './pair.ts'
import type { Stage } from './types.ts'

const region = (at: number): Stage => ({
  kind: 'region',
  id: '1',
  reachedAtSec: at,
  durationSec: at,
  ratioToPrevious: null,
})

describe('the paired move-on stage (Story 5.2, owner decision OD3)', () => {
  it('is the held run region time over the quick run region time, as a stage with a value', () => {
    expect(moveOnStage({ stages: [region(5400)] }, { stages: [region(4000)] })).toEqual({
      kind: 'moveOn',
      id: '1',
      reachedAtSec: 5400,
      durationSec: 5400,
      ratioToPrevious: null,
      value: 1.35,
    })
  })

  it('reports a held run that finishes sooner as a ratio below 1', () => {
    expect(moveOnStage({ stages: [region(3600)] }, { stages: [region(4000)] })!.value).toBe(0.9)
  })

  it('is absent when either run has no region stage, or the quick run took no time', () => {
    expect(moveOnStage({ stages: [] }, { stages: [region(4000)] })).toBeNull()
    expect(moveOnStage({ stages: [region(4000)] }, { stages: [] })).toBeNull()
    expect(moveOnStage({ stages: [region(4000)] }, { stages: [region(0)] })).toBeNull()
  })

  it('is absent for regions that differ, or a duration that is zero or not finite', () => {
    expect(moveOnStage({ stages: [{ ...region(4000), id: '2' }] }, { stages: [region(4000)] })).toBeNull()
    expect(moveOnStage({ stages: [region(0)] }, { stages: [region(4000)] })).toBeNull()
    expect(moveOnStage({ stages: [region(Number.NaN)] }, { stages: [region(4000)] })).toBeNull()
    expect(moveOnStage({ stages: [region(Infinity)] }, { stages: [region(4000)] })).toBeNull()
    expect(moveOnStage({ stages: [region(4000)] }, { stages: [region(Infinity)] })).toBeNull()
  })
})
