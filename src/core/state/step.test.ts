import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { createRng, restoreRng } from '../rng/index.ts'
import { createDerive } from './derive.ts'
import { deepFreeze } from './freeze.ts'
import { emit, initialState, schedule, serializeState } from './state.ts'
import { StateError } from './error.ts'
import { createStep } from './step.ts'
import type { BoundaryHandler } from './step.ts'
import type { GameState } from './types.ts'

const config = tinyConfig()
const derive = createDerive(config)
const cap = config.balance.MAX_BOUNDARIES_PER_STEP

const withOwned = (s: GameState, owned: Record<string, number>): GameState => deepFreeze({ ...s, owned })

// Records the simulation time at which each boundary fires, in the event outbox.
const marker: BoundaryHandler = (s, b) => emit(s, { type: 'toast', at: s.time, message: b.kind })

describe('step', () => {
  it('integrates cash exactly: cash += income * dt', () => {
    const step = createStep(config, derive, {})
    const s0 = withOwned(initialState(config, 1), { 'bun-tray': 5 })
    const s1 = step(s0, 10, createRng(1))
    expect(toNumber(s1.cash)).toBeCloseTo(config.balance.START_CASH + 10, 12)
    expect(s1.time).toBe(10)
  })

  // Retro F13: other tests assert derive's income; none paid milestone income into Cash via step.
  it('pays milestone-multiplied income into Cash at level 10 and the Big global factor at 100', () => {
    const step = createStep(config, derive, {})
    const b = config.balance
    const at10 = step(withOwned(initialState(config, 1), { 'bun-tray': 10 }), 10, createRng(1))
    expect(toNumber(at10.cash)).toBeCloseTo(b.START_CASH + 10 * (10 * 0.2 * b.MILESTONE_SMALL), 9)
    const rate100 = 100 * 0.2 * b.MILESTONE_SMALL ** 9 * b.MILESTONE_BIG * b.MILESTONE_BIG_GLOBAL
    const at100 = step(withOwned(initialState(config, 1), { 'bun-tray': 100 }), 10, createRng(1))
    expect(toNumber(at100.cash)).toBeCloseTo(b.START_CASH + 10 * rate100, 6)
  })

  it('does not throw on a deep-frozen state and leaves the original unchanged', () => {
    const step = createStep(config, derive, { m: marker })
    let s0 = withOwned(initialState(config, 1), { 'bun-tray': 5 })
    s0 = schedule(s0, { at: 1, kind: 'm' })
    const before = JSON.stringify(serializeState(s0))
    expect(() => step(s0, 5, createRng(1))).not.toThrow()
    expect(JSON.stringify(serializeState(s0))).toBe(before)
    expect(s0.time).toBe(0)
    expect(s0.boundaries.length).toBe(1)
    expect(Object.isFrozen(step(s0, 5, createRng(1)))).toBe(true)
  })

  it('fires boundaries in order, each at its own time', () => {
    const step = createStep(config, derive, { a: marker, b: marker, c: marker })
    let s = initialState(config, 1)
    s = schedule(s, { at: 3, kind: 'c' })
    s = schedule(s, { at: 1, kind: 'a' })
    s = schedule(s, { at: 2, kind: 'b' })
    s = step(s, 10, createRng(1))
    expect(s.outbox).toEqual([
      { type: 'toast', at: 1, message: 'a' },
      { type: 'toast', at: 2, message: 'b' },
      { type: 'toast', at: 3, message: 'c' },
    ])
    expect(s.time).toBe(10)
    expect(s.boundaries).toEqual([])
  })

  it('credits income before and after a boundary that changes income', () => {
    const grow: BoundaryHandler = (s) => deepFreeze({ ...s, owned: { 'bun-tray': 9 }, revision: s.revision + 1 })
    const step = createStep(config, derive, { grow })
    let s = withOwned(initialState(config, 1), { 'bun-tray': 5 }) // 1/s
    s = schedule(s, { at: 4, kind: 'grow' }) // 1.8/s afterwards
    s = step(s, 10, createRng(1))
    expect(toNumber(s.cash)).toBeCloseTo(config.balance.START_CASH + 4 + 6 * 1.8, 12)
  })

  it('fires boundaries sharing a time in insertion order', () => {
    const step = createStep(config, derive, { first: marker, second: marker })
    let s = schedule(initialState(config, 1), { at: 2, kind: 'first' })
    s = schedule(s, { at: 2, kind: 'second' })
    s = step(s, 2, createRng(1))
    expect(s.outbox.map((e) => (e.type === 'toast' ? e.message : ''))).toEqual(['first', 'second'])
  })

  it('fires due boundaries on a zero dt without moving cash', () => {
    const step = createStep(config, derive, { m: marker })
    const s0 = schedule(withOwned(initialState(config, 1), { 'bun-tray': 5 }), { at: 0, kind: 'm' })
    const s1 = step(s0, 0, createRng(1))
    expect(s1.outbox.length).toBe(1)
    expect(toNumber(s1.cash)).toBe(config.balance.START_CASH)
  })

  it('fires a boundary due exactly at the end of dt', () => {
    const step = createStep(config, derive, { m: marker })
    const s = step(schedule(initialState(config, 1), { at: 5, kind: 'm' }), 5, createRng(1))
    expect(s.outbox.length).toBe(1)
  })

  it('leaves a boundary beyond dt scheduled', () => {
    const step = createStep(config, derive, { m: marker })
    const s = step(schedule(initialState(config, 1), { at: 6, kind: 'm' }), 5, createRng(1))
    expect(s.outbox.length).toBe(0)
    expect(s.boundaries.length).toBe(1)
  })

  it('caps boundaries per call and carries the rest of dt to the next call', () => {
    const step = createStep(config, derive, { m: marker })
    let s = withOwned(initialState(config, 1), { 'bun-tray': 5 })
    const total = cap + 20
    for (let i = 1; i <= total; i++) s = schedule(s, { at: i / 10, kind: 'm' })
    const rng = createRng(1)
    s = step(s, 1000, rng)
    expect(s.outbox.length).toBe(cap)
    expect(s.time).toBeCloseTo(cap / 10, 12)
    expect(s.pending).toBeCloseTo(1000 - cap / 10, 9)
    s = step(s, 0, rng)
    expect(s.outbox.length).toBe(total)
    expect(s.pending).toBe(0)
    expect(s.time).toBeCloseTo(1000, 9)
    expect(toNumber(s.cash)).toBeCloseTo(config.balance.START_CASH + 1000, 9)
  })

  it('bounds a handler that keeps rescheduling itself at the same time', () => {
    const loop: BoundaryHandler = (s) => schedule(s, { at: s.time, kind: 'loop' })
    const step = createStep(config, derive, { loop })
    const s = step(schedule(initialState(config, 1), { at: 1, kind: 'loop' }), 5, createRng(1))
    expect(s.pending).toBeGreaterThan(0)
  })

  it('throws when a handler reschedules itself at the current time and the cap passes with time unmoved', () => {
    const loop: BoundaryHandler = (s) => schedule(s, { at: s.time, kind: 'loop' })
    const step = createStep(config, derive, { loop })
    const rng = createRng(1)
    const first = step(schedule(initialState(config, 1), { at: 1, kind: 'loop' }), 5, rng)
    expect(first.pending).toBeGreaterThan(0)
    expect(() => step(first, 0, rng)).toThrow(StateError)
    expect(() => step(first, 0, rng)).toThrow(/same time|current time/)
  })

  // Epic 4 retro item 32 (Story 9.1, OD11): a burst queued at the call's own start instant is work, not a runaway.
  it('fires each boundary of a same-instant burst above the cap once, carrying the rest to the next call', () => {
    const step = createStep(config, derive, { m: marker })
    let s = initialState(config, 1)
    const total = cap + 20
    for (let i = 0; i < total; i++) s = schedule(s, { at: 0, kind: 'm' })
    const rng = createRng(1)
    s = step(s, 0, rng)
    expect(s.outbox.length).toBe(cap)
    expect(s.boundaries.length).toBe(20)
    s = step(s, 0, rng)
    expect(s.outbox.length).toBe(total)
    expect(s.boundaries.length).toBe(0)
  })

  it('carries a burst at the start instant whatever the dt of the call', () => {
    const step = createStep(config, derive, { m: marker })
    let s = initialState(config, 1)
    for (let i = 0; i < cap * 2 + 5; i++) s = schedule(s, { at: 0, kind: 'm' })
    const rng = createRng(1)
    s = step(s, 10, rng)
    for (let i = 0; i < 5 && s.pending > 0; i++) s = step(s, 0, rng)
    expect(s.outbox.length).toBe(cap * 2 + 5)
    expect(s.time).toBe(10)
  })

  it('still throws for a handler that reschedules itself at the current time among queued boundaries', () => {
    const loop: BoundaryHandler = (s) => schedule(s, { at: s.time, kind: 'loop' })
    const step = createStep(config, derive, { m: marker, loop })
    let s = initialState(config, 1)
    for (let i = 0; i < 10; i++) s = schedule(s, { at: 0, kind: 'm' })
    s = schedule(s, { at: 0, kind: 'loop' })
    const rng = createRng(1)
    expect(() => {
      for (let i = 0; i < 5; i++) s = step(s, 0, rng)
    }).toThrow(StateError)
  })

  it('carries a same-instant burst of customer and event boundaries through the wired core', async () => {
    const { createCore, drainOutbox, restoreRng } = await import('../index.ts')
    const core = createCore(config)
    let s = core.apply(core.initialState(1), { type: 'setAttention', on: true })
    const total = cap + 20
    for (let i = 0; i < total; i++) s = schedule(s, { at: 0, kind: i % 2 === 0 ? 'customerSpawn' : 'eventStart' })
    const rng = restoreRng(s.rng)
    s = core.step(s, 0, rng)
    expect(s.boundaries.filter((b) => b.at === 0).length).toBe(20)
    s = core.step(s, 0, rng)
    expect(s.boundaries.filter((b) => b.at === 0)).toEqual([])
    expect(drainOutbox(s).events.filter((e) => e.type === 'customerArrived')).toHaveLength(1)
  })

  it('does not mistake many boundaries at distinct times for a runaway', () => {
    const step = createStep(config, derive, { m: marker })
    let s = initialState(config, 1)
    for (let i = 1; i <= cap * 3; i++) s = schedule(s, { at: i / 10, kind: 'm' })
    const rng = createRng(1)
    for (let i = 0; i < 10 && (i === 0 || s.pending > 0); i++) s = step(s, 1000, rng)
    expect(s.outbox.length).toBe(cap * 3)
  })

  it('runs the prepare hook on the state and the rng before the first boundary is read', () => {
    const seen: number[] = []
    const prepare = (s: GameState, rng: ReturnType<typeof createRng>): GameState => {
      seen.push(rng.stream('events').int(1000))
      return schedule(s, { at: s.time + 1, kind: 'm' })
    }
    const step = createStep(config, derive, { m: marker }, (s) => s, prepare)
    const rng = createRng(1)
    const s = step(initialState(config, 1), 5, rng)
    expect(seen).toHaveLength(1)
    expect(s.outbox.map((e) => (e.type === 'toast' ? e.at : -1))).toEqual([1])
    expect(s.rng).toEqual(rng.snapshot())
  })

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])('rejects dt %s', (dt) => {
    const step = createStep(config, derive, {})
    expect(() => step(initialState(config, 1), dt, createRng(1))).toThrow(StateError)
  })

  it('rejects a boundary with no handler', () => {
    const step = createStep(config, derive, {})
    const s = schedule(initialState(config, 1), { at: 1, kind: 'nope' })
    expect(() => step(s, 2, createRng(1))).toThrow(StateError)
  })

  it('writes advanced RNG words back into the state', () => {
    const draw: BoundaryHandler = (s, _b, rng) => {
      rng.stream('events').next()
      return s
    }
    const step = createStep(config, derive, { draw })
    const s0 = schedule(initialState(config, 4), { at: 1, kind: 'draw' })
    const s1 = step(s0, 2, createRng(4))
    expect(s1.rng.events).not.toEqual(s0.rng.events)
    expect(s1.rng.customers).toEqual(s0.rng.customers)
  })
})

describe('handler contract', () => {
  it('rejects a handler that changes time', () => {
    const skew: BoundaryHandler = (s) => deepFreeze({ ...s, time: s.time + 1 })
    const step = createStep(config, derive, { skew })
    const s = schedule(initialState(config, 1), { at: 1, kind: 'skew' })
    expect(() => step(s, 2, createRng(1))).toThrow(StateError)
  })

  it('bumps the revision after a boundary even when the handler does not', () => {
    const buy: BoundaryHandler = (s) => deepFreeze({ ...s, owned: { 'bun-tray': 9 } })
    const step = createStep(config, derive, { buy })
    const ctx = { entitlements: new Set<string>() }
    const s0 = schedule(initialState(config, 1), { at: 1, kind: 'buy' })
    expect(toNumber(derive(s0, ctx).incomePerSecond)).toBe(0)
    const s1 = step(s0, 2, createRng(1))
    expect(s1.revision).toBeGreaterThan(s0.revision)
    expect(toNumber(derive(s1, ctx).incomePerSecond)).toBeCloseTo(1.8, 12)
  })

  it('rejects a handler that changes pending and names the kind', () => {
    const stall: BoundaryHandler = (s) => deepFreeze({ ...s, pending: s.pending + 5 })
    const step = createStep(config, derive, { stall })
    const s = schedule(initialState(config, 1), { at: 1, kind: 'stall' })
    expect(() => step(s, 2, createRng(1))).toThrow(/stall.*pending/)
    expect(() => step(s, 2, createRng(1))).toThrow(StateError)
  })

  it('rejects a handler that leaves boundaries out of order and names the kind', () => {
    const shuffle: BoundaryHandler = (s) =>
      deepFreeze({
        ...s,
        boundaries: [
          { at: 9, kind: 'x' },
          { at: 3, kind: 'x' },
        ],
      })
    const step = createStep(config, derive, { shuffle, x: marker })
    const s = schedule(initialState(config, 1), { at: 1, kind: 'shuffle' })
    expect(() => step(s, 2, createRng(1))).toThrow(/shuffle.*order/)
    expect(() => step(s, 2, createRng(1))).toThrow(StateError)
  })

  it.each([NaN, Infinity, -Infinity])('rejects a handler that returns a boundary at %s and names the kind', (at) => {
    const bad: BoundaryHandler = (s) => deepFreeze({ ...s, boundaries: [{ at, kind: 'x' }] })
    const step = createStep(config, derive, { bad, x: marker })
    const s = schedule(initialState(config, 1), { at: 1, kind: 'bad' })
    expect(() => step(s, 2, createRng(1))).toThrow(/bad.*finite/)
    expect(() => step(s, 2, createRng(1))).toThrow(StateError)
  })

  it('rejects a handler whose first returned boundary is earlier than the one it handled', () => {
    const back: BoundaryHandler = (s) => deepFreeze({ ...s, boundaries: [{ at: 2, kind: 'x' }] })
    const step = createStep(config, derive, { back, x: marker })
    const s = schedule(initialState(config, 1), { at: 3, kind: 'back' })
    expect(() => step(s, 5, createRng(1))).toThrow(/back.*earlier/)
    expect(() => step(s, 5, createRng(1))).toThrow(StateError)
  })

  it('accepts a handler that schedules a later boundary in order', () => {
    const chain: BoundaryHandler = (s) => schedule(s, { at: s.time + 1, kind: 'marker' })
    const step = createStep(config, derive, { chain, marker })
    const s = schedule(initialState(config, 1), { at: 1, kind: 'chain' })
    expect(step(s, 5, createRng(1)).boundaries).toEqual([])
  })

  it('hands the handler a frozen state', () => {
    const poke: BoundaryHandler = (s) => {
      ;(s as { cash: unknown }).cash = 0
      return s
    }
    const step = createStep(config, derive, { poke })
    const s = schedule(initialState(config, 1), { at: 1, kind: 'poke' })
    expect(() => step(s, 2, createRng(1))).toThrow(TypeError)
  })
})

describe('rng and dt guards', () => {
  it('rejects an rng that does not match state.rng', () => {
    const step = createStep(config, derive, {})
    expect(() => step(initialState(config, 1), 1, createRng(2))).toThrow(StateError)
  })

  it('rejects a dt that overflows time', () => {
    const step = createStep(config, derive, {})
    expect(() => step(initialState(config, 1), Number.MAX_VALUE, createRng(1))).not.toThrow()
    const far = deepFreeze({ ...initialState(config, 1), time: Number.MAX_VALUE })
    expect(() => step(far, Number.MAX_VALUE, createRng(1))).toThrow(StateError)
  })
})

describe('determinism', () => {
  const run = (seed: number, dts: number[]) => {
    // Each firing draws once and reschedules, so the run depends on RNG state.
    const tick: BoundaryHandler = (s, _b, rng) =>
      schedule(emit(s, { type: 'toast', at: s.time, message: String(rng.stream('events').next()) }), {
        at: s.time + 0.5 + rng.stream('events').next(),
        kind: 'tick',
      })
    const step = createStep(config, derive, { tick })
    const rng = createRng(seed)
    let s = schedule(withOwned(initialState(config, seed), { 'bun-tray': 3 }), { at: 0.25, kind: 'tick' })
    for (const dt of dts) s = step(s, dt, rng)
    return JSON.stringify([serializeState(s), s.outbox])
  }

  it('gives identical final states for the same seed, config and steps', () => {
    const dts = [0.1, 7, 0.1, 30, 2.5]
    expect(run(99, dts)).toBe(run(99, dts))
    expect(run(99, dts)).not.toBe(run(100, dts))
  })
})

describe('step-size invariance', () => {
  it('matches 1 x 60 s against 600 x 100 ms within 1e-9 (property)', async () => {
    const noop: BoundaryHandler = (s) => s
    const step = createStep(config, derive, { noop })
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 500 }),
        fc.integer({ min: 0, max: 500 }),
        fc.array(fc.double({ min: 0, max: 60, noNaN: true }), { maxLength: 8 }),
        (buns, stations, ats) => {
          let base = withOwned(initialState(config, 1), { 'bun-tray': buns, 'condiment-station': stations })
          for (const at of ats) base = schedule(base, { at, kind: 'noop' })
          const rng = createRng(1)
          const whole = step(base, 60, rng)
          let parts = base
          for (let i = 0; i < 600; i++) parts = step(parts, 0.1, rng)
          const a = toNumber(whole.cash)
          const b = toNumber(parts.cash)
          expect(Math.abs(a - b) / Math.max(Math.abs(a), 1e-300)).toBeLessThan(1e-9)
          expect(Math.abs(whole.time - parts.time)).toBeLessThan(1e-9)
        },
      ),
      { numRuns: 60 },
    )
  })
})

describe('step-size invariance with an income-changing boundary', () => {
  it('matches one big step against many small ones (property)', async () => {
    const grow: BoundaryHandler = (s) => deepFreeze({ ...s, owned: { 'bun-tray': 50 }, revision: s.revision + 1 })
    const step = createStep(config, derive, { grow })
    await fc.assert(
      fc.property(fc.double({ min: 0, max: 59, noNaN: true }), fc.integer({ min: 1, max: 300 }), (at, parts) => {
        const base = schedule(withOwned(initialState(config, 1), { 'bun-tray': 5 }), { at, kind: 'grow' })
        const rng = createRng(1)
        const whole = step(base, 60, rng)
        let split = base
        for (let i = 0; i < parts; i++) split = step(split, 60 / parts, rng)
        const a = toNumber(whole.cash)
        const b = toNumber(split.cash)
        expect(Math.abs(a - b) / a).toBeLessThan(1e-9)
        expect(whole.boundaries.length).toBe(split.boundaries.length)
      }),
      { numRuns: 60 },
    )
  })
})

describe('createCore wiring', () => {
  it('exposes initialState, step and derive over the validated config', async () => {
    const { createCore } = await import('../index.ts')
    const core = createCore(tinyConfig())
    const s0 = core.initialState(5)
    const s1 = core.step(s0, 3, createRng(5))
    expect(s0).toEqual(initialState(core.config, 5))
    expect(s1.time).toBe(3)
    expect(core.derive(s1, { entitlements: new Set() }).incomePerSecond).toBeDefined()
  })

  it('fires a past-dated boundary at the current time', () => {
    const step = createStep(config, derive, { marker })
    const s1 = step(initialState(config, 1), 5, createRng(1))
    const s2 = step(schedule(s1, { at: 2, kind: 'marker' }), 1, restoreRng(s1.rng))
    expect(s2.outbox).toEqual([{ type: 'toast', at: 5, message: 'marker' }])
    expect(s2.time).toBe(6)
  })

  it('recovers after a handler throws once the rng bundle is rebuilt from state.rng', () => {
    const draws: BoundaryHandler = (s, _b, rng) => {
      rng.stream('events').next()
      throw new StateError('boom')
    }
    const step = createStep(config, derive, { draws, marker })
    const s0 = schedule(initialState(config, 1), { at: 1, kind: 'draws' })
    const rng = createRng(1)
    expect(() => step(s0, 2, rng)).toThrow('boom')
    expect(() => step(s0, 2, rng)).toThrow('rng does not match')
    const s1 = schedule(initialState(config, 1), { at: 1, kind: 'marker' })
    expect(() => step(s1, 2, restoreRng(s1.rng))).not.toThrow()
  })
})
