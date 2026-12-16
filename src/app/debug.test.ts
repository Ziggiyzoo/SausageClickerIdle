// Lives in app/ for the same reason as runtime.test.ts: it needs platform/memory.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fromNumber, toNumber } from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import { tinyConfig } from '../core/config/fixture.ts'
import { createMemoryPlatform } from '../platform/index.ts'
import { createRuntime } from '../runtime/index.ts'

const core = createCore(tinyConfig())

const setup = () => {
  const platform = createMemoryPlatform()
  const reportError = vi.fn()
  const runtime = createRuntime({ core, platform, seed: 1, reportError })
  runtime.start()
  return { runtime, platform, reportError }
}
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

  it('skip refuses negative, NaN and infinite seconds and an unavailable offline mode', () => {
    const { runtime } = setup()
    const hooks = hooksOf(runtime)
    for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => hooks.skip(bad)).toThrow(RangeError)
    }
    expect(() => hooks.skip(1, 'offline')).toThrow(/Epic 6/)
    expect(runtime.getSnapshot().state.debugUsed).toBe(false)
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
})
