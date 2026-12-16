import { describe, expect, it } from 'vitest'
import { tinyConfig } from '../config/fixture.ts'
import { createApply } from './apply.ts'
import type { Action } from './apply.ts'
import { createDerive } from './derive.ts'
import { initialState } from './state.ts'

const config = tinyConfig()
const { apply } = createApply(config, createDerive(config))
const s0 = initialState(config, 1)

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
