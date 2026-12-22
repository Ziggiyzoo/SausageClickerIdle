import { describe, expect, it } from 'vitest'
import { createCore } from '../core/index.ts'
import { config } from '../data/index.ts'

describe('the shipped Sausage Catch bands', () => {
  it('resolve a score at and just under each minimum', () => {
    const { bands } = createCore(config)
    const scores = [0, 9.9, 10, 15.9, 16, 21.9, 22]
    expect(scores.map((score) => bands.resolveBand('sausage-catch', score))).toEqual([
      'bad',
      'bad',
      'ok',
      'ok',
      'good',
      'good',
      'perfect',
    ])
  })
})
