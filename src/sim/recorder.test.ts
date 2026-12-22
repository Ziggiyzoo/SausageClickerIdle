import { describe, expect, it } from 'vitest'
import { ZERO, decodeBig, fromNumber, toNumber } from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { config } from '../data/index.ts'
import { createRecorder } from './recorder.ts'

const core = createCore(config)
const ctx = { entitlements: new Set<string>() }

const conqueredFirst = {
  region: 0,
  location: 0,
  peakShare: 0.96,
  secondsHeld: 0,
  dominance: 0,
  startDividendPct: 0.05,
  dominanceBonus: 0,
}

const playing = (patch: Partial<GameState>): GameState => ({
  ...core.initialState(1),
  location: 1,
  owned: { 'bun-tray': 20 },
  conquered: [conqueredFirst],
  revision: 1,
  ...patch,
})

const yours = {
  id: 'rain-shower',
  target: 'yours',
  multiplier: 0.5,
  counterFactor: 0.15,
  counter: ZERO,
  startedAt: 0,
  endsAt: 20,
} as const

describe('recorder dividend share', () => {
  it('divides by income before events, so a yours event does not move it', () => {
    const quiet = playing({})
    const busy = playing({ activeEvent: yours, revision: 2 })
    const take = (state: GameState) => {
      const rec = createRecorder(core, { state }, ctx, 0)
      rec.sample()
      return rec.samples[0]!
    }
    const d = core.derive(busy, ctx)
    const expected = toNumber(d.dividendIncome) / toNumber(d.incomeBeforeEvents)
    expect(expected).toBeGreaterThan(0)
    expect(take(busy).dividendShare).toBeCloseTo(expected, 12)
    expect(take(busy).dividendShare).toBeCloseTo(take(quiet).dividendShare, 12)
  })
})

describe('recorder Shares (Story 5.3)', () => {
  it('samples the Shares held and earned from the state and the rate from derive, all encoded', () => {
    const state = playing({ shares: fromNumber(12.5), sharesEarned: fromNumber(40) })
    const rec = createRecorder(core, { state }, ctx, 0)
    rec.sample()
    const sample = rec.samples[0]!
    expect(toNumber(decodeBig(sample.shares))).toBe(12.5)
    expect(toNumber(decodeBig(sample.sharesEarned))).toBe(40)
    expect(toNumber(decodeBig(sample.sharesPerSecond))).toBe(toNumber(core.derive(state, ctx).sharesPerSecond))
    expect(toNumber(decodeBig(sample.sharesPerSecond))).toBeGreaterThan(0)
  })
})

// The formula itself, on a stubbed derive (Story 5.1 deferral): dividends over total income before events.
describe('recorder dividend share formula', () => {
  const stubbed = (dividend: number, before: number, after: number) => ({
    ...core,
    derive: (state: GameState, c: Parameters<typeof core.derive>[1]) => ({
      ...core.derive(state, c),
      dividendIncome: fromNumber(dividend),
      incomeBeforeEvents: fromNumber(before),
      incomePerSecond: fromNumber(after),
    }),
  })
  const sampled = (c: typeof core) => {
    const rec = createRecorder(c, { state: core.initialState(1) }, ctx, 0)
    rec.sample()
    return rec.samples[0]!.dividendShare
  }

  it('is dividend income over income before events, not over income after them or over the location income', () => {
    expect(sampled(stubbed(2, 10, 5))).toBeCloseTo(0.2, 12)
    expect(sampled(stubbed(3, 12, 60))).toBeCloseTo(0.25, 12)
  })

  it('is 0 when there is no income', () => {
    expect(sampled(stubbed(0, 0, 0))).toBe(0)
  })
})

// Region 1 has four locations, so the D21 window is locations 2 and 3 (indexes 1 and 2): the dividend stage is
// the dividend income over the total income, summed over them (not an average of samples, not the first or last).
describe('recorder dividend stage (Story 5.2, D21)', () => {
  const second = { ...conqueredFirst, location: 1, startDividendPct: 0.03 }
  const at = (time: number, location: number, trays: number, conquered: GameState['conquered']): GameState => ({
    ...core.initialState(1),
    time,
    location,
    arrivedAt: time,
    owned: { 'bun-tray': trays },
    conquered,
    revision: location * 10 + trays,
  })
  const share = (s: GameState) => {
    const d = core.derive(s, ctx)
    return { div: toNumber(d.dividendIncome), total: toNumber(d.incomeBeforeEvents) }
  }

  it('sums dividend and total income over locations 2 and 3 only, and emits once on leaving location 3', () => {
    const first = at(100, 1, 20, [conqueredFirst])
    const third = at(200, 2, 40, [conqueredFirst, second])
    const last = at(300, 3, 5, [conqueredFirst, second, { ...second, location: 2 }])
    const live = { state: at(0, 0, 3, []) }
    const rec = createRecorder(core, live, ctx, 0)
    live.state = first
    rec.track()
    live.state = { ...first, time: 200 }
    rec.track()
    live.state = third
    rec.track()
    expect(rec.stages.filter((s) => s.kind === 'dividend')).toEqual([])
    live.state = { ...third, time: 300 }
    rec.track()
    live.state = last
    rec.track()
    live.state = { ...last, time: 900 }
    rec.track()
    const stages = rec.stages.filter((s) => s.kind === 'dividend')
    expect(stages).toHaveLength(1)
    const a = share(first)
    const b = share(third)
    const expected = (a.div * 100 + b.div * 100) / (a.total * 100 + b.total * 100)
    expect(stages[0]!.value).toBeCloseTo(expected, 12)
    expect(stages[0]).toMatchObject({ id: '1', reachedAtSec: 300, durationSec: 200 })
  })

  it('starts each region from nothing: a second region does not inherit the sums of the first', () => {
    // Region 2 of the shipped config has its own locations; the window is read per region.
    const regionTwo = (
      time: number,
      location: number,
      trays: number,
      conquered: GameState['conquered'],
    ): GameState => ({
      ...at(time, location, trays, conquered),
      region: 1,
    })
    const live = { state: at(0, 0, 3, []) }
    const rec = createRecorder(core, live, ctx, 0)
    const feed = (s: GameState) => {
      live.state = s
      rec.track()
    }
    for (const s of [
      at(100, 1, 20, [conqueredFirst]),
      at(200, 1, 20, [conqueredFirst]),
      at(300, 2, 40, [conqueredFirst, second]),
      at(400, 2, 40, [conqueredFirst, second]),
      at(400, 3, 5, []),
    ])
      feed(s)
    const first = rec.stages.find((s) => s.kind === 'dividend')!
    const secondRegion = [
      regionTwo(500, 0, 3, []),
      regionTwo(600, 1, 20, [conqueredFirst]),
      regionTwo(700, 1, 20, [conqueredFirst]),
      regionTwo(700, 2, 30, [conqueredFirst, second]),
      regionTwo(800, 2, 30, [conqueredFirst, second]),
      regionTwo(800, 3, 5, []),
    ]
    for (const s of secondRegion) feed(s)
    // The same region alone, on a recorder that never saw region 1: the value must be the same.
    const aloneLive = { state: secondRegion[0]! }
    const alone = createRecorder(core, aloneLive, ctx, 500)
    for (const s of secondRegion) {
      aloneLive.state = s
      alone.track()
    }
    const expected = alone.stages.find((s) => s.kind === 'dividend')!.value
    const stages = rec.stages.filter((s) => s.kind === 'dividend')
    expect(stages.length).toBe(2)
    expect(stages[1]!.id).toBe('2')
    expect(stages[1]!.durationSec).toBe(200)
    expect(stages[1]!.value).toBeGreaterThan(0)
    expect(stages[1]!.value).toBe(expected)
    expect(stages[1]!.value).not.toBe(first.value)
  })

  it('weights by income, so a rich late stretch counts for more than a poor early one', () => {
    const early = at(100, 1, 2, [conqueredFirst])
    const late = at(200, 2, 60, [conqueredFirst, second])
    const live = { state: at(0, 0, 3, []) }
    const rec = createRecorder(core, live, ctx, 0)
    for (const s of [early, { ...early, time: 200 }, late, { ...late, time: 300 }, at(300, 3, 1, [])]) {
      live.state = s
      rec.track()
    }
    const v = rec.stages.find((s) => s.kind === 'dividend')!.value!
    const a = share(early)
    const b = share(late)
    const mean = (a.div / a.total + b.div / b.total) / 2
    expect(v).toBeGreaterThan(mean)
    expect(v).toBeCloseTo((a.div + b.div) / (a.total + b.total), 12)
  })
})

describe('recorder purchase counts', () => {
  it('counts an item whose id is an Object.prototype name as its own, from 1', () => {
    const rec = createRecorder(core, { state: playing({}) }, ctx, 0)
    rec.notePurchase('constructor')
    rec.notePurchase('constructor')
    expect(Object.hasOwn(rec.purchases, 'constructor')).toBe(true)
    expect(rec.purchases['constructor']).toBe(2)
    expect(rec.formulas().items.count).toBe(2)
  })
})
