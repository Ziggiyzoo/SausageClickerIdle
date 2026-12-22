// Story 7.2, AC 2 and 3: a crash after any write step of a save leaves a valid current or a valid backup. The fault
// injector is platform/memory's `failAfter(n)`: the first n writes land, the rest never do, which is what a process
// that dies between two writes leaves behind. The loop checks that each prefix of the write order loads and what it
// loads; the order itself (backups before current, deepest first) is pinned in save-store.test.ts.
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

type Scenario = {
  name: string
  prior: readonly number[]
  at: number
  force: boolean
  // A key of the prior store that is damaged before the save.
  damaged?: string
  // A save that was rejected just before, so the store's picture of what is stored is stale and it must read first.
  rejectedFirst?: boolean
}
const FOUR = [0, 11, 22, 33]
const scenarios: Scenario[] = [
  { name: 'the first save of a game', prior: [], at: 0, force: false },
  { name: 'a second save, which starts the backups', prior: [0], at: 0.5 * MINUTE, force: false },
  { name: 'a save with no rotation due', prior: [...FOUR, 33.5], at: 34 * MINUTE, force: false },
  { name: 'a save with a full rotation due', prior: FOUR, at: 44 * MINUTE, force: false },
  { name: 'a forced save over full backups', prior: FOUR, at: 44 * MINUTE, force: true },
  { name: 'a forced save over nothing', prior: [], at: 0, force: true },
  {
    name: 'a rotation with backup 1 damaged',
    prior: FOUR,
    at: 44 * MINUTE,
    force: false,
    damaged: SAVE_KEYS.backups[0],
  },
  { name: 'a rotation after a rejected save', prior: FOUR, at: 44 * MINUTE, force: false, rejectedFirst: true },
  { name: 'a forced save after a rejected save', prior: FOUR, at: 44 * MINUTE, force: true, rejectedFirst: true },
]

// Runs the save of `scenario` on `storage`, with the process dying after `crashAfter` writes (none: it does not die).
const run = async (storage: MemoryStorage, scenario: Scenario, crashAfter: number | undefined) => {
  const store = storeOn(storage)
  await store.load()
  if (scenario.rejectedFirst === true) {
    storage.failAfter(0)
    await store.write(
      { ...core.initialState(1), cash: fromNumber(998) },
      { savedAt: T0 + scenario.at - 1000, highWater: T0, force: false },
    )
  }
  storage.failAfter(crashAfter)
  await store.write(
    { ...core.initialState(1), cash: fromNumber(999) },
    { savedAt: T0 + scenario.at, highWater: T0 + scenario.at, force: scenario.force },
  )
  storage.failAfter(undefined)
}

// What a crash leaves is decided by the write order alone: the files the save would have written, up to the crash and no
// further, over what was there. The order itself is pinned by the `writeKeys` tests in save-store.test.ts; this checks
// that every prefix of it is loadable and what it loads.
describe('a crash after each write step leaves a valid current or a valid backup', () => {
  for (const scenario of scenarios) {
    it(`${scenario.name}`, async () => {
      const prior = await history(scenario.prior)
      if (scenario.damaged !== undefined) prior[scenario.damaged] = 'torn write'
      const clean = await restore(prior)
      const before = clean.writeKeys().length
      await run(clean, scenario, undefined)
      const order = clean.writeKeys().slice(before)
      const steps = order.length
      expect(steps).toBeGreaterThan(0)
      // Current last, and the deeper backup before the shallower one it makes room for.
      expect(order.at(-1)).toBe(SAVE_KEYS.current)
      const depth = order
        .filter((key) => key !== SAVE_KEYS.current)
        .map((key) => SAVE_KEYS.backups.indexOf(key as never))
      expect(depth, 'backups are written deepest first').toEqual([...depth].sort((a, b) => b - a))

      for (let crashAfter = 0; crashAfter <= steps; crashAfter++) {
        const storage = await restore(prior)
        await run(storage, scenario, crashAfter)

        const expected = { ...prior }
        for (const key of order.slice(0, crashAfter)) expected[key] = clean.dump()[key]!
        expect(storage.dump(), `crash after write ${crashAfter}`).toEqual(expected)

        const loaded = await storeOn(storage).load()
        if (scenario.prior.length === 0 && crashAfter === 0) {
          expect(loaded.kind).toBe('empty')
          continue
        }
        expect(loaded.kind, `crash after write ${crashAfter}`).toBe('loaded')
        if (loaded.kind !== 'loaded') continue
        // The newest save that fully stored: the new one once current was written, else the previous current, else
        // (a forced save over nothing, crashed after backup 1) backup 1.
        const newest = crashAfter === steps ? 999 : scenario.prior.length > 0 ? 100 + scenario.prior.length - 1 : 999
        expect(toNumber(loaded.loaded.state.cash), `crash after write ${crashAfter}`).toBe(newest)
        // Only a crash before the last write can restore from a backup, and then the notice says so.
        expect(loaded.restoredFrom === null, `crash after write ${crashAfter}`).toBe(
          crashAfter === steps || scenario.prior.length > 0,
        )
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
