// Story 7.2, AC 2 and 3: a crash after any write step of a save leaves a valid current or a valid backup. The fault
// injector is platform/memory's `failAfter(n)`: the first n writes land, the rest never do, which is what a process
// that dies between two writes leaves behind.
import { describe, expect, it } from 'vitest'
import { fromNumber, toNumber } from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import { tinyConfig } from '../core/config/fixture.ts'
import { createMemoryStorage } from '../platform/index.ts'
import type { MemoryStorage } from '../platform/index.ts'
import { SAVE_KEYS, createSaveStore } from '../runtime/index.ts'

const core = createCore(tinyConfig())
const T0 = 1_765_470_000_000
const MINUTE = 60_000
const KEYS = [SAVE_KEYS.current, ...SAVE_KEYS.backups]

const storeOn = (storage: MemoryStorage) => createSaveStore({ storage, save: core.save, gameVersion: '0.1.0' })
const write = async (storage: MemoryStorage, cash: number, atMs: number, force = false) => {
  const store = storeOn(storage)
  await store.load()
  return store.write(
    { ...core.initialState(1), cash: fromNumber(cash) },
    { savedAt: T0 + atMs, highWater: T0 + atMs, force },
  )
}

// A store that has had one save at each of `times` (minutes), as a copy that can be damaged. Cash is 100 plus the index.
const history = async (times: readonly number[]): Promise<Record<string, string>> => {
  const storage = createMemoryStorage()
  const store = storeOn(storage)
  await store.load()
  for (const [i, minutes] of times.entries())
    await store.write(
      { ...core.initialState(1), cash: fromNumber(100 + i) },
      { savedAt: T0 + minutes * MINUTE, highWater: T0, force: false },
    )
  return storage.dump()
}
const restore = async (files: Record<string, string>): Promise<MemoryStorage> => {
  const storage = createMemoryStorage()
  for (const [key, value] of Object.entries(files)) await storage.write(key, value)
  return storage
}

const decodes = (text: string | undefined) => {
  if (text === undefined) return false
  try {
    core.save.decode(text)
    return true
  } catch {
    return false
  }
}

type Scenario = { name: string; prior: readonly number[]; at: number; force: boolean }
const FOUR = [0, 11, 22, 33]
const scenarios: Scenario[] = [
  { name: 'the first save of a game', prior: [], at: 0, force: false },
  { name: 'a second save, which starts the backups', prior: [0], at: 0.5 * MINUTE, force: false },
  { name: 'a save with no rotation due', prior: [...FOUR, 33.5], at: 34 * MINUTE, force: false },
  { name: 'a save with a full rotation due', prior: FOUR, at: 44 * MINUTE, force: false },
  { name: 'a forced save over full backups', prior: FOUR, at: 44 * MINUTE, force: true },
  { name: 'a forced save over nothing', prior: [], at: 0, force: true },
]

describe('a crash after each write step leaves a valid current or a valid backup', () => {
  for (const scenario of scenarios) {
    it(`${scenario.name}`, async () => {
      const prior = await history(scenario.prior)
      // How many writes the save makes when nothing fails.
      const clean = await restore(prior)
      const before = clean.writeKeys().length
      await write(clean, 999, scenario.at, scenario.force)
      const steps = clean.writeKeys().length - before
      expect(steps).toBeGreaterThan(0)

      for (let crashAfter = 0; crashAfter <= steps; crashAfter++) {
        const storage = await restore(prior)
        storage.failAfter(crashAfter)
        await write(storage, 999, scenario.at, scenario.force)
        storage.failAfter(undefined)

        const valid = KEYS.filter((key) => decodes(storage.dump()[key]))
        // Every step of the save leaves something to load: at least one slot that decodes.
        if (scenario.prior.length > 0 || crashAfter > 0)
          expect(valid.length, `crash after write ${crashAfter}`).toBeGreaterThan(0)

        const loaded = await storeOn(storage).load()
        if (scenario.prior.length === 0 && crashAfter === 0) {
          expect(loaded.kind).toBe('empty')
          continue
        }
        expect(loaded.kind, `crash after write ${crashAfter}`).toBe('loaded')
        if (loaded.kind !== 'loaded') continue
        // Never a half-written value: what loaded is one of the saves that was made.
        const cash = toNumber(loaded.loaded.state.cash)
        const madeSoFar = [999, ...scenario.prior.map((_, i) => 100 + i)]
        expect(madeSoFar).toContain(cash)
        // Only a crash before the last write can restore from a backup, and then the notice says so.
        if (crashAfter === steps) expect(loaded.restoredFrom).toBeNull()
      }
    })
  }

  it('current is the last write, so a crash before it leaves the previous current readable', async () => {
    const prior = await history(FOUR)
    const before = JSON.parse(prior[SAVE_KEYS.current]!) as { payload: { cash: string } }
    const storage = await restore(prior)
    storage.failAfter(3)
    await write(storage, 999, 44 * MINUTE)
    expect(storage.dump()[SAVE_KEYS.current]).toBe(prior[SAVE_KEYS.current])
    expect(JSON.parse(storage.dump()[SAVE_KEYS.current]!)).toEqual(before)
  })

  it('a crash through a corrupted current still finds the backups a save has just shifted', async () => {
    const prior = await history(FOUR)
    const storage = await restore(prior)
    storage.failAfter(3)
    await write(storage, 999, 44 * MINUTE)
    storage.failAfter(undefined)
    await storage.write(SAVE_KEYS.current, 'torn write')
    const loaded = await storeOn(storage).load()
    expect(loaded.kind === 'loaded' && loaded.restoredFrom).toBe(1)
  })
})
