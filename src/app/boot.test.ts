// Story 7.2, AC 5 to 8: the game starts from storage. Against in-memory storage and a fake clock, with no browser.
import { describe, expect, it, vi } from 'vitest'
import { fromNumber, toNumber } from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import type { Conquered, GameState, OfflineSummary } from '../core/index.ts'
import { tinyConfig } from '../core/config/fixture.ts'
import { config as shippedConfig } from '../data/index.ts'
import { createMemoryPlatform } from '../platform/index.ts'
import { SAVE_KEYS, createSaveStore } from '../runtime/index.ts'
import { bootGame } from './boot.ts'
import type { BootReady } from './boot.ts'

const config = tinyConfig()
const core = createCore(config)
const T0 = 1_765_470_000_000
const SECOND = 1000
const HOUR = 3600 * SECOND

const earning = (cash = 100): GameState => {
  const s = core.initialState(1)
  return { ...s, owned: { 'bun-tray': 5 }, cash: fromNumber(cash), revision: s.revision + 1 }
}

const platformAt = (wall = T0) => {
  const platform = createMemoryPlatform()
  platform.clock.setWall(wall)
  return platform
}
// A save as an earlier session left it.
const seed = async (platform: ReturnType<typeof platformAt>, state: GameState, savedAt = T0, highWater = T0) => {
  const store = createSaveStore({ storage: platform.storage, save: core.save, gameVersion: '0.1.0' })
  await store.load()
  await store.write(state, { savedAt, highWater })
}
const boot = (
  platform: ReturnType<typeof platformAt>,
  extra: { beforeStart?: (r: BootReady['runtime']) => void } = {},
) => bootGame({ core, platform, gameVersion: '0.1.0', seed: 7, reportError: vi.fn(), ...extra })
const ready = async (platform: ReturnType<typeof platformAt>, extra = {}): Promise<BootReady> => {
  const result = await boot(platform, extra)
  if (result.status !== 'ready') throw new Error('expected a ready game')
  return result
}

describe('first visit', () => {
  it('starts a new game from the seed, with the autosave armed and nothing stored yet', async () => {
    const platform = platformAt()
    const game = await ready(platform)
    expect(game.newGame).toBe(true)
    expect(game.restoredFrom).toBeNull()
    expect(game.runtime.getSnapshot().state.seed).toBe(core.initialState(7).seed)
    expect(game.runtime.isRunning()).toBe(true)
    expect(platform.timers.pending()).toBe(1)
    expect(platform.storage.dump()).toEqual({})
  })
})

describe('boot order (OD2)', () => {
  it('arms the autosave before the runtime starts, so nothing the start raises goes to nobody', async () => {
    const platform = platformAt()
    let armed = -1
    let running = true
    await ready(platform, {
      beforeStart: (runtime: BootReady['runtime']) => {
        armed = platform.timers.pending()
        running = runtime.isRunning()
      },
    })
    expect(running).toBe(false)
    expect(armed).toBe(1)
  })
})

describe('a saved game', () => {
  it('loads the state and settles the gap since the save once, then moves highWater on', async () => {
    const platform = platformAt()
    await seed(platform, earning(555))
    platform.clock.setWall(T0 + HOUR)
    const offered: OfflineSummary[] = []
    const game = await ready(platform, {
      beforeStart: (runtime: BootReady['runtime']) => void runtime.onWelcomeBack((s) => offered.push(s)),
    })
    expect(game.newGame).toBe(false)
    expect(offered).toHaveLength(1)
    expect(offered[0]!.awaySeconds).toBe(3600)
    expect(toNumber(game.runtime.getSnapshot().state.cash)).toBeGreaterThan(555)
    expect(game.runtime.getHighWater()).toBe(T0 + HOUR)
    // Once only: a later wake adds no second absence.
    platform.clock.advance(SECOND)
    platform.frames.tick(platform.clock.monotonicNow())
    expect(offered).toHaveLength(1)
  })

  it('writes the advanced highWater into the next save, so the same absence is not settled again', async () => {
    const platform = platformAt()
    await seed(platform, earning())
    platform.clock.setWall(T0 + HOUR)
    await ready(platform)
    platform.lifecycle.pageHide()
    expect(core.save.decode(platform.storage.dump()[SAVE_KEYS.current]!).meta.highWater).toBe(T0 + HOUR)
  })

  it('finishes pending time before it settles the gap', async () => {
    const platform = platformAt()
    await seed(platform, { ...earning(), pending: 40 })
    platform.clock.setWall(T0 + HOUR)
    const game = await ready(platform)
    const state = game.runtime.getSnapshot().state
    expect(state.pending).toBe(0)
    expect(state.time).toBeCloseTo(40, 3)
  })

  it('passes a time-based save through the normalizer: a cooldown far in the future is capped', async () => {
    const platform = platformAt()
    await seed(platform, { ...earning(), minigameReadyAt: 1e9 })
    const game = await ready(platform)
    const state = game.runtime.getSnapshot().state
    expect(state.minigameReadyAt).toBeLessThanOrEqual(state.time + config.balance.MINIGAME_COOLDOWN + 1)
  })

  it('carries a waiting before-you-go boost across the load, and drops one whose fraction is not its band', async () => {
    const band = config.minigames[0]!.bands[1]!
    const good = await (async () => {
      const platform = platformAt()
      await seed(platform, { ...earning(), beforeYouGo: { band: band.id, fraction: band.bandFraction } })
      return (await ready(platform)).runtime.getSnapshot().state.beforeYouGo
    })()
    expect(good).toEqual({ band: band.id, fraction: band.bandFraction })
    const platform = platformAt()
    await seed(platform, { ...earning(), beforeYouGo: { band: band.id, fraction: 0.01 } })
    expect((await ready(platform)).runtime.getSnapshot().state.beforeYouGo).toBeNull()
  })

  it('keeps a debug flag across a load', async () => {
    const platform = platformAt()
    await seed(platform, { ...earning(), debugUsed: true })
    expect((await ready(platform)).runtime.getSnapshot().state.debugUsed).toBe(true)
  })

  it('reads a save written by the previous session of this one, whole (round trip through autosave)', async () => {
    const platform = platformAt()
    const first = await ready(platform)
    first.runtime.dispatch({ type: 'click' })
    platform.lifecycle.pageHide()
    const saved = first.runtime.getSnapshot().state
    first.runtime.stop()
    first.autosave.stop()
    const second = await ready(platform)
    expect(second.runtime.getSnapshot().state.clicks).toBe(saved.clicks)
    expect(second.runtime.getSnapshot().state.rng).toEqual(saved.rng)
  })
})

// Issue 152 (AC 4): a player who moved on with an empty cart holds conquered locations, so an absence earns Shares and no Cash.
// The shipped config, because the tiny one has a single location and so cannot hold a record behind the player.
const shipped = createCore(shippedConfig)
const conqueredAt = (location: number): Conquered => ({
  region: 0,
  location,
  peakShare: 0.9,
  secondsHeld: 60,
  dominance: 0.5,
  startDividendPct: 0.04,
  dominanceBonus: 0.1,
})
const sharesOnly = (): GameState => ({
  ...shipped.initialState(1),
  conquered: [conqueredAt(0), conqueredAt(1)],
  location: 2,
})
const bootShipped = async (
  platform: ReturnType<typeof platformAt>,
  beforeStart: (r: BootReady['runtime']) => void,
): Promise<BootReady> => {
  const result = await bootGame({
    core: shipped,
    platform,
    gameVersion: '0.1.0',
    seed: 7,
    reportError: vi.fn(),
    beforeStart,
  })
  if (result.status !== 'ready') throw new Error('expected a ready game')
  return result
}

describe('a Shares-only absence across a reload (issue 152, AC 4)', () => {
  it('tells the boot listener once, and a reboot from the save credits and tells nothing more', async () => {
    const platform = platformAt()
    const store = createSaveStore({ storage: platform.storage, save: shipped.save, gameVersion: '0.1.0' })
    await store.load()
    await store.write(sharesOnly(), { savedAt: T0, highWater: T0 })
    platform.clock.setWall(T0 + 2 * HOUR)
    const notices: OfflineSummary[] = []
    const offered: OfflineSummary[] = []
    const first = await bootShipped(platform, (runtime) => {
      runtime.onWelcomeBack((s) => offered.push(s))
      runtime.onAwayNotice((s) => notices.push(s))
    })
    expect(notices).toHaveLength(1)
    expect(offered).toEqual([])
    const settled = first.runtime.getSnapshot().state
    expect(toNumber(notices[0]!.sharesEarned)).toBeGreaterThan(0)
    expect(toNumber(settled.shares) - toNumber(sharesOnly().shares)).toBeCloseTo(toNumber(notices[0]!.sharesEarned), 6)
    expect(settled.welcomeBack).toBeNull()
    platform.lifecycle.pageHide()
    first.runtime.stop()

    // The page opens again at once: the save holds the one settlement and its highWater, and the notice is not saved.
    const again: OfflineSummary[] = []
    const second = await bootShipped(platform, (runtime) => void runtime.onAwayNotice((s) => again.push(s)))
    expect(again).toEqual([])
    expect(toNumber(second.runtime.getSnapshot().state.shares)).toBeCloseTo(toNumber(settled.shares), 6)
    expect(second.runtime.getSnapshot().state.welcomeBack).toBeNull()
  })
})

describe('a bad current (AC 5)', () => {
  it('restores from the first good backup, and says which and when it was saved', async () => {
    const platform = platformAt()
    await seed(platform, earning(100), T0)
    await seed(platform, earning(200), T0 + 11 * 60_000)
    await platform.storage.write(SAVE_KEYS.current, '{"truncated')
    const game = await ready(platform)
    expect(game.restoredFrom).toEqual({ backup: 1, savedAt: T0 })
    expect(toNumber(game.runtime.getSnapshot().state.cash)).toBe(100)
  })

  it('the first save after a restore replaces the damaged current', async () => {
    const platform = platformAt()
    await seed(platform, earning(100), T0)
    await seed(platform, earning(200), T0 + 11 * 60_000)
    await platform.storage.write(SAVE_KEYS.current, 'damaged')
    await ready(platform)
    platform.lifecycle.pageHide()
    expect(() => core.save.decode(platform.storage.dump()[SAVE_KEYS.current]!)).not.toThrow()
  })
})

describe('all keys fail (AC 6)', () => {
  const damaged = async () => {
    const platform = platformAt()
    await platform.storage.write(SAVE_KEYS.current, 'garbage')
    await platform.storage.write(SAVE_KEYS.backups[0], '{"format":"sausage-clicker-save"')
    return platform
  }

  it('offers a new game and starts no runtime, no timer and no frame', async () => {
    const platform = await damaged()
    const result = await boot(platform)
    expect(result.status).toBe('failed')
    if (result.status !== 'failed') return
    expect(result.failures.map((f) => f.slot)).toEqual(['current', 1])
    expect(platform.timers.pending()).toBe(0)
    expect(platform.frames.pending()).toBe(0)
  })

  it('changes the damaged keys only once the player chooses, and not before whatever the clock does', async () => {
    const platform = await damaged()
    const before = platform.storage.dump()
    const result = await boot(platform)
    if (result.status !== 'failed') throw new Error('expected a failure')
    platform.clock.advance(10 * 60_000)
    platform.timers.fire()
    platform.lifecycle.hide()
    platform.lifecycle.pageHide()
    expect(platform.storage.dump()).toEqual(before)
    result.startNewGame()
    platform.lifecycle.pageHide()
    expect(platform.storage.dump()[SAVE_KEYS.current]).not.toBe(before[SAVE_KEYS.current])
  })

  it('shows only messages: a failure has a slot, a code and a message and nothing with a stack', async () => {
    const platform = await damaged()
    const result = await boot(platform)
    if (result.status !== 'failed') throw new Error('expected a failure')
    const text = JSON.stringify(result.failures)
    expect(text).not.toMatch(/stack|node_modules|\.ts:\d+/)
    for (const failure of result.failures) expect(typeof failure.message).toBe('string')
  })

  it('starts a new game when the player chooses, and only then writes', async () => {
    const platform = await damaged()
    const result = await boot(platform)
    if (result.status !== 'failed') throw new Error('expected a failure')
    const game = result.startNewGame()
    expect(game.newGame).toBe(true)
    expect(game.runtime.isRunning()).toBe(true)
    expect(platform.storage.dump()[SAVE_KEYS.current]).toBe('garbage')
    platform.lifecycle.pageHide()
    expect(() => core.save.decode(platform.storage.dump()[SAVE_KEYS.current]!)).not.toThrow()
  })

  it('starts one game however many times the choice is made', async () => {
    const platform = await damaged()
    const result = await boot(platform)
    if (result.status !== 'failed') throw new Error('expected a failure')
    const first = result.startNewGame()
    expect(result.startNewGame()).toBe(first)
    expect(platform.timers.pending()).toBe(1)
  })

  it('treats storage that cannot be read as a failure, not as a new game', async () => {
    const platform = platformAt()
    await platform.storage.write(SAVE_KEYS.current, 'whatever')
    platform.storage.failReads(new Error('blocked'))
    const result = await boot(platform)
    expect(result.status).toBe('failed')
  })
})

describe('a save from a newer version (AC 7)', () => {
  it('is refused with the version named, and not replaced by an older backup', async () => {
    const platform = platformAt()
    await seed(platform, earning(100), T0)
    await seed(platform, earning(200), T0 + 11 * 60_000)
    const parsed = JSON.parse(platform.storage.dump()[SAVE_KEYS.current]!) as { schemaVersion: number }
    parsed.schemaVersion = 42
    await platform.storage.write(SAVE_KEYS.current, JSON.stringify(parsed))
    const result = await boot(platform)
    expect(result.status).toBe('failed')
    if (result.status !== 'failed') return
    expect(result.failures).toHaveLength(1)
    expect(result.failures[0]!.message).toContain('42')
  })
})

describe('onSaveResult (Story 7.6)', () => {
  it('is told false when an autosave could not be stored, through the booted game', async () => {
    const platform = platformAt()
    const onSaveResult = vi.fn()
    const result = await bootGame({
      core,
      platform,
      gameVersion: '0.1.0',
      seed: 7,
      reportError: vi.fn(),
      onSaveResult,
    })
    if (result.status !== 'ready') throw new Error('expected a ready game')
    platform.storage.failWrites(new Error('quota'))
    platform.clock.advance(30_000)
    platform.frames.tick(platform.clock.monotonicNow())
    platform.timers.fire()
    await vi.waitFor(() => expect(onSaveResult).toHaveBeenCalledWith(false))
  })

  it('is told false for the first autosave of a new game started after storage could not be read', async () => {
    const platform = platformAt()
    await platform.storage.write(SAVE_KEYS.current, 'whatever')
    platform.storage.failReads(new Error('blocked'))
    const onSaveResult = vi.fn()
    const failed = await bootGame({
      core,
      platform,
      gameVersion: '0.1.0',
      seed: 7,
      reportError: vi.fn(),
      onSaveResult,
    })
    if (failed.status !== 'failed') throw new Error('expected a failed boot')
    platform.storage.failWrites(new Error('blocked'))
    failed.startNewGame()
    platform.clock.advance(30_000)
    platform.frames.tick(platform.clock.monotonicNow())
    platform.timers.fire()
    await vi.waitFor(() => expect(onSaveResult).toHaveBeenCalledWith(false))
  })
})

// Fix one-tab-saves: the page that loads last saves the game.
describe('one page saves the game', () => {
  // Microtasks only, never a task: the takeover is told "in a later microtask" (`AutosaveDeps.onSuperseded`), and a timer
  // there would fail these tests.
  const microtasks = () => Promise.resolve()
  const bootWatched = async (platform: ReturnType<typeof platformAt>) => {
    const onSuperseded = vi.fn()
    const reportError = vi.fn()
    const result = await bootGame({ core, platform, gameVersion: '0.1.0', seed: 7, reportError, onSuperseded })
    if (result.status !== 'ready') throw new Error('expected a ready game')
    return { game: result, onSuperseded, reportError }
  }

  it('takes the save before it reads one, so an earlier page cannot write after the read', async () => {
    const platform = platformAt()
    await seed(platform, earning())
    const take = vi.spyOn(platform.saveClaim, 'take')
    const read = vi.spyOn(platform.storage, 'read')
    await ready(platform)
    expect(take).toHaveBeenCalledTimes(1)
    expect(read).toHaveBeenCalled()
    expect(take.mock.invocationCallOrder[0]).toBeLessThan(read.mock.invocationCallOrder[0]!)
  })

  it('takes the save on a boot whose keys all failed, too', async () => {
    const platform = platformAt()
    await platform.storage.write(SAVE_KEYS.current, 'whatever')
    expect((await boot(platform)).status).toBe('failed')
    expect(platform.saveClaim.takes()).toBe(1)
  })

  it('stops the runtime and the autosave when a later page takes the save, then says so once', async () => {
    const platform = platformAt()
    const { game, onSuperseded, reportError } = await bootWatched(platform)
    platform.saveClaim.takeElsewhere()
    await microtasks()
    expect(game.runtime.isRunning()).toBe(false)
    expect(platform.timers.pending()).toBe(0)
    expect(onSuperseded).toHaveBeenCalledTimes(1)
    expect(reportError).not.toHaveBeenCalled()
    platform.lifecycle.hide()
    platform.lifecycle.pageHide()
    expect(platform.storage.dump()).toEqual({})
  })

  it('still says so when stopping the runtime throws, and reports the throw', async () => {
    const platform = platformAt()
    const { game, onSuperseded, reportError } = await bootWatched(platform)
    vi.spyOn(platform.clock, 'monotonicNow').mockReturnValue(Number.NaN)
    platform.saveClaim.takeElsewhere()
    await microtasks()
    expect(game.runtime.isRunning()).toBe(false)
    expect(onSuperseded).toHaveBeenCalledTimes(1)
    expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('finite') }))
  })

  it('reports a shell listener that throws, with the runtime and the autosave stopped all the same', async () => {
    const platform = platformAt()
    const failure = new Error('shell failed')
    const reportError = vi.fn()
    const result = await bootGame({
      core,
      platform,
      gameVersion: '0.1.0',
      seed: 7,
      reportError,
      onSuperseded: () => {
        throw failure
      },
    })
    if (result.status !== 'ready') throw new Error('expected a ready game')
    platform.saveClaim.takeElsewhere()
    await microtasks()
    expect(reportError).toHaveBeenCalledWith(failure)
    expect(result.runtime.isRunning()).toBe(false)
    expect(platform.timers.pending()).toBe(0)
  })

  it('reports both throws when stopping the runtime and the shell listener both fail', async () => {
    const platform = platformAt()
    const failure = new Error('shell failed')
    const reportError = vi.fn()
    const result = await bootGame({
      core,
      platform,
      gameVersion: '0.1.0',
      seed: 7,
      reportError,
      onSuperseded: () => {
        throw failure
      },
    })
    if (result.status !== 'ready') throw new Error('expected a ready game')
    vi.spyOn(platform.clock, 'monotonicNow').mockReturnValue(Number.NaN)
    platform.saveClaim.takeElsewhere()
    await microtasks()
    expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('finite') }))
    expect(reportError).toHaveBeenCalledWith(failure)
    expect(result.runtime.isRunning()).toBe(false)
  })

  it('a page that missed the takeover stops at its next save, writing nothing', async () => {
    const platform = platformAt()
    const { game, onSuperseded } = await bootWatched(platform)
    platform.saveClaim.takeElsewhereQuietly()
    platform.clock.advance(2 * SECOND)
    platform.lifecycle.hide()
    expect(platform.storage.dump()).toEqual({})
    await microtasks()
    expect(game.runtime.isRunning()).toBe(false)
    expect(onSuperseded).toHaveBeenCalledTimes(1)
  })
})
