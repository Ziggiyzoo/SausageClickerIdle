// Epic 7 retro item 57, owner decision 2026-12-22: a `current` that failed to load is rotated into backup 1 (architecture
// 9.2: the older backups shift down, then the failed text, then the new `current`) before any write replaces it, on all
// three routes (a new game from the all-keys-failed screen, a backup that loaded while `current` failed, an import on the
// all-keys-failed screen). Against in-memory storage, with no browser.
import { describe, expect, it, vi } from 'vitest'
import { bumpChain } from '../../tests/fixtures/saves/synthetic/chain.ts'
import { tinyConfig } from '../core/config/fixture.ts'
import { createCore } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { createMemoryPlatform, createMemoryStorage } from '../platform/index.ts'
import type { MemoryStorage } from '../platform/index.ts'
import { SAVE_KEYS, createSaveStore } from '../runtime/index.ts'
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
  it('rotates the failed text into backup 1 and shifts the good backup down', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: GOOD1 })
    const game = await ready(broken, platform)
    await game.autosave.saveNow('timer')
    const keys = platform.storage.dump()
    expect(keys[CURRENT]).not.toBe(RAW)
    expect([keys[B1], keys[B2], keys[B3]]).toEqual([RAW, GOOD1, undefined])
  })

  it('keeps a damaged (unreadable) current the same way, and leaves a good backup 2 where it is', async () => {
    const platform = await platformWith({ [CURRENT]: '{"truncated":', [B2]: GOOD2 })
    const game = await ready(v2, platform)
    await game.autosave.saveNow('timer')
    const keys = platform.storage.dump()
    expect([keys[B1], keys[B2], keys[B3]]).toEqual(['{"truncated":', GOOD2, undefined])
  })

  it('pushes out only the oldest backup when all three hold a save', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: GOOD1, [B2]: GOOD2, [B3]: GOOD3 })
    const game = await ready(broken, platform)
    await game.autosave.saveNow('timer')
    const keys = platform.storage.dump()
    expect([keys[B1], keys[B2], keys[B3]]).toEqual([RAW, GOOD1, GOOD2])
  })

  it('writes backup 1 once, and not again for an autosave inside the backup interval', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: GOOD1 })
    const game = await ready(broken, platform)
    const seeded = platform.storage.writeKeys().length
    await game.autosave.saveNow('timer')
    const kept = () =>
      platform.storage
        .writeKeys()
        .slice(seeded)
        .filter((key) => key === B1).length
    expect(kept()).toBe(1)
    platform.clock.setWall(T0 + 6 * MINUTE)
    await game.autosave.saveNow('timer')
    expect(kept()).toBe(1)
    expect(holders(platform.storage, RAW)).toEqual([B1])
  })

  it('writes nothing to the backups for text that backup 1 already holds', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: RAW, [B2]: GOOD2 })
    const game = await ready(broken, platform)
    const before = platform.storage.writeKeys().length
    await game.autosave.saveNow('timer')
    expect(platform.storage.writeKeys().slice(before)).toEqual([CURRENT])
    expect(holders(platform.storage, RAW)).toEqual([B1])
  })
})

describe('a forced save before the first autosave', () => {
  it.each([
    ['two backups', { [CURRENT]: RAW, [B1]: GOOD1, [B2]: GOOD2 }, [RAW, GOOD1, GOOD2]],
    ['three backups', { [CURRENT]: RAW, [B1]: GOOD1, [B2]: GOOD2, [B3]: GOOD3 }, [RAW, GOOD1, GOOD2]],
  ])(
    'is the rotation: the failed text is backup 1, the new save is not, one backup is lost (%s)',
    async (_name, slots, want) => {
      const platform = await platformWith(slots)
      const game = await ready(broken, platform)
      const before = platform.storage.writeKeys().length
      await game.autosave.saveNow('import')
      const keys = platform.storage.dump()
      expect([keys[B1], keys[B2], keys[B3]]).toEqual(want)
      expect(v2.save.decode(keys[CURRENT]!).state.clicks).toBe(1)
      // Each key once, backups before current.
      const written = platform.storage.writeKeys().slice(before)
      expect(new Set(written).size).toBe(written.length)
      expect(written.at(-1)).toBe(CURRENT)
    },
  )

  it('does not write backup 1 again when it already holds the failed text', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: RAW, [B2]: GOOD2 })
    const game = await ready(broken, platform)
    const before = platform.storage.writeKeys().length
    await game.autosave.saveNow('import')
    expect(platform.storage.writeKeys().slice(before)).toEqual([CURRENT])
    expect(holders(platform.storage, RAW)).toEqual([B1])
    expect(platform.storage.dump()[B2]).toBe(GOOD2)
  })
})

describe('route 1: Start a new game on the all-keys-failed screen', () => {
  it.each([
    ['a migration that fails', broken, RAW],
    ['a save from a newer build', v1, NEWER],
  ])('keeps current (%s) in backup 1 at the first autosave', async (_name, core, raw) => {
    const platform = await platformWith({ [CURRENT]: raw })
    const screen = await failed(core, platform)
    const started = screen.startNewGame()
    expect(platform.storage.dump()[CURRENT]).toBe(raw)
    await started.autosave.saveNow('timer')
    expect(platform.storage.dump()[CURRENT]).not.toBe(raw)
    expect(holders(platform.storage, raw)).toEqual([B1])
  })

  it('replaces another failed text in backup 1 (a damaged slot is overwritten by design, owner to confirm)', async () => {
    const other = textAt(1, -5 * MINUTE, v1)
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: other, [B2]: NEWER })
    const screen = await failed(broken, platform)
    await screen.startNewGame().autosave.saveNow('timer')
    expect(holders(platform.storage, RAW)).toEqual([B1])
    expect(platform.storage.dump()[B2]).toBe(NEWER)
  })
})

describe('which backups are touched', () => {
  it('replaces a failed backup 1 and leaves good backups 2 and 3', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: '{"truncated":', [B2]: GOOD2, [B3]: GOOD3 })
    const game = await ready(broken, platform)
    await game.autosave.saveNow('timer')
    const keys = platform.storage.dump()
    expect([keys[B1], keys[B2], keys[B3]]).toEqual([RAW, GOOD2, GOOD3])
  })

  it('shifts a good backup 1 over a failed backup 2 and leaves a good backup 3', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: GOOD1, [B2]: '{"truncated":', [B3]: GOOD3 })
    const game = await ready(broken, platform)
    await game.autosave.saveNow('timer')
    const keys = platform.storage.dump()
    expect([keys[B1], keys[B2], keys[B3]]).toEqual([RAW, GOOD1, GOOD3])
  })

  it('is replaced by the next ordinary rotation a full interval later (limit, owner to confirm)', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: GOOD1 })
    const game = await ready(broken, platform)
    await game.autosave.saveNow('timer')
    // As in 7.2, the interval is read between `current` and backup 1: the save after next is the first one due.
    platform.clock.setWall(T0 + 16 * MINUTE)
    await game.autosave.saveNow('timer')
    expect(holders(platform.storage, RAW)).toEqual([B1])
    platform.clock.setWall(T0 + 27 * MINUTE)
    await game.autosave.saveNow('timer')
    expect(holders(platform.storage, RAW)).toEqual([])
  })

  it('after a reload backup 1 reads as damaged, so the next save replaces it (limit, owner to confirm)', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: GOOD1 })
    await (await ready(broken, platform)).autosave.saveNow('timer')
    platform.clock.setWall(T0 + 6 * MINUTE)
    const second = await ready(broken, platform)
    expect(holders(platform.storage, RAW)).toEqual([B1])
    await second.autosave.saveNow('timer')
    expect(holders(platform.storage, RAW)).toEqual([])
  })

  it('keeps the text when the hidden save comes while a timer save is rejected', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: GOOD1 })
    const game = await ready(broken, platform)
    platform.storage.failAfter(0)
    await game.autosave.saveNow('timer')
    platform.storage.failAfter(undefined)
    platform.lifecycle.hide()
    expect(platform.storage.dump()[CURRENT]).not.toBe(RAW)
    expect(holders(platform.storage, RAW)).toEqual([B1])
  })
})

describe('route 3: an import on the all-keys-failed screen', () => {
  it.each([
    ['a migration that fails', broken, RAW],
    ['a save from a newer build', v1, NEWER],
  ])('keeps the damaged current (%s) in backup 1 and writes the imported game to current', async (_name, core, raw) => {
    const platform = await platformWith({ [CURRENT]: raw })
    const screen = await failed(core, platform)
    const friend = core.save.exportText({ ...core.initialState(1), clicks: 777 } as GameState, {
      gameVersion: '9.9.9-test',
      savedAt: T0,
      highWater: T0,
    })
    const result = prepareImport(core, config, friend, () => undefined)
    if (!result.ok) throw new Error(result.message)
    await expect(commitToFailed(screen, result.prepared, platform, vi.fn())).resolves.toEqual({ ok: true })
    expect(core.save.decode(platform.storage.dump()[CURRENT]!).state.clicks).toBe(777)
    expect(holders(platform.storage, raw)).toEqual([B1])
  })
})

describe('a crash at each write step (architecture 9.2: backups first, current last)', () => {
  // The broken core is the one the failed text cannot be read by, so RAW in `current` does not count as a loadable save.
  const decodes = (raw: string | undefined): boolean => {
    if (raw === undefined) return false
    try {
      broken.save.decode(raw)
      return true
    } catch {
      return false
    }
  }

  it.each([
    ['an ordinary save, one good backup', false, { [CURRENT]: RAW, [B1]: GOOD1 }, 3],
    ['a forced save, one good backup', true, { [CURRENT]: RAW, [B1]: GOOD1 }, 3],
    ['an ordinary save, three good backups', false, { [CURRENT]: RAW, [B1]: GOOD1, [B2]: GOOD2, [B3]: GOOD3 }, 4],
    ['a forced save, three good backups', true, { [CURRENT]: RAW, [B1]: GOOD1, [B2]: GOOD2, [B3]: GOOD3 }, 4],
  ])('keeps the failed text and a loadable save after n writes (%s)', async (_name, force, slots, steps) => {
    for (let n = 0; n <= steps; n++) {
      const platform = await platformWith(slots)
      const game = await ready(broken, platform)
      const before = platform.storage.writeKeys().length
      platform.storage.failAfter(n)
      await game.autosave.saveNow(force ? 'import' : 'timer')
      platform.storage.failAfter(undefined)
      const keys = platform.storage.dump()
      const written = platform.storage.writeKeys().slice(before)
      expect(written.length, `n=${n}: writes stored`).toBe(n)
      if (n === steps) {
        expect(written.at(-1)).toBe(CURRENT)
        expect(keys[B1], `n=${n}: the failed text is backup 1 once current is replaced`).toBe(RAW)
      } else {
        expect(keys[CURRENT], `n=${n}: current untouched until last`).toBe(RAW)
      }
      expect(Object.values(keys).some(decodes), `n=${n}: a loadable save`).toBe(true)
    }
  })

  it('does not rotate again for a save after a reload that follows a half-stored rotation', async () => {
    const platform = await platformWith({ [CURRENT]: RAW, [B1]: GOOD1 })
    const game = await ready(broken, platform)
    platform.storage.failAfter(2)
    await game.autosave.saveNow('timer')
    platform.storage.failAfter(undefined)
    expect([platform.storage.dump()[B1], platform.storage.dump()[B2]]).toEqual([RAW, GOOD1])
    const second = await ready(broken, platform)
    await second.autosave.saveNow('timer')
    const keys = platform.storage.dump()
    expect([keys[B1], keys[B2], keys[B3]]).toEqual([RAW, GOOD1, undefined])
    expect(keys[CURRENT]).not.toBe(RAW)
    expect(decodes(keys[CURRENT])).toBe(true)
  })
})

describe('the store alone: rejected writes, urgent saves, unreadable keys', () => {
  const TRUNC = '{"truncated":'
  const meta = (atMs: number, extra: { force?: boolean; urgent?: boolean } = {}) => ({
    savedAt: T0 + atMs,
    highWater: T0 + atMs,
    ...extra,
  })
  const state = (clicks: number): GameState => ({ ...v2.initialState(1), clicks }) as GameState
  const open = async (slots: Record<string, string>, unreadable: readonly string[] = []) => {
    const storage = createMemoryStorage()
    for (const [key, value] of Object.entries(slots)) await storage.write(key, value)
    const seen = {
      ...storage,
      read: (key: string) => (unreadable.includes(key) ? Promise.reject(new Error('locked')) : storage.read(key)),
    }
    const store = createSaveStore({ storage: seen, save: v2.save, gameVersion: '0.1.0' })
    await store.load()
    const seeded = storage.writeKeys().length
    return { storage, store, seeded, unreadable }
  }
  const writes = (storage: MemoryStorage, seeded: number, key: string) =>
    storage
      .writeKeys()
      .slice(seeded)
      .filter((k) => k === key).length

  it('keeps the text through a save in which every write is rejected, then an urgent save', async () => {
    const { storage, store } = await open({ [CURRENT]: TRUNC, [B1]: GOOD1 })
    storage.failAfter(0)
    await store.write(state(2), meta(0))
    storage.failAfter(undefined)
    void store.write(state(3), meta(1000, { urgent: true }))
    expect(storage.dump()[B1]).toBe(TRUNC)
    expect(v2.save.decode(storage.dump()[CURRENT]!).state.clicks).toBe(3)
  })

  it('keeps the text through two same-tick saves that are both rejected, then a third urgent save', async () => {
    const { storage, store } = await open({ [CURRENT]: TRUNC, [B1]: GOOD1 })
    storage.failAfter(0)
    await Promise.all([
      store.write(state(2), meta(0, { urgent: true })),
      store.write(state(3), meta(0, { urgent: true })),
    ])
    storage.failAfter(undefined)
    void store.write(state(4), meta(1000, { urgent: true }))
    expect(storage.dump()[B1]).toBe(TRUNC)
    expect(v2.save.decode(storage.dump()[CURRENT]!).state.clicks).toBe(4)
  })

  it('keeps the text when a retry that finds it in backup 1 is rejected, and the next save is due', async () => {
    const { storage, store } = await open({ [CURRENT]: TRUNC, [B1]: GOOD1 })
    storage.failAfter(2)
    await store.write(state(2), meta(0))
    expect(storage.dump()[B1]).toBe(TRUNC)
    storage.failAfter(0)
    await store.write(state(3), meta(11 * MINUTE, { urgent: true }))
    storage.failAfter(undefined)
    void store.write(state(4), meta(12 * MINUTE, { urgent: true }))
    expect(storage.dump()[B1]).toBe(TRUNC)
    expect(v2.save.decode(storage.dump()[CURRENT]!).state.clicks).toBe(4)
  })

  it('stops holding the text once a save has stored current', async () => {
    const { storage, store, seeded } = await open({ [CURRENT]: TRUNC, [B1]: GOOD1 })
    await store.write(state(2), meta(0))
    await store.write(state(3), meta(11 * MINUTE))
    await store.write(state(4), meta(22 * MINUTE))
    // The interval counts from when the text was kept, and the text is not copied again: the ordinary rotation replaces it.
    expect(writes(storage, seeded, B1)).toBe(2)
    expect(v2.save.decode(storage.dump()[B1]!).state.clicks).toBe(3)
  })

  it('writes the text again when its backup 1 write was rejected and current was stored', async () => {
    const memory = createMemoryStorage()
    await memory.write(CURRENT, TRUNC)
    await memory.write(B1, GOOD1)
    let refuse = true
    const seen = {
      ...memory,
      write: (key: string, value: string) =>
        refuse && key === B1 ? Promise.reject(new Error('full')) : memory.write(key, value),
    }
    const store = createSaveStore({ storage: seen, save: v2.save, gameVersion: '0.1.0' })
    await store.load()
    await store.write(state(2), meta(0))
    refuse = false
    // Urgent, so the picture is not re-read: it must already say that backup 1 does not hold the text.
    await store.write(state(3), meta(5 * MINUTE, { urgent: true }))
    expect(memory.dump()[B1]).toBe(TRUNC)
    expect(v2.save.decode(memory.dump()[CURRENT]!).state.clicks).toBe(3)
  })

  it('writes the text again on the next ordinary save when its backup 1 write was rejected and current was stored', async () => {
    const memory = createMemoryStorage()
    await memory.write(CURRENT, TRUNC)
    await memory.write(B1, GOOD1)
    let refuse = true
    const seen = {
      ...memory,
      write: (key: string, value: string) =>
        refuse && key === B1 ? Promise.reject(new Error('full')) : memory.write(key, value),
    }
    const store = createSaveStore({ storage: seen, save: v2.save, gameVersion: '0.1.0' })
    await store.load()
    await store.write(state(2), meta(0))
    refuse = false
    // Not urgent: the save re-reads first, finds current good, and must still see that backup 1 does not hold the text.
    await store.write(state(3), meta(30_000))
    expect(memory.dump()[B1]).toBe(TRUNC)
    expect(v2.save.decode(memory.dump()[CURRENT]!).state.clicks).toBe(3)
  })

  it('counts the interval from backup 1 as read when it no longer holds the kept text', async () => {
    const { storage, store } = await open({ [CURRENT]: TRUNC, [B1]: GOOD1 })
    await store.write(state(2), meta(0))
    expect(storage.dump()[B1]).toBe(TRUNC)
    // Backup 1 is replaced by something that fails to decode, then a rejected save makes the store re-read.
    await storage.write(B1, '{"other":')
    storage.failAfter(0)
    await store.write(state(3), meta(MINUTE))
    storage.failAfter(undefined)
    await store.write(state(4), meta(2 * MINUTE))
    // No backup 1 as far as a load is concerned, so it is due at once and not an interval after the kept copy.
    expect(v2.save.decode(storage.dump()[B1]!).state.clicks).toBe(2)
  })

  it('shifts backup 1 over an unreadable backup 2 as it does without a failed text (Story 7.2 unchanged)', async () => {
    const withText = await open({ [CURRENT]: TRUNC, [B1]: GOOD1, [B2]: GOOD2, [B3]: GOOD3 }, [B2])
    await withText.store.write(state(2), meta(0))
    const without = await open({ [CURRENT]: textAt(9, -MINUTE), [B1]: GOOD1, [B2]: GOOD2, [B3]: GOOD3 }, [B2])
    await without.store.write(state(2), meta(0, { force: true }))
    expect(withText.storage.dump()[B2]).toBe(GOOD1)
    expect(without.storage.dump()[B2]).toBe(GOOD1)
    expect(withText.storage.dump()[B3]).toBe(without.storage.dump()[B3])
  })

  it('keeps the text when the save that was to copy it is rejected and a later one in the same tick stores current', async () => {
    const memory = createMemoryStorage()
    await memory.write(CURRENT, TRUNC)
    await memory.write(B1, GOOD1)
    // The first save writes backup 2, backup 1 and current: all three are rejected. The second writes current only.
    let calls = 0
    const seen = {
      ...memory,
      write: (key: string, value: string) =>
        ++calls <= 3 ? Promise.reject(new Error('full')) : memory.write(key, value),
    }
    const store = createSaveStore({ storage: seen, save: v2.save, gameVersion: '0.1.0' })
    await store.load()
    await Promise.all([
      store.write(state(2), meta(0, { urgent: true })),
      store.write(state(3), meta(0, { urgent: true })),
    ])
    void store.write(state(4), meta(1000, { urgent: true }))
    expect(memory.dump()[B1]).toBe(TRUNC)
    expect(v2.save.decode(memory.dump()[CURRENT]!).state.clicks).toBe(4)
  })

  it('keeps the text when the rejection of the save that was to copy it settles after a later save has stored current', async () => {
    const memory = createMemoryStorage()
    await memory.write(CURRENT, TRUNC)
    await memory.write(B1, GOOD1)
    let calls = 0
    const seen = {
      ...memory,
      write: (key: string, value: string) =>
        ++calls <= 3
          ? new Promise<void>((_, reject) => setTimeout(() => reject(new Error('full')), 5))
          : memory.write(key, value),
    }
    const store = createSaveStore({ storage: seen, save: v2.save, gameVersion: '0.1.0' })
    await store.load()
    await Promise.all([
      store.write(state(2), meta(0, { urgent: true })),
      store.write(state(3), meta(0, { urgent: true })),
    ])
    void store.write(state(4), meta(1000, { urgent: true }))
    expect(memory.dump()[B1]).toBe(TRUNC)
  })

  it('keeps the text through a rejected save and an ordinary retry', async () => {
    const { storage, store } = await open({ [CURRENT]: TRUNC, [B1]: GOOD1 })
    storage.failAfter(0)
    await store.write(state(2), meta(0))
    storage.failAfter(undefined)
    await store.write(state(3), meta(1000))
    expect(storage.dump()[B1]).toBe(TRUNC)
    expect(v2.save.decode(storage.dump()[CURRENT]!).state.clicks).toBe(3)
  })

  it('writes backup 1 once when the copy was stored and only current was rejected', async () => {
    const { storage, store, seeded } = await open({ [CURRENT]: TRUNC })
    storage.failAfter(1)
    await store.write(state(2), meta(0))
    storage.failAfter(undefined)
    void store.write(state(3), meta(1000, { urgent: true }))
    expect(writes(storage, seeded, B1)).toBe(1)
    expect(storage.dump()[B1]).toBe(TRUNC)
    expect(v2.save.decode(storage.dump()[CURRENT]!).state.clicks).toBe(3)
  })

  it('does not push the kept text out with a forced save that follows a half-stored rotation', async () => {
    const { storage, store } = await open({ [CURRENT]: TRUNC, [B2]: GOOD2 })
    storage.failAfter(1)
    await store.write(state(2), meta(0))
    storage.failAfter(undefined)
    await store.write(state(3), meta(1000, { force: true }))
    expect(storage.dump()[B1]).toBe(TRUNC)
    expect(storage.dump()[B2]).toBe(GOOD2)
  })

  it('keeps the text when the stale re-read cannot read current', async () => {
    const storage = createMemoryStorage()
    await storage.write(CURRENT, TRUNC)
    await storage.write(B1, GOOD1)
    let locked = false
    const seen = {
      ...storage,
      read: (key: string) => (locked && key === CURRENT ? Promise.reject(new Error('locked')) : storage.read(key)),
    }
    const store = createSaveStore({ storage: seen, save: v2.save, gameVersion: '0.1.0' })
    await store.load()
    storage.failAfter(0)
    await store.write(state(2), meta(0))
    storage.failAfter(undefined)
    locked = true
    await store.write(state(3), meta(1000))
    expect(storage.dump()[B1]).toBe(TRUNC)
  })

  it('treats an unreadable backup 1 as occupied: it is not written over', async () => {
    const { storage, store, seeded } = await open({ [CURRENT]: TRUNC, [B1]: GOOD1, [B2]: GOOD2 }, [B1])
    await store.write(state(2), meta(0))
    expect(writes(storage, seeded, B1)).toBe(0)
    expect(storage.dump()[B1]).toBe(GOOD1)
    expect(v2.save.decode(storage.dump()[CURRENT]!).state.clicks).toBe(2)
    // The text is no longer pending once current is stored, so a forced save writes backup 1 as it would for any save.
    await store.write(state(3), meta(1000, { force: true }))
    expect(writes(storage, seeded, B1)).toBe(1)
    expect(v2.save.decode(storage.dump()[B1]!).state.clicks).toBe(3)
  })

  it('writes backup 1 once for two saves in the same tick (hidden, then pagehide)', async () => {
    const { storage, store, seeded } = await open({ [CURRENT]: TRUNC, [B1]: GOOD1 })
    void store.write(state(2), meta(0, { urgent: true }))
    void store.write(state(3), meta(0, { urgent: true }))
    expect(writes(storage, seeded, B1)).toBe(1)
    expect(storage.dump()[B1]).toBe(TRUNC)
    expect(v2.save.decode(storage.dump()[B2]!).state.clicks).toBe(1)
  })

  it('records the copy with the time it was kept, so the interval counts from then', async () => {
    const { storage, store, seeded } = await open({ [CURRENT]: TRUNC, [B1]: GOOD1 })
    await store.write(state(2), meta(0))
    await store.write(state(3), meta(9 * MINUTE))
    expect(writes(storage, seeded, B1)).toBe(1)
    await store.write(state(4), meta(11 * MINUTE))
    expect(storage.dump()[B1]).toBe(TRUNC)
    await store.write(state(5), meta(21 * MINUTE))
    expect(storage.dump()[B1]).not.toBe(TRUNC)
  })
})
