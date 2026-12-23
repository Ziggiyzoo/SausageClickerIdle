// Story 7.3, AC 1 and 5: `decode` carries an older save through the chain, then the current reader. The game has one
// schema version, so a second core runs a chain with one step on top of it (`bumpChain`).
import { describe, expect, it, vi } from 'vitest'
import { CLICKS_ADDED, bumpChain } from '../../../tests/fixtures/saves/synthetic/chain.ts'
import { tinyConfig } from '../config/fixture.ts'
import { SCHEMA_VERSION, SaveError, createCore } from '../index.ts'
import type { GameState } from '../index.ts'
import { migration } from './migrations/index.ts'
import type { MigrationChain } from './migrations/index.ts'
import * as v from 'valibot'

const META = { gameVersion: '0.1.0', savedAt: 1_765_470_000_000, highWater: 1_765_470_001_000 }
const coreWith = (chain?: MigrationChain) => createCore(tinyConfig(), {}, {}, undefined, chain)
const v1Core = coreWith()
const played = (): GameState => ({ ...v1Core.initialState(3), clicks: 40 })
const v1Text = v1Core.save.encode(played(), META)
const failure = (run: () => unknown): SaveError => {
  try {
    run()
  } catch (error) {
    if (error instanceof SaveError) return error
    throw error
  }
  throw new Error('expected a SaveError')
}

describe('the version a core reads and writes', () => {
  it('is the real current version by default, and the chain injected otherwise', () => {
    expect(v1Core.save.schemaVersion).toBe(SCHEMA_VERSION)
    expect(coreWith(bumpChain()).save.schemaVersion).toBe(SCHEMA_VERSION + 1)
  })

  it('writes the current version into the envelope', () => {
    const text = coreWith(bumpChain()).save.encode(played(), META)
    expect((JSON.parse(text) as { schemaVersion: number }).schemaVersion).toBe(SCHEMA_VERSION + 1)
  })
})

describe('an older save (AC 1)', () => {
  const core = coreWith(bumpChain())

  it('goes through the chain, then the current reader, and reports the version it was saved at', () => {
    const loaded = core.save.decode(v1Text)
    expect(loaded.state.clicks).toBe(40 + CLICKS_ADDED)
    expect(loaded.meta.schemaVersion).toBe(SCHEMA_VERSION)
  })

  it('checks the checksum on the payload as it was saved, before any step runs', () => {
    const up = vi.fn((old: Record<string, unknown>) => old)
    const envelope = JSON.parse(v1Text) as { payload: Record<string, unknown> }
    envelope.payload.clicks = 41
    const error = failure(() => coreWith(bumpChain(up)).save.decode(JSON.stringify(envelope)))
    expect(error.code).toBe('checksum')
    expect(up).not.toHaveBeenCalled()
  })

  it('runs no step for a save at the current version', () => {
    const up = vi.fn((old: Record<string, unknown>) => old)
    const next = coreWith(bumpChain(up))
    const text = next.save.encode(played(), META)
    expect(next.save.decode(text).state.clicks).toBe(40)
    expect(up).not.toHaveBeenCalled()
  })

  it('validates what the chain returns against the current schema, with no default set at the read site', () => {
    const dropsAField = coreWith(
      bumpChain((old) => Object.fromEntries(Object.entries(old).filter(([key]) => key !== 'debugUsed'))),
    )
    const error = failure(() => dropsAField.save.decode(v1Text))
    expect(error.code).toBe('invalid')
    expect(error.message).toMatch(/debugUsed/)
  })

  it('refuses a version newer than the build, naming it', () => {
    const text = v1Text.replace(`"schemaVersion":${SCHEMA_VERSION}`, `"schemaVersion":${SCHEMA_VERSION + 2}`)
    const error = failure(() => core.save.decode(text))
    expect(error.code).toBe('newer-version')
    expect(error.message).toMatch(new RegExp(`format ${SCHEMA_VERSION + 2}`))
    expect(error.message).toMatch(new RegExp(`up to ${SCHEMA_VERSION + 1}`))
  })

  it('refuses a version the chain has no step for', () => {
    const gap: MigrationChain = { current: SCHEMA_VERSION + 2, steps: bumpChain().steps }
    const error = failure(() =>
      coreWith(gap).save.decode(
        v1Text.replace(`"schemaVersion":${SCHEMA_VERSION}`, `"schemaVersion":${SCHEMA_VERSION + 1}`),
      ),
    )
    expect(error.code).toBe('migration')
  })

  it('turns a throwing input check into a typed error as well', () => {
    const odd = coreWith({
      current: SCHEMA_VERSION + 1,
      steps: {
        [SCHEMA_VERSION]: migration(
          v.custom(() => {
            throw new Error('internal detail')
          }),
          (old) => old,
        ),
      },
    })
    const error = failure(() => odd.save.decode(v1Text))
    expect(error.code).toBe('migration')
    expect(error.message).not.toMatch(/internal detail/)
  })

  it('turns a throwing step into a typed error, with no stack in the message', () => {
    const broken = coreWith({
      current: SCHEMA_VERSION + 1,
      steps: {
        [SCHEMA_VERSION]: migration(v.unknown(), () => {
          throw new Error('internal detail')
        }),
      },
    })
    const error = failure(() => broken.save.decode(v1Text))
    expect(error.code).toBe('migration')
    expect(error.message).not.toMatch(/internal detail|\n\s+at /)
  })
})
