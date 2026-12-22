// The core a game builds without a chain uses the real `migrations` and `SCHEMA_VERSION`. The real chain is empty at
// version 1, so this swaps in a one-step chain in their place and loads a version 1 save through the default core.
import { describe, expect, it, vi } from 'vitest'
import * as v from 'valibot'
import type * as MigrationsModule from './migrations/index.ts'

vi.mock('./migrations/index.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof MigrationsModule>()
  return {
    ...actual,
    SCHEMA_VERSION: 2,
    migrations: {
      1: actual.migration(v.record(v.string(), v.unknown()), (old) => ({ ...old, clicks: (old.clicks as number) + 5 })),
    },
  }
})

const { tinyConfig } = await import('../config/fixture.ts')
const { createCore } = await import('../index.ts')

describe('the default chain of createCore', () => {
  it('is the real `migrations` ending at the real SCHEMA_VERSION', () => {
    const core = createCore(tinyConfig())
    expect(core.save.schemaVersion).toBe(2)
    const old = JSON.parse(
      core.save.encode(core.initialState(1), { gameVersion: '0.0.0', savedAt: 1, highWater: 1 }),
    ) as { schemaVersion: number }
    expect(old.schemaVersion).toBe(2)
    old.schemaVersion = 1
    const loaded = core.save.decode(JSON.stringify(old))
    expect(loaded.meta.schemaVersion).toBe(1)
    expect(loaded.state.clicks).toBe(5)
  })
})
