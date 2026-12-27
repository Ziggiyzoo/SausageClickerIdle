import { describe, expect, it, vi } from 'vitest'
import { withMoveOn } from './pair.ts'
import { core, offNominal, outsideNominal, reportOf, runOf } from './region-1.testing.ts'

vi.setConfig({ testTimeout: 240_000 })

describe('active on its nominal bounds', () => {
  it('passes every timing target on its nominal bounds on seeds 1 to 20', () => {
    expect(offNominal('active')).toEqual([])
  })

  it('has the timing targets, so the check above is not vacuous', () => {
    expect(reportOf('active', 1).targets.map((t) => t.id)).toEqual(
      expect.arrayContaining(['first-location-win', 'first-region-complete', 'stall-ratio', 'dividend-band']),
    )
  })
})

describe('activeHeld keeps the move-on delay (P4 done criterion)', () => {
  it('passes move-on-delay on seeds 1 to 5, on its nominal bound', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const held = withMoveOn(runOf(core, 'activeHeld', seed), runOf(core, 'active', seed))
      const t = reportOf('activeHeld', seed, held).targets.find((x) => x.id === 'move-on-delay')!
      expect(t.status, `seed ${seed}`).toBe('pass')
      expect(outsideNominal(t), `seed ${seed}`).toBe(false)
    }
  })
})
