import { describe, expect, it } from 'vitest'
import { tinyConfig } from '../config/fixture.ts'
import { apply } from './apply.ts'
import type { Action } from './apply.ts'
import { initialState } from './state.ts'

const s0 = initialState(tinyConfig(), 1)

describe('apply', () => {
  it('sets attention without touching anything else', () => {
    const s1 = apply(s0, { type: 'setAttention', on: true })
    expect(s1.attention).toBe(true)
    expect({ ...s1, attention: false }).toEqual(s0)
  })

  it('returns the same state for a no-op', () => {
    expect(apply(s0, { type: 'setAttention', on: false })).toBe(s0)
  })

  it('rejects an unknown action and a malformed one', () => {
    expect(() => apply(s0, { type: 'nope' } as unknown as Action)).toThrow('unknown action')
    expect(() => apply(s0, { type: 'setAttention', on: 1 } as unknown as Action)).toThrow('boolean')
  })
})
