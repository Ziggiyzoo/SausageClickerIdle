import { describe, expect, it } from 'vitest'
import { fromNumber, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { StateError, createCore, createRng, serializeState } from '../index.ts'
import type { Action, GameState } from '../index.ts'
import { createApply } from './apply.ts'
import { createDerive } from './derive.ts'
import { deepFreeze } from './freeze.ts'

const core = createCore(tinyConfig())
const b = core.config.balance
const ctx = { entitlements: new Set<string>() }
const s0 = core.initialState(1)
const click: Action = { type: 'click' }
const countedBy = (s: GameState, actions: Action[]) => actions.reduce((acc, a) => core.apply(acc, a), s).clicks

describe('Story 2.3 acceptance: core-enforced click cap', () => {
  it('AC1: after idling, at most CLICK_BURST clicks count at once', () => {
    const idle = deepFreeze({ ...s0, time: 100, clickTokenAt: 0 })
    const out = countedBy(
      idle,
      Array.from({ length: 50 }, () => click),
    )
    expect(out).toBe(b.CLICK_BURST)
  })

  it('AC1: tokens refill at CLICK_CAP per second', () => {
    let s = counted0(s0, b.CLICK_BURST)
    expect(core.applyResult(s, click).result).toBe('capped')
    // One token arrives after 1 / CLICK_CAP seconds.
    s = deepFreeze({ ...s, time: 1 / b.CLICK_CAP + 1e-6 })
    expect(core.applyResult(s, click).result).toBe('ok')
    // Half a token is not enough.
    const half = deepFreeze({ ...counted0(s0, b.CLICK_BURST), time: 0.5 / b.CLICK_CAP })
    expect(core.applyResult(half, click).result).toBe('capped')
  })

  it('AC2: a click with no token leaves the state identical', () => {
    const empty = counted0(s0, b.CLICK_BURST)
    const out = core.applyResult(empty, click)
    expect(out.result).toBe('capped')
    expect(out.state).toBe(empty)
    expect(out.state.outbox).toEqual(empty.outbox)
  })

  it('AC3: 10,000 clicks per second for a simulated minute count at most CLICK_CAP * 60 + CLICK_BURST', () => {
    let s = s0
    const rng = createRng(1)
    for (let i = 0; i < 600_000; i++) {
      s = core.step(s, 1 / 10_000, rng)
      s = core.apply(s, click)
    }
    expect(s.clicks).toBeLessThanOrEqual(b.CLICK_CAP * 60 + b.CLICK_BURST)
    expect(s.clicks).toBeGreaterThan(b.CLICK_CAP * 60 - 1)
    // 600,000 core calls take about 2 s alone; the default 5 s timed out on a loaded CI runner.
  }, 30_000)

  it('AC4: clickBatch equals the same clicks dispatched one by one at evenly spaced times', () => {
    const rng = createRng(1)
    for (const [count, window] of [
      [20, 1],
      [100, 2],
      [7, 3],
      [40, 0.5],
    ] as const) {
      let single = s0
      for (let i = 0; i < count; i++) {
        single = core.step(single, window / count, rng)
        single = core.apply(single, click)
      }
      const batch = core.apply(core.step(s0, window, createRng(1)), { type: 'clickBatch', count, window })
      expect(batch.clicks).toBe(single.clicks)
      expect(batch.outbox.length).toBe(single.outbox.length)
      expect(toNumber(batch.cash)).toBeCloseTo(toNumber(single.cash), 6)
      batch.outbox.forEach((e, i) => expect(e.at).toBeCloseTo(single.outbox[i]!.at, 9))
    }
  })

  it('AC4: a batch after idling counts at most CLICK_BURST at one instant', () => {
    const idle = deepFreeze({ ...s0, time: 500 })
    const out = core.apply(idle, { type: 'clickBatch', count: 1000, window: 0 })
    expect(out.clicks).toBe(b.CLICK_BURST)
  })

  it('AC4: a batch that counts nothing returns the same state; bad payloads throw', () => {
    const empty = counted0(s0, b.CLICK_BURST)
    expect(core.apply(empty, { type: 'clickBatch', count: 5, window: 0 })).toBe(empty)
    expect(core.apply(s0, { type: 'clickBatch', count: 0, window: 1 })).toBe(s0)
    for (const bad of [
      { count: -1, window: 1 },
      { count: 1.5, window: 1 },
      { count: Number.NaN, window: 1 },
      { count: 1e12, window: 1 },
      { count: '3', window: 1 },
      { count: 3, window: -1 },
      { count: 3, window: Number.POSITIVE_INFINITY },
      { count: 3, window: undefined },
    ]) {
      expect(() => core.apply(s0, { type: 'clickBatch', ...bad } as unknown as Action)).toThrow(StateError)
    }
  })

  it('a batch of 50,000 clicks runs in one pass, not quadratic time', () => {
    const count = 50_000
    const window = (2 * count) / b.CLICK_CAP
    const idle = deepFreeze({ ...s0, time: window, clickTokenAt: 0 })
    const out = core.apply(idle, { type: 'clickBatch', count, window })
    expect(out.clicks).toBeGreaterThan(count / 2)
    expect(out.outbox.length).toBe(out.clicks)
    // The test timeout is the time bound: core code may not read a clock.
  }, 1000)

  it('a batch never stamps an event or the bucket after state.time', () => {
    for (const time of [0.1 + 0.2, 1 / 3, 7.77, 123.456789, 1e6 + 0.1]) {
      for (const [count, window] of [
        [3, 0.1],
        [7, 0.3],
        [49, 0.7],
        [1000, 1 / 3],
        [13, 2.9],
      ] as const) {
        const s = deepFreeze({ ...s0, time, clickTokenAt: time - window })
        const out = core.apply(s, { type: 'clickBatch', count, window })
        for (const e of out.outbox) expect(e.at).toBeLessThanOrEqual(time)
        expect(out.clickTokenAt).toBeLessThanOrEqual(time)
      }
    }
  })

  it('a batch window reaching before clickTokenAt counts nothing and returns the same state', () => {
    const spent = deepFreeze({ ...counted0(deepFreeze({ ...s0, time: 10 }), b.CLICK_BURST), time: 10 })
    expect(spent.clickTokenAt).toBe(10)
    const out = core.applyResult(spent, { type: 'clickBatch', count: 50, window: 1000 })
    expect(out.result).toBe('capped')
    expect(out.state).toBe(spent)
  })

  it('clickTokenAt never decreases, even when it is ahead of state.time', () => {
    const ahead = deepFreeze({ ...s0, time: 10, clickTokens: 0, clickTokenAt: 10.5 })
    const out = core.applyResult(ahead, { type: 'clickBatch', count: 50, window: 1000 })
    expect(out.result).toBe('capped')
    expect(out.state.clickTokenAt).toBeGreaterThanOrEqual(10.5)
    const full = deepFreeze({ ...ahead, clickTokens: b.CLICK_BURST })
    const counted = core.apply(full, { type: 'clickBatch', count: 50, window: 1000 })
    expect(counted.clicks).toBe(b.CLICK_BURST)
    expect(counted.clickTokenAt).toBeGreaterThanOrEqual(10.5)
    const single = core.apply(ahead, click)
    expect(single.clickTokenAt).toBeGreaterThanOrEqual(10.5)
  })

  it('AC6: clickCapMultiplier defaults to 1 and is read through derive', () => {
    expect(core.derive(s0, ctx).clickCapMultiplier).toBe(1)
  })

  it('the bucket is not saved and the click counter still is', () => {
    const out = serializeState(counted0(s0, 1))
    expect(Object.keys(out)).not.toContain('clickTokens')
    expect(JSON.stringify(out)).not.toContain('clickToken')
    expect(out.clicks).toBe(1)
  })

  it('a counted click pays clickValue exactly once per token', () => {
    const s = deepFreeze({ ...s0, cash: fromNumber(0) })
    const value = toNumber(core.derive(s, ctx).clickValue)
    expect(toNumber(core.apply(s, click).cash)).toBeCloseTo(value, 9)
  })
})

// Retro F13: the only other test of clickCapMultiplier reads the default 1, so a formula that
// ignored the derived value would pass. These run the bucket with a derive that returns 2.
describe('clickCapMultiplier scales the token refill rate', () => {
  const realDerive = createDerive(core.config)
  const doubled = createApply(core.config, (s, c) => ({ ...realDerive(s, c), clickCapMultiplier: 2 }))
  const spent = counted0(s0, b.CLICK_BURST)

  it('refills at twice CLICK_CAP', () => {
    // Half a token's wait at the default rate is a whole token's wait at 2x.
    const t = 0.5 / b.CLICK_CAP + 1e-6
    const later = deepFreeze({ ...spent, time: t })
    expect(doubled.applyResult(later, click).result).toBe('ok')
    expect(core.applyResult(later, click).result).toBe('capped')
    const tooSoon = deepFreeze({ ...spent, time: 0.4 / b.CLICK_CAP })
    expect(doubled.applyResult(tooSoon, click).result).toBe('capped')
  })

  it('bounds a simulated minute at 2 * CLICK_CAP * 60 + CLICK_BURST', () => {
    let s = s0
    for (let i = 1; i <= 600_000; i++) s = doubled.apply(deepFreeze({ ...s, time: i / 10_000 }), click)
    expect(s.clicks).toBeLessThanOrEqual(2 * b.CLICK_CAP * 60 + b.CLICK_BURST)
    expect(s.clicks).toBeGreaterThan(2 * b.CLICK_CAP * 60 - 1)
  }, 30_000)
})

// Spends `n` tokens at the state's own time.
function counted0(s: GameState, n: number): GameState {
  let out = s
  for (let i = 0; i < n; i++) out = core.apply(out, click)
  return out
}
