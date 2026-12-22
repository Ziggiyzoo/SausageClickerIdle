// Story 7.2: what the runtime offers to a save: checkpoints, the state and highWater to write, and whether it runs.
// Lives in app/ for the same reason as runtime.test.ts.
import { describe, expect, it, vi } from 'vitest'
import { createCore } from '../core/index.ts'
import type { Action, GameState } from '../core/index.ts'
import { tinyConfig } from '../core/config/fixture.ts'
import { createMemoryPlatform } from '../platform/index.ts'
import { createRuntime } from '../runtime/index.ts'
import type { Checkpoint } from '../runtime/index.ts'

const core = createCore(tinyConfig())
const T0 = 1_765_470_000_000
const SECOND = 1000

const earning = (): GameState => {
  const s = core.initialState(1)
  return { ...s, owned: { 'bun-tray': 5 }, revision: s.revision + 1 }
}
const setup = (options: { start?: boolean; state?: GameState; highWater?: number } = {}) => {
  const platform = createMemoryPlatform()
  platform.clock.setWall(T0)
  const reportError = vi.fn()
  const runtime = createRuntime({
    core,
    platform,
    seed: 1,
    state: options.state ?? earning(),
    ...(options.highWater === undefined ? {} : { highWater: options.highWater }),
    reportError,
  })
  const seen: { checkpoint: Checkpoint; time: number; attention: boolean; highWater: number | null }[] = []
  runtime.onCheckpoint((checkpoint) => {
    const input = runtime.getSaveInput()
    seen.push({ checkpoint, time: input.state.time, attention: input.state.attention, highWater: input.highWater })
  })
  if (options.start !== false) runtime.start()
  const wake = (seconds: number) => {
    platform.clock.advance(seconds * SECOND)
    platform.frames.tick(platform.clock.monotonicNow())
  }
  return { platform, runtime, reportError, seen, wake }
}

describe('checkpoints', () => {
  it('fire after hidden has cleared attention and stamped highWater, so the save sees both', () => {
    const { platform, seen } = setup()
    platform.clock.advance(5 * SECOND)
    platform.lifecycle.hide()
    // The attention change is an action of its own, with its own checkpoint, and the hidden one follows it.
    expect(seen.map((s) => s.checkpoint.reason)).toEqual(['beforeAction', 'hidden'])
    expect(seen[1]).toMatchObject({ attention: false, highWater: T0 + 5 * SECOND })
    expect(seen[1]!.time).toBeCloseTo(5, 6)
  })

  it('fire after pagehide has stamped highWater', () => {
    const { platform, seen } = setup()
    platform.clock.advance(7 * SECOND)
    platform.lifecycle.pageHide()
    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({ checkpoint: { reason: 'pagehide' }, highWater: T0 + 7 * SECOND })
    expect(seen[0]!.time).toBeCloseTo(7, 6)
  })

  it('fire before an action applies, on the state settled to now, with the action', () => {
    const { runtime, platform, seen } = setup()
    platform.clock.advance(3 * SECOND)
    const action: Action = { type: 'click' }
    runtime.dispatch(action)
    expect(seen).toHaveLength(1)
    expect(seen[0]!.checkpoint).toEqual({ reason: 'beforeAction', action })
    expect(seen[0]!.time).toBeCloseTo(3, 6)
  })

  it('see the state before the action changed it', () => {
    const state = { ...earning(), cash: core.initialState(1).cash }
    const platform = createMemoryPlatform()
    const runtime = createRuntime({ core, platform, seed: 1, state, reportError: vi.fn() })
    const clicks: number[] = []
    runtime.onCheckpoint(() => clicks.push(runtime.getSaveInput().state.clicks))
    runtime.start()
    runtime.dispatch({ type: 'click' })
    runtime.dispatch({ type: 'click' })
    expect(clicks).toEqual([0, 1])
    expect(runtime.getSnapshot().state.clicks).toBe(2)
  })

  it('a listener that throws is reported, the others run, and the action still applies', () => {
    const { runtime, reportError } = setup()
    const later = vi.fn()
    runtime.onCheckpoint(() => {
      throw new Error('disk full')
    })
    runtime.onCheckpoint(later)
    runtime.dispatch({ type: 'click' })
    expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ message: 'disk full' }))
    expect(later).toHaveBeenCalledTimes(1)
    expect(runtime.getSnapshot().state.clicks).toBe(1)
  })

  it('are not fired by a stopped runtime', () => {
    const { runtime, platform, seen } = setup()
    runtime.stop()
    platform.lifecycle.hide()
    platform.lifecycle.pageHide()
    expect(seen).toEqual([])
  })

  it('can be unsubscribed', () => {
    const { runtime, platform } = setup({ start: false })
    const listener = vi.fn()
    const off = runtime.onCheckpoint(listener)
    runtime.start()
    off()
    platform.lifecycle.pageHide()
    expect(listener).not.toHaveBeenCalled()
  })
})

describe('the state and highWater to save', () => {
  it('is the latest state, not the one the publish throttle held back', () => {
    const { runtime, platform } = setup()
    // The first frame publishes; the second steps again within PUBLISH_MS of it, so the snapshot is held behind.
    platform.clock.advance(150)
    platform.frames.tick(platform.clock.monotonicNow())
    platform.clock.advance(60)
    platform.frames.tick(platform.clock.monotonicNow())
    const input = runtime.getSaveInput()
    expect(input.state.time).toBeGreaterThan(runtime.getSnapshot().state.time)
  })

  it('is the highWater the runtime holds, once a wake has read the wall clock', () => {
    const { runtime, wake } = setup()
    wake(2)
    expect(runtime.getSaveInput().highWater).toBe(runtime.getHighWater())
  })

  it('is null before any wall reading, for a game that was never started', () => {
    const { runtime } = setup({ start: false })
    expect(runtime.getSaveInput().highWater).toBeNull()
  })

  it('adds the seconds played live while the wall clock read behind, so a reload cannot credit them twice (deferred: steppedSinceAnchorMs)', () => {
    const { runtime, platform, wake } = setup()
    platform.clock.setWall(T0 - 3600 * SECOND)
    wake(10)
    expect(runtime.getHighWater()).toBe(T0)
    expect(runtime.getSaveInput().highWater).toBe(T0 + 10 * SECOND)
  })

  it('a load from that save credits only the gap that was not played live', () => {
    const first = setup()
    first.platform.clock.setWall(T0 - 3600 * SECOND)
    first.wake(10)
    const saved = first.runtime.getSaveInput()
    // The clock is corrected and the player returns 100 s of real time after the save.
    const wallAtReturn = T0 + 10 * SECOND + 100 * SECOND
    const second = createMemoryPlatform()
    second.clock.setWall(wallAtReturn)
    const offered: number[] = []
    const reload = createRuntime({
      core,
      platform: second,
      seed: 1,
      state: saved.state,
      highWater: saved.highWater!,
      reportError: vi.fn(),
    })
    reload.onWelcomeBack((summary) => offered.push(summary.awaySeconds))
    reload.start()
    expect(offered).toEqual([100])
  })
})

describe('isRunning', () => {
  it('is false before start and after stop, true between', () => {
    const { runtime } = setup({ start: false })
    expect(runtime.isRunning()).toBe(false)
    runtime.start()
    expect(runtime.isRunning()).toBe(true)
    runtime.stop()
    expect(runtime.isRunning()).toBe(false)
  })

  it('is false once a core failure has halted the loop', () => {
    const platform = createMemoryPlatform()
    const boom = {
      ...core,
      step: () => {
        throw new Error('core failed')
      },
    }
    const runtime = createRuntime({ core: boom, platform, seed: 1, state: earning(), reportError: vi.fn() })
    runtime.start()
    platform.clock.advance(500)
    expect(() => platform.frames.tick(platform.clock.monotonicNow())).toThrow('core failed')
    expect(runtime.isRunning()).toBe(false)
  })
})

describe('stopped dispatch (deferred: dispatch on a stopped runtime)', () => {
  it('is accepted and settles the wall gap to now, with no checkpoint listener skipped, as documented in architecture 7.2', () => {
    const { runtime, platform, seen } = setup()
    runtime.stop()
    platform.clock.advance(2 * SECOND)
    runtime.dispatch({ type: 'click' })
    expect(runtime.getSnapshot().state.clicks).toBe(1)
    // A save made on the strength of it must not look running: the autosave checks isRunning.
    expect(runtime.isRunning()).toBe(false)
    expect(seen).toHaveLength(1)
  })
})
