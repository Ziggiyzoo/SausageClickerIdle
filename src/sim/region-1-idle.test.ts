import { describe, expect, it, vi } from 'vitest'
import { offNominal, reportOf } from './region-1.testing.ts'

// Post-Epic-9 region-1 balance fix (P4, D35): a seed that passes only on the 10% tolerance is `pass (tolerance)`, and the
// measured value is also compared with the nominal bound, so the check does not rest on the label.
vi.setConfig({ testTimeout: 240_000 })

describe('idle on its nominal bounds', () => {
  it('passes every timing target on its nominal bounds on seeds 1 to 20', () => {
    expect(offNominal('idle')).toEqual([])
  })

  it('has the timing targets, so the check above is not vacuous', () => {
    expect(reportOf('idle', 1).targets.map((t) => t.id)).toEqual(
      expect.arrayContaining(['first-location-win', 'first-region-complete', 'location-attainable']),
    )
  })
})
