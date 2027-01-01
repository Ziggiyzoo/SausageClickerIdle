// Pins the ordering, restart, re-arm and debug-hook behaviour that moved with the runtime split (step-loop.ts, wake-up.ts,
// debug-hooks.ts) and that no other test caught: each test fails when the line it names is changed. Lives in app/ for the
// same reason as runtime.test.ts: runtime may not import platform.
import { describe, expect, it, vi } from 'vitest'
import { fromNumber, toNumber } from '../core/big/index.ts'
import { GRILL_MASTER_ID, createCore, emit } from '../core/index.ts'
import type { Conquered, Core, GameState } from '../core/index.ts'
import { tinyConfig } from '../core/config/fixture.ts'
import { createMemoryPlatform } from '../platform/index.ts'
import type { Platform } from '../core/ports/index.ts'
import { MAX_DEBUG_LEVEL, createRuntime } from '../runtime/index.ts'

const config = tinyConfig()
const core = createCore(config)
const { TICK_MS, PUBLISH_MS, BACKGROUND_MAX_GAP_SECONDS } = config.balance
const T0 = 1_765_470_000_000

const earning = (): GameState => {
  const s = core.initialState(1)
  return { ...s, owned: { 'bun-tray': 5 }, revision: s.revision + 1 }
}
// Publishing waits PUBLISH_MS, which equals TICK_MS in the fixture: a longer one lets a step land inside the throttle.
const slow = { config: { ...config, balance: { ...config.balance, PUBLISH_MS: 1000 } } }
const toast = (s: GameState) => emit(s, { type: 'toast', at: s.time, message: 'hi' })

const setup = (overrides: Partial<Core> = {}, state: GameState = earning(), platform = createMemoryPlatform()) => {
  platform.clock.setWall(T0)
  const stepSpy = vi.fn(core.step)
  const reportError = vi.fn()
  const runtime = createRuntime({
    core: { ...core, step: stepSpy, ...overrides },
    platform,
    seed: 1,
    state,
    reportError,
  })
  runtime.start()
  const frame = (ms: number) => {
    platform.clock.advance(ms)
    platform.frames.tick(platform.clock.monotonicNow())
  }
  return { platform, runtime, stepSpy, frame, reportError }
}

describe('settle order: publish, then events, then the welcome-back offer', () => {
  it('shows an onEvents listener the state that was just published', () => {
    const { runtime, frame } = setup({ step: (s, dt, rng) => toast(core.step(s, dt, rng)) })
    let seen: number | undefined
    runtime.onEvents(() => void (seen = runtime.getSnapshot().state.time))
    frame(PUBLISH_MS)
    expect(seen).toBeGreaterThan(0)
    expect(seen).toBe(runtime.getSnapshot().state.time)
  })

  it('runs the welcome-back listener after the event listeners', () => {
    const { runtime, platform } = setup({
      settleOffline: (s, seconds) => {
        const settled = core.settleOffline(s, seconds)
        return { ...settled, state: toast(settled.state) }
      },
    })
    const order: string[] = []
    runtime.onEvents(() => order.push('events'))
    runtime.onWelcomeBack(() => order.push('offer'))
    platform.clock.advance((BACKGROUND_MAX_GAP_SECONDS + 1) * 1000)
    platform.frames.tick(platform.clock.monotonicNow())
    expect(order).toEqual(['events', 'offer'])
  })

  it('stops calling a listener once its unsubscribe function has run', () => {
    const { runtime, platform, frame } = setup({
      step: (s, dt, rng) => toast(core.step(s, dt, rng)),
      settleOffline: (s, seconds) => core.settleOffline(s, seconds),
    })
    const kept = vi.fn()
    const dropped = vi.fn()
    runtime.onEvents(kept)
    runtime.onEvents(dropped)()
    const keptOffer = vi.fn()
    const droppedOffer = vi.fn()
    runtime.onWelcomeBack(keptOffer)
    runtime.onWelcomeBack(droppedOffer)()
    frame(TICK_MS)
    platform.clock.advance((BACKGROUND_MAX_GAP_SECONDS + 1) * 1000)
    platform.frames.tick(platform.clock.monotonicNow())
    expect(kept).toHaveBeenCalled()
    expect(keptOffer).toHaveBeenCalledTimes(1)
    expect(dropped).not.toHaveBeenCalled()
    expect(droppedOffer).not.toHaveBeenCalled()
  })
})

// Issue 152: a qualifying absence that earned Shares and no Cash reaches a second listener, in the same place in the
// settle order as the welcome-back offer.
const conqueredAt = (location: number): Conquered => ({
  region: 0,
  location,
  peakShare: 0.97,
  secondsHeld: 30,
  dominance: 0.4,
  startDividendPct: 0.05,
  dominanceBonus: 0.2,
})
const sharesOnly = (): GameState => {
  const s = core.initialState(1)
  return { ...s, conquered: [conqueredAt(1), conqueredAt(2)], revision: s.revision + 1 }
}
const sharesOnlySetup = (overrides: Partial<Core> = {}) => setup(overrides, sharesOnly())
const away = (platform: ReturnType<typeof createMemoryPlatform>) => {
  platform.clock.advance((BACKGROUND_MAX_GAP_SECONDS + 1) * 1000)
  platform.frames.tick(platform.clock.monotonicNow())
}

describe('settle order: publish, then events, then the away notice', () => {
  it('runs the away-notice listener after the event listeners, on the published state', () => {
    const { runtime, platform } = sharesOnlySetup({
      settleOffline: (s, seconds) => {
        const settled = core.settleOffline(s, seconds)
        return { ...settled, state: toast(settled.state) }
      },
    })
    const order: string[] = []
    let shares = 0
    runtime.onEvents(() => order.push('events'))
    runtime.onWelcomeBack(() => order.push('offer'))
    runtime.onAwayNotice(() => {
      order.push('notice')
      shares = toNumber(runtime.getSnapshot().state.shares)
    })
    away(platform)
    expect(order).toEqual(['events', 'notice'])
    expect(shares).toBeGreaterThan(0)
  })

  it('stops calling a notice listener once its unsubscribe function has run', () => {
    const { runtime, platform } = sharesOnlySetup()
    const kept = vi.fn()
    const dropped = vi.fn()
    runtime.onAwayNotice(kept)
    runtime.onAwayNotice(dropped)()
    away(platform)
    expect(kept).toHaveBeenCalledTimes(1)
    expect(dropped).not.toHaveBeenCalled()
  })

  it('reports a throwing notice listener and still calls the others', () => {
    const { runtime, platform, reportError } = sharesOnlySetup()
    const boom = new Error('notice listener')
    const later = vi.fn()
    runtime.onAwayNotice(() => {
      throw boom
    })
    runtime.onAwayNotice(later)
    away(platform)
    expect(reportError).toHaveBeenCalledWith(boom)
    expect(later).toHaveBeenCalledTimes(1)
    expect(runtime.isRunning()).toBe(true)
  })

  it('does not call the notice listener for an absence that earned Cash', () => {
    const { runtime, platform } = setup()
    const notice = vi.fn()
    const offer = vi.fn()
    runtime.onAwayNotice(notice)
    runtime.onWelcomeBack(offer)
    away(platform)
    // The absence qualified and earned Cash: the offer fired, so the silent notice listener is the guard's doing.
    expect(offer).toHaveBeenCalledTimes(1)
    expect(notice).not.toHaveBeenCalled()
  })
})

describe('start() after stop()', () => {
  it('drops the sub-tick gap the stopped runtime carried', () => {
    const { runtime, platform, frame, stepSpy } = setup()
    frame(TICK_MS / 2)
    runtime.stop()
    runtime.start()
    frame(TICK_MS / 2)
    expect(stepSpy).not.toHaveBeenCalled()
    expect(platform.frames.pending()).toBe(1)
  })

  it('starts the publish throttle from the restart, not from the last publish', () => {
    const { runtime, platform, frame } = setup(slow)
    frame(1000)
    runtime.stop()
    platform.clock.advance(10_000)
    runtime.start()
    const listener = vi.fn()
    runtime.subscribe(listener)
    frame(TICK_MS)
    expect(listener).not.toHaveBeenCalled()
  })

  it('stamps the publish throttle at the start time when its first settle publishes', () => {
    const platform = createMemoryPlatform()
    platform.clock.advance(10_000)
    // Attention is on while visible, so start() changes the state and its settle publishes.
    const { runtime, frame } = setup(slow, { ...earning(), attention: false }, platform)
    const listener = vi.fn()
    runtime.subscribe(listener)
    frame(TICK_MS)
    expect(listener).not.toHaveBeenCalled()
  })

  it('still publishes the held-back state when stop() meets a bad clock, then rethrows', () => {
    const platform = createMemoryPlatform()
    let broken = false
    const clock = platform.clock
    const flaky: Platform = {
      ...platform,
      clock: { ...clock, monotonicNow: () => (broken ? Number.NaN : clock.monotonicNow()) },
    }
    const { runtime, frame } = setup(slow, earning(), flaky as typeof platform)
    runtime.subscribe(() => undefined)
    const seen: number[] = []
    runtime.subscribe(() => seen.push(runtime.getSnapshot().state.time))
    frame(TICK_MS)
    expect(seen).toEqual([])
    broken = true
    expect(() => runtime.stop()).toThrow(/finite/)
    expect(seen).toHaveLength(1)
  })
})

describe('a wake that reads a lower monotonic time', () => {
  it('does not move the carried time back, so the next wake is not credited twice', () => {
    const platform = createMemoryPlatform()
    let mono = 1000
    const flaky = {
      ...platform,
      clock: { wallNow: () => T0 + mono, monotonicNow: () => mono, advance: () => undefined, setWall: () => undefined },
    } as unknown as typeof platform
    const { stepSpy } = setup({}, earning(), flaky)
    const wake = (to: number) => {
      mono = to
      platform.frames.tick(0)
    }
    // The memory frame scheduler is shared with `flaky`, so its ticks drive the runtime.
    wake(1000 + 2 * TICK_MS)
    wake(1000 + TICK_MS)
    wake(1000 + 3 * TICK_MS)
    expect(stepSpy).toHaveBeenCalledTimes(3)
  })
})

describe('re-arming the wake-up after a wake', () => {
  const hiddenSetup = () => {
    const out = setup()
    out.platform.lifecycle.hide()
    return out
  }

  it('arms a timer and no frame when a subscriber hides the page during a frame wake', () => {
    const { runtime, platform, frame } = setup()
    runtime.subscribe(() => platform.lifecycle.hide())
    frame(PUBLISH_MS)
    expect(platform.timers.pending()).toBe(1)
    expect(platform.frames.pending()).toBe(0)
  })

  it('arms a frame and no timer when a subscriber shows the page during a timer wake', () => {
    const { runtime, platform } = hiddenSetup()
    runtime.subscribe(() => platform.lifecycle.show())
    platform.clock.advance(PUBLISH_MS)
    platform.timers.fire()
    expect(platform.frames.pending()).toBe(1)
    expect(platform.timers.pending()).toBe(0)
  })

  it('arms nothing when the core fails in a timer wake', () => {
    let fail = false
    const { platform } = setup({
      step: (s, dt, rng) => {
        if (fail) throw new Error('step failed')
        return core.step(s, dt, rng)
      },
    })
    platform.lifecycle.hide()
    fail = true
    platform.clock.advance(TICK_MS * 2)
    expect(() => platform.timers.fire()).toThrow('step failed')
    expect(platform.timers.pending()).toBe(0)
    expect(platform.frames.pending()).toBe(0)
  })

  it('arms nothing when the core fails in a frame wake', () => {
    let fail = false
    const { platform, frame } = setup({
      step: (s, dt, rng) => {
        if (fail) throw new Error('step failed')
        return core.step(s, dt, rng)
      },
    })
    fail = true
    expect(() => frame(TICK_MS * 2)).toThrow('step failed')
    expect(platform.frames.pending()).toBe(0)
    expect(platform.timers.pending()).toBe(0)
  })

  it('arms one frame, not two, when the page is hidden then shown during a frame wake', () => {
    const { runtime, platform, frame, reportError } = setup()
    // Once only: hide and show each dispatch setAttention, which publishes and calls this subscriber again, so a
    // subscriber that always toggles recurses until the stack overflows and the outcome depends on the depth reached.
    let toggled = false
    runtime.subscribe(() => {
      if (toggled) return
      toggled = true
      platform.lifecycle.hide()
      platform.lifecycle.show()
    })
    frame(PUBLISH_MS)
    expect(toggled).toBe(true)
    expect(reportError).not.toHaveBeenCalled()
    expect(platform.frames.pending()).toBe(1)
    expect(platform.timers.pending()).toBe(0)
  })

  it('arms one timer, not two, when the page is shown then hidden during a timer wake', () => {
    const { runtime, platform, reportError } = hiddenSetup()
    let toggled = false
    runtime.subscribe(() => {
      if (toggled) return
      toggled = true
      platform.lifecycle.show()
      platform.lifecycle.hide()
    })
    platform.clock.advance(PUBLISH_MS)
    platform.timers.fire()
    expect(toggled).toBe(true)
    expect(reportError).not.toHaveBeenCalled()
    expect(platform.timers.pending()).toBe(1)
    expect(platform.frames.pending()).toBe(0)
  })
})

describe('resetHighWater', () => {
  it('drops the live-play credit when the wall clock already equals highWater', () => {
    const { runtime, platform, frame } = setup()
    // A wall clock set back is behind the mark, so live time is held against it instead of moving it.
    platform.clock.setWall(T0 - 1000)
    frame(TICK_MS * 3)
    expect(runtime.getSaveInput().highWater).toBe(T0 + TICK_MS * 3)
    platform.clock.setWall(T0)
    runtime.debugHooks!.resetHighWater()
    expect(runtime.getSaveInput().highWater).toBe(T0)
  })
})

describe('debug hooks that settle before they change', () => {
  // A step that stops at the boundary cap leaves `pending` time; a zero-length step then works it off.
  const pendingCore = () => {
    let arm = false
    const dts: number[] = []
    const overrides: Partial<Core> = {
      step: (s, dt, rng) => {
        dts.push(dt)
        const next = core.step(s, dt, rng)
        if (dt === 0) return { ...next, pending: Math.max(0, s.pending - 1) }
        return arm ? { ...next, pending: 2 } : next
      },
    }
    return { overrides, dts, arm: (on: boolean) => void (arm = on) }
  }

  it('finishes pending time before a debug change lands', () => {
    const { overrides, arm } = pendingCore()
    const { runtime, frame } = setup(overrides)
    arm(true)
    frame(TICK_MS)
    arm(false)
    expect(runtime.getSnapshot().state.pending).toBeGreaterThan(0)
    runtime.debugHooks!.grantCash(fromNumber(5))
    expect(runtime.getSnapshot().state.pending).toBe(0)
  })

  it('finishes pending time before a session opens', () => {
    const { overrides, arm } = pendingCore()
    const { runtime, frame } = setup(overrides)
    runtime.debugHooks!.skip(3600, 'offline')
    arm(true)
    frame(TICK_MS)
    arm(false)
    expect(runtime.getSnapshot().state.pending).toBeGreaterThan(0)
    runtime.dispatch({ type: 'startOfflineGame', route: 'welcomeBack', gameId: 'sausage-catch' })
    expect(runtime.getSnapshot().state.pending).toBe(0)
  })

  it('credits an open gap before a session opens', () => {
    const { overrides, dts } = pendingCore()
    const { runtime, platform } = setup(overrides)
    runtime.debugHooks!.skip(3600, 'offline')
    dts.length = 0
    platform.clock.advance(500)
    runtime.dispatch({ type: 'startOfflineGame', route: 'welcomeBack', gameId: 'sausage-catch' })
    expect(dts.some((dt) => Math.abs(dt - 0.5) < 1e-9)).toBe(true)
  })

  it('checks for a win after Grill Master is set', () => {
    const { runtime } = setup()
    const hooks = runtime.debugHooks!
    hooks.setLevel('bun-tray', 5)
    expect(runtime.getSnapshot().state.win).toBeNull()
    hooks.setLevel(GRILL_MASTER_ID, MAX_DEBUG_LEVEL)
    expect(runtime.getSnapshot().state.win).not.toBeNull()
  })

  it('refuses to reset highWater when the wall clock reads a non-finite time', () => {
    const platform = createMemoryPlatform()
    let wall = T0
    const flaky = { ...platform, clock: { ...platform.clock, wallNow: () => wall } } as typeof platform
    const { runtime } = setup({}, earning(), flaky)
    wall = Number.NaN
    expect(() => runtime.debugHooks!.resetHighWater()).toThrow(RangeError)
  })
})
