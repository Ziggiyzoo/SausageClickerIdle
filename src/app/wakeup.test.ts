// Story 6.2: away detection, hidden tabs and the clock guard, through the runtime on the memory platform.
// Lives in app/ for the same reason as runtime.test.ts: runtime may not import platform.
import * as fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'
import { ZERO, toNumber } from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import type { GameEvent, GameState, OfflineSummary } from '../core/index.ts'
import { tinyConfig } from '../core/config/fixture.ts'
import { deepFreeze } from '../core/state/freeze.ts'
import { schedule } from '../core/state/state.ts'
import { createMemoryPlatform } from '../platform/index.ts'
import { createRuntime } from '../runtime/index.ts'
import type { RuntimeDeps } from '../runtime/index.ts'

const config = tinyConfig()
const core = createCore(config)
const { BACKGROUND_MAX_GAP_SECONDS, OFFLINE_RATE, CLOCK_JUMP_MAX_DAYS } = config.balance
const T0 = 1_765_470_000_000
const SECOND = 1000
const HOUR_S = 3600

const earning = (): GameState => {
  const s = core.initialState(1)
  return { ...s, owned: { 'bun-tray': 5 }, revision: s.revision + 1 }
}
const cashOf = (s: GameState) => toNumber(s.cash)
const incomeOf = (s: GameState) => toNumber(core.derive(s, { entitlements: new Set() }).incomePerSecond)

type Options = {
  state?: GameState
  highWater?: number
  wall?: number
  hidden?: boolean
  core?: RuntimeDeps['core']
  start?: boolean
}
const setup = (options: Options = {}) => {
  const platform = createMemoryPlatform()
  platform.clock.setWall(options.wall ?? T0)
  if (options.hidden) platform.lifecycle.hide()
  const reportError = vi.fn()
  const runtime = createRuntime({
    core: options.core ?? core,
    platform,
    seed: 1,
    state: options.state ?? earning(),
    ...(options.highWater === undefined ? {} : { highWater: options.highWater }),
    reportError,
  })
  const offered: OfflineSummary[] = []
  runtime.onWelcomeBack((summary) => offered.push(summary))
  const events: GameEvent[] = []
  runtime.onEvents((batch) => events.push(...batch))
  if (options.start !== false) runtime.start()
  const wake = (seconds: number) => {
    platform.clock.advance(seconds * SECOND)
    if (platform.timers.pending() > 0) platform.timers.fire()
    else platform.frames.tick(platform.clock.monotonicNow())
  }
  return { platform, runtime, reportError, offered, events, wake }
}

describe('wake-up within BACKGROUND_MAX_GAP_SECONDS steps at full rate (AC 1)', () => {
  it('steps the monotonic gap at full rate on a visible frame, and settles nothing', () => {
    const { runtime, wake, offered } = setup()
    const before = runtime.getSnapshot().state
    wake(BACKGROUND_MAX_GAP_SECONDS)
    const after = runtime.getSnapshot().state
    expect(after.time).toBeCloseTo(BACKGROUND_MAX_GAP_SECONDS, 6)
    expect(cashOf(after) - cashOf(before)).toBeCloseTo(incomeOf(before) * BACKGROUND_MAX_GAP_SECONDS, 4)
    expect(offered).toEqual([])
  })

  it('steps the same on a hidden wake-up', () => {
    const { runtime, wake, platform } = setup()
    platform.lifecycle.hide()
    wake(BACKGROUND_MAX_GAP_SECONDS)
    expect(runtime.getSnapshot().state.time).toBeCloseTo(BACKGROUND_MAX_GAP_SECONDS, 6)
  })

  it('pauses events while hidden, where a visible tab runs them', () => {
    const visible = setup({ state: core.initialState(1) })
    for (let i = 0; i < 100; i++) visible.wake(30)
    expect(visible.events.some((e) => e.type === 'eventStart')).toBe(true)

    const hidden = setup({ state: core.initialState(1) })
    hidden.platform.lifecycle.hide()
    for (let i = 0; i < 100; i++) hidden.wake(30)
    expect(hidden.events.some((e) => e.type === 'eventStart')).toBe(false)
    expect(hidden.runtime.getSnapshot().state.activeEvent).toBeNull()
    expect(hidden.runtime.getSnapshot().state.time).toBeCloseTo(3000, 4)
  })
})

describe('wake-up above the limit settles offline (AC 2)', () => {
  it('settles the wall gap instead of stepping it, at the offline rate', () => {
    const { runtime, wake } = setup()
    const before = runtime.getSnapshot().state
    wake(BACKGROUND_MAX_GAP_SECONDS + 1)
    const after = runtime.getSnapshot().state
    // The monotonic gap is not stepped as well as settled (architecture 7.1).
    expect(after.time).toBe(before.time)
    expect(cashOf(after) - cashOf(before)).toBeCloseTo(
      incomeOf(before) * OFFLINE_RATE * (BACKGROUND_MAX_GAP_SECONDS + 1),
      4,
    )
    expect(after.arrivedAt).toBeLessThan(before.arrivedAt)
  })

  it('settles on a hidden wake-up too (a sleeping laptop wakes a hidden tab)', () => {
    const { runtime, wake, platform } = setup()
    platform.lifecycle.hide()
    const before = runtime.getSnapshot().state
    wake(600)
    expect(cashOf(runtime.getSnapshot().state) - cashOf(before)).toBeCloseTo(incomeOf(before) * OFFLINE_RATE * 600, 4)
  })

  it('offers a summary when at least WELCOME_BACK_MIN_SECONDS were credited', () => {
    const { wake, offered } = setup()
    wake(BACKGROUND_MAX_GAP_SECONDS + 1)
    expect(offered).toHaveLength(1)
    expect(offered[0]!.creditedSeconds).toBe(BACKGROUND_MAX_GAP_SECONDS + 1)
    expect(offered[0]!.awaySeconds).toBe(BACKGROUND_MAX_GAP_SECONDS + 1)
  })

  it('offers nothing when less than WELCOME_BACK_MIN_SECONDS were credited, but still settles', () => {
    const strict = createCore({ ...config, balance: { ...config.balance, WELCOME_BACK_MIN_SECONDS: 600 } })
    const { runtime, wake, offered } = setup({ core: strict })
    const before = cashOf(runtime.getSnapshot().state)
    wake(300)
    expect(offered).toEqual([])
    expect(cashOf(runtime.getSnapshot().state)).toBeGreaterThan(before)
  })

  it('offers a capped absence, and the schema refuses a minimum at or above the cap', () => {
    const capped = (min: number) =>
      createCore({ ...config, balance: { ...config.balance, OFFLINE_CAP_HOURS: 0.1, WELCOME_BACK_MIN_SECONDS: min } })
    // A capped absence credits exactly the cap (360 s), so the minimum must sit strictly below it: 359 s offers, 360 s is refused.
    const below = setup({ core: capped(359) })
    below.wake(7200)
    expect(below.offered.map((o) => [o.creditedSeconds, o.capped])).toEqual([[360, true]])
    for (const min of [360, 361]) {
      expect(() => capped(min)).toThrow(expect.objectContaining({ path: 'balance.WELCOME_BACK_MIN_SECONDS' }))
    }
  })

  it('pins the trade-off: winding the clock on by more than the limit earns offline credit, by less earns nothing', () => {
    const under = setup()
    under.platform.clock.setWall(T0 + (BACKGROUND_MAX_GAP_SECONDS - 1) * SECOND)
    under.wake(1)
    expect(under.offered).toEqual([])
    expect(under.runtime.getSnapshot().state.time).toBeCloseTo(1, 6)
    const over = setup()
    over.platform.clock.setWall(T0 + BACKGROUND_MAX_GAP_SECONDS * SECOND)
    over.wake(1)
    expect(over.offered).toHaveLength(1)
    expect(over.runtime.getSnapshot().state.time).toBe(0)
  })

  it('reports a throwing welcome-back listener and still runs the others, with the settle applied', () => {
    const { runtime, wake, reportError, offered } = setup()
    runtime.onWelcomeBack(() => {
      throw new Error('listener failed')
    })
    const before = cashOf(runtime.getSnapshot().state)
    expect(() => wake(600)).not.toThrow()
    expect(reportError).toHaveBeenCalledTimes(1)
    expect(offered).toHaveLength(1)
    expect(cashOf(runtime.getSnapshot().state)).toBeGreaterThan(before)
  })

  it('settles once per absence: a second wake with no time, and an action, credit nothing more', () => {
    const { runtime, wake, platform, offered } = setup()
    wake(1000)
    const once = cashOf(runtime.getSnapshot().state)
    platform.frames.tick(0)
    runtime.dispatch({ type: 'setAttention', on: true })
    expect(cashOf(runtime.getSnapshot().state)).toBeCloseTo(once, 6)
    expect(offered).toHaveLength(1)
  })

  it('drops a running rival event from the state and raises no event for it: the UI reads state.activeEvent', () => {
    const running = deepFreeze({
      ...earning(),
      activeEvent: {
        id: 'rain-shower',
        target: 'yours' as const,
        multiplier: 0.5,
        counterFactor: 58,
        counter: ZERO,
        startedAt: 0,
        endsAt: 20,
      },
    })
    const { runtime, wake, events } = setup({ state: schedule(running, { at: 20, kind: 'eventEnd' }) })
    expect(runtime.getSnapshot().state.activeEvent).not.toBeNull()
    events.length = 0
    wake(600)
    expect(runtime.getSnapshot().state.activeEvent).toBeNull()
    expect(events).toEqual([])
  })

  it('finishes carried pending time before it settles', () => {
    const { runtime, wake } = setup({ state: { ...earning(), pending: 0.5 } })
    wake(600)
    expect(runtime.getSnapshot().state.pending).toBe(0)
  })

  it('halts, rebuilds the rng and rethrows when the settle fails', () => {
    const failing = {
      ...core,
      settleOffline: () => {
        throw new Error('settle failed')
      },
    }
    const { runtime, wake, platform, reportError } = setup({ core: failing as unknown as RuntimeDeps['core'] })
    const rngBefore = runtime.getSnapshot().state.rng
    expect(() => wake(600)).toThrow('settle failed')
    expect(platform.frames.pending()).toBe(0)
    expect(platform.timers.pending()).toBe(0)
    expect(reportError).not.toHaveBeenCalled()
    // The settle takes no rng, so a failed one must leave the saved streams exactly as they were.
    expect(runtime.getSnapshot().state.rng).toEqual(rngBefore)
    // A failed settle must not swallow the absence it failed on.
    expect(runtime.getHighWater()).toBe(T0)
  })
})

describe('load of a saved game settles the gap since highWater (AC 3)', () => {
  it('settles an hour away on start, at the offline rate (P0-24)', () => {
    const { runtime, offered } = setup({ highWater: T0 - HOUR_S * SECOND })
    const fresh = earning()
    expect(cashOf(runtime.getSnapshot().state) - cashOf(fresh)).toBeCloseTo(incomeOf(fresh) * OFFLINE_RATE * HOUR_S, 3)
    expect(offered).toHaveLength(1)
    expect(runtime.getHighWater()).toBe(T0)
  })

  it('settles a gap shorter than BACKGROUND_MAX_GAP_SECONDS too, whatever its length', () => {
    const { runtime } = setup({ highWater: T0 - 30 * SECOND })
    const fresh = earning()
    expect(cashOf(runtime.getSnapshot().state) - cashOf(fresh)).toBeCloseTo(incomeOf(fresh) * OFFLINE_RATE * 30, 6)
  })

  it('settles nothing for a save written in the future: away is 0 and highWater is not lowered', () => {
    const { runtime } = setup({ highWater: T0 + HOUR_S * SECOND })
    expect(cashOf(runtime.getSnapshot().state)).toBe(cashOf(earning()))
    expect(runtime.getHighWater()).toBe(T0 + HOUR_S * SECOND)
  })

  it('settles only at the first start: a restart does not credit the stopped time again', () => {
    const { runtime, platform } = setup({ highWater: T0 - HOUR_S * SECOND })
    const once = cashOf(runtime.getSnapshot().state)
    runtime.stop()
    platform.clock.advance(5 * SECOND)
    runtime.start()
    expect(cashOf(runtime.getSnapshot().state)).toBe(once)
  })

  it('re-anchors a save older than CLOCK_JUMP_MAX_DAYS to now, with nothing credited (ADR-9)', () => {
    const old = T0 - (CLOCK_JUMP_MAX_DAYS + 1) * 86_400_000
    const settleOffline = vi.fn(core.settleOffline)
    const spied = { ...core, settleOffline } as unknown as RuntimeDeps['core']
    const { runtime, offered, wake } = setup({ highWater: old, core: spied })
    expect(settleOffline).not.toHaveBeenCalled()
    expect(runtime.getSnapshot().state.arrivedAt).toBe(earning().arrivedAt)
    expect(cashOf(runtime.getSnapshot().state)).toBe(cashOf(earning()))
    expect(runtime.getHighWater()).toBe(T0)
    expect(offered).toEqual([])
    // Later absences count from the new anchor.
    wake(HOUR_S)
    expect(offered).toHaveLength(1)
    expect(offered[0]!.awaySeconds).toBe(HOUR_S)
  })

  it('re-anchors a save written more than CLOCK_JUMP_MAX_DAYS in the future to now (ADR-9)', () => {
    const { runtime, offered } = setup({ highWater: T0 + (CLOCK_JUMP_MAX_DAYS + 1) * 86_400_000 })
    expect(cashOf(runtime.getSnapshot().state)).toBe(cashOf(earning()))
    expect(runtime.getHighWater()).toBe(T0)
    expect(offered).toEqual([])
  })

  it('leaves the loaded gap for start() when an action arrives before it', () => {
    const { runtime, platform, offered } = setup({ highWater: T0 - 300 * SECOND, start: false })
    platform.clock.advance(1 * SECOND)
    runtime.dispatch({ type: 'setAttention', on: true })
    expect(runtime.getHighWater()).toBe(T0 - 300 * SECOND)
    runtime.start()
    expect(offered).toHaveLength(1)
    // The second stepped live before start() is not credited again (ADR-9).
    expect(offered[0]!.awaySeconds).toBe(300)
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'refuses a highWater of %s when the runtime is created, before any start',
    (bad) => {
      const platform = createMemoryPlatform()
      expect(() =>
        createRuntime({ core, platform, seed: 1, state: earning(), highWater: bad, reportError: vi.fn() }),
      ).toThrow(RangeError)
    },
  )

  it('settles a loaded game that starts in a hidden tab once, on the 1 s timer, with attention off (AC 3)', () => {
    const { runtime, platform, offered } = setup({ highWater: T0 - HOUR_S * SECOND, hidden: true })
    const fresh = earning()
    expect(cashOf(runtime.getSnapshot().state) - cashOf(fresh)).toBeCloseTo(incomeOf(fresh) * OFFLINE_RATE * HOUR_S, 3)
    expect(offered).toHaveLength(1)
    expect(platform.timers.delays()).toEqual([1000])
    expect(platform.frames.pending()).toBe(0)
    expect(runtime.getSnapshot().state.attention).toBe(false)
  })
})

describe('the clock guard in the runtime (AC 4, 5, 6)', () => {
  it('credits nothing for a wall clock that reads earlier than highWater, and does not lower it (P0-22)', () => {
    const { runtime, wake, platform, offered } = setup()
    platform.clock.setWall(T0 - 3 * HOUR_S * SECOND)
    const before = runtime.getSnapshot().state
    wake(1)
    expect(runtime.getSnapshot().state.time).toBeCloseTo(1, 6)
    expect(cashOf(runtime.getSnapshot().state) - cashOf(before)).toBeCloseTo(incomeOf(before), 6)
    expect(offered).toEqual([])
    expect(runtime.getHighWater()).toBe(T0)
  })

  it('resumes offline credit once the wall clock passes highWater again, less the seconds stepped live', () => {
    const { runtime, wake, platform, offered } = setup()
    platform.clock.setWall(T0 - HOUR_S * SECOND)
    wake(1)
    platform.clock.setWall(T0 + HOUR_S * SECOND)
    wake(1)
    expect(offered).toHaveLength(1)
    // The wall gap is HOUR_S + 1 (the wake's own second moves the wall clock too); the second stepped live while
    // the clock read behind is not credited again (ADR-9).
    expect(offered[0]!.awaySeconds).toBe(HOUR_S)
    expect(runtime.getHighWater()).toBe(T0 + (HOUR_S + 1) * SECOND)
  })

  it('does not credit twice an interval played live while the clock read behind (ADR-9)', () => {
    const { runtime, wake, platform, offered } = setup()
    // Set back three hours, so two hours of live play never bring the wall clock up to highWater.
    platform.clock.setWall(T0 - 3 * HOUR_S * SECOND)
    for (let i = 0; i < 72; i++) wake(100)
    // The clock is corrected: real time is two hours and a second on from T0.
    platform.clock.setWall(T0 + 2 * HOUR_S * SECOND)
    wake(1)
    expect(offered).toEqual([])
    expect(runtime.getSnapshot().state.time).toBeCloseTo(2 * HOUR_S + 1, 6)
    expect(runtime.getHighWater()).toBe(T0 + (2 * HOUR_S + 1) * SECOND)
  })

  it('starts the live count again once highWater moves', () => {
    const { wake, platform, offered } = setup()
    platform.clock.setWall(T0 - HOUR_S * SECOND)
    wake(100)
    platform.clock.setWall(T0 + 101 * SECOND)
    wake(1)
    // highWater moved to T0 + 102 s; the 100 s stepped before it no longer comes off a later absence.
    wake(HOUR_S)
    expect(offered).toHaveLength(1)
    expect(offered[0]!.awaySeconds).toBe(HOUR_S)
  })

  it('re-anchors on a reading more than CLOCK_JUMP_MAX_DAYS past highWater, stepping live, crediting nothing (ADR-9)', () => {
    const settleOffline = vi.fn(core.settleOffline)
    const spied = { ...core, settleOffline } as unknown as RuntimeDeps['core']
    const { runtime, wake, platform, offered } = setup({ core: spied })
    const far = T0 + (CLOCK_JUMP_MAX_DAYS + 1) * 86_400_000
    platform.clock.setWall(far)
    wake(1)
    expect(settleOffline).not.toHaveBeenCalled()
    expect(offered).toEqual([])
    expect(runtime.getSnapshot().state.time).toBeCloseTo(1, 6)
    expect(runtime.getHighWater()).toBe(far + SECOND)
  })

  it('recovers from a clock briefly far in the future: the correction re-anchors and credit resumes (ADR-9)', () => {
    const { runtime, wake, platform, offered } = setup()
    platform.clock.setWall(T0 + (CLOCK_JUMP_MAX_DAYS + 30) * 86_400_000)
    wake(1)
    platform.clock.setWall(T0 + 2 * SECOND)
    wake(1)
    expect(runtime.getHighWater()).toBe(T0 + 3 * SECOND)
    expect(offered).toEqual([])
    wake(HOUR_S)
    expect(offered).toHaveLength(1)
    expect(offered[0]!.awaySeconds).toBe(HOUR_S)
  })

  it('carries on at full rate when the wall clock reads NaN or infinity, and keeps highWater', () => {
    const { runtime, wake, platform, reportError } = setup()
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      vi.spyOn(platform.clock, 'wallNow').mockReturnValue(bad)
      wake(1)
      vi.restoreAllMocks()
    }
    expect(runtime.getSnapshot().state.time).toBeCloseTo(3, 6)
    expect(runtime.getHighWater()).toBe(T0)
    expect(reportError).not.toHaveBeenCalled()
  })

  it('takes time run live while the wall clock read NaN off the next gap', () => {
    const { wake, platform, offered } = setup()
    const spy = vi.spyOn(platform.clock, 'wallNow').mockReturnValue(Number.NaN)
    wake(100)
    spy.mockRestore()
    wake(HOUR_S)
    expect(offered).toHaveLength(1)
    // The wall gap since T0 is HOUR_S + 100; the 100 s played live at full rate are not credited again.
    expect(offered[0]!.awaySeconds).toBe(HOUR_S)
  })

  // Narrowed by ADR-9 (owner, 2026-12-22): the one way down is a re-anchor more than CLOCK_JUMP_MAX_DAYS back.
  it('keeps highWater monotone under any sequence of wall readings and wakes, but for far re-anchors (P0-23)', async () => {
    const reading = fc.oneof(
      fc.integer({ min: T0 - 1e10, max: T0 + 1e11 }),
      fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -1),
    )
    await fc.assert(
      fc.property(fc.array(fc.tuple(reading, fc.integer({ min: 0, max: 500 })), { maxLength: 20 }), (steps) => {
        const { runtime, wake, platform } = setup()
        let last = runtime.getHighWater()!
        for (const [wall, seconds] of steps) {
          const spy = Number.isFinite(wall) ? undefined : vi.spyOn(platform.clock, 'wallNow').mockReturnValue(wall)
          if (spy === undefined) platform.clock.setWall(wall)
          wake(seconds)
          spy?.mockRestore()
          const now = runtime.getHighWater()!
          if (now < last) expect(last - now).toBeGreaterThan(CLOCK_JUMP_MAX_DAYS * 86_400_000)
          expect(Number.isFinite(cashOf(runtime.getSnapshot().state))).toBe(true)
          last = now
        }
      }),
      { numRuns: 60 },
    )
  })

  it('moves highWater with every wake, so a long-running tab never looks away', () => {
    const { runtime, wake } = setup()
    for (let i = 0; i < 10; i++) wake(100)
    expect(runtime.getHighWater()).toBe(T0 + 1000 * SECOND)
  })

  it('stamps highWater on hidden, without waiting for a wake-up', () => {
    const { runtime, platform } = setup()
    platform.clock.setWall(T0 + 5 * SECOND)
    expect(runtime.getHighWater()).toBe(T0)
    platform.lifecycle.hide()
    expect(runtime.getHighWater()).toBe(T0 + 5 * SECOND)
  })

  it('stamps highWater on pagehide, without waiting for a wake-up', () => {
    const { runtime, platform } = setup()
    platform.clock.setWall(T0 + 7 * SECOND)
    expect(runtime.getHighWater()).toBe(T0)
    platform.lifecycle.pageHide()
    expect(runtime.getHighWater()).toBe(T0 + 7 * SECOND)
  })

  it('a stamp that finds a long gap settles it first, so the absence is not lost', () => {
    const { runtime, platform, offered } = setup()
    platform.clock.advance(600 * SECOND)
    platform.lifecycle.pageHide()
    expect(offered).toHaveLength(1)
    expect(runtime.getHighWater()).toBe(T0 + 600 * SECOND)
  })

  it('does not stamp after stop', () => {
    const { runtime, platform } = setup()
    runtime.stop()
    platform.clock.setWall(T0 + 9 * SECOND)
    platform.lifecycle.pageHide()
    platform.lifecycle.hide()
    expect(runtime.getHighWater()).toBe(T0)
  })
})

describe('start and welcome-back ordering', () => {
  it('a wall clock that throws in start() leaves nothing running, subscribed or scheduled', () => {
    const platform = createMemoryPlatform()
    platform.clock.setWall(T0)
    const broken = {
      ...platform,
      clock: {
        ...platform.clock,
        wallNow: () => {
          throw new Error('no wall clock')
        },
      },
    }
    const runtime = createRuntime({ core, platform: broken, seed: 1, state: earning(), reportError: vi.fn() })
    expect(() => runtime.start()).toThrow('no wall clock')
    expect(platform.frames.pending()).toBe(0)
    expect(platform.timers.pending()).toBe(0)
    platform.lifecycle.hide()
    expect(platform.timers.pending()).toBe(0)
  })

  it('a welcome-back listener reads the credited Cash even when the wake is inside PUBLISH_MS', () => {
    const { runtime, platform } = setup()
    const before = cashOf(runtime.getSnapshot().state)
    let seen = before
    runtime.onWelcomeBack(() => (seen = cashOf(runtime.getSnapshot().state)))
    platform.clock.setWall(T0 + HOUR_S * SECOND)
    // A monotonic gap of 50 ms is inside the 100 ms publish throttle.
    platform.clock.advance(50)
    platform.frames.tick(platform.clock.monotonicNow())
    expect(seen).toBeGreaterThan(before + incomeOf(earning()) * OFFLINE_RATE * HOUR_S * 0.99)
  })
})

describe('a throttled hidden tab (AC 7)', () => {
  it('waking once a minute for an hour earns what an hour at full rate earns (P0-25)', () => {
    const { runtime, wake, platform, offered } = setup({ state: { ...earning(), attention: false } })
    platform.lifecycle.hide()
    for (let i = 0; i < 60; i++) wake(60)
    const reference = core.step({ ...earning(), attention: false }, HOUR_S, platform.rng.fromSeed(1))
    expect(runtime.getSnapshot().state.time).toBeCloseTo(HOUR_S, 6)
    const got = cashOf(runtime.getSnapshot().state)
    expect(Math.abs(got - cashOf(reference)) / cashOf(reference)).toBeLessThan(1e-9)
    expect(offered).toEqual([])
  })

  it('a single wake after the same hour is away, and earns the offline rate instead (P0-24)', () => {
    const { runtime, wake, platform } = setup({ state: { ...earning(), attention: false } })
    platform.lifecycle.hide()
    const before = cashOf(runtime.getSnapshot().state)
    wake(HOUR_S)
    expect((cashOf(runtime.getSnapshot().state) - before) / (incomeOf(earning()) * HOUR_S)).toBeCloseTo(OFFLINE_RATE, 6)
  })
})

describe('starting in a background tab (deferred from Story 1.7)', () => {
  it('starts on the 1 s timer with attention off when the page is already hidden', () => {
    const { runtime, platform } = setup({ hidden: true })
    expect(platform.frames.pending()).toBe(0)
    expect(platform.timers.delays()).toEqual([1000])
    expect(runtime.getSnapshot().state.attention).toBe(false)
  })

  it('switches to frames and attention when a hidden-start tab becomes visible', () => {
    const { runtime, platform } = setup({ hidden: true })
    platform.lifecycle.show()
    expect(platform.timers.pending()).toBe(0)
    expect(platform.frames.pending()).toBe(1)
    expect(runtime.getSnapshot().state.attention).toBe(true)
  })

  it('a restart follows the page: hidden stays hidden, visible stays visible', () => {
    const { runtime, platform } = setup()
    runtime.stop()
    platform.lifecycle.hide()
    runtime.start()
    expect(platform.timers.pending()).toBe(1)
    expect(platform.frames.pending()).toBe(0)
  })
})
