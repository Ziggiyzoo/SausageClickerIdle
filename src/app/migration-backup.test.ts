// Story 7.3, AC 5 and 6: a migration is preceded by a forced backup of the raw text, and a broken one leaves the original
// untouched and offers a backup. Against in-memory storage, with no browser. Lives in app/ because runtime may not
// import platform.
import { describe, expect, it, vi } from 'vitest'
import { CLICKS_ADDED, bumpChain } from '../../tests/fixtures/saves/synthetic/chain.ts'
import { tinyConfig } from '../core/config/fixture.ts'
import { createCore } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { createMemoryPlatform, createMemoryStorage } from '../platform/index.ts'
import type { MemoryStorage } from '../platform/index.ts'
import { SAVE_KEYS, createSaveStore } from '../runtime/index.ts'
import type { LoadResult } from '../runtime/index.ts'
import { bootGame } from './boot.ts'

const T0 = 1_765_470_000_000
const MINUTE = 60_000
const KEYS = [SAVE_KEYS.current, ...SAVE_KEYS.backups] as const

const config = tinyConfig()
const v1 = createCore(config)
const v2 = createCore(config, {}, {}, undefined, bumpChain())
const broken = createCore(
  config,
  {},
  {},
  undefined,
  bumpChain(() => {
    throw new Error('a broken migration')
  }),
)

const stateWith = (core: typeof v1, clicks: number): GameState => ({ ...core.initialState(1), clicks })
const text = (core: typeof v1, clicks: number, atMs = 0): string =>
  core.save.encode(stateWith(core, clicks), { gameVersion: '0.1.0', savedAt: T0 + atMs, highWater: T0 + atMs })
const clicksIn = (core: typeof v1, raw: string | undefined): number | undefined =>
  raw === undefined ? undefined : core.save.decode(raw).state.clicks

const seeded = async (slots: Partial<Record<(typeof KEYS)[number], string>>): Promise<MemoryStorage> => {
  const storage = createMemoryStorage()
  for (const [key, value] of Object.entries(slots)) await storage.write(key, value)
  return storage
}
const storeOver = (storage: MemoryStorage, core: typeof v1) =>
  createSaveStore({ storage, save: core.save, gameVersion: '0.1.0' })
const failuresOf = (result: LoadResult) => {
  if (result.kind !== 'failed') throw new Error(`expected a failed load, got ${result.kind}`)
  return result.failures
}
const loadedOf = (result: LoadResult) => {
  if (result.kind !== 'loaded') throw new Error(`expected a loaded save, got ${result.kind}`)
  return result
}

const RAW = text(v1, 40, 0)
const OLDER = text(v1, 1, -30 * MINUTE)
const OLDEST = text(v1, 2, -60 * MINUTE)

describe('a migrated current is kept first (AC 5)', () => {
  it('migrates the save and puts its raw text in backup 1, shifting the older backups down', async () => {
    const storage = await seeded({ [KEYS[0]]: RAW, [KEYS[1]]: OLDER, [KEYS[2]]: OLDEST })
    const result = loadedOf(await storeOver(storage, v2).load())
    expect(result.loaded.state.clicks).toBe(40 + CLICKS_ADDED)
    expect(result.loaded.meta.schemaVersion).toBe(1)
    expect(result.slot).toBe('current')
    expect(result.restoredFrom).toBeNull()
    const keys = storage.dump()
    expect(keys[KEYS[0]]).toBe(RAW)
    expect(keys[KEYS[1]]).toBe(RAW)
    expect(keys[KEYS[2]]).toBe(OLDER)
    expect(keys[KEYS[3]]).toBe(OLDEST)
  })

  it('writes the backups down the line before backup 1, and never writes current', async () => {
    const storage = await seeded({ [KEYS[0]]: RAW, [KEYS[1]]: OLDER, [KEYS[2]]: OLDEST })
    const seeds = storage.writeKeys().length
    await storeOver(storage, v2).load()
    expect(storage.writeKeys().slice(seeds)).toEqual([KEYS[3], KEYS[2], KEYS[1]])
  })

  it('writes backup 1 alone when there is no backup to shift', async () => {
    const storage = await seeded({ [KEYS[0]]: RAW })
    await storeOver(storage, v2).load()
    expect(storage.dump()[KEYS[1]]).toBe(RAW)
    expect(storage.writeKeys().slice(1)).toEqual([KEYS[1]])
  })

  it('does not write again on a second load while backup 1 holds the text', async () => {
    const storage = await seeded({ [KEYS[0]]: RAW, [KEYS[1]]: OLDER })
    await storeOver(storage, v2).load()
    const after = storage.writeKeys().length
    const second = loadedOf(await storeOver(storage, v2).load())
    expect(second.loaded.state.clicks).toBe(40 + CLICKS_ADDED)
    expect(storage.writeKeys().length).toBe(after)
    expect(clicksIn(v1, storage.dump()[KEYS[2]])).toBe(1)
  })

  it('leaves the raw text in backup 1 when the first save after the migration writes current', async () => {
    const storage = await seeded({ [KEYS[0]]: RAW })
    const store = storeOver(storage, v2)
    const result = loadedOf(await store.load())
    await store.write(result.loaded.state, { savedAt: T0 + MINUTE, highWater: T0 + MINUTE })
    expect(v2.save.decode(storage.dump()[KEYS[0]]!).meta.schemaVersion).toBe(2)
    expect(storage.dump()[KEYS[1]]).toBe(RAW)
    // Backup 1 is dated as `current` was, so that first save is not a full interval on and pushes nothing down.
    expect(v1.save.decode(storage.dump()[KEYS[1]]!).meta.savedAt).toBe(v1.save.decode(RAW).meta.savedAt)
    expect(storage.dump()[KEYS[2]]).toBeUndefined()
  })

  it('needs no backup for a save already at the current version', async () => {
    const storage = await seeded({ [KEYS[0]]: text(v2, 9) })
    const seeds = storage.writeKeys().length
    await storeOver(storage, v2).load()
    expect(storage.writeKeys().length).toBe(seeds)
  })

  it('needs no new backup when the migrated save came from a backup, which already holds its text', async () => {
    const storage = await seeded({ [KEYS[0]]: '{"truncated":', [KEYS[2]]: RAW })
    const seeds = storage.writeKeys().length
    const result = loadedOf(await storeOver(storage, v2).load())
    expect(result.slot).toBe(2)
    expect(result.restoredFrom).toBe(2)
    expect(result.loaded.state.clicks).toBe(40 + CLICKS_ADDED)
    expect(storage.writeKeys().length).toBe(seeds)
  })

  it('overwrites a damaged backup 1 with the raw text, as a forced rotation does', async () => {
    const storage = await seeded({ [KEYS[0]]: RAW, [KEYS[1]]: '{"truncated":' })
    await storeOver(storage, v2).load()
    expect(storage.dump()[KEYS[1]]).toBe(RAW)
  })

  it('keeps the text once storage works again, after a load that could not', async () => {
    const storage = await seeded({ [KEYS[0]]: RAW, [KEYS[1]]: OLDER })
    storage.failWrites(new Error('quota'))
    expect((await storeOver(storage, v2).load()).kind).toBe('failed')
    expect(storage.dump()[KEYS[1]]).toBe(OLDER)
    storage.failWrites(undefined)
    const retry = loadedOf(await storeOver(storage, v2).load())
    expect(retry.loaded.state.clicks).toBe(40 + CLICKS_ADDED)
    expect(storage.dump()[KEYS[1]]).toBe(RAW)
    expect(storage.dump()[KEYS[2]]).toBe(OLDER)
  })

  it('keeps OLDEST on a retry of a shift that stopped half way', async () => {
    const OLDEST2 = text(v1, 3, -90 * MINUTE)
    const storage = await seeded({ [KEYS[0]]: RAW, [KEYS[1]]: OLDER, [KEYS[2]]: OLDEST, [KEYS[3]]: OLDEST2 })
    storage.failAfter(2)
    expect((await storeOver(storage, v2).load()).kind).toBe('failed')
    storage.failAfter(undefined)
    loadedOf(await storeOver(storage, v2).load())
    const keys = storage.dump()
    expect([keys[KEYS[1]], keys[KEYS[2]], keys[KEYS[3]]]).toEqual([RAW, OLDER, OLDEST])
  })

  it('leaves backup 3 alone in an ordinary forced write when backups 1 and 2 hold one text', async () => {
    const storage = await seeded({ [KEYS[0]]: RAW, [KEYS[1]]: OLDER, [KEYS[2]]: OLDER, [KEYS[3]]: OLDEST })
    const store = storeOver(storage, v1)
    loadedOf(await store.load())
    await store.write(stateWith(v1, 50), { savedAt: T0 + MINUTE, highWater: T0 + MINUTE, force: true })
    const keys = storage.dump()
    expect(clicksIn(v1, keys[KEYS[1]])).toBe(50)
    expect(keys[KEYS[2]]).toBe(OLDER)
    expect(keys[KEYS[3]]).toBe(OLDEST)
  })

  it.each([0, 1, 2, 3])('after %i writes of storage, current is as it was and every key still loads', async (n) => {
    const storage = await seeded({ [KEYS[0]]: RAW, [KEYS[1]]: OLDER, [KEYS[2]]: OLDEST })
    storage.failAfter(n)
    const result = await storeOver(storage, v2).load()
    const keys = storage.dump()
    expect(keys[KEYS[0]]).toBe(RAW)
    for (const stored of Object.values(keys)) expect(() => v2.save.decode(stored)).not.toThrow()
    if (n < 3) {
      // The migration is not allowed to go ahead without its backup: the old save stays on disk and the player is told.
      const failures = failuresOf(result)
      expect(failures[0]).toMatchObject({ slot: 'current', code: 'storage' })
      expect(failures[0]!.message).not.toMatch(/\n\s+at /)
      // WCAG 3.3.3: it says what happened, that the save is safe and what to try.
      expect(failures[0]!.message).toMatch(/storage may be full or unavailable/i)
      expect(failures[0]!.message).toMatch(/save is unchanged/i)
      expect(failures[0]!.message).toMatch(/free (some )?space|reload/i)
    } else {
      expect(result.kind).toBe('loaded')
    }
  })
})

describe('a broken migration (AC 6)', () => {
  it('leaves the original untouched, writes nothing and offers backup 1', async () => {
    const good = text(v2, 7, -5 * MINUTE)
    const storage = await seeded({ [KEYS[0]]: RAW, [KEYS[1]]: good })
    const seeds = storage.writeKeys().length
    const result = loadedOf(await storeOver(storage, broken).load())
    expect(result.slot).toBe(1)
    expect(result.restoredFrom).toBe(1)
    expect(result.loaded.state.clicks).toBe(7)
    expect(storage.dump()[KEYS[0]]).toBe(RAW)
    expect(storage.writeKeys().length).toBe(seeds)
  })

  it('names the cause when every key needs the broken migration, and still writes nothing', async () => {
    const storage = await seeded({ [KEYS[0]]: RAW, [KEYS[1]]: OLDER })
    const before = storage.dump()
    const result = await storeOver(storage, broken).load()
    const failures = failuresOf(result)
    expect(failures.map((f) => f.code)).toEqual(['migration', 'migration'])
    expect(failures[0]!.message).not.toMatch(/a broken migration|\n\s+at /)
    expect(storage.dump()).toEqual(before)
  })
})

describe('a current that failed only its migration, and the first autosave (owner decision pending)', () => {
  // Pins what the code does today: nothing keeps the text, so the first save replaces it. Whether it should be rotated into
  // a backup first is the owner's call (deferred-work.md, "first autosave overwrites ...").
  const platformWith = async (slots: Parameters<typeof seeded>[0]) => {
    const platform = createMemoryPlatform()
    platform.clock.setWall(T0 + 5 * MINUTE)
    for (const [key, value] of Object.entries(slots)) await platform.storage.write(key, value)
    return platform
  }
  const holds = (platform: Awaited<ReturnType<typeof platformWith>>, raw: string) =>
    Object.values(platform.storage.dump()).includes(raw)

  it('after a backup loads, the first autosave replaces current and no key holds its text', async () => {
    const platform = await platformWith({ [KEYS[0]]: RAW, [KEYS[1]]: text(v2, 7, -5 * MINUTE) })
    const game = await bootGame({ core: broken, platform, gameVersion: '0.1.0', seed: 7, reportError: vi.fn() })
    if (game.status !== 'ready') throw new Error('expected a ready game')
    expect(platform.storage.dump()[KEYS[0]]).toBe(RAW)
    await game.autosave.saveNow('timer')
    expect(platform.storage.dump()[KEYS[0]]).not.toBe(RAW)
    expect(holds(platform, RAW)).toBe(false)
  })

  it('after every key fails with the migration and the player starts a new game, the first autosave does the same', async () => {
    const platform = await platformWith({ [KEYS[0]]: RAW, [KEYS[1]]: OLDER })
    const game = await bootGame({ core: broken, platform, gameVersion: '0.1.0', seed: 7, reportError: vi.fn() })
    if (game.status !== 'failed') throw new Error('expected the load to fail')
    expect(failuresOf({ kind: 'failed', failures: game.failures }).map((f) => f.code)).toEqual([
      'migration',
      'migration',
    ])
    const started = game.startNewGame()
    expect(platform.storage.dump()[KEYS[0]]).toBe(RAW)
    await started.autosave.saveNow('timer')
    expect(platform.storage.dump()[KEYS[0]]).not.toBe(RAW)
    expect(holds(platform, RAW)).toBe(false)
  })
})

describe('booting through a migration', () => {
  const platformWith = async (slots: Parameters<typeof seeded>[0]) => {
    const platform = createMemoryPlatform()
    platform.clock.setWall(T0 + 5 * MINUTE)
    for (const [key, value] of Object.entries(slots)) await platform.storage.write(key, value)
    return platform
  }
  const boot = (core: typeof v1, platform: Awaited<ReturnType<typeof platformWith>>) =>
    bootGame({ core, platform, gameVersion: '0.1.0', seed: 7, reportError: vi.fn() })

  it('starts the migrated game with the raw save in backup 1, and the first autosave keeps it there', async () => {
    const platform = await platformWith({ [KEYS[0]]: RAW })
    const game = await boot(v2, platform)
    if (game.status !== 'ready') throw new Error('expected a ready game')
    expect(game.newGame).toBe(false)
    expect(game.restoredFrom).toBeNull()
    expect(game.runtime.getSnapshot().state.clicks).toBe(40 + CLICKS_ADDED)
    expect(platform.storage.dump()[KEYS[1]]).toBe(RAW)
    await game.autosave.saveNow('timer')
    expect(v2.save.decode(platform.storage.dump()[KEYS[0]]!).meta.schemaVersion).toBe(2)
    expect(platform.storage.dump()[KEYS[1]]).toBe(RAW)
  })

  it('offers backup 1 when the migration is broken, with current untouched', async () => {
    const platform = await platformWith({ [KEYS[0]]: RAW, [KEYS[1]]: text(v2, 7, -5 * MINUTE) })
    const game = await boot(broken, platform)
    if (game.status !== 'ready') throw new Error('expected a ready game')
    expect(game.restoredFrom).toMatchObject({ backup: 1 })
    expect(game.runtime.getSnapshot().state.clicks).toBe(7)
    expect(platform.storage.dump()[KEYS[0]]).toBe(RAW)
  })
})
