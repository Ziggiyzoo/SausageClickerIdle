// Lives in app/ because runtime may not import platform, and these tests need platform/memory.
import { describe, expect, it, vi } from 'vitest'
import { fromNumber, toNumber } from '../core/big/index.ts'
import { createCore, emit, restoreRng } from '../core/index.ts'
import type { Core, GameState } from '../core/index.ts'
import { tinyConfig } from '../core/config/fixture.ts'
import { createMemoryPlatform } from '../platform/index.ts'
import { createRuntime } from '../runtime/index.ts'

const core = createCore(tinyConfig())
const { TICK_MS, MAX_STEPS_PER_FRAME, PUBLISH_MS } = core.config.balance
const TICK = TICK_MS / 1000

// Five bun trays earn a steady income, so cash tells how much simulated time was stepped.
const earning = (): GameState => {
  const s = core.initialState(1)
  return { ...s, owned: { 'bun-tray': 5 }, revision: s.revision + 1 }
}
const cashOf = (s: GameState) => toNumber(s.cash)

const setup = (overrides: Partial<Core> = {}, state: GameState = earning()) => {
  const platform = createMemoryPlatform()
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
  // One frame per wake, as a browser delivers them.
  const frame = (ms: number) => {
    platform.clock.advance(ms)
    platform.frames.tick(platform.clock.monotonicNow())
  }
  const dts = () => stepSpy.mock.calls.map((c) => c[1])
  return { platform, runtime, stepSpy, frame, dts, reportError }
}

describe('runtime frame loop', () => {
  it('steps once per tick when time advances by whole ticks', () => {
    const { frame, dts } = setup()
    frame(TICK_MS * 3)
    expect(dts()).toHaveLength(3)
    for (const dt of dts()) expect(dt).toBeCloseTo(TICK, 12)
  })

  it('carries a sub-tick remainder to the next frame', () => {
    const { frame, dts } = setup()
    frame(TICK_MS / 2)
    expect(dts()).toHaveLength(0)
    frame(TICK_MS / 2)
    expect(dts()).toHaveLength(1)
  })

  it('absorbs a stall past MAX_STEPS_PER_FRAME in one larger exact step with no state lost', () => {
    const { runtime, frame, dts } = setup()
    const start = cashOf(runtime.getSnapshot().state)
    const stallMs = (MAX_STEPS_PER_FRAME + 40) * TICK_MS
    frame(stallMs)
    const calls = dts()
    expect(calls).toHaveLength(MAX_STEPS_PER_FRAME + 1)
    expect(calls.at(-1)).toBeCloseTo(40 * TICK, 9)
    const income = toNumber(core.derive(earning(), { entitlements: new Set() }).incomePerSecond)
    expect(cashOf(runtime.getSnapshot().state) - start).toBeCloseTo(income * (stallMs / 1000), 6)
  })

  it('keeps requesting frames while running and stops on stop()', () => {
    const { platform, runtime, frame } = setup()
    frame(TICK_MS)
    expect(platform.frames.pending()).toBe(1)
    runtime.stop()
    expect(platform.frames.pending()).toBe(0)
  })

  it('ignores the frame timestamp and reads only the monotonic clock', () => {
    const { platform, dts } = setup()
    platform.clock.advance(TICK_MS)
    platform.frames.tick(987654321)
    expect(dts()).toHaveLength(1)
  })

  // The guard refuses these edits (backwards, or past CLOCK_JUMP_MAX_DAYS), and live stepping never uses the wall clock.
  it('does not move when the wall clock is edited', () => {
    const { platform, runtime, frame, dts } = setup()
    const before = runtime.getSnapshot()
    platform.clock.setWall(-1e12)
    platform.frames.tick(0)
    platform.clock.setWall(1e15)
    platform.frames.tick(0)
    expect(dts()).toHaveLength(0)
    expect(runtime.getSnapshot()).toBe(before)
    frame(TICK_MS)
    expect(dts()).toHaveLength(1)
  })
})

describe('runtime store', () => {
  it('publishes at most once per PUBLISH_MS', () => {
    const { runtime, frame } = setup()
    const seen: GameState[] = []
    runtime.subscribe(() => seen.push(runtime.getSnapshot().state))
    for (let i = 0; i < 10; i++) frame(PUBLISH_MS / 4)
    // 10 frames of a quarter interval cover 2.5 intervals.
    expect(seen).toHaveLength(2)
  })

  it('publishes nothing when no time passed and nothing was dispatched', () => {
    const { runtime, platform } = setup()
    const listener = vi.fn()
    runtime.subscribe(listener)
    platform.clock.advance(1)
    platform.frames.tick(0)
    platform.frames.tick(0)
    expect(listener).not.toHaveBeenCalled()
  })

  it('stops notifying after unsubscribe and reports a throwing subscriber without starving the others', () => {
    const { runtime, frame, reportError } = setup()
    const good = vi.fn()
    const off = runtime.subscribe(good)
    runtime.subscribe(() => {
      throw new Error('boom')
    })
    frame(PUBLISH_MS)
    expect(good).toHaveBeenCalledTimes(1)
    expect(reportError).toHaveBeenCalledTimes(1)
    expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ message: 'boom' }))
    off()
    frame(PUBLISH_MS)
    expect(good).toHaveBeenCalledTimes(1)
  })

  it('keeps the loop running and delivers events after a subscriber throws', () => {
    const { runtime, platform, frame, reportError } = setup({
      step: (s, dt, rng) => emit(core.step(s, dt, rng), { type: 'toast', at: s.time, message: 'hi' }),
    })
    runtime.subscribe(() => {
      throw new Error('boom')
    })
    const events = vi.fn()
    runtime.onEvents(events)
    const before = cashOf(runtime.getSnapshot().state)
    frame(PUBLISH_MS)
    expect(events).toHaveBeenCalledTimes(1)
    expect(platform.frames.pending()).toBe(1)
    frame(PUBLISH_MS)
    expect(events).toHaveBeenCalledTimes(2)
    expect(reportError).toHaveBeenCalledTimes(2)
    expect(cashOf(runtime.getSnapshot().state)).toBeGreaterThan(before)
  })

  it('a throwing onEvents listener is reported and does not starve the others', () => {
    const { runtime, platform, frame, reportError } = setup({
      step: (s, dt, rng) => emit(core.step(s, dt, rng), { type: 'toast', at: s.time, message: 'hi' }),
    })
    const second = vi.fn()
    runtime.onEvents(() => {
      throw new Error('listener')
    })
    runtime.onEvents(second)
    frame(TICK_MS)
    expect(second).toHaveBeenCalledTimes(1)
    expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ message: 'listener' }))
    expect(platform.frames.pending()).toBe(1)
  })

  it('dispatch does not throw when a subscriber throws, because the action was applied', () => {
    const { runtime, reportError } = setup(undefined, core.initialState(1))
    runtime.subscribe(() => {
      throw new Error('render bug')
    })
    expect(() => runtime.dispatch({ type: 'setAttention', on: false })).not.toThrow()
    expect(runtime.getSnapshot().state.attention).toBe(false)
    expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ message: 'render bug' }))
  })

  it('stop() publishes state that the throttle had not yet published', () => {
    // A tick shorter than the publish interval, so a step can land inside the throttle window.
    const config = { ...core.config, balance: { ...core.config.balance, TICK_MS: PUBLISH_MS / 5 } }
    const { runtime, frame } = setup({ config })
    const listener = vi.fn()
    runtime.subscribe(listener)
    frame(PUBLISH_MS / 5)
    expect(listener).not.toHaveBeenCalled()
    const pending = cashOf(runtime.getSnapshot().state)
    runtime.stop()
    expect(listener).toHaveBeenCalledTimes(1)
    expect(cashOf(runtime.getSnapshot().state)).toBeGreaterThan(pending)
  })

  it('stop() on a runtime that already failed publishes nothing', () => {
    // The first ticks succeed and advance state, then one throws: state is ahead of the snapshot.
    const config = { ...core.config, balance: { ...core.config.balance, TICK_MS: PUBLISH_MS / 5 } }
    let calls = 0
    const { runtime, frame } = setup({
      config,
      step: (s, dt, rng) => {
        if (++calls === 3) throw new Error('step failed')
        return core.step(s, dt, rng)
      },
    })
    const listener = vi.fn()
    runtime.subscribe(listener)
    expect(() => frame(PUBLISH_MS)).toThrow('step failed')
    listener.mockClear()
    runtime.stop()
    expect(listener).not.toHaveBeenCalled()
  })

  it('start publishes nothing when the state is unchanged', () => {
    const platform = createMemoryPlatform()
    const attentive = { ...earning(), attention: true }
    const runtime = createRuntime({ core, platform, seed: 1, state: attentive, reportError: vi.fn() })
    const listener = vi.fn()
    runtime.subscribe(listener)
    runtime.start()
    expect(listener).not.toHaveBeenCalled()
  })

  it('snapshot carries derived values computed once per publish', () => {
    const { runtime, frame } = setup()
    frame(PUBLISH_MS)
    const { state, derived } = runtime.getSnapshot()
    expect(derived).toEqual(core.derive(state, { entitlements: new Set() }))
    expect(toNumber(derived.incomePerSecond)).toBeGreaterThan(0)
  })

  it('steps to the current time first, then applies, then publishes at once', () => {
    const order: string[] = []
    const applySpy = vi.fn((...args: Parameters<Core['applyResult']>) => {
      order.push('apply')
      return core.applyResult(...args)
    })
    const { runtime, platform, stepSpy } = setup({ applyResult: applySpy })
    stepSpy.mockImplementation((...args) => {
      order.push('step')
      return core.step(...args)
    })
    const listener = vi.fn(() => order.push('publish'))
    runtime.subscribe(listener)
    order.length = 0 // start() applied setAttention already
    // 150 ms is under PUBLISH_MS * 2 but the frame has not run: only dispatch sees the gap.
    platform.clock.advance(150)
    runtime.dispatch({ type: 'setAttention', on: false })
    expect(order).toEqual(['step', 'apply', 'publish'])
    expect(stepSpy.mock.calls[0]![1]).toBeCloseTo(0.15, 12)
    expect(runtime.getSnapshot().state.time).toBeCloseTo(0.15, 12)
    expect(runtime.getSnapshot().state.attention).toBe(false)
  })

  it('publishes a dispatch inside the throttle window', () => {
    const { runtime, frame } = setup()
    frame(PUBLISH_MS)
    const listener = vi.fn()
    runtime.subscribe(listener)
    runtime.dispatch({ type: 'setAttention', on: false })
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('does not publish a dispatch that changed nothing', () => {
    const { runtime } = setup()
    const listener = vi.fn()
    runtime.subscribe(listener)
    runtime.dispatch({ type: 'setAttention', on: true })
    expect(listener).not.toHaveBeenCalled()
  })

  it('rejects an unknown action without changing state', () => {
    const { runtime } = setup()
    const before = runtime.getSnapshot()
    // @ts-expect-error not an action
    expect(() => runtime.dispatch({ type: 'nope' })).toThrow()
    expect(runtime.getSnapshot()).toBe(before)
  })

  it('drains the outbox into onEvents subscribers', () => {
    const toast = (s: GameState) => emit(s, { type: 'toast', at: s.time, message: 'hi' })
    const { runtime, frame } = setup({
      step: (s, dt, rng) => toast(core.step(s, dt, rng)),
    })
    const events = vi.fn()
    runtime.onEvents(events)
    frame(TICK_MS)
    expect(events).toHaveBeenCalledTimes(1)
    expect(events.mock.calls[0]![0]).toEqual([{ type: 'toast', at: expect.any(Number), message: 'hi' }])
    expect(runtime.getSnapshot().state.outbox).toEqual([])
  })

  it('stops the loop, restores the rng and rethrows when a step fails', () => {
    let fail = true
    const seen: unknown[] = []
    const { runtime, platform, frame } = setup({
      step: (s, dt, rng) => {
        // Draw before throwing, so the generator is ahead of state.rng when the failure lands.
        if (fail) {
          rng.stream('events').next()
          throw new Error('step failed')
        }
        seen.push([rng.snapshot(), s.rng])
        return core.step(s, dt, rng)
      },
    })
    const before = runtime.getSnapshot().state.rng
    expect(() => frame(TICK_MS)).toThrow('step failed')
    expect(platform.frames.pending()).toBe(0)
    fail = false
    platform.clock.advance(TICK_MS)
    runtime.dispatch({ type: 'setAttention', on: false })
    // The failed step advanced the live generator; the next step must see it rewound to state.rng.
    expect(seen).toHaveLength(1)
    // Rival events draw in step, so the state's words move on after a good step; compare with the words before the failure.
    const [live, saved] = seen[0] as [unknown, unknown]
    expect(saved).toEqual(before)
    expect(live).toEqual(saved)
  })

  it('keeps the gap when an exact step fails, so the next step covers it', () => {
    let fail = true
    const { runtime, platform, frame } = setup({
      step: (s, dt, rng) => {
        if (fail) throw new Error('step failed')
        return core.step(s, dt, rng)
      },
    })
    platform.clock.advance(150)
    expect(() => runtime.dispatch({ type: 'setAttention', on: false })).toThrow('step failed')
    fail = false
    frame(0)
    runtime.dispatch({ type: 'setAttention', on: false })
    expect(runtime.getSnapshot().state.time).toBeCloseTo(0.15, 9)
  })

  it('resumes a loaded state with the rng saved in it, not a fresh seed', () => {
    const loaded = core.initialState(7)
    const { runtime, stepSpy, frame } = setup(undefined, loaded)
    frame(TICK_MS)
    const used = stepSpy.mock.calls[0]![2]
    expect(used.snapshot()).toEqual(restoreRng(runtime.getSnapshot().state.rng).snapshot())
  })

  it('publishes when income changed the state although the revision did not', () => {
    const { runtime, frame } = setup()
    const revision = runtime.getSnapshot().state.revision
    const cash = cashOf(runtime.getSnapshot().state)
    frame(PUBLISH_MS)
    expect(runtime.getSnapshot().state.revision).toBe(revision)
    expect(cashOf(runtime.getSnapshot().state)).toBeGreaterThan(cash)
  })
})

describe('runtime lifecycle', () => {
  it('starts with attention true', () => {
    const { runtime } = setup(undefined, core.initialState(1))
    expect(runtime.getSnapshot().state.attention).toBe(true)
  })

  it('switches to a 1 s timer when hidden, with attention false', () => {
    const { platform, runtime } = setup()
    platform.lifecycle.hide()
    expect(platform.frames.pending()).toBe(0)
    expect(platform.timers.delays()).toEqual([1000])
    expect(runtime.getSnapshot().state.attention).toBe(false)
  })

  it('resumes frames with attention true when visible again', () => {
    const { platform, runtime } = setup()
    platform.lifecycle.hide()
    platform.lifecycle.show()
    expect(platform.timers.pending()).toBe(0)
    expect(platform.frames.pending()).toBe(1)
    expect(runtime.getSnapshot().state.attention).toBe(true)
  })

  it('ignores hide while already hidden and show while visible', () => {
    const { platform } = setup()
    platform.lifecycle.show()
    expect(platform.frames.pending()).toBe(1)
    platform.lifecycle.hide()
    platform.lifecycle.hide()
    expect(platform.timers.pending()).toBe(1)
  })

  it('earns the same hidden as visible over the same monotonic time', () => {
    const visible = setup()
    const hidden = setup()
    hidden.platform.lifecycle.hide()
    for (let i = 0; i < 100; i++) visible.frame(TICK_MS)
    for (let i = 0; i < 10; i++) {
      hidden.platform.clock.advance(1000)
      hidden.platform.timers.fire()
    }
    expect(cashOf(hidden.runtime.getSnapshot().state)).toBeCloseTo(cashOf(visible.runtime.getSnapshot().state), 6)
    expect(hidden.runtime.getSnapshot().state.time).toBeCloseTo(10, 6)
  })

  it('absorbs a throttled wake-up as one exact step', () => {
    const { platform, runtime } = setup()
    platform.lifecycle.hide()
    platform.clock.advance(60_000)
    platform.timers.fire()
    expect(runtime.getSnapshot().state.time).toBeCloseTo(60, 6)
  })

  it('steps the gap since the last wake on the first frame after becoming visible', () => {
    const { platform, runtime } = setup()
    platform.lifecycle.hide()
    platform.clock.advance(1000)
    platform.lifecycle.show()
    // Visible again: the gap since the last wake is stepped on the first frame, not lost.
    platform.frames.tick(0)
    expect(runtime.getSnapshot().state.time).toBeCloseTo(1, 6)
  })

  it('stop() unsubscribes from the lifecycle', () => {
    const { platform, runtime } = setup()
    runtime.stop()
    platform.lifecycle.hide()
    expect(platform.timers.pending()).toBe(0)
  })

  it('leaves exactly one wake-up scheduled when a subscriber hides and shows the page during a wake', () => {
    const { platform, runtime, frame } = setup()
    let reentered = false
    runtime.subscribe(() => {
      if (reentered) return
      reentered = true
      platform.lifecycle.hide()
      platform.lifecycle.show()
    })
    frame(PUBLISH_MS)
    expect(reentered).toBe(true)
    expect(platform.frames.pending()).toBe(1)
    expect(platform.timers.pending()).toBe(0)
    expect(runtime.getSnapshot().state.attention).toBe(true)
  })

  it('start() after stop() drops the stopped gap and follows the page, here visible again', () => {
    const { platform, runtime } = setup()
    platform.lifecycle.hide()
    runtime.stop()
    platform.lifecycle.show()
    platform.clock.advance(5000)
    runtime.start()
    expect(platform.timers.pending()).toBe(0)
    expect(platform.frames.pending()).toBe(1)
    expect(runtime.getSnapshot().state.attention).toBe(true)
    platform.frames.tick(0)
    expect(runtime.getSnapshot().state.time).toBeCloseTo(0, 6)
  })

  it('dispatch on a stopped runtime steps to now, applies, and schedules no wake-up', () => {
    const { platform, runtime } = setup()
    runtime.stop()
    platform.clock.advance(2000)
    runtime.dispatch({ type: 'setAttention', on: false })
    expect(runtime.getSnapshot().state.attention).toBe(false)
    expect(runtime.getSnapshot().state.time).toBeCloseTo(2, 6)
    expect(platform.frames.pending()).toBe(0)
    expect(platform.timers.pending()).toBe(0)
  })
})

describe('runtime buy', () => {
  it('publishes an affordable buy at once', () => {
    const { runtime } = setup({}, { ...core.initialState(1), cash: fromNumber(100) })
    const listener = vi.fn()
    runtime.subscribe(listener)
    runtime.dispatch({ type: 'buy', item: 'bun-tray' })
    expect(runtime.getSnapshot().state.owned).toEqual({ 'bun-tray': 1 })
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('publishes nothing for a buy that is refused', () => {
    const { runtime } = setup({}, { ...core.initialState(1), cash: fromNumber(1) })
    const listener = vi.fn()
    runtime.subscribe(listener)
    runtime.dispatch({ type: 'buy', item: 'bun-tray' })
    runtime.dispatch({ type: 'buy', item: 'nope' })
    expect(runtime.getSnapshot().state.owned).toEqual({})
    expect(listener).not.toHaveBeenCalled()
  })
})

describe('Story 2.3: click cap through runtime.dispatch', () => {
  const { CLICK_CAP, CLICK_BURST } = core.config.balance
  const clicksOf = (r: { getSnapshot(): { state: GameState } }) => r.getSnapshot().state.clicks

  it('counts at most CLICK_CAP per second for a script sending 1000 key events per second', () => {
    const { platform, runtime } = setup({}, core.initialState(1))
    const seconds = 10
    const marks: number[] = [clicksOf(runtime)]
    for (let ms = 1; ms <= seconds * 1000; ms++) {
      platform.clock.advance(1)
      runtime.dispatch({ type: 'click' })
      if (ms % 1000 === 0) marks.push(clicksOf(runtime))
    }
    expect(clicksOf(runtime)).toBeLessThanOrEqual(CLICK_CAP * seconds + CLICK_BURST)
    expect(clicksOf(runtime)).toBeGreaterThanOrEqual(CLICK_CAP * seconds - 1)
    for (let i = 1; i < marks.length; i++)
      expect(marks[i]! - marks[i - 1]!).toBeLessThanOrEqual(CLICK_CAP + CLICK_BURST)
  })

  it('counts at most CLICK_BURST clicks at one instant after idling', () => {
    const { platform, runtime } = setup({}, core.initialState(1))
    platform.clock.advance(60_000)
    for (let i = 0; i < 100; i++) runtime.dispatch({ type: 'click' })
    expect(clicksOf(runtime)).toBe(CLICK_BURST)
  })
})

// Epic 1 action item 8: latent hazards that matter before the first boundary kind lands.
describe('runtime with pending time and bad clocks', () => {
  const stuck = (s: GameState): GameState => ({ ...s, pending: 2 })

  it('dispatch steps until pending is 0 before it applies the action', () => {
    const seen: number[] = []
    const { runtime } = setup(
      {
        step: (s) => ({ ...s, pending: Math.max(0, s.pending - 1) }),
        applyResult: (s, a) => {
          if (a.type === 'click') seen.push(s.pending)
          return core.applyResult(s, a)
        },
      },
      stuck(earning()),
    )
    runtime.dispatch({ type: 'click' })
    expect(seen).toEqual([0])
    expect(runtime.getSnapshot().state.clicks).toBe(1)
  })

  it('fails clearly, applies nothing and halts when pending never clears', () => {
    const applied = vi.fn(core.applyResult)
    const { runtime, platform } = setup({ step: (s) => ({ ...s, pending: 1 }), applyResult: applied }, stuck(earning()))
    applied.mockClear()
    expect(() => runtime.dispatch({ type: 'click' })).toThrow(/pending/)
    expect(applied).not.toHaveBeenCalled()
    expect(platform.frames.pending()).toBe(0)
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'a monotonic clock reading of %s fails on dispatch, changes nothing and halts',
    (bad) => {
      const { runtime, platform } = setup()
      const before = runtime.getSnapshot()
      vi.spyOn(platform.clock, 'monotonicNow').mockReturnValue(bad)
      expect(() => runtime.dispatch({ type: 'click' })).toThrow(/clock/)
      expect(runtime.getSnapshot()).toBe(before)
      expect(platform.frames.pending()).toBe(0)
    },
  )

  it('a non-finite reading on a frame does not corrupt the carried gap', () => {
    const { runtime, platform } = setup()
    const clock = vi.spyOn(platform.clock, 'monotonicNow')
    clock.mockReturnValue(Number.NaN)
    expect(() => platform.frames.tick(0)).toThrow(/clock/)
    clock.mockRestore()
    platform.clock.advance(TICK_MS)
    runtime.dispatch({ type: 'setAttention', on: false })
    expect(Number.isFinite(cashOf(runtime.getSnapshot().state))).toBe(true)
    expect(runtime.getSnapshot().state.time).toBeCloseTo(TICK, 9)
  })
})

describe('runtime clock guard at start, stop and creation', () => {
  const bad = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]
  const unstarted = () => {
    const platform = createMemoryPlatform()
    const runtime = createRuntime({ core, platform, seed: 1, state: earning(), reportError: vi.fn() })
    return { platform, runtime }
  }

  it.each(bad)('start with a clock reading of %s throws and requests no frame', (value) => {
    const { runtime, platform } = unstarted()
    vi.spyOn(platform.clock, 'monotonicNow').mockReturnValue(value)
    expect(() => runtime.start()).toThrow(/clock/)
    expect(platform.frames.pending()).toBe(0)
  })

  it.each(bad)('stop with a clock reading of %s throws but still publishes the held-back state', (value) => {
    const platform = createMemoryPlatform()
    const slow = { ...core, config: { ...core.config, balance: { ...core.config.balance, PUBLISH_MS: 60_000 } } }
    const runtime = createRuntime({ core: slow, platform, seed: 1, state: earning(), reportError: vi.fn() })
    runtime.start()
    const before = runtime.getSnapshot()
    platform.clock.advance(TICK_MS)
    platform.frames.tick(platform.clock.monotonicNow())
    expect(runtime.getSnapshot()).toBe(before)
    vi.spyOn(platform.clock, 'monotonicNow').mockReturnValue(value)
    expect(() => runtime.stop()).toThrow(/clock/)
    expect(runtime.getSnapshot().state.time).toBeCloseTo(TICK, 9)
    expect(platform.frames.pending()).toBe(0)
  })

  it.each(bad)('createRuntime with a first clock reading of %s throws', (value) => {
    const platform = createMemoryPlatform()
    vi.spyOn(platform.clock, 'monotonicNow').mockReturnValue(value)
    expect(() => createRuntime({ core, platform, seed: 1, reportError: vi.fn() })).toThrow(/clock/)
  })

  it('dispatch runs at most 100 pending passes before it fails, and applies nothing', () => {
    const applied = vi.fn(core.applyResult)
    const stepper = vi.fn((s: GameState) => ({ ...s, pending: 1 }))
    const { runtime } = setup({ step: stepper, applyResult: applied }, { ...earning(), pending: 1 })
    stepper.mockClear()
    applied.mockClear()
    expect(() => runtime.dispatch({ type: 'click' })).toThrow(/pending/)
    // One exact step for the elapsed gap (none here, the clock has not moved) plus 100 passes.
    expect(stepper).toHaveBeenCalledTimes(100)
    expect(applied).not.toHaveBeenCalled()
  })
})

// Epic 2 retro F3 (Story 6.5): the snapshot's derived values use the core's own context, so the UI shows what apply charges.
describe('runtime entitlement context', () => {
  it('derives the published snapshot with the core context, not a context of its own', () => {
    const live = new Set(['sku-test'])
    const seen: ReadonlySet<string>[] = []
    const derive: Core['derive'] = (state, ctx) => {
      seen.push(ctx.entitlements)
      return core.derive(state, ctx)
    }
    const { frame } = setup({ derive, context: () => ({ entitlements: live }) })
    frame(TICK_MS * 3)
    expect(seen.length).toBeGreaterThan(0)
    for (const set of seen) expect(set).toBe(live)
  })
})

// Story 10.1 (Epic 1 retro carry): how a failed step reaches the UI. The decision: the loop halts, `onFailure` listeners
// are told once, and nothing from the failed pass is published or delivered, because the state it reached is the one
// that may be the cause. The shell shows "the game has stopped" instead (src/app/main.ts).
describe('runtime failure route', () => {
  const failing = () => {
    const config = { ...core.config, balance: { ...core.config.balance, TICK_MS: PUBLISH_MS / 5 } }
    let calls = 0
    return setup({
      config,
      step: (s, dt, rng) => {
        if (++calls === 3) throw new Error('step failed')
        return core.step(s, dt, rng)
      },
    })
  }

  it('tells onFailure listeners once, with the error, when a step fails', () => {
    const { runtime, frame } = failing()
    const failures: unknown[] = []
    runtime.onFailure((error) => failures.push(error))
    expect(() => frame(PUBLISH_MS)).toThrow('step failed')
    expect(failures).toHaveLength(1)
    expect((failures[0] as Error).message).toBe('step failed')
    expect(runtime.isRunning()).toBe(false)
  })

  it('does not publish or deliver the events of the earlier ticks of the failed pass', () => {
    const { runtime, frame } = failing()
    const published = vi.fn()
    const delivered = vi.fn()
    runtime.subscribe(published)
    runtime.onEvents(delivered)
    expect(() => frame(PUBLISH_MS)).toThrow('step failed')
    expect(published).not.toHaveBeenCalled()
    expect(delivered).not.toHaveBeenCalled()
  })

  it('tells listeners when a bad clock reading halts the runtime, and not for an ordinary stop', () => {
    const { runtime } = setup()
    const failure = vi.fn()
    runtime.onFailure(failure)
    runtime.stop()
    expect(failure).not.toHaveBeenCalled()
    const second = setup()
    const failure2 = vi.fn()
    second.runtime.onFailure(failure2)
    vi.spyOn(second.platform.clock, 'monotonicNow').mockReturnValue(Number.NaN)
    expect(() => second.runtime.dispatch({ type: 'click' })).toThrow()
    expect(failure2).toHaveBeenCalledTimes(1)
    expect((failure2.mock.calls[0]![0] as Error).message).toMatch(/monotonicNow returned NaN/)
  })

  it('stops telling a listener that has unsubscribed, and survives a listener that throws', () => {
    const { runtime, frame, reportError } = failing()
    const gone = vi.fn()
    runtime.onFailure(gone)()
    runtime.onFailure(() => {
      throw new Error('listener broke')
    })
    expect(() => frame(PUBLISH_MS)).toThrow('step failed')
    expect(gone).not.toHaveBeenCalled()
    expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ message: 'listener broke' }))
  })

  it('tells listeners when pending time never clears, with that error', () => {
    const { runtime } = setup({ step: (s) => ({ ...s, pending: 1 }) }, { ...earning(), pending: 2 })
    const failure = vi.fn()
    runtime.onFailure(failure)
    expect(() => runtime.dispatch({ type: 'click' })).toThrow(/pending/)
    expect(failure).toHaveBeenCalledTimes(1)
    expect((failure.mock.calls[0]![0] as Error).message).toMatch(/pending time did not clear/)
  })

  it('tells nobody of a failure on a runtime that has already stopped', () => {
    let fail = false
    const { runtime, platform } = setup({
      step: (s, dt, rng) => {
        if (fail) throw new Error('late')
        return core.step(s, dt, rng)
      },
    })
    runtime.stop()
    const failure = vi.fn()
    runtime.onFailure(failure)
    fail = true
    platform.clock.advance(TICK_MS)
    expect(() => runtime.dispatch({ type: 'click' })).toThrow('late')
    expect(failure).not.toHaveBeenCalled()
  })
})

// Story 10.2: the screen needs to know why an action changed nothing (the spec-2-1 entry), so dispatch hands back the
// core's own ApplyResult.
describe('dispatch result', () => {
  it('returns ok for an action that was applied', () => {
    const { runtime } = setup()
    expect(runtime.dispatch({ type: 'click' })).toBe('ok')
  })

  it('returns capped for a click the bucket refuses, and the state does not move', () => {
    const { runtime } = setup()
    const results = Array.from({ length: 200 }, () => runtime.dispatch({ type: 'click' }))
    expect(results[0]).toBe('ok')
    expect(results).toContain('capped')
    const clicks = runtime.getSnapshot().state.clicks
    expect(clicks).toBe(results.filter((r) => r === 'ok').length)
  })

  it('returns insufficient for a buy the Cash does not cover', () => {
    const { runtime } = setup({}, { ...core.initialState(1), cash: fromNumber(0) })
    expect(runtime.dispatch({ type: 'buy', item: 'bun-tray' })).toBe('insufficient')
  })

  it('returns unknown for an item that is not in the config', () => {
    const { runtime } = setup()
    expect(runtime.dispatch({ type: 'buy', item: 'no-such-item' })).toBe('unknown')
  })

  it('returns notWon for a Move on before the location is won', () => {
    const { runtime } = setup()
    expect(runtime.dispatch({ type: 'moveOn' })).toBe('notWon')
  })
})
