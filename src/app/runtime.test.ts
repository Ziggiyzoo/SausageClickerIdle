// Lives in app/ because runtime may not import platform, and these tests need platform/memory.
import { describe, expect, it, vi } from 'vitest'
import { toNumber } from '../core/big/index.ts'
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
  const runtime = createRuntime({ core: { ...core, step: stepSpy, ...overrides }, platform, seed: 1, state })
  runtime.start()
  // One frame per wake, as a browser delivers them.
  const frame = (ms: number) => {
    platform.clock.advance(ms)
    platform.frames.tick(platform.clock.monotonicNow())
  }
  const dts = () => stepSpy.mock.calls.map((c) => c[1])
  return { platform, runtime, stepSpy, frame, dts }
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

  it('does not move when the wall clock is edited', () => {
    const { platform, runtime, frame, dts } = setup()
    const wall = vi.spyOn(platform.clock, 'wallNow')
    const before = runtime.getSnapshot()
    platform.clock.setWall(-1e12)
    platform.frames.tick(0)
    platform.clock.setWall(1e15)
    platform.frames.tick(0)
    expect(dts()).toHaveLength(0)
    expect(runtime.getSnapshot()).toBe(before)
    frame(TICK_MS)
    expect(dts()).toHaveLength(1)
    expect(wall).not.toHaveBeenCalled()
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

  it('stops notifying after unsubscribe and isolates a throwing subscriber', () => {
    const { runtime, frame } = setup()
    const good = vi.fn()
    const off = runtime.subscribe(good)
    runtime.subscribe(() => {
      throw new Error('boom')
    })
    expect(() => frame(PUBLISH_MS)).toThrow('boom')
    expect(good).toHaveBeenCalledTimes(1)
    off()
  })

  it('keeps the loop running and delivers events after a subscriber throws', () => {
    const { runtime, platform, frame } = setup()
    runtime.subscribe(() => {
      throw new Error('boom')
    })
    const events = vi.fn()
    runtime.onEvents(events)
    const before = cashOf(runtime.getSnapshot().state)
    expect(() => frame(PUBLISH_MS)).toThrow('boom')
    expect(platform.frames.pending()).toBe(1)
    expect(() => frame(PUBLISH_MS)).toThrow('boom')
    expect(cashOf(runtime.getSnapshot().state)).toBeGreaterThan(before)
  })

  it('a throwing onEvents listener does not starve the others', () => {
    const { runtime, platform, frame } = setup({
      step: (s, dt, rng) => emit(core.step(s, dt, rng), { type: 'toast', at: s.time, message: 'hi' }),
    })
    const second = vi.fn()
    runtime.onEvents(() => {
      throw new Error('listener')
    })
    runtime.onEvents(second)
    expect(() => frame(TICK_MS)).toThrow('listener')
    expect(second).toHaveBeenCalledTimes(1)
    expect(platform.frames.pending()).toBe(1)
  })

  it('start publishes nothing when the state is unchanged', () => {
    const platform = createMemoryPlatform()
    const attentive = { ...earning(), attention: true }
    const runtime = createRuntime({ core, platform, seed: 1, state: attentive })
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
    const applySpy = vi.fn((...args: Parameters<Core['apply']>) => {
      order.push('apply')
      return core.apply(...args)
    })
    const { runtime, platform, stepSpy } = setup({ apply: applySpy })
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
    expect(() => frame(TICK_MS)).toThrow('step failed')
    expect(platform.frames.pending()).toBe(0)
    fail = false
    platform.clock.advance(TICK_MS)
    runtime.dispatch({ type: 'setAttention', on: false })
    // The failed step advanced the live generator; the next step must see it rewound to state.rng.
    expect(seen).toHaveLength(1)
    expect(seen[0]).toEqual([expect.anything(), runtime.getSnapshot().state.rng])
    const [live, saved] = seen[0] as [unknown, unknown]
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

  it('start() after stop() drops the stopped gap and assumes visible', () => {
    const { platform, runtime } = setup()
    platform.lifecycle.hide()
    runtime.stop()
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
