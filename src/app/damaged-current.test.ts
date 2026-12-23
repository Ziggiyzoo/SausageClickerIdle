// Epic 7 retro item 57, owner decision 2026-12-22: a `current` that failed to load is rotated into a backup before any
// write replaces it, on all three routes (a new game from the all-keys-failed screen, a backup that loaded while `current`
// failed, an import on the all-keys-failed screen). Against in-memory storage, with no browser.
import { describe, expect, it, vi } from 'vitest'
import { bumpChain } from '../../tests/fixtures/saves/synthetic/chain.ts'
import { tinyConfig } from '../core/config/fixture.ts'
import { createCore } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { createMemoryPlatform } from '../platform/index.ts'
import type { MemoryStorage } from '../platform/index.ts'
import { SAVE_KEYS } from '../runtime/index.ts'
import { bootGame } from './boot.ts'
import type { BootFailed, BootReady } from './boot.ts'
import { commitToFailed, prepareImport } from './transfer.ts'

const T0 = 1_765_470_000_000
const MINUTE = 60_000
const [CURRENT, B1, B2, B3] = [SAVE_KEYS.current, ...SAVE_KEYS.backups] as const

const config = tinyConfig()
const v1 = createCore(config)
const v2 = createCore(config, {}, {}, undefined, bumpChain())
// A save written by v1 cannot be migrated by this core: the `current` that failed only its migration.
const broken = createCore(
  config,
  {},
  {},
  undefined,
  bumpChain(() => {
    throw new Error('a broken migration')
  }),
)

const textAt = (clicks: number, atMs = 0, core: typeof v1 = v2): string =>
  core.save.encode({ ...core.initialState(1), clicks } as GameState, {
    gameVersion: '0.1.0',
    savedAt: T0 + atMs,
    highWater: T0 + atMs,
  })
const RAW = textAt(40, 0, v1)
const GOOD1 = textAt(1, -30 * MINUTE)
const GOOD2 = textAt(2, -60 * MINUTE)
const GOOD3 = textAt(3, -90 * MINUTE)
// A save from a newer build: refused, never downgraded.
const NEWER = JSON.stringify({ ...(JSON.parse(RAW) as object), schemaVersion: 99 })

const platformWith = async (slots: Partial<Record<string, string>>) => {
  const platform = createMemoryPlatform()
  platform.clock.setWall(T0 + 5 * MINUTE)
  for (const [key, value] of Object.entries(slots)) await platform.storage.write(key, value!)
  return platform
}
type Platform = Awaited<ReturnType<typeof platformWith>>
const boot = (core: typeof v1, platform: Platform) =>
  bootGame({ core, platform, gameVersion: '0.1.0', seed: 7, reportError: vi.fn() })
const ready = async (core: typeof v1, platform: Platform): Promise<BootReady> => {
  const game = await boot(core, platform)
  if (game.status !== 'ready') throw new Error('expected a ready game')
  return game
}
const failed = async (core: typeof v1, platform: Platform): Promise<BootFailed> => {
  const game = await boot(core, platform)
  if (game.status !== 'failed') throw new Error('expected the load to fail')
  return game
}
const holders = (storage: MemoryStorage, raw: string): string[] =>
  Object.entries(storage.dump())
    .filter(([, value]) => value === raw)
    .map(([key]) => key)

describe('route 2: a backup loaded while current failed, then the first autosave', () => {
  it('keeps the failed text in a backup that holds no save, and moves no good backup', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: GOOD1 })
    const game = await ready(broken, platform)
    await game.autosave.saveNow('timer')
    expect(platform.storage.dump()[CURRENT]).not.toBe(RAW)
    expect(platform.storage.dump()[B1]).toBe(GOOD1)
    expect(holders(platform.storage, RAW)).toEqual([B3])
  })

  it('keeps a damaged (unreadable) current the same way', async () => {
    const platform = await platformWith({ [CURRENT]: '{"truncated":', [B2]: GOOD2 })
    const game = await ready(v2, platform)
    await game.autosave.saveNow('timer')
    expect(platform.storage.dump()[B2]).toBe(GOOD2)
    expect(holders(platform.storage, '{"truncated":')).toEqual([B3])
  })

  it('replaces only the oldest backup when all three hold a save', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: GOOD1, [B2]: GOOD2, [B3]: GOOD3 })
    const game = await ready(broken, platform)
    await game.autosave.saveNow('timer')
    const keys = platform.storage.dump()
    expect([keys[B1], keys[B2], keys[B3]]).toEqual([GOOD1, GOOD2, RAW])
  })

  it('writes the kept text once, and nothing more about it on the next autosave', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: GOOD1 })
    const game = await ready(broken, platform)
    await game.autosave.saveNow('timer')
    const kept = () => platform.storage.writeKeys().filter((key) => key === B3).length
    expect(kept()).toBe(1)
    platform.clock.setWall(T0 + 6 * MINUTE)
    await game.autosave.saveNow('timer')
    expect(kept()).toBe(1)
    expect(holders(platform.storage, RAW)).toEqual([B3])
  })

  it('writes nothing for text that a backup already holds', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: GOOD1, [B2]: RAW })
    const game = await ready(broken, platform)
    const before = platform.storage.writeKeys().length
    await game.autosave.saveNow('timer')
    expect(platform.storage.writeKeys().slice(before)).toEqual([CURRENT])
    expect(holders(platform.storage, RAW)).toEqual([B2])
  })
})

describe('a forced save before the first autosave', () => {
  it.each([
    ['two backups', { [CURRENT]: RAW, [B1]: GOOD1, [B2]: GOOD2 }],
    ['three backups', { [CURRENT]: RAW, [B1]: GOOD1, [B2]: GOOD2, [B3]: GOOD3 }],
  ])('keeps the failed text and the replaced game as backup 1 (%s)', async (_name, slots) => {
    const platform = await platformWith(slots)
    const game = await ready(broken, platform)
    await game.autosave.saveNow('import')
    const keys = platform.storage.dump()
    // The forced save is the game that was running (backup 1 held 1 click), then the older backups; the failed text takes
    // the last place, and no key is written twice in the one batch.
    expect(v2.save.decode(keys[B1]!).state.clicks).toBe(1)
    expect(keys[B2]).toBe(GOOD1)
    expect(keys[B3]).toBe(RAW)
    const written = platform.storage.writeKeys().slice(Object.keys(slots).length)
    expect(new Set(written).size).toBe(written.length)
  })
})

describe('route 1: Start a new game on the all-keys-failed screen', () => {
  it.each([
    ['a migration that fails', broken, RAW],
    ['a save from a newer build', v1, NEWER],
  ])('keeps current (%s) in a backup at the first autosave', async (_name, core, raw) => {
    const platform = await platformWith({ [CURRENT]: raw })
    const screen = await failed(core, platform)
    const started = screen.startNewGame()
    expect(platform.storage.dump()[CURRENT]).toBe(raw)
    await started.autosave.saveNow('timer')
    expect(platform.storage.dump()[CURRENT]).not.toBe(raw)
    expect(holders(platform.storage, raw)).toEqual([B3])
  })

  it('keeps it when every key failed, and leaves the other failed key where it is', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: textAt(1, -5 * MINUTE, v1) })
    const screen = await failed(broken, platform)
    await screen.startNewGame().autosave.saveNow('timer')
    expect(platform.storage.dump()[B1]).toBe(textAt(1, -5 * MINUTE, v1))
    expect(holders(platform.storage, RAW)).toEqual([B3])
  })
})

describe('which backup takes the failed text', () => {
  it('prefers a key that holds nothing to one that holds another failed save', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B3]: NEWER })
    const screen = await failed(broken, platform)
    await screen.startNewGame().autosave.saveNow('timer')
    expect(platform.storage.dump()[B3]).toBe(NEWER)
    expect(holders(platform.storage, RAW)).toEqual([B2])
  })

  it('replaces another failed save before it replaces a good one', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: GOOD1, [B2]: GOOD2, [B3]: '{"truncated":' })
    const game = await ready(broken, platform)
    await game.autosave.saveNow('timer')
    expect([platform.storage.dump()[B1], platform.storage.dump()[B2], platform.storage.dump()[B3]]).toEqual([
      GOOD1,
      GOOD2,
      RAW,
    ])
  })

  it('survives a reload and the next rotation when it sits below the live backups', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: GOOD1 })
    await (await ready(broken, platform)).autosave.saveNow('timer')
    platform.clock.setWall(T0 + 30 * MINUTE)
    const second = await ready(broken, platform)
    await second.autosave.saveNow('timer')
    expect(holders(platform.storage, RAW)).toEqual([B3])
  })

  it('also keeps it for an urgent save, which does not wait for the re-read', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: GOOD1 })
    const game = await ready(broken, platform)
    platform.lifecycle.hide()
    await game.autosave.saveNow('timer')
    expect(holders(platform.storage, RAW)).toEqual([B3])
  })
})

describe('route 3: an import on the all-keys-failed screen', () => {
  it.each([
    ['a migration that fails', broken, RAW],
    ['a save from a newer build', v1, NEWER],
  ])('keeps the damaged current (%s) in a backup and writes the imported game to current', async (_name, core, raw) => {
    const platform = await platformWith({ [CURRENT]: raw })
    const screen = await failed(core, platform)
    const friend = core.save.exportText({ ...core.initialState(1), clicks: 777 } as GameState, {
      gameVersion: '9.9.9-test',
      savedAt: T0,
      highWater: T0,
    })
    const result = prepareImport(core, config, friend)
    if (!result.ok) throw new Error(result.message)
    await expect(commitToFailed(screen, result.prepared, platform, vi.fn())).resolves.toEqual({ ok: true })
    expect(core.save.decode(platform.storage.dump()[CURRENT]!).state.clicks).toBe(777)
    expect(holders(platform.storage, raw)).toEqual([B3])
  })
})

describe('a crash at each write step (architecture 9.2: backups first, current last)', () => {
  const decodes = (core: typeof v1, raw: string | undefined): boolean => {
    if (raw === undefined) return false
    try {
      core.save.decode(raw)
      return true
    } catch {
      return false
    }
  }

  it.each([
    ['a free backup', { [CURRENT]: RAW, [B1]: GOOD1 }, 2],
    ['a full rotation', { [CURRENT]: RAW, [B1]: GOOD1, [B2]: GOOD2, [B3]: GOOD3 }, 4],
  ])('leaves a valid save and the failed text after n writes (%s)', async (_name, slots, steps) => {
    for (let n = 0; n <= steps; n++) {
      const platform = await platformWith(slots)
      const game = await ready(broken, platform)
      platform.storage.failAfter(n)
      await game.autosave.saveNow('timer')
      platform.storage.failAfter(undefined)
      const keys = platform.storage.dump()
      // Either the failed text is still where it was, or a backup holds it, and one key always loads.
      expect(Object.values(keys).includes(RAW), `n=${n}: the failed text`).toBe(true)
      expect(
        Object.values(keys).some((raw) => decodes(broken, raw)),
        `n=${n}: a valid save`,
      ).toBe(true)
    }
  })

  it('keeps the failed text through a retry once storage works again', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: GOOD1 })
    const game = await ready(broken, platform)
    platform.storage.failAfter(1)
    await game.autosave.saveNow('timer')
    platform.storage.failAfter(undefined)
    await game.autosave.saveNow('timer')
    expect(platform.storage.dump()[CURRENT]).not.toBe(RAW)
    expect(holders(platform.storage, RAW)).toEqual([B3])
  })
})
