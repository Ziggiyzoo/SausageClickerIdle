// Story 7.6 (the Story 7.2 entry): `gameVersion` in every envelope and in the diagnostics must follow the release, so
// there is one number to change and a test that fails when the two differ.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { tinyConfig } from '../core/config/fixture.ts'
import { createCore } from '../core/index.ts'
import { GAME_VERSION } from './version.ts'

describe('GAME_VERSION', () => {
  it('is the version in package.json', () => {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
      version?: unknown
    }
    expect(typeof pkg.version).toBe('string')
    expect(GAME_VERSION).toBe(pkg.version)
  })

  it('is one the save envelope accepts', () => {
    const core = createCore(tinyConfig())
    const state = core.initialState(1)
    const text = core.save.encode(state, { gameVersion: GAME_VERSION, savedAt: 1, highWater: 1 })
    expect(core.save.decode(text).meta.gameVersion).toBe(GAME_VERSION)
  })
})
