// Lives in app/ for the same reason as runtime.test.ts: it needs platform/memory.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fromNumber, toNumber } from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import { tinyConfig } from '../core/config/fixture.ts'
import { config as shippedConfig } from '../data/index.ts'
import { createMemoryPlatform } from '../platform/index.ts'
import { MAX_PENDING_PASSES as SIM_MAX_PENDING_PASSES } from '../sim/run.ts'
import { MAX_DEBUG_LEVEL, MAX_DEBUG_SKIP_SECONDS, MAX_PENDING_PASSES, createRuntime } from '../runtime/index.ts'

const core = createCore(tinyConfig())

const setup = () => {
  const platform = createMemoryPlatform()
  const reportError = vi.fn()
  const runtime = createRuntime({ core, platform, seed: 1, reportError })
  runtime.start()
  return { runtime, platform, reportError }
}
const withCore = (wrapped: typeof core) => {
  const platform = createMemoryPlatform()
  const reportError = vi.fn()
  const runtime = createRuntime({ core: wrapped, platform, seed: 1, reportError })
  runtime.start()
  return runtime
}
const sourcesUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sourcesUnder(join(dir, e.name))
      : /\.tsx?$/.test(e.name) && !/\.test\.ts$/.test(e.name)
        ? [join(dir, e.name)]
        : [],
  )
const hooksOf = (runtime: ReturnType<typeof createRuntime>) => {
  const hooks = runtime.debugHooks
  if (!hooks) throw new Error('debug hooks missing')
  return hooks
}

afterEach(() => vi.unstubAllGlobals())

describe('runtime debug hooks', () => {
  it('exist when __DEBUG__ is true, and nothing has touched debugUsed yet', () => {
    const { runtime } = setup()
    expect(runtime.debugHooks).toBeDefined()
    expect(runtime.getSnapshot().state.debugUsed).toBe(false)
  })

  it('are absent when __DEBUG__ is false', () => {
    vi.stubGlobal('__DEBUG__', false)
    const { runtime } = setup()
    expect(runtime.debugHooks).toBeUndefined()
    expect('debugHooks' in runtime).toBe(false)
  })

  it('skip at full rate steps the real core, publishes, and sets debugUsed', () => {
    const { runtime } = setup()
    const before = runtime.getSnapshot().state.time
    hooksOf(runtime).skip(600)
    const state = runtime.getSnapshot().state
    expect(state.time).toBeCloseTo(before + 600, 6)
    expect(state.debugUsed).toBe(true)
  })

  it('skip advances income-earning state exactly as stepping does', () => {
    const { runtime } = setup()
    hooksOf(runtime).setLevel('bun-tray', 5)
    const cash = toNumber(runtime.getSnapshot().state.cash)
    hooksOf(runtime).skip(100)
    const { state, derived } = runtime.getSnapshot()
    expect(toNumber(state.cash)).toBeCloseTo(cash + toNumber(derived.incomePerSecond) * 100, 3)
  })

  it('skip refuses negative, NaN and infinite seconds, in either mode', () => {
    const { runtime } = setup()
    const hooks = hooksOf(runtime)
    for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => hooks.skip(bad)).toThrow(RangeError)
    }
    for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY, MAX_DEBUG_SKIP_SECONDS + 1])
      expect(() => hooks.skip(bad, 'offline')).toThrow(RangeError)
    expect(runtime.getSnapshot().state.debugUsed).toBe(false)
  })

  it('skip offline goes through settleOffline: Cash at the offline rate, sim time untouched, debugUsed set (Story 6.2)', () => {
    const { runtime } = setup()
    hooksOf(runtime).setLevel('bun-tray', 5)
    const before = runtime.getSnapshot()
    const expected = core.settleOffline(before.state, 3600)
    hooksOf(runtime).skip(3600, 'offline')
    const after = runtime.getSnapshot().state
    expect(toNumber(after.cash)).toBeCloseTo(toNumber(expected.state.cash), 6)
    expect(toNumber(after.cash)).toBeGreaterThan(toNumber(before.state.cash))
    expect(after.time).toBe(before.state.time)
    expect(after.arrivedAt).toBe(expected.state.arrivedAt)
    expect(after.debugUsed).toBe(true)
  })

  it('skip offline offers the welcome-back summary like a real absence', () => {
    // A game that earns: an absence that earned no Cash offers nothing.
    const platform = createMemoryPlatform()
    const first = core.initialState(1)
    const runtime = createRuntime({
      core,
      platform,
      seed: 1,
      state: { ...first, owned: { 'bun-tray': 5 }, revision: first.revision + 1 },
      reportError: vi.fn(),
    })
    runtime.start()
    const offered: unknown[] = []
    runtime.onWelcomeBack((summary) => offered.push(summary))
    hooksOf(runtime).skip(3600, 'offline')
    expect(offered).toHaveLength(1)
    expect(offered[0]).toMatchObject({ awaySeconds: 3600, creditedSeconds: 3600 })
  })

  it('skip offline does not move highWater: it simulates an absence, it is not one', () => {
    const { runtime } = setup()
    const before = runtime.getHighWater()
    hooksOf(runtime).skip(3600, 'offline')
    expect(runtime.getHighWater()).toBe(before)
  })

  it('grantCash adds to cash and sets debugUsed', () => {
    const { runtime } = setup()
    const before = toNumber(runtime.getSnapshot().state.cash)
    hooksOf(runtime).grantCash(fromNumber(1000))
    const state = runtime.getSnapshot().state
    expect(toNumber(state.cash)).toBeGreaterThanOrEqual(before + 1000)
    expect(state.debugUsed).toBe(true)
  })

  it('grantCash refuses negative amounts', () => {
    const { runtime } = setup()
    expect(() => hooksOf(runtime).grantCash(fromNumber(-5))).toThrow(RangeError)
    expect(runtime.getSnapshot().state.debugUsed).toBe(false)
  })

  it('setLevel sets an item and re-derives income; Grill Master is a level too', () => {
    const { runtime } = setup()
    const hooks = hooksOf(runtime)
    hooks.setLevel('bun-tray', 10)
    let snap = runtime.getSnapshot()
    expect(snap.state.owned['bun-tray']).toBe(10)
    expect(toNumber(snap.derived.incomePerSecond)).toBeGreaterThan(0)
    hooks.setLevel('grill-master', 3)
    snap = runtime.getSnapshot()
    expect(snap.state.grillMaster).toBe(3)
    expect(snap.state.debugUsed).toBe(true)
  })

  it('setLevel marks a win when the new level carries share over WIN_THRESHOLD', () => {
    const { runtime } = setup()
    expect(runtime.getSnapshot().state.win).toBeNull()
    hooksOf(runtime).setLevel('grill-master', MAX_DEBUG_LEVEL)
    hooksOf(runtime).setLevel('bun-tray', MAX_DEBUG_LEVEL)
    expect(runtime.getSnapshot().state.win).not.toBeNull()
  })

  it('setLevel refuses an unknown id and a level that is not a whole number of at least 0', () => {
    const { runtime } = setup()
    const hooks = hooksOf(runtime)
    expect(() => hooks.setLevel('nope', 1)).toThrow(RangeError)
    for (const bad of [-1, 1.5, Number.NaN]) expect(() => hooks.setLevel('bun-tray', bad)).toThrow(RangeError)
    expect(runtime.getSnapshot().state.debugUsed).toBe(false)
  })

  it('does not put any debug action in core', () => {
    const names = Object.keys(core)
    expect(names.filter((n) => /debug|skip|grant/i.test(n))).toEqual([])
  })

  it('carry the hooks marker that scripts/check-release-bundle.mjs looks for', () => {
    expect(hooksOf(setup().runtime).marker).toBe('__SC_DEBUG_HOOKS__')
  })

  it('source: src/core has no debug code beyond the debugUsed field', () => {
    const offenders = sourcesUnder('src/core').flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
        .map((line) => line.replaceAll('debugUsed', ''))
        .filter((line) => /debug/i.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    )
    expect(offenders).toEqual([])
  })

  it('skip marks debugUsed before it steps, so a failing step cannot leave it false, and publishes it', () => {
    const failing = {
      ...core,
      step: vi.fn(() => {
        throw new Error('boom')
      }),
    } as unknown as typeof core
    const runtime = withCore(failing)
    // advance() steps with zero or tiny gaps first; reach the hook's own step by checking afterwards.
    expect(() => hooksOf(runtime).skip(123)).toThrow('boom')
    expect(runtime.getSnapshot().state.debugUsed).toBe(true)
  })

  it('skip steps the core by the requested seconds', () => {
    const step = vi.fn(core.step)
    const runtime = withCore({ ...core, step } as typeof core)
    hooksOf(runtime).skip(123)
    expect(step.mock.calls.some(([, seconds]) => seconds === 123)).toBe(true)
  })

  it('marks debugUsed even when settling a non-zero clock gap fails before the change runs', () => {
    const platform = createMemoryPlatform()
    const step = vi.fn(core.step)
    const runtime = createRuntime({
      core: { ...core, step } as typeof core,
      platform,
      seed: 1,
      reportError: vi.fn(),
    })
    runtime.start()
    platform.clock.advance(250)
    step.mockImplementation(() => {
      throw new Error('gap failed')
    })
    expect(() => hooksOf(runtime).grantCash(fromNumber(5))).toThrow('gap failed')
    expect(runtime.getSnapshot().state.debugUsed).toBe(true)
  })

  it('a skip at the cap leaves the runtime running instead of halting on pending boundaries', () => {
    const { runtime, reportError } = setup()
    hooksOf(runtime).skip(MAX_DEBUG_SKIP_SECONDS)
    expect(reportError).not.toHaveBeenCalled()
    expect(runtime.getSnapshot().state.pending).toBe(0)
    expect(() => hooksOf(runtime).skip(1)).not.toThrow()
  })

  it.each([
    ['the test config', core.config],
    ['the shipped config', shippedConfig],
  ])(
    'keeps the skip bound inside what the pending-pass limit can finish with events and customers recurring (%s)',
    (_name, cfg) => {
      // Worst case: the shortest gap (0.5 x EVENT_INTERVAL) and the shortest event under the Tea Urn, two boundaries per cycle;
      // and the shortest customer cycle (0.5 x CUSTOMER_INTERVAL under the Condiment Station and every Open Late level, never
      // below the stay under Relaxed timing), a spawn and a leave per cycle (Story 9.1).
      const { EVENT_INTERVAL, MAX_BOUNDARIES_PER_STEP, SIG_URN_EVENT } = cfg.balance
      const shortest = Math.min(...cfg.events.map((e) => e.durationSeconds)) * SIG_URN_EVENT
      const cycle = 0.5 * EVENT_INTERVAL + shortest
      const openLate = cfg.franchise.find((f) => f.id === 'open-late')!
      const { CUSTOMER_INTERVAL, CUSTOMER_STAY_SECONDS, RELAXED_TIME_SCALE, SIG_CONDIMENT_INTERVAL } = cfg.balance
      const customerCycle = Math.max(
        0.5 * CUSTOMER_INTERVAL * SIG_CONDIMENT_INTERVAL * openLate.effect ** openLate.maxLevel,
        CUSTOMER_STAY_SECONDS * RELAXED_TIME_SCALE,
      )
      const boundaries = (2 * MAX_DEBUG_SKIP_SECONDS) / cycle + (2 * MAX_DEBUG_SKIP_SECONDS) / customerCycle
      expect(boundaries).toBeLessThan(MAX_PENDING_PASSES * MAX_BOUNDARIES_PER_STEP)
    },
  )

  it("keeps the harness limit on finishing carried time equal to the runtime's", () => {
    expect(SIM_MAX_PENDING_PASSES).toBe(MAX_PENDING_PASSES)
  })

  it('skip refuses a mode other than full or offline', () => {
    const { runtime } = setup()
    expect(() => hooksOf(runtime).skip(1, 'bogus' as 'full')).toThrow(/mode/)
    expect(runtime.getSnapshot().state.debugUsed).toBe(false)
  })

  it('refuses every hook once the runtime has halted', () => {
    const { runtime } = setup()
    runtime.stop()
    const hooks = hooksOf(runtime)
    expect(() => hooks.skip(1)).toThrow(/need a running/)
    expect(() => hooks.grantCash(fromNumber(1))).toThrow(/need a running/)
    expect(() => hooks.setLevel('bun-tray', 1)).toThrow(/need a running/)
    expect(runtime.getSnapshot().state.debugUsed).toBe(false)
  })

  it('bounds skip seconds, level and cash', () => {
    const { runtime } = setup()
    const hooks = hooksOf(runtime)
    const cash = toNumber(runtime.getSnapshot().state.cash)
    expect(() => hooks.grantCash(fromNumber(-1))).toThrow(RangeError)
    expect(toNumber(runtime.getSnapshot().state.cash)).toBe(cash)
    expect(() => hooks.skip(MAX_DEBUG_SKIP_SECONDS + 1)).toThrow(RangeError)
    expect(() => hooks.setLevel('bun-tray', MAX_DEBUG_LEVEL + 1)).toThrow(RangeError)
    expect(runtime.getSnapshot().state.debugUsed).toBe(false)
    hooks.skip(MAX_DEBUG_SKIP_SECONDS)
    hooks.setLevel('bun-tray', MAX_DEBUG_LEVEL)
    expect(runtime.getSnapshot().state.debugUsed).toBe(true)
  })

  it('setLevel to 0 removes the entry, so the state equals one that never owned it', () => {
    const { runtime } = setup()
    hooksOf(runtime).setLevel('bun-tray', 4)
    hooksOf(runtime).setLevel('bun-tray', 0)
    expect('bun-tray' in runtime.getSnapshot().state.owned).toBe(false)
  })

  it('publishes a failed hook change so the panel shows debugUsed', () => {
    const failing = {
      ...core,
      step: vi.fn(() => {
        throw new Error('boom')
      }),
    } as unknown as typeof core
    const runtime = withCore(failing)
    const seen: boolean[] = []
    runtime.subscribe(() => seen.push(runtime.getSnapshot().state.debugUsed))
    expect(() => hooksOf(runtime).skip(5)).toThrow('boom')
    expect(seen).toContain(true)
  })
})

describe('reset highWater (Story 7.2)', () => {
  it('moves highWater to the wall clock now, so a clock that was set far back stops being measured against the old mark', () => {
    const { runtime, platform } = setup()
    platform.clock.setWall(1_000_000)
    platform.clock.advance(10_000)
    const before = runtime.getHighWater()
    hooksOf(runtime).resetHighWater()
    expect(runtime.getHighWater()).toBe(platform.clock.wallNow())
    expect(runtime.getHighWater()).not.toBe(before)
    expect(runtime.getSaveInput().highWater).toBe(platform.clock.wallNow())
  })

  it('marks the run as debug-used', () => {
    const { runtime } = setup()
    hooksOf(runtime).resetHighWater()
    expect(runtime.getSnapshot().state.debugUsed).toBe(true)
  })

  // An earning game, so an absence that is credited produces an offer.
  const earningRuntime = () => {
    const platform = createMemoryPlatform()
    const base = core.initialState(1)
    const state = { ...base, owned: { 'bun-tray': 5 }, revision: base.revision + 1 }
    const runtime = createRuntime({ core, platform, seed: 1, state, reportError: vi.fn() })
    const offered = vi.fn()
    runtime.onWelcomeBack(offered)
    runtime.start()
    return { runtime, platform, offered }
  }
  const FIVE_HOURS = 5 * 3600 * 1000

  // A clock set five hours back leaves highWater ahead of every reading, so no absence below five hours can be credited
  // until highWater moves. Only the re-anchor moves it; without it the one-hour absence below credits nothing.
  it('credits an absence after the re-anchor, which it would not without it', () => {
    const run = (reanchor: boolean) => {
      const { runtime, platform, offered } = earningRuntime()
      platform.clock.setWall(platform.clock.wallNow() - FIVE_HOURS)
      platform.clock.advance(1000)
      platform.frames.tick(platform.clock.monotonicNow())
      if (reanchor) hooksOf(runtime).resetHighWater()
      platform.clock.advance(1 * 3600 * 1000)
      platform.frames.tick(platform.clock.monotonicNow())
      return offered.mock.calls.length
    }
    expect(run(false)).toBe(0)
    expect(run(true)).toBe(1)
  })

  it('refuses on a stopped runtime, like the other hooks', () => {
    const { runtime } = setup()
    runtime.stop()
    expect(() => hooksOf(runtime).resetHighWater()).toThrow(/running/)
  })
})
