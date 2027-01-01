// Story 7.3, AC 1 and 2: the migration machinery on the real and synthetic chains.
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import * as v from 'valibot'
import { readSynthetic, syntheticChain } from '../../../../tests/fixtures/saves/synthetic/chain.ts'
import { SaveError } from '../error.ts'
import { SCHEMA_VERSION, migratePayload, migration, migrations } from './index.ts'
import type { MigrationChain } from './index.ts'

const clone = <T>(x: T): T => structuredClone(x)
const failure = (run: () => unknown): SaveError => {
  try {
    run()
  } catch (error) {
    if (error instanceof SaveError) return error
    throw error
  }
  throw new Error('expected a SaveError')
}

describe('the real chain', () => {
  const chain = { current: SCHEMA_VERSION, steps: migrations }
  const { payload: v4 } = JSON.parse(
    readFileSync(new URL('../../../../tests/fixtures/saves/v4.json', import.meta.url), 'utf8'),
  ) as { payload: Record<string, unknown> }

  // A bump of SCHEMA_VERSION without a step fails here, before it can strand a player's save.
  it('has one step for every version below the current one, and no others', () => {
    const expected = Array.from({ length: SCHEMA_VERSION - 1 }, (_, i) => i + 1)
    expect(Object.keys(migrations).map(Number).sort()).toEqual(expected)
  })

  it('leaves a payload at the current version as it is', () => {
    const payload = { anything: 1 }
    expect(migratePayload(chain, SCHEMA_VERSION, payload)).toBe(payload)
  })

  it('clears only the v4 slice flag', () => {
    expect(v4.endOfSlice).toBe(true)
    expect(migratePayload(chain, 4, v4)).toEqual({ ...v4, endOfSlice: false })
  })

  it.each([
    ['familyCounts', (p: Record<string, unknown>) => delete p.familyCounts],
    ['familyCounts', (p: Record<string, unknown>) => (p.familyCounts = [])],
    ['unknownField', (p: Record<string, unknown>) => (p.unknownField = true)],
    ['endOfSlice', (p: Record<string, unknown>) => (p.endOfSlice = 'true')],
  ])('refuses a v4 payload with an invalid %s field at step 4', (field, edit) => {
    const bad = clone(v4)
    edit(bad)
    const error = failure(() => migratePayload(chain, 4, bad))
    expect(error.code).toBe('migration')
    expect(error.message).toContain(`save format 4 at ${field}`)
  })

  it('refuses v6 and reports v5 as the last supported version', () => {
    const error = failure(() => migratePayload(chain, 6, v4))
    expect(error.code).toBe('newer-version')
    expect(error.message).toMatch(/format 6.*up to 5/)
  })
})

describe('the synthetic chain v0, v1, v2 (AC 2)', () => {
  it('carries each version to the next and ends at the fixture of the current version', () => {
    const chain = syntheticChain()
    expect(migratePayload(chain, 0, readSynthetic(0))).toEqual(readSynthetic(2))
    expect(migratePayload(chain, 1, readSynthetic(1))).toEqual(readSynthetic(2))
    expect(migratePayload(chain, 2, readSynthetic(2))).toEqual(readSynthetic(2))
  })

  it('runs the steps in order, each once', () => {
    const chain = syntheticChain()
    const calls: number[] = []
    const watched: MigrationChain = {
      ...chain,
      steps: Object.fromEntries(
        Object.entries(chain.steps).map(([from, step]) => [
          from,
          { ...step, up: (old: unknown) => (calls.push(Number(from)), step.up(old)) },
        ]),
      ),
    }
    migratePayload(watched, 0, readSynthetic(0))
    expect(calls).toEqual([0, 1])
  })

  it('sets the default of a new field in the migration, not in the version that lacks it', () => {
    expect(readSynthetic(0)).not.toHaveProperty('labels')
    expect(migratePayload(syntheticChain(), 0, readSynthetic(0))).toHaveProperty('labels', ['plain'])
  })

  it('is pure: the input is not changed and the same input gives the same output', () => {
    const input = readSynthetic(0)
    const before = clone(input)
    const first = migratePayload(syntheticChain(), 0, input)
    const second = migratePayload(syntheticChain(), 0, input)
    expect(input).toEqual(before)
    expect(second).toEqual(first)
  })

  it('does not freeze the caller payload, even through a loose input schema', () => {
    const chain: MigrationChain = { current: 1, steps: { 0: migration(v.unknown(), (old) => old) } }
    const input = { nested: { a: 1 } }
    migratePayload(chain, 0, input)
    expect(Object.isFrozen(input)).toBe(false)
    expect(Object.isFrozen(input.nested)).toBe(false)
  })

  it('fails a step that changes its input, and leaves the original untouched', () => {
    const chain: MigrationChain = {
      current: 1,
      steps: {
        0: migration(v.object({ cash: v.string() }), (old) => {
          old.cash = 'changed'
          return old
        }),
      },
    }
    const input = readSynthetic(0)
    const before = clone(input)
    expect(failure(() => migratePayload(chain, 0, input)).code).toBe('migration')
    expect(input).toEqual(before)
  })

  it('turns a throwing step into a typed error that names the step, with no stack and no cause text', () => {
    const boom = vi.fn(() => {
      throw new Error('secret internals at /home/x/y.ts:1:2')
    })
    const chain: MigrationChain = { current: 2, steps: { ...syntheticChain().steps, 1: migration(v.unknown(), boom) } }
    const input = readSynthetic(0)
    const before = clone(input)
    const error = failure(() => migratePayload(chain, 0, input))
    expect(boom).toHaveBeenCalled()
    expect(error.code).toBe('migration')
    expect(error.message).toMatch(/save format 1/)
    expect(error.message).not.toMatch(/secret|\.ts|\n\s+at /)
    expect(input).toEqual(before)
  })

  it('refuses a payload that does not fit the input schema of the version it claims', () => {
    // A v1 payload sent in as v0 has a field v0 does not allow.
    const error = failure(() => migratePayload(syntheticChain(), 0, readSynthetic(1)))
    expect(error.code).toBe('migration')
    expect(error.message).toMatch(/format 0/)
  })

  it('refuses the output of a step that the next step cannot read', () => {
    const chain: MigrationChain = {
      current: 2,
      steps: { ...syntheticChain().steps, 0: migration(v.unknown(), () => ({ nonsense: true })) },
    }
    expect(failure(() => migratePayload(chain, 0, readSynthetic(0))).code).toBe('migration')
  })

  it('refuses a version with no step to carry it on', () => {
    const steps = { 0: syntheticChain().steps[0]! }
    const error = failure(() => migratePayload({ current: 2, steps }, 0, readSynthetic(0)))
    expect(error.code).toBe('migration')
    expect(error.message).toMatch(/format 1/)
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1.5, -1])(
    'refuses %s as a version',
    (from) => {
      const chain = syntheticChain()
      const error = failure(() => migratePayload(chain, from, readSynthetic(0)))
      expect(error.code).toBe('migration')
      expect(error.message).not.toMatch(/newer version/)
    },
  )

  it('turns an input check that throws into a typed error when called directly, with no raw error', () => {
    const chain: MigrationChain = {
      current: 1,
      steps: {
        0: migration(
          v.custom(() => {
            throw new Error('internal detail')
          }),
          (old) => old,
        ),
      },
    }
    const error = failure(() => migratePayload(chain, 0, {}))
    expect(error.code).toBe('migration')
    expect(error.message).not.toMatch(/internal detail/)
  })

  it('refuses a payload from a newer version than the chain ends at', () => {
    const error = failure(() => migratePayload(syntheticChain(), 3, {}))
    expect(error.code).toBe('newer-version')
    expect(error.message).toMatch(/format 3/)
    expect(error.message).toMatch(/up to 2/)
  })
})
