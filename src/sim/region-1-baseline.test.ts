import { describe, expect, it, vi } from 'vitest'
import { offNominal, reportOf } from './region-1.testing.ts'

vi.setConfig({ testTimeout: 240_000 })

describe('baseline on its nominal bounds (it uses the active targets, NFR9)', () => {
  it('passes every timing target on its nominal bounds on seeds 1 to 20', () => {
    expect(offNominal('baseline')).toEqual([])
  })

  it('has the timing targets, so the check above is not vacuous', () => {
    expect(reportOf('baseline', 1).targets.map((t) => t.id)).toEqual(
      expect.arrayContaining(['first-location-win', 'first-region-complete', 'stall-ratio', 'dividend-band']),
    )
  })
})
