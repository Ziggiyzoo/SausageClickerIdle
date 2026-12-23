// Story 7.2: the storage protocol of architecture 9.2 against in-memory storage. Lives in app/ because runtime may not
// import platform.
import { describe, expect, it } from 'vitest'
import { fromNumber, toNumber } from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { tinyConfig } from '../core/config/fixture.ts'
import { createMemoryStorage } from '../platform/index.ts'
import type { MemoryStorage } from '../platform/index.ts'
import { BACKUP_MIN_INTERVAL_MS, SAVE_KEYS, createSaveStore } from '../runtime/index.ts'

const core = createCore(tinyConfig())
const T0 = 1_765_470_000_000
const MINUTE = 60_000

// Cash tells the saves apart: `cashOf` of a loaded slot says which write it holds.
const stateWith = (cash: number): GameState => ({ ...core.initialState(1), cash: fromNumber(cash) })
// A store must load before it writes (it learns what is stored then), so `setup` does.
const fresh = (storage: MemoryStorage) => createSaveStore({ storage, save: core.save, gameVersion: '0.1.0' })
const setup = async (storage: MemoryStorage = createMemoryStorage()) => {
  const store = fresh(storage)
  await store.load()
  return { storage, store }
}
const slot = (storage: MemoryStorage, key: string): number | undefined => {
  const text = storage.dump()[key]
  return text === undefined ? undefined : toNumber(core.save.decode(text).state.cash)
}
const slots = (storage: MemoryStorage) => ({
  current: slot(storage, SAVE_KEYS.current),
  b1: slot(storage, SAVE_KEYS.backups[0]),
  b2: slot(storage, SAVE_KEYS.backups[1]),
  b3: slot(storage, SAVE_KEYS.backups[2]),
})
const save = (store: ReturnType<typeof fresh>, cash: number, atMs: number, force = false, highWater: number = atMs) =>
  store.write(stateWith(cash), { savedAt: T0 + atMs, highWater: T0 + highWater, force })

describe('keys and constants (AC 2)', () => {
  it('uses sc:save:current and sc:save:backup:1 to 3', async () => {
    expect(SAVE_KEYS.current).toBe('sc:save:current')
    expect(SAVE_KEYS.backups).toEqual(['sc:save:backup:1', 'sc:save:backup:2', 'sc:save:backup:3'])
  })

  it('spaces backups by 10 minutes, a constant in runtime code (OD1)', async () => {
    expect(BACKUP_MIN_INTERVAL_MS).toBe(10 * MINUTE)
  })
})

describe('writing (AC 2, AC 4)', () => {
  it('refuses to write before it has loaded, because it would not know what is stored', async () => {
    const store = fresh(createMemoryStorage())
    await expect(save(store, 100, 0)).rejects.toThrow(/load/)
  })

  it('writes only current for the first save, and has stored it before the promise settles', async () => {
    const { storage, store } = await setup()
    void save(store, 100, 0)
    expect(Object.keys(storage.dump())).toEqual([SAVE_KEYS.current])
    expect(slots(storage).current).toBe(100)
  })

  it('writes the envelope the core encodes, with the caller savedAt, highWater and the game version', async () => {
    const { storage, store } = await setup()
    void save(store, 100, 5 * MINUTE, false, 6 * MINUTE)
    const loaded = core.save.decode(storage.dump()[SAVE_KEYS.current]!)
    expect(loaded.meta).toMatchObject({ savedAt: T0 + 5 * MINUTE, highWater: T0 + 6 * MINUTE, gameVersion: '0.1.0' })
  })

  it('moves the first current into backup 1 at the second save (no backup yet counts as due)', async () => {
    const { storage, store } = await setup()
    await save(store, 100, 0)
    await save(store, 101, 30_000)
    expect(slots(storage)).toEqual({ current: 101, b1: 100, b2: undefined, b3: undefined })
  })

  it('leaves the backups alone when current is under BACKUP_MIN_INTERVAL from backup 1', async () => {
    const { storage, store } = await setup()
    await save(store, 100, 0)
    await save(store, 101, 30_000)
    await save(store, 102, 60_000)
    await save(store, 103, 9 * MINUTE)
    expect(slots(storage)).toEqual({ current: 103, b1: 100, b2: undefined, b3: undefined })
  })

  it('shifts 2->3, 1->2, current->1 when current is a full interval after backup 1, written before current', async () => {
    const { storage, store } = await setup()
    await save(store, 100, 0)
    await save(store, 101, 30_000)
    await save(store, 102, 10 * MINUTE)
    // current (102, saved at 10:00) is 10 minutes after backup 1 (100, saved at 0:00): due on the next save.
    await save(store, 103, 10 * MINUTE + 30_000)
    expect(slots(storage)).toEqual({ current: 103, b1: 102, b2: 100, b3: undefined })
    await save(store, 104, 21 * MINUTE)
    await save(store, 105, 21 * MINUTE + 30_000)
    expect(slots(storage)).toEqual({ current: 105, b1: 104, b2: 102, b3: 100 })
  })

  it('writes the shift in order 3, 2, 1 and current last', async () => {
    const { storage, store } = await setup()
    await save(store, 100, 0)
    await save(store, 101, 30_000)
    await save(store, 102, 10 * MINUTE)
    await save(store, 103, 21 * MINUTE)
    await save(store, 104, 32 * MINUTE)
    const before = storage.writeKeys().length
    await save(store, 105, 43 * MINUTE)
    expect(storage.writeKeys().slice(before)).toEqual(
      ([...SAVE_KEYS.backups].reverse() as string[]).concat(SAVE_KEYS.current),
    )
  })

  it('drops the oldest backup past three', async () => {
    const { storage, store } = await setup()
    for (let i = 0; i < 8; i++) await save(store, 100 + i, i * 11 * MINUTE)
    const { current, b1, b2, b3 } = slots(storage)
    expect([current, b1, b2, b3]).toEqual([107, 106, 105, 104])
  })

  it('rotates when current is a full interval before backup 1 too, so a clock set back cannot freeze the backups', async () => {
    const { storage, store } = await setup()
    await save(store, 100, 20 * MINUTE)
    await save(store, 101, 20 * MINUTE + 30_000)
    // The wall clock moved back an hour: when 103 is saved, current (102) is dated 80 minutes before backup 1 (100), and
    // that still counts as a full interval apart.
    await save(store, 102, -60 * MINUTE)
    await save(store, 103, -60 * MINUTE + 30_000)
    expect(slots(storage).b1).toBe(102)
  })

  it('a forced save puts the new state in backup 1 and in current, shifting the older backups', async () => {
    const { storage, store } = await setup()
    await save(store, 100, 0)
    await save(store, 101, 30_000)
    await save(store, 102, 60_000, true)
    expect(slots(storage)).toEqual({ current: 102, b1: 102, b2: 100, b3: undefined })
  })

  it('a forced save on an empty store writes backup 1 then current', async () => {
    const { storage, store } = await setup()
    await save(store, 100, 0, true)
    expect(storage.writeKeys()).toEqual([SAVE_KEYS.backups[0], SAVE_KEYS.current])
    expect(slots(storage)).toMatchObject({ current: 100, b1: 100 })
  })

  it('a forced save writes the shift first and current last', async () => {
    const { storage, store } = await setup()
    for (let i = 0; i < 4; i++) await save(store, 100 + i, i * 11 * MINUTE)
    const before = storage.writeKeys().length
    await save(store, 110, 50 * MINUTE, true)
    expect(storage.writeKeys().slice(before)).toEqual([
      SAVE_KEYS.backups[2],
      SAVE_KEYS.backups[1],
      SAVE_KEYS.backups[0],
      SAVE_KEYS.current,
    ])
  })

  it('never copies a slot that does not decode over another slot', async () => {
    const { storage, store } = await setup()
    await save(store, 100, 0)
    await save(store, 101, 11 * MINUTE)
    await save(store, 102, 22 * MINUTE)
    await storage.write(SAVE_KEYS.backups[0], 'garbage')
    const reloaded = fresh(storage)
    await reloaded.load()
    const b2Before = storage.dump()[SAVE_KEYS.backups[1]]
    await save(reloaded, 103, 40 * MINUTE)
    // Backup 1 was damaged: it is replaced by current, and its damaged text is not pushed into backup 2.
    expect(storage.dump()[SAVE_KEYS.backups[1]]).toBe(b2Before)
    expect(slots(storage)).toMatchObject({ current: 103, b1: 102, b2: 100, b3: undefined })
  })
})

describe('what is written is checked first (deferred: encode output check)', () => {
  it('writes nothing and rejects when the text would not decode', async () => {
    const { storage, store } = await setup()
    await expect(
      store.write({ ...core.initialState(1), cash: fromNumber(-5) }, { savedAt: T0, highWater: T0 }),
    ).rejects.toThrow(/payload\.cash is outside what this game allows/)
    expect(storage.dump()).toEqual({})
  })

  it('writes nothing and rejects when encode throws (a non-finite Big)', async () => {
    const { storage, store } = await setup()
    await expect(
      store.write({ ...core.initialState(1), cash: fromNumber(Number.NaN) }, { savedAt: T0, highWater: T0 }),
    ).rejects.toThrow()
    expect(storage.dump()).toEqual({})
  })

  it('writes nothing for a non-finite savedAt, and leaves the old keys alone', async () => {
    const { storage, store } = await setup()
    await save(store, 100, 0)
    const before = storage.dump()
    await expect(store.write(stateWith(101), { savedAt: Number.NaN, highWater: T0 })).rejects.toThrow()
    expect(storage.dump()).toEqual(before)
  })
})

describe('a storage failure (failure paths)', () => {
  it('reports which keys failed and keeps what is stored', async () => {
    const { storage, store } = await setup()
    await save(store, 100, 0)
    storage.failWrites(new Error('quota'))
    const outcome = await save(store, 101, 30_000)
    expect(outcome.ok).toBe(false)
    expect(outcome.failedKeys).toContain(SAVE_KEYS.current)
    expect(slots(storage).current).toBe(100)
  })

  it('reads the keys again before the next save after a failure, so a lost write is not assumed', async () => {
    const { storage, store } = await setup()
    await save(store, 100, 0)
    await save(store, 101, 11 * MINUTE)
    // Fails the shift writes and current: the optimistic picture says backup 1 holds 101; storage still has 100.
    storage.failAfter(0)
    await save(store, 102, 22 * MINUTE)
    storage.failAfter(undefined)
    const outcome = await save(store, 103, 33 * MINUTE)
    expect(outcome.ok).toBe(true)
    expect(slots(storage).current).toBe(103)
    // Current was still 101 in storage, so it is what moves into backup 1.
    expect(slots(storage).b1).toBe(101)
  })

  it('two saves in the same tick keep the forced backup of the first', async () => {
    const { storage, store } = await setup()
    await save(store, 100, 0)
    const forced = save(store, 101, 20 * MINUTE, true)
    const plain = save(store, 102, 20 * MINUTE)
    await Promise.all([forced, plain])
    expect(slots(storage).b1).toBe(101)
    expect(slots(storage).current).toBe(102)
  })
})

describe('writes after a failure and from a throwing adapter (review)', () => {
  it('an urgent write (hidden, pagehide) is stored before it returns even when an earlier write failed', async () => {
    const { storage, store } = await setup()
    await save(store, 100, 0)
    storage.failAfter(0)
    await save(store, 101, 30_000)
    storage.failAfter(undefined)
    void store.write(stateWith(102), { savedAt: T0 + 60_000, highWater: T0, urgent: true })
    expect(slots(storage).current).toBe(102)
  })

  it('a write that is not urgent reads the keys first after a failure, so it lands a moment later', async () => {
    const { storage, store } = await setup()
    await save(store, 100, 0)
    storage.failAfter(0)
    await save(store, 101, 30_000)
    storage.failAfter(undefined)
    const pending = save(store, 102, 60_000)
    expect(slots(storage).current).toBe(100)
    await pending
    expect(slots(storage).current).toBe(102)
  })

  it('an urgent save issued while a non-urgent one waits for the re-read is not overwritten by it', async () => {
    const { storage, store } = await setup()
    await save(store, 100, 0)
    storage.failAfter(0)
    await save(store, 101, 30_000)
    storage.failAfter(undefined)
    const queued = save(store, 102, 60_000)
    void store.write(stateWith(103), { savedAt: T0 + 11 * MINUTE, highWater: T0, urgent: true })
    await queued
    expect(slots(storage).current).toBe(103)
    // The re-read began before the urgent write, so it must not replace the picture the write updated: this rotation
    // still sees 103 as current.
    await save(store, 104, 22 * MINUTE)
    expect(slots(storage)).toMatchObject({ current: 104, b1: 103 })
  })

  it('a forced save that waits for the re-read is still written, whatever was issued meanwhile', async () => {
    const { storage, store } = await setup()
    await save(store, 100, 0)
    storage.failAfter(0)
    await save(store, 101, 30_000)
    storage.failAfter(undefined)
    const queued = save(store, 102, 60_000, true)
    void store.write(stateWith(103), { savedAt: T0 + 61_000, highWater: T0, urgent: true })
    await queued
    expect(slots(storage)).toMatchObject({ current: 102, b1: 102 })
  })

  it('an adapter that throws instead of rejecting is reported as a failed key, and the picture is marked stale', async () => {
    const storage = createMemoryStorage()
    let throwing = false
    const wrapped = {
      ...storage,
      write: (key: string, value: string) => {
        if (throwing) throw new Error('sync failure')
        return storage.write(key, value)
      },
    }
    const store = createSaveStore({ storage: wrapped, save: core.save, gameVersion: '0.1.0' })
    await store.load()
    await save(store, 100, 0)
    throwing = true
    const outcome = await save(store, 101, 30_000)
    expect(outcome).toEqual({ ok: false, failedKeys: expect.arrayContaining([SAVE_KEYS.current]) })
    throwing = false
    await save(store, 102, 12 * MINUTE)
    expect(slots(storage).current).toBe(102)
  })
})

describe('loading (AC 5, AC 6, AC 7)', () => {
  it('finds nothing on a first visit', async () => {
    const { store } = await setup()
    await expect(store.load()).resolves.toEqual({ kind: 'empty' })
  })

  it('loads current', async () => {
    const { storage, store } = await setup()
    await save(store, 100, 0)
    const result = await fresh(storage).load()
    expect(result.kind).toBe('loaded')
    if (result.kind !== 'loaded') return
    expect(result.slot).toBe('current')
    expect(result.restoredFrom).toBeNull()
    expect(toNumber(result.loaded.state.cash)).toBe(100)
  })

  it.each([
    ['current is corrupt', ['garbage', 'ok', 'ok2', 'ok3'], 1, 101],
    ['current and backup 1 are corrupt', ['garbage', 'garbage', 'ok2', 'ok3'], 2, 102],
    ['only backup 3 is good', ['garbage', 'garbage', 'garbage', 'ok3'], 3, 103],
    ['current is missing', [undefined, 'ok', 'ok2', 'ok3'], 1, 101],
  ] as const)('falls back to the first good backup in order when %s', async (_name, layout, backup, cash) => {
    const storage = createMemoryStorage()
    const good: Record<string, number> = { ok: 101, ok2: 102, ok3: 103 }
    const keys = [SAVE_KEYS.current, ...SAVE_KEYS.backups]
    for (const [i, value] of layout.entries()) {
      if (value === undefined) continue
      const text =
        value === 'garbage'
          ? 'garbage'
          : core.save.encode(stateWith(good[value]!), { gameVersion: '0.1.0', savedAt: T0 + i, highWater: T0 })
      await storage.write(keys[i]!, text)
    }
    const result = await fresh(storage).load()
    expect(result.kind).toBe('loaded')
    if (result.kind !== 'loaded') return
    expect(result.slot).toBe(backup)
    expect(result.restoredFrom).toBe(backup)
    expect(toNumber(result.loaded.state.cash)).toBe(cash)
    expect(result.loaded.meta.savedAt).toBe(T0 + backup)
  })

  it('treats a current that fails the rules of the game, not only a damaged one, as bad', async () => {
    const { storage, store } = await setup()
    await save(store, 100, 0)
    await save(store, 101, 30_000)
    const parsed = JSON.parse(storage.dump()[SAVE_KEYS.current]!) as { payload: { cash: string } }
    parsed.payload.cash = '-5'
    await storage.write(SAVE_KEYS.current, JSON.stringify(parsed))
    const result = await fresh(storage).load()
    expect(result.kind === 'loaded' && result.restoredFrom).toBe(1)
  })

  it('fails with every bad key named, and message only, when none loads', async () => {
    const storage = createMemoryStorage()
    await storage.write(SAVE_KEYS.current, '{"format": "sausage')
    await storage.write(SAVE_KEYS.backups[1], 'not json at all')
    const result = await fresh(storage).load()
    expect(result.kind).toBe('failed')
    if (result.kind !== 'failed') return
    expect(result.failures.map((f) => f.slot)).toEqual(['current', 2])
    expect(result.failures.map((f) => f.code)).toEqual(['unreadable', 'unreadable'])
    for (const failure of result.failures) {
      expect(Object.keys(failure).sort()).toEqual(['code', 'message', 'slot'])
      expect(failure.message).not.toMatch(/\bat \S+:\d+/)
    }
  })

  it('does not write or remove anything while loading, even when every key fails', async () => {
    const storage = createMemoryStorage()
    await storage.write(SAVE_KEYS.current, 'garbage')
    const before = storage.dump()
    const count = storage.writeKeys().length
    await fresh(storage).load()
    expect(storage.dump()).toEqual(before)
    expect(storage.writeKeys()).toHaveLength(count)
  })

  it('refuses a save from a newer version, names it, and does not fall back to a backup', async () => {
    const { storage, store } = await setup()
    await save(store, 100, 0)
    await save(store, 101, 30_000)
    const parsed = JSON.parse(storage.dump()[SAVE_KEYS.current]!) as { schemaVersion: number }
    parsed.schemaVersion = 99
    await storage.write(SAVE_KEYS.current, JSON.stringify(parsed))
    const result = await fresh(storage).load()
    expect(result.kind).toBe('failed')
    if (result.kind !== 'failed') return
    expect(result.failures[0]).toMatchObject({ slot: 'current', code: 'newer-version' })
    expect(result.failures[0]!.message).toContain('99')
  })

  it('stops at a current that cannot be read instead of restoring an older backup over it (review: transient read error)', async () => {
    const { storage, store } = await setup()
    await save(store, 100, 0)
    await save(store, 101, 30_000)
    const flaky = {
      ...storage,
      read: (key: string) => (key === SAVE_KEYS.current ? Promise.reject(new Error('locked')) : storage.read(key)),
    }
    const result = await createSaveStore({ storage: flaky, save: core.save, gameVersion: '0.1.0' }).load()
    expect(result.kind).toBe('failed')
    if (result.kind === 'failed')
      expect(result.failures).toEqual([expect.objectContaining({ slot: 'current', code: 'storage' })])
  })

  it('fails, rather than starting a new game, when every key throws on read', async () => {
    const storage = createMemoryStorage()
    await storage.write(SAVE_KEYS.current, 'x')
    storage.failReads(new Error('blocked'))
    const result = await fresh(storage).load()
    expect(result.kind).toBe('failed')
    if (result.kind === 'failed') expect(result.failures.every((f) => f.code === 'storage')).toBe(true)
  })

  it('after a restore from backup 2, the next save rotates the failed current into backup 1 and moves no good backup', async () => {
    const { storage, store } = await setup()
    for (let i = 0; i < 4; i++) await save(store, 100 + i, i * 11 * MINUTE)
    expect(slots(storage)).toEqual({ current: 103, b1: 102, b2: 101, b3: 100 })
    await storage.write(SAVE_KEYS.current, 'garbage current')
    await storage.write(SAVE_KEYS.backups[0], 'garbage backup')
    const next = fresh(storage)
    const loaded = await next.load()
    expect(loaded.kind === 'loaded' && loaded.restoredFrom).toBe(2)
    await save(next, 200, 60 * MINUTE)
    // Owner decision 2026-12-22: the failed current takes backup 1, replacing the failed text there; backups 2 and 3 stay.
    expect(storage.dump()[SAVE_KEYS.backups[0]]).toBe('garbage current')
    expect([
      slot(storage, SAVE_KEYS.current),
      slot(storage, SAVE_KEYS.backups[1]),
      slot(storage, SAVE_KEYS.backups[2]),
    ]).toEqual([200, 101, 100])
  })
})
