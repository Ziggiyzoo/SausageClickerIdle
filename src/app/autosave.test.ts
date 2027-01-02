// Story 7.2, AC 1 and 8: what triggers a save, against in-memory storage and a fake clock. Lives in app/ because runtime
// may not import platform.
import { describe, expect, it, vi } from 'vitest'
import { fromNumber, toNumber, ZERO } from '../core/big/index.ts'
import { createCore, emit, restoreRng } from '../core/index.ts'
import type { GameConfig, GameState } from '../core/index.ts'
import { tinyConfig } from '../core/config/fixture.ts'
import { createMemoryPlatform } from '../platform/index.ts'
import {
  AUTOSAVE_INTERVAL_MS,
  BACKUP_MIN_INTERVAL_MS,
  SAVE_KEYS,
  SaveWriteError,
  createAutosave,
  createRuntime,
  createSaveStore,
} from '../runtime/index.ts'
import type { RuntimeDeps } from '../runtime/index.ts'

// Three locations, so a Move on is possible from the first (the same fixture shape as core/rival/win.test.ts).
const build = (): GameConfig => {
  const base = tinyConfig()
  return {
    ...base,
    balance: {
      ...base.balance,
      START_CASH: 1000,
      RIVAL_REGION_BASE: 0.1,
      RIVAL_LOCATION_STEP: 2,
      RIVAL_LIMIT_RATIO: 100,
      RIVAL_GROWTH: 0.01,
      WIN_THRESHOLD: 0.95,
    },
    regions: [
      {
        ...base.regions[0]!,
        locations: [
          { id: 'a', name: 'A', rivalName: 'Batterside A', rivalGrowthScale: 1 },
          { id: 'b', name: 'B', rivalName: 'Batterside B', rivalGrowthScale: 1 },
          { id: 'c', name: 'C', rivalName: 'Batterside C', rivalGrowthScale: 1 },
        ],
      },
    ],
  }
}
const core = createCore(build())
const coreDefault = core
const T0 = 1_765_470_000_000
const SECOND = 1000
const MINUTE = 60 * SECOND

const won = (): GameState => {
  let s = core.initialState(1)
  for (let i = 0; i < 100 && s.win === null; i++) s = core.apply(s, { type: 'buy', item: 'bun-tray' })
  expect(s.win).not.toBeNull()
  return s
}

const setup = async (
  options: {
    state?: GameState
    startAutosave?: boolean
    startRuntime?: boolean
    onSuperseded?: () => void
    onResult?: (stored: boolean) => void
    core?: typeof core
  } = {},
) => {
  const core = options.core ?? coreDefault
  const platform = createMemoryPlatform()
  platform.clock.setWall(T0)
  const reportError = vi.fn()
  const runtime = createRuntime({
    core,
    platform,
    seed: 1,
    ...(options.state === undefined ? {} : { state: options.state }),
    reportError,
  })
  const store = createSaveStore({ storage: platform.storage, save: core.save, gameVersion: '0.1.0' })
  await store.load()
  const autosave = createAutosave({
    runtime,
    core,
    store,
    platform,
    reportError,
    ...(options.onSuperseded === undefined ? {} : { onSuperseded: options.onSuperseded }),
    ...(options.onResult === undefined ? {} : { onResult: options.onResult }),
  })
  if (options.startAutosave !== false) autosave.start()
  if (options.startRuntime !== false) runtime.start()
  const saved = (key: string) => {
    const text = platform.storage.dump()[key]
    return text === undefined ? undefined : core.save.decode(text)
  }
  const tick = (ms: number) => {
    platform.clock.advance(ms)
    platform.frames.tick(platform.clock.monotonicNow())
  }
  return { platform, runtime, autosave, store, reportError, saved, tick }
}

describe('constants (OD1)', () => {
  it('autosaves every 30 s, and neither it nor BACKUP_MIN_INTERVAL is a balance key', async () => {
    expect(AUTOSAVE_INTERVAL_MS).toBe(30_000)
    // The config hash covers every balance key, so a key added for either would move the golden report.
    const keys = Object.keys(core.config.balance)
    expect(keys.filter((key) => /AUTOSAVE|BACKUP/.test(key))).toEqual([])
  })
})

describe('every 30 s (AC 1)', () => {
  it('writes nothing until the interval has passed, then writes current and arms the next', async () => {
    const { platform, saved, tick } = await setup()
    expect(platform.timers.delays()).toEqual([AUTOSAVE_INTERVAL_MS])
    expect(platform.storage.dump()).toEqual({})
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    const first = saved(SAVE_KEYS.current)
    expect(first?.meta.savedAt).toBe(T0 + AUTOSAVE_INTERVAL_MS)
    expect(first?.state.time).toBeCloseTo(30, 3)
    expect(platform.timers.delays()).toEqual([AUTOSAVE_INTERVAL_MS, AUTOSAVE_INTERVAL_MS])
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    expect(saved(SAVE_KEYS.current)?.meta.savedAt).toBe(T0 + 2 * AUTOSAVE_INTERVAL_MS)
  })

  it("stores the runtime's highWater in the envelope, not the time of the save", async () => {
    const { runtime, saved, tick, platform } = await setup({ startRuntime: false })
    // A wall clock set an hour back after the runtime anchored: highWater stays at the earlier mark.
    runtime.start()
    platform.clock.setWall(T0 - 3600 * SECOND)
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    const stored = saved(SAVE_KEYS.current)!.meta
    expect(stored.highWater).toBe(runtime.getSaveInput().highWater)
    expect(stored.highWater).not.toBe(stored.savedAt)
  })

  it('does not save a runtime that has stopped, and arms nothing more', async () => {
    const { runtime, platform, tick } = await setup()
    runtime.stop()
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    expect(platform.storage.dump()).toEqual({})
    expect(platform.timers.pending()).toBe(0)
  })

  it('does not save a runtime that a core failure halted', async () => {
    const platform = createMemoryPlatform()
    platform.clock.setWall(T0)
    const failing = {
      ...core,
      step: () => {
        throw new Error('core failed')
      },
    } as unknown as RuntimeDeps['core']
    const reportError = vi.fn()
    const runtime = createRuntime({ core: failing, platform, seed: 1, reportError })
    const store = createSaveStore({ storage: platform.storage, save: core.save, gameVersion: '0.1.0' })
    await store.load()
    createAutosave({ runtime, core, store, platform, reportError }).start()
    runtime.start()
    platform.clock.advance(500)
    expect(() => platform.frames.tick(platform.clock.monotonicNow())).toThrow('core failed')
    platform.clock.advance(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    expect(platform.storage.dump()).toEqual({})
  })

  it('reports a failed write and keeps autosaving', async () => {
    const { platform, reportError, tick } = await setup()
    platform.storage.failWrites(new Error('quota'))
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    await vi.waitFor(() => expect(reportError).toHaveBeenCalled())
    expect(platform.timers.pending()).toBe(1)
    platform.storage.failWrites(undefined)
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    // The failure made the store read the keys again first, so this write lands a moment later.
    await vi.waitFor(() => expect(platform.storage.dump()[SAVE_KEYS.current]).toBeDefined())
  })

  it('keeps autosaving when one trigger throws before it can write', async () => {
    const { platform, runtime, reportError, tick, saved } = await setup()
    const spy = vi.spyOn(runtime, 'getSaveInput').mockImplementationOnce(() => {
      throw new Error('clock failed')
    })
    tick(AUTOSAVE_INTERVAL_MS)
    expect(() => platform.timers.fire()).not.toThrow()
    spy.mockRestore()
    await vi.waitFor(() => expect(reportError).toHaveBeenCalled())
    expect(platform.timers.pending()).toBe(1)
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    expect(saved(SAVE_KEYS.current)).toBeDefined()
  })

  it('reports a state that cannot be written, writes nothing, and keeps the old keys', async () => {
    const { platform, reportError, tick, runtime } = await setup()
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    const before = platform.storage.dump()
    vi.spyOn(runtime, 'getSaveInput').mockReturnValue({
      state: { ...runtime.getSnapshot().state, time: Number.NaN },
      highWater: T0,
    })
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    await vi.waitFor(() => expect(reportError).toHaveBeenCalled())
    expect(platform.storage.dump()).toEqual(before)
  })
})

// Story 7.6 (the Story 7.2 entry): the shell must be able to tell a game that is not being saved from any other error.
describe('a save that is not stored (Story 7.6)', () => {
  const withResult = async () => {
    const onResult = vi.fn()
    const platform = createMemoryPlatform()
    platform.clock.setWall(T0)
    const reportError = vi.fn()
    const runtime = createRuntime({ core, platform, seed: 1, reportError })
    const store = createSaveStore({ storage: platform.storage, save: core.save, gameVersion: '0.1.0' })
    await store.load()
    createAutosave({ runtime, core, store, platform, reportError, onResult }).start()
    runtime.start()
    const tick = (ms: number) => {
      platform.clock.advance(ms)
      platform.frames.tick(platform.clock.monotonicNow())
    }
    return { platform, reportError, onResult, tick }
  }

  it('is reported as a SaveWriteError naming the keys, and onResult says false', async () => {
    const { platform, reportError, onResult, tick } = await withResult()
    platform.storage.failWrites(new Error('quota'))
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    await vi.waitFor(() => expect(reportError).toHaveBeenCalled())
    const error = reportError.mock.calls[0]![0]
    expect(error).toBeInstanceOf(SaveWriteError)
    expect((error as SaveWriteError).failedKeys).toContain(SAVE_KEYS.current)
    expect((error as Error).message).toContain(SAVE_KEYS.current)
    expect(onResult).toHaveBeenCalledWith(false)
    expect(onResult).not.toHaveBeenCalledWith(true)
  })

  it('says true when a later save stores, so the notice can clear', async () => {
    const { platform, onResult, reportError, tick } = await withResult()
    platform.storage.failWrites(new Error('quota'))
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    await vi.waitFor(() => expect(reportError).toHaveBeenCalled())
    platform.storage.failWrites(undefined)
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    await vi.waitFor(() => expect(onResult).toHaveBeenLastCalledWith(true))
  })

  it('says false and reports the error when the save cannot be prepared at all (a bad clock)', async () => {
    const { platform, onResult, reportError, tick } = await withResult()
    vi.spyOn(platform.clock, 'wallNow').mockReturnValue(Number.NaN)
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    await vi.waitFor(() => expect(onResult).toHaveBeenCalledWith(false))
    expect(reportError).toHaveBeenCalled()
  })

  it('says true when only a backup key failed, because the game itself is saved, and still reports the key', async () => {
    const { platform, onResult, reportError, tick } = await withResult()
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    await vi.waitFor(() => expect(platform.storage.dump()[SAVE_KEYS.current]).toBeDefined())
    const write = platform.storage.write
    platform.storage.write = (key, value) =>
      key === SAVE_KEYS.backups[0] ? Promise.reject(new Error('quota')) : write(key, value)
    // A backup is due once the newest is ten minutes older than the save.
    tick(BACKUP_MIN_INTERVAL_MS + AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    await vi.waitFor(() => expect(reportError).toHaveBeenCalled())
    expect(reportError.mock.calls[0]![0]).toBeInstanceOf(SaveWriteError)
    expect((reportError.mock.calls[0]![0] as SaveWriteError).failedKeys).toEqual([SAVE_KEYS.backups[0]])
    expect(onResult).toHaveBeenCalledWith(true)
    expect(onResult).not.toHaveBeenCalledWith(false)
  })

  describe('with the runtime stopped', () => {
    const stopped = () => {
      const platform = createMemoryPlatform()
      platform.clock.setWall(T0)
      const reportError = vi.fn()
      const onResult = vi.fn()
      let checkpoint: (c: never) => void = () => undefined
      const runtime = {
        getSaveInput: () => ({ state: {} }),
        isRunning: () => false,
        onCheckpoint: (listener: (c: never) => void) => {
          checkpoint = listener
          return () => undefined
        },
        onEvents: () => () => undefined,
      }
      const store = createSaveStore({ storage: platform.storage, save: core.save, gameVersion: '0.1.0' })
      const autosave = createAutosave({
        runtime: runtime as never,
        core: { apply: () => ({}) as never },
        store,
        platform,
        reportError,
        onResult,
      })
      autosave.start()
      return { reportError, onResult, fire: (c: object) => checkpoint(c as never) }
    }

    it('does not say storage failed for a forced save that was never attempted, but still reports it', async () => {
      const { reportError, onResult, fire } = stopped()
      fire({ reason: 'action', action: { type: 'moveOn' } })
      await vi.waitFor(() => expect(reportError).toHaveBeenCalled())
      expect((reportError.mock.calls[0]![0] as SaveWriteError).failedKeys).toEqual([])
      expect(onResult).not.toHaveBeenCalled()
    })

    it('says nothing and reports nothing for a save that is not forced', async () => {
      const { reportError, onResult, fire } = stopped()
      fire({ reason: 'hidden' })
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(onResult).not.toHaveBeenCalled()
      expect(reportError).not.toHaveBeenCalled()
    })
  })

  it('reports a listener that throws, and still reports the failed save', async () => {
    const { platform, reportError, tick } = await withResult()
    const boom = new Error('listener')
    const onResult = vi.fn(() => {
      throw boom
    })
    const store = createSaveStore({ storage: platform.storage, save: core.save, gameVersion: '0.1.0' })
    await store.load()
    const runtime = createRuntime({ core, platform, seed: 2, reportError })
    createAutosave({ runtime, core, store, platform, reportError, onResult }).start()
    runtime.start()
    platform.storage.failWrites(new Error('quota'))
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    await vi.waitFor(() => expect(reportError.mock.calls.some(([e]) => e instanceof SaveWriteError)).toBe(true))
    expect(reportError).toHaveBeenCalledWith(boom)
  })

  it('names the cause when no key was tried because the game is not running', () => {
    expect(new SaveWriteError([]).message).toMatch(/not running/)
  })

  it('says true for an ordinary save', async () => {
    const { platform, onResult, tick } = await withResult()
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    await vi.waitFor(() => expect(onResult).toHaveBeenCalledWith(true))
    expect(onResult).not.toHaveBeenCalledWith(false)
  })
})

describe('hidden and pagehide (AC 1)', () => {
  it('writes when the tab hides, and not before', async () => {
    const { platform, saved } = await setup()
    expect(platform.storage.dump()).toEqual({})
    platform.clock.advance(2 * SECOND)
    platform.lifecycle.hide()
    const hidden = saved(SAVE_KEYS.current)
    expect(hidden?.state.time).toBeCloseTo(2, 3)
    expect(hidden?.meta.highWater).toBe(T0 + 2 * SECOND)
  })

  it('writes on pagehide, synchronously, because the handler cannot wait', async () => {
    const { platform, saved } = await setup()
    platform.clock.advance(4 * SECOND)
    platform.lifecycle.pageHide()
    expect(saved(SAVE_KEYS.current)?.state.time).toBeCloseTo(4, 3)
  })

  it('pagehide straight after a failed timer save still stores current at once (urgent)', async () => {
    const { platform, saved, tick, reportError } = await setup()
    platform.storage.failAfter(0)
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    await vi.waitFor(() => expect(reportError).toHaveBeenCalled())
    platform.storage.failAfter(undefined)
    platform.lifecycle.pageHide()
    // No await: the store must not wait for a re-read the page may not outlive.
    expect(saved(SAVE_KEYS.current)).toBeDefined()
  })

  it('hidden then pagehide in one tick store the second state in current and the first in backup 1', async () => {
    const { platform, saved } = await setup()
    platform.clock.advance(4 * SECOND)
    platform.lifecycle.hide()
    const first = saved(SAVE_KEYS.current)!
    platform.clock.advance(2 * SECOND)
    platform.lifecycle.pageHide()
    expect(saved(SAVE_KEYS.current)?.meta.savedAt).toBe(T0 + 6 * SECOND)
    expect(saved(SAVE_KEYS.current)?.meta.savedAt).not.toBe(first.meta.savedAt)
    // backup 1 is made from current only when it is a full interval older; these are 2 s apart, so it holds the first.
    expect(saved(SAVE_KEYS.backups[0])?.meta.savedAt).toBe(first.meta.savedAt)
  })

  it('writes nothing after stop', async () => {
    const { platform, autosave } = await setup()
    autosave.stop()
    platform.lifecycle.hide()
    platform.lifecycle.pageHide()
    expect(platform.storage.dump()).toEqual({})
  })
})

describe('before Move on, import and a migration (AC 1, AC 4)', () => {
  it('saves the won state to backup 1 and current before Move on applies, then the new location to current', async () => {
    const { runtime, saved } = await setup({ state: won() })
    runtime.dispatch({ type: 'moveOn' })
    expect(runtime.getSnapshot().state.location).toBe(1)
    expect(saved(SAVE_KEYS.backups[0])?.state.location).toBe(0)
    expect(saved(SAVE_KEYS.backups[0])?.state.win).not.toBeNull()
    expect(saved(SAVE_KEYS.current)?.state.location).toBe(1)
  })

  it('keeps a tier-up departure in backup 1 and saves the next region as current', async () => {
    const base = build()
    const first = base.regions[0]!
    const locations = [...first.locations, { id: 'd', name: 'D', rivalName: 'Batterside D', rivalGrowthScale: 1 }]
    const tierCore = createCore({
      ...base,
      dimensionUnlockRegion: 2,
      regions: [
        { ...first, locations },
        { ...first, id: 'high-street', tierLabel: 'Stand' },
      ],
    })
    const won = {
      ...tierCore.initialState(1),
      location: 3,
      time: 10,
      win: { heldSince: 10, peakShare: 0.99 },
    }
    const originalRecord = tierCore.dominance.conquer(won)
    const state = {
      ...won,
      time: 30,
      conquered: [originalRecord],
    }
    const departureRecord = tierCore.dominance.conquer(state)
    const { runtime, saved, platform, reportError } = await setup({ state, core: tierCore })
    runtime.dispatch({ type: 'moveOn' })

    expect(runtime.getSnapshot().state).toMatchObject({ region: 1, location: 0, win: null })
    expect(reportError).not.toHaveBeenCalled()
    expect(saved(SAVE_KEYS.backups[0])?.state).toMatchObject({
      region: 0,
      location: 3,
      win: won.win,
      conquered: [originalRecord],
    })
    expect(saved(SAVE_KEYS.current)?.state).toMatchObject({
      region: 1,
      location: 0,
      win: null,
      conquered: [departureRecord],
    })
    expect(platform.storage.writeKeys()).toEqual([SAVE_KEYS.backups[0], SAVE_KEYS.current, SAVE_KEYS.current])
  })

  // Issue #150 AC6: the Map and feedback fix adds no payload field and no new write, so the one checkpoint Move on already makes
  // must reopen with one conquest and one Float in the Till grant, and the new location must stay unwon so a retry is refused.
  it('reopens a Move on checkpoint with one conquest and one Float in the Till grant', async () => {
    // The level's cost comes from the shipped config, so a cost change fails here and not as a save the writer refuses. Shares
    // earned must cover what the level cost.
    const floatLevel = core.config.franchise.find((f) => f.id === 'float-in-the-till')!
    const kept = 5
    const float = {
      ...won(),
      shares: fromNumber(kept),
      sharesEarned: fromNumber(floatLevel.baseCost + kept),
      franchiseLevels: { [floatLevel.id]: 1 },
    }
    const { runtime, platform } = await setup({ state: float })
    const before = runtime.getSnapshot().state
    const income = toNumber(core.derive(before, { entitlements: new Set<string>() }).incomeBeforeEvents)
    expect(income).toBeGreaterThan(0)
    runtime.dispatch({ type: 'moveOn' })

    const reopened = await createSaveStore({ storage: platform.storage, save: core.save, gameVersion: '0.1.0' }).load()
    if (reopened.kind !== 'loaded') throw new Error(`expected a loaded save, got ${reopened.kind}`)
    const state = reopened.loaded.state
    expect(state.location).toBe(1)
    expect(state.win).toBeNull()
    expect(toNumber(state.shares)).toBe(kept)
    expect(state.franchiseLevels).toEqual({ [floatLevel.id]: 1 })
    expect(state.conquered).toHaveLength(1)
    expect(state.conquered[0]).toMatchObject({ region: 0, location: 0 })
    const floatSeconds = 60 * floatLevel.effect
    expect(toNumber(state.cash)).toBeCloseTo(core.config.balance.START_CASH + floatSeconds * income, 6)

    const retry = core.applyResult(state, { type: 'moveOn' })
    expect(retry.result).toBe('notWon')
    expect(retry.state.conquered).toEqual(state.conquered)
    expect(toNumber(retry.state.cash)).toBe(toNumber(state.cash))
    expect(toNumber(retry.state.shares)).toBe(toNumber(state.shares))
    expect(retry.state.franchiseLevels).toEqual(state.franchiseLevels)
  })

  it('writes the backup shift before current: the backup is in storage ahead of the new current', async () => {
    const { runtime, platform } = await setup({ state: won() })
    runtime.dispatch({ type: 'moveOn' })
    const keys = platform.storage.writeKeys()
    expect(keys.indexOf(SAVE_KEYS.backups[0])).toBeLessThan(keys.lastIndexOf(SAVE_KEYS.current))
  })

  it('does not save for a Move on the core refuses (not won)', async () => {
    const { runtime, platform } = await setup()
    runtime.dispatch({ type: 'moveOn' })
    expect(platform.storage.dump()).toEqual({})
  })

  it('does not save for an action that is not a Move on', async () => {
    const { runtime, platform } = await setup()
    runtime.dispatch({ type: 'click' })
    runtime.dispatch({ type: 'buy', item: 'bun-tray' })
    expect(platform.storage.dump()).toEqual({})
  })

  // Backup 1 is under 10 minutes old, so an ordinary save would leave the backups alone: only a forced reason moves them.
  it.each(['import'] as const)('saveNow(%s) rotates although backup 1 is recent', async (reason) => {
    const { autosave, saved, platform, tick } = await setup()
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    const older = saved(SAVE_KEYS.backups[0])!.meta.savedAt
    const current = saved(SAVE_KEYS.current)!.meta.savedAt
    tick(5 * SECOND)
    const outcome = await autosave.saveNow(reason)
    expect(outcome?.ok).toBe(true)
    const now = T0 + 2 * AUTOSAVE_INTERVAL_MS + 5 * SECOND
    expect(saved(SAVE_KEYS.current)?.meta.savedAt).toBe(now)
    expect(saved(SAVE_KEYS.backups[0])?.meta.savedAt).toBe(now)
    expect(saved(SAVE_KEYS.backups[1])?.meta.savedAt).toBe(older)
    expect(current).not.toBe(older)
  })

  it('saveNow of an ordinary reason leaves a recent backup 1 alone', async () => {
    const { autosave, saved, platform, tick } = await setup()
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    const backup = saved(SAVE_KEYS.backups[0])!.meta.savedAt
    await autosave.saveNow('timer')
    expect(saved(SAVE_KEYS.backups[0])?.meta.savedAt).toBe(backup)
    expect(saved(SAVE_KEYS.backups[1])).toBeUndefined()
  })

  // Story 7.3 writes its backup in `store.load()` and no caller used the reason (deferred entry, Story 7.4 drops it).
  it("has no 'migration' reason: the type refuses it, and a stray one is an ordinary save that leaves backup 1 alone", async () => {
    const { autosave, saved, platform, tick } = await setup()
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    const backup = saved(SAVE_KEYS.backups[0])!.meta.savedAt
    // @ts-expect-error 'migration' is not a SaveReason
    await autosave.saveNow('migration')
    expect(saved(SAVE_KEYS.backups[0])?.meta.savedAt).toBe(backup)
    expect(saved(SAVE_KEYS.backups[1])).toBeUndefined()
  })

  it('saveNow of a forced reason reports a runtime that is not running as not saved, and writes nothing', async () => {
    const { autosave, platform } = await setup({ startRuntime: false })
    await expect(autosave.saveNow('import')).resolves.toEqual({ ok: false, failedKeys: [] })
    expect(platform.storage.dump()).toEqual({})
  })

  it('saveNow of an ordinary reason resolves with nothing for a runtime that is not running', async () => {
    const { autosave, platform } = await setup({ startRuntime: false })
    await expect(autosave.saveNow('timer')).resolves.toBeUndefined()
    expect(platform.storage.dump()).toEqual({})
  })

  it('saveNow takes highWater from the save input, and falls back to the time of the save when there is none', async () => {
    const platform = createMemoryPlatform()
    platform.clock.setWall(T0)
    const state = core.initialState(1)
    const runtime = {
      isRunning: () => true,
      getSaveInput: () => ({ state, highWater: null }),
      onCheckpoint: () => () => undefined,
      onEvents: () => () => undefined,
    }
    const store = createSaveStore({ storage: platform.storage, save: core.save, gameVersion: '0.1.0' })
    await store.load()
    const autosave = createAutosave({ runtime, core, store, platform, reportError: vi.fn() })
    await autosave.saveNow('import')
    expect(core.save.decode(platform.storage.dump()[SAVE_KEYS.current]!).meta.highWater).toBe(T0)
  })
})

describe('the listener is registered before start, with no buffer (OD2)', () => {
  const withEvent = (): GameState => emit(core.initialState(1), { type: 'beforeMoveOn', at: 0 })

  it('sees an event the start itself drains, and saves the state it left', async () => {
    const { platform } = await setup({ state: withEvent() })
    expect(platform.storage.dump()[SAVE_KEYS.current]).toBeDefined()
  })

  it('misses that event when it is registered after start: nothing is buffered for a late listener', async () => {
    const { platform } = await setup({ state: withEvent(), startAutosave: false })
    expect(platform.storage.dump()).toEqual({})
  })

  it('does not save for other events', async () => {
    const { platform } = await setup({ state: emit(core.initialState(1), { type: 'toast', message: 'hello', at: 0 }) })
    expect(platform.storage.dump()).toEqual({})
  })
})

describe('stop', () => {
  it('cancels the timer and can be called twice', async () => {
    const { autosave, platform } = await setup()
    expect(platform.timers.pending()).toBe(1)
    autosave.stop()
    autosave.stop()
    expect(platform.timers.pending()).toBe(0)
  })

  it('start twice arms one timer', async () => {
    const { autosave, platform } = await setup()
    autosave.start()
    expect(platform.timers.pending()).toBe(1)
  })
})

// Fix one-tab-saves: a page of the game opened later takes the save, and this one must not write over it.
describe('another page takes the save', () => {
  const REASONS = ['timer', 'hidden', 'pagehide', 'moveOn', 'afterMoveOn', 'import'] as const
  // Microtasks only, never a task: the takeover is told "in a later microtask" (`AutosaveDeps.onSuperseded`), and a timer
  // there would fail these tests.
  const microtasks = () => Promise.resolve()

  it.each(REASONS)(
    'saveNow(%s) writes nothing once the claim reads as taken, though nobody said so',
    async (reason) => {
      const onSuperseded = vi.fn()
      const { platform, autosave } = await setup({ onSuperseded })
      platform.saveClaim.takeElsewhereQuietly()
      const outcome = await autosave.saveNow(reason)
      expect(outcome).toEqual(reason === 'moveOn' || reason === 'import' ? { ok: false, failedKeys: [] } : undefined)
      expect(platform.storage.dump()).toEqual({})
      expect(onSuperseded).toHaveBeenCalledTimes(1)
      expect(platform.timers.pending()).toBe(0)
    },
  )

  // The check sits before the write, which "writes on pagehide, synchronously" above shows is issued in the same task.
  // One page event per case: the first refusal stops the autosave, so a second event would never reach the check.
  it.each(['hide', 'pageHide'] as const)(
    'refuses the save that %s raises, through the runtime checkpoints',
    async (event) => {
      const onSuperseded = vi.fn()
      const { platform } = await setup({ onSuperseded })
      platform.saveClaim.takeElsewhereQuietly()
      platform.clock.advance(2 * SECOND)
      platform.lifecycle[event]()
      expect(platform.storage.dump()).toEqual({})
      await microtasks()
      expect(onSuperseded).toHaveBeenCalledTimes(1)
    },
  )

  it('a page told of the takeover stops at once, then says so once, after the callback that told it', async () => {
    const onSuperseded = vi.fn()
    const { platform, reportError } = await setup({ onSuperseded })
    expect(platform.timers.pending()).toBe(1)
    platform.saveClaim.takeElsewhere()
    expect(platform.timers.pending()).toBe(0)
    expect(onSuperseded).not.toHaveBeenCalled()
    await microtasks()
    expect(onSuperseded).toHaveBeenCalledTimes(1)
    platform.lifecycle.hide()
    platform.lifecycle.pageHide()
    platform.saveClaim.takeElsewhere()
    await microtasks()
    expect(onSuperseded).toHaveBeenCalledTimes(1)
    expect(platform.storage.dump()).toEqual({})
    expect(reportError).not.toHaveBeenCalled()
  })

  it('stays stopped when the claim later reads as held again, and says so only once: only a reload saves there again', async () => {
    const onSuperseded = vi.fn()
    const { platform, autosave } = await setup({ onSuperseded })
    platform.saveClaim.takeElsewhere()
    platform.saveClaim.take()
    await expect(autosave.saveNow('timer')).resolves.toBeUndefined()
    await expect(autosave.saveNow('import')).resolves.toEqual({ ok: false, failedKeys: [] })
    autosave.start()
    expect(platform.timers.pending()).toBe(0)
    expect(platform.storage.dump()).toEqual({})
    await microtasks()
    expect(onSuperseded).toHaveBeenCalledTimes(1)
  })

  it('a page that missed the takeover finds out when it is shown again', async () => {
    const onSuperseded = vi.fn()
    const { platform } = await setup({ onSuperseded })
    platform.lifecycle.show()
    await microtasks()
    expect(onSuperseded).not.toHaveBeenCalled()
    platform.saveClaim.takeElsewhereQuietly()
    platform.lifecycle.show()
    expect(platform.timers.pending()).toBe(0)
    await microtasks()
    expect(onSuperseded).toHaveBeenCalledTimes(1)
  })

  it('a timer save on a page that missed it writes nothing, reports nothing, and arms no more', async () => {
    const onSuperseded = vi.fn()
    const onResult = vi.fn()
    const { platform, tick, reportError, runtime, store } = await setup({ startAutosave: false })
    createAutosave({ runtime, core, store, platform, reportError, onResult, onSuperseded }).start()
    platform.saveClaim.takeElsewhereQuietly()
    tick(AUTOSAVE_INTERVAL_MS)
    platform.timers.fire()
    await microtasks()
    expect(platform.storage.dump()).toEqual({})
    expect(platform.timers.pending()).toBe(0)
    expect(onResult).not.toHaveBeenCalled()
    expect(reportError).not.toHaveBeenCalled()
    expect(onSuperseded).toHaveBeenCalledTimes(1)
  })

  it('a stopped autosave hears no takeover', async () => {
    const onSuperseded = vi.fn()
    const { platform, autosave } = await setup({ onSuperseded })
    autosave.stop()
    platform.saveClaim.takeElsewhere()
    platform.lifecycle.show()
    await microtasks()
    expect(onSuperseded).not.toHaveBeenCalled()
  })

  it('checks again after stop and start: the first save of the restarted autosave writes nothing', async () => {
    const onSuperseded = vi.fn()
    const { platform, autosave } = await setup({ onSuperseded })
    autosave.stop()
    platform.saveClaim.takeElsewhereQuietly()
    autosave.start()
    platform.lifecycle.hide()
    expect(platform.storage.dump()).toEqual({})
    await microtasks()
    expect(onSuperseded).toHaveBeenCalledTimes(1)
  })

  it('checks before start too: saveNow on an autosave never started writes nothing', async () => {
    const { platform, autosave } = await setup({ startAutosave: false })
    platform.saveClaim.takeElsewhereQuietly()
    await expect(autosave.saveNow('import')).resolves.toEqual({ ok: false, failedKeys: [] })
    expect(platform.storage.dump()).toEqual({})
  })

  it('reports a takeover listener that throws', async () => {
    const failure = new Error('listener failed')
    const { platform, reportError } = await setup({
      onSuperseded: () => {
        throw failure
      },
    })
    platform.saveClaim.takeElsewhere()
    await microtasks()
    expect(reportError).toHaveBeenCalledWith(failure)
  })

  it('a page that keeps the claim saves as before', async () => {
    const { platform, saved } = await setup()
    platform.saveClaim.take()
    platform.clock.advance(2 * SECOND)
    platform.lifecycle.hide()
    expect(saved(SAVE_KEYS.current)?.state.time).toBeCloseTo(2, 3)
  })
})

describe('minutes of play', () => {
  it('keeps backups spaced by BACKUP_MIN_INTERVAL: an hour of 30 s autosaves leaves backups 10 or more minutes apart', async () => {
    const { platform, tick } = await setup()
    for (let t = 0; t < 60 * MINUTE; t += AUTOSAVE_INTERVAL_MS) {
      tick(AUTOSAVE_INTERVAL_MS)
      platform.timers.fire()
    }
    const savedAt = SAVE_KEYS.backups.map((key) => core.save.decode(platform.storage.dump()[key]!).meta.savedAt)
    expect(savedAt).toHaveLength(3)
    expect(savedAt[0]! - savedAt[1]!).toBeGreaterThanOrEqual(10 * MINUTE)
    expect(savedAt[1]! - savedAt[2]!).toBeGreaterThanOrEqual(10 * MINUTE)
  })
})

// Fix claim-checkpoint (issue 147, owner decision OD3): a claim that pays Cash is saved at once, as an ordinary save.
describe('a claim is saved at once (fix claim-checkpoint)', () => {
  const { BACKGROUND_MAX_GAP_SECONDS } = core.config.balance
  const bulkCore = createCore({
    ...build(),
    balance: { ...build().balance, CUSTOMER_WEIGHT_CRITIC: 0, CUSTOMER_WEIGHT_BULK: 1 },
  })
  const criticCore = createCore({
    ...build(),
    balance: { ...build().balance, CUSTOMER_WEIGHT_CRITIC: 1, CUSTOMER_WEIGHT_BULK: 0 },
  })
  const earning = (c: typeof core): GameState => {
    const s = c.initialState(1)
    return { ...s, owned: { 'bun-tray': 5 }, revision: s.revision + 1 }
  }
  const withCustomer = (customerCore = bulkCore): GameState => {
    let s = customerCore.apply(earning(customerCore), { type: 'setAttention', on: true })
    const rng = restoreRng(s.rng)
    for (let i = 0; i < 2000 && s.customer === null; i++) s = customerCore.step(s, 1, rng)
    expect(s.customer).not.toBeNull()
    return s
  }
  type Harness = Awaited<ReturnType<typeof setup>>
  // A page that was away for longer than the background gap: the core records a welcome-back offer.
  const withOffer = async (options: Parameters<typeof setup>[0] = {}): Promise<Harness> => {
    const h = await setup({ state: earning(options.core ?? core), ...options })
    h.tick((BACKGROUND_MAX_GAP_SECONDS + 1) * SECOND)
    expect(h.runtime.getSnapshot().state.welcomeBack).not.toBeNull()
    expect(h.platform.storage.dump()).toEqual({})
    return h
  }
  const state = (h: Harness) => h.runtime.getSnapshot().state
  const play = (h: Harness, route: 'welcomeBack' | 'beforeYouGo') =>
    h.runtime.dispatch({ type: 'startOfflineGame', route, gameId: 'sausage-catch' })
  const claim = (h: Harness) => h.runtime.dispatch({ type: 'claimOfflineGame', gameId: 'sausage-catch', score: 100 })
  const written = async (h: Harness) => {
    await Promise.resolve()
    expect(h.saved(SAVE_KEYS.current)).toBeDefined()
  }
  const expectSavedAs = (h: Harness) => {
    const saved = h.saved(SAVE_KEYS.current)!.state
    const now = state(h)
    expect(toNumber(saved.cash)).toBe(toNumber(now.cash))
    expect(toNumber(saved.cashEarned)).toBe(toNumber(now.cashEarned))
    expect(saved.minigameReadyAt).toBe(now.minigameReadyAt)
    expect(saved.customersServed).toBe(now.customersServed)
    expect(saved.beforeYouGo).toEqual(now.beforeYouGo)
  }

  describe('AC1: saves the state a claim leaves, for each of the four claims', () => {
    it('a welcome-back claim', async () => {
      const h = await withOffer()
      play(h, 'welcomeBack')
      expect(h.platform.storage.dump()).toEqual({})
      const cashBefore = toNumber(state(h).cash)
      expect(claim(h)).toBe('ok')
      expect(toNumber(state(h).cash)).toBeGreaterThan(cashBefore)
      await written(h)
      expectSavedAs(h)
      expect(h.saved(SAVE_KEYS.current)!.state.minigameReadyAt).toBeGreaterThan(h.saved(SAVE_KEYS.current)!.state.time)
    })

    it('a before-you-go claim', async () => {
      const h = await setup()
      play(h, 'beforeYouGo')
      expect(h.platform.storage.dump()).toEqual({})
      expect(claim(h)).toBe('ok')
      expect(state(h).beforeYouGo).not.toBeNull()
      await written(h)
      expectSavedAs(h)
      expect(h.saved(SAVE_KEYS.current)!.state.beforeYouGo).not.toBeNull()
    })

    it('a Bulk order free serve', async () => {
      const h = await setup({ state: withCustomer(), core: bulkCore })
      expect(h.platform.storage.dump()).toEqual({})
      const cashBefore = toNumber(state(h).cash)
      expect(h.runtime.dispatch({ type: 'serveCustomer' })).toBe('ok')
      expect(toNumber(state(h).cash)).toBeGreaterThan(cashBefore)
      expect(state(h).customersServed).toBe(1)
      await written(h)
      expectSavedAs(h)
      expect(h.saved(SAVE_KEYS.current)!.state.customersServed).toBe(1)
    })

    it('a Food critic free serve without a Cash grant', async () => {
      const h = await setup({ state: withCustomer(criticCore), core: criticCore })
      const cashBefore = toNumber(state(h).cash)
      expect(h.platform.storage.dump()).toEqual({})
      expect(h.runtime.dispatch({ type: 'serveCustomer' })).toBe('ok')
      expect(toNumber(state(h).cash)).toBe(cashBefore)
      await written(h)
      expectSavedAs(h)
      expect(h.saved(SAVE_KEYS.current)!.state.customersServed).toBe(1)
    })

    it('a mini-game customer claim', async () => {
      const h = await setup({ state: withCustomer(), core: bulkCore })
      h.runtime.dispatch({ type: 'startCustomerGame', gameId: 'sausage-catch' })
      expect(h.platform.storage.dump()).toEqual({})
      const cashBefore = toNumber(state(h).cash)
      expect(h.runtime.dispatch({ type: 'claimCustomerGame', gameId: 'sausage-catch', score: 100 })).toBe('ok')
      expect(toNumber(state(h).cash)).toBeGreaterThan(cashBefore)
      expect(state(h).customersServed).toBe(1)
      await written(h)
      expectSavedAs(h)
      expect(h.saved(SAVE_KEYS.current)!.state.minigameReadyAt).toBeGreaterThan(0)
    })
  })

  describe('AC2: saves nothing for a refusal or another action', () => {
    const session = { route: 'welcomeBack', gameId: 'sausage-catch', seed: 1 } as const
    const open = async (patch: (s: GameState) => GameState): Promise<Harness> => {
      const base = (await withOffer()).runtime.getSnapshot().state
      const h = await setup({ state: patch({ ...base, offlineSession: session }) })
      return h
    }
    const noWrite = async (h: Harness) => {
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(h.platform.storage.dump()).toEqual({})
    }

    it('does not save for a claim the core refuses: noSession', async () => {
      const h = await withOffer()
      expect(claim(h)).toBe('noSession')
      await noWrite(h)
    })

    it('does not save for a claim the core refuses: cooldown', async () => {
      const h = await open((s) => ({ ...s, minigameReadyAt: s.time + 1000 }))
      expect(claim(h)).toBe('cooldown')
      expect(state(h).welcomeBack?.claimed).toBe(false)
      await noWrite(h)
    })

    it('does not save for a claim the core refuses: claimed', async () => {
      const h = await open((s) => ({ ...s, welcomeBack: { ...s.welcomeBack!, claimed: true } }))
      expect(claim(h)).toBe('claimed')
      await noWrite(h)
    })

    it('does not save for a claim the core refuses: emptyOffer', async () => {
      const h = await open((s) => ({
        ...s,
        welcomeBack: { ...s.welcomeBack!, summary: { ...s.welcomeBack!.summary, cashEarned: ZERO } },
      }))
      expect(claim(h)).toBe('emptyOffer')
      expect(state(h).welcomeBack?.claimed).toBe(false)
      await noWrite(h)
    })

    it('does not save for a customer claim the core refuses: noSession', async () => {
      const h = await setup({ state: withCustomer(), core: bulkCore })
      expect(h.runtime.dispatch({ type: 'claimCustomerGame', gameId: 'sausage-catch', score: 100 })).toBe('noSession')
      await noWrite(h)
    })

    it('does not save for a game claim without a customer', async () => {
      const h = await setup()
      expect(h.runtime.dispatch({ type: 'claimCustomerGame', gameId: 'sausage-catch', score: 100 })).toBe('noCustomer')
      await noWrite(h)
    })

    it.each([
      { gameId: 'not-a-game', score: 100 },
      { gameId: 'sausage-catch', score: -1 },
    ])('does not save a customer game claim with invalid input: %j', async ({ gameId, score }) => {
      const h = await setup({ state: withCustomer(), core: bulkCore })
      expect(h.runtime.dispatch({ type: 'startCustomerGame', gameId: 'sausage-catch' })).toBe('ok')
      expect(h.runtime.dispatch({ type: 'claimCustomerGame', gameId, score })).toBe('unknown')
      await noWrite(h)
    })

    it('does not save a customer game claim during cooldown', async () => {
      const base = withCustomer()
      const seeded = bulkCore.apply(base, { type: 'startCustomerGame', gameId: 'sausage-catch' })
      expect(seeded.customer?.session).toBeDefined()
      const h = await setup({ state: { ...seeded, minigameReadyAt: seeded.time + SECOND }, core: bulkCore })
      expect(h.runtime.dispatch({ type: 'claimCustomerGame', gameId: 'sausage-catch', score: 100 })).toBe('cooldown')
      await noWrite(h)
    })

    it('does not save a claim with an invalid score', async () => {
      const h = await withOffer()
      expect(play(h, 'welcomeBack')).toBe('ok')
      expect(h.runtime.dispatch({ type: 'claimOfflineGame', gameId: 'sausage-catch', score: -1 })).toBe('unknown')
      await noWrite(h)
    })

    it('does not save an offline claim for a mismatched game', async () => {
      const h = await withOffer()
      expect(play(h, 'welcomeBack')).toBe('ok')
      expect(h.runtime.dispatch({ type: 'claimOfflineGame', gameId: 'condiment-timing', score: 100 })).toBe('unknown')
      await noWrite(h)
    })

    it('does not save a free serve without a customer', async () => {
      const h = await setup()
      expect(h.runtime.dispatch({ type: 'serveCustomer' })).toBe('noCustomer')
      await noWrite(h)
    })

    it('does not save a free serve while the customer game is in session', async () => {
      const h = await setup({ state: withCustomer(), core: bulkCore })
      expect(h.runtime.dispatch({ type: 'startCustomerGame', gameId: 'sausage-catch' })).toBe('ok')
      expect(h.runtime.dispatch({ type: 'serveCustomer' })).toBe('inSession')
      await noWrite(h)
    })

    it('does not save a successful purchase', async () => {
      const h = await setup()
      expect(h.runtime.dispatch({ type: 'buy', item: 'bun-tray' })).toBe('ok')
      expect(state(h).owned['bun-tray']).toBe(1)
      await noWrite(h)
    })

    it('does not save for an action that is not a claim', async () => {
      const h = await withOffer()
      h.runtime.dispatch({ type: 'click' })
      play(h, 'welcomeBack')
      expect(state(h).offlineSession).not.toBeNull()
      h.runtime.dispatch({ type: 'endOfflineGame' })
      h.runtime.dispatch({ type: 'dismissWelcomeBack' })
      await noWrite(h)
      const c = await setup({ state: withCustomer(), core: bulkCore })
      c.runtime.dispatch({ type: 'startCustomerGame', gameId: 'sausage-catch' })
      c.runtime.dispatch({ type: 'endCustomerGame' })
      c.runtime.dispatch({ type: 'dismissCustomer' })
      expect(state(c).customer).toBeNull()
      await noWrite(c)
    })
  })

  it('AC3: a claim save leaves backup 1 alone when rotation is not due', async () => {
    const h = await setup()
    h.tick(AUTOSAVE_INTERVAL_MS)
    h.platform.timers.fire()
    h.tick(AUTOSAVE_INTERVAL_MS)
    h.platform.timers.fire()
    const backup = h.saved(SAVE_KEYS.backups[0])!.meta.savedAt
    h.tick(5 * SECOND)
    play(h, 'beforeYouGo')
    claim(h)
    await vi.waitFor(() =>
      expect(h.saved(SAVE_KEYS.current)?.meta.savedAt).toBe(T0 + 2 * AUTOSAVE_INTERVAL_MS + 5 * SECOND),
    )
    expect(h.saved(SAVE_KEYS.backups[0])?.meta.savedAt).toBe(backup)
    expect(h.saved(SAVE_KEYS.backups[1])).toBeUndefined()
  })

  it('AC3: a claim only writes current when all three backups are filled and rotation is not due', async () => {
    const h = await setup()
    for (const key of SAVE_KEYS.backups) {
      h.tick(BACKUP_MIN_INTERVAL_MS)
      expect(await h.autosave.saveNow('import')).toMatchObject({ ok: true })
      expect(h.saved(key)).toBeDefined()
    }
    const before = h.platform.storage.dump()
    const writesBefore = h.platform.storage.writeKeys().length
    expect(play(h, 'beforeYouGo')).toBe('ok')
    expect(claim(h)).toBe('ok')
    await vi.waitFor(() => expect(h.saved(SAVE_KEYS.current)?.state.beforeYouGo).toEqual(state(h).beforeYouGo))
    expect(h.platform.storage.writeKeys().slice(writesBefore)).toEqual([SAVE_KEYS.current])
    for (const key of SAVE_KEYS.backups) expect(h.platform.storage.dump()[key]).toBe(before[key])
  })

  it('AC3: a claim backs up the previous current when ordinary rotation is due', async () => {
    const h = await setup()
    expect(await h.autosave.saveNow('import')).toMatchObject({ ok: true })
    h.tick(BACKUP_MIN_INTERVAL_MS)
    expect(await h.autosave.saveNow('timer')).toMatchObject({ ok: true })
    const before = h.platform.storage.dump()[SAVE_KEYS.current]
    expect(before).toBeDefined()
    expect(h.saved(SAVE_KEYS.backups[0])?.meta.savedAt).toBe(T0)
    expect(play(h, 'beforeYouGo')).toBe('ok')
    expect(claim(h)).toBe('ok')
    await vi.waitFor(() => expect(h.saved(SAVE_KEYS.current)?.state.beforeYouGo).toEqual(state(h).beforeYouGo))
    expect(h.platform.storage.dump()[SAVE_KEYS.backups[0]]).toBe(before)
  })

  it('AC4: a claim on a page that missed the takeover writes nothing and stops it', async () => {
    const onSuperseded = vi.fn()
    const h = await setup({ onSuperseded })
    play(h, 'beforeYouGo')
    h.platform.saveClaim.takeElsewhereQuietly()
    claim(h)
    // The claim save and the takeover notification each queue a microtask.
    await Promise.resolve()
    await Promise.resolve()
    expect(onSuperseded).toHaveBeenCalledTimes(1)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(onSuperseded).toHaveBeenCalledTimes(1)
    expect(h.platform.storage.dump()).toEqual({})
    expect(h.platform.timers.pending()).toBe(0)
    expect(h.reportError).not.toHaveBeenCalled()
  })

  it('does not write a queued claim after autosave stops', async () => {
    const h = await setup()
    expect(play(h, 'beforeYouGo')).toBe('ok')
    expect(claim(h)).toBe('ok')
    h.autosave.stop()
    expect(h.runtime.isRunning()).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(h.platform.storage.dump()).toEqual({})
  })

  describe('AC5: a failed write, and what a reload reads', () => {
    it('reports a failed claim save and keeps autosaving', async () => {
      const onResult = vi.fn()
      const h = await setup({ onResult })
      play(h, 'beforeYouGo')
      h.platform.storage.failWrites(new Error('quota'))
      claim(h)
      await vi.waitFor(() => expect(h.reportError.mock.calls.some(([e]) => e instanceof SaveWriteError)).toBe(true))
      expect(onResult).toHaveBeenCalledWith(false)
      expect(state(h).beforeYouGo).not.toBeNull()
      expect(h.platform.timers.pending()).toBe(1)
      h.platform.storage.failWrites(undefined)
      h.tick(AUTOSAVE_INTERVAL_MS)
      h.platform.timers.fire()
      await vi.waitFor(() => expect(onResult).toHaveBeenLastCalledWith(true))
      expect(h.saved(SAVE_KEYS.current)?.state.beforeYouGo).not.toBeNull()
    })

    it('a load of the claim save has the Cash, no offer, and refuses a second claim', async () => {
      const h = await withOffer()
      const cashBefore = toNumber(state(h).cash)
      play(h, 'welcomeBack')
      claim(h)
      await written(h)
      const loaded = core.save.decode(h.platform.storage.dump()[SAVE_KEYS.current]!).state
      expect(toNumber(loaded.cash)).toBeGreaterThan(cashBefore)
      expect(loaded.welcomeBack).toBeNull()
      expect(loaded.minigameReadyAt).toBeGreaterThan(loaded.time)
      expect(
        core.applyResult(loaded, { type: 'startOfflineGame', route: 'welcomeBack', gameId: 'sausage-catch' }).result,
      ).toBe('noOffer')
      expect(
        core.applyResult(loaded, { type: 'startOfflineGame', route: 'beforeYouGo', gameId: 'sausage-catch' }).result,
      ).toBe('cooldown')
      const second = core.applyResult(loaded, { type: 'claimOfflineGame', gameId: 'sausage-catch', score: 100 })
      expect(second.result).toBe('noSession')
      expect(second.state).toBe(loaded)
    })
  })
})
