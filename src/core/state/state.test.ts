import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { createRng } from '../rng/index.ts'
import { createDerive } from './derive.ts'
import { drainOutbox, emit, initialState, schedule, serializeState } from './state.ts'
import { StateError } from './error.ts'
import { createStep } from './step.ts'
import type { GameEvent } from './types.ts'

const config = tinyConfig()
const derive = createDerive(config)

describe('initialState', () => {
  it('starts with debugUsed false and saves it', () => {
    const s = initialState(config, 7)
    expect(s.debugUsed).toBe(false)
    expect(serializeState({ ...s, debugUsed: true }).debugUsed).toBe(true)
  })

  it('starts at time zero with START_CASH, nothing owned and an empty outbox', () => {
    const s = initialState(config, 7)
    expect(s.time).toBe(0)
    expect(toNumber(s.cash)).toBe(config.balance.START_CASH)
    expect(s.owned).toEqual({})
    expect(s.outbox).toEqual([])
    expect(s.boundaries).toEqual([])
    expect(s.pending).toBe(0)
  })

  it('starts in the first location of the first region, arrived at time zero', () => {
    const s = initialState(config, 7)
    expect([s.region, s.location, s.arrivedAt]).toEqual([0, 0, 0])
    const saved = serializeState({ ...s, region: 1, location: 2, arrivedAt: 40 })
    expect([saved.region, saved.location, saved.arrivedAt]).toEqual([1, 2, 40])
  })

  it('starts with no win and saves the win record', () => {
    const s = initialState(config, 7)
    expect(s.win).toBeNull()
    expect(serializeState(s).win).toBeNull()
    expect(serializeState({ ...s, win: { heldSince: 12, peakShare: 0.97 } }).win).toEqual({
      heldSince: 12,
      peakShare: 0.97,
    })
  })

  it('is deep-frozen, Big fields included', () => {
    const s = initialState(config, 7)
    expect(Object.isFrozen(s)).toBe(true)
    expect(Object.isFrozen(s.cash)).toBe(true)
    expect(Object.isFrozen(s.rng.events)).toBe(true)
  })

  it('stores RNG words that match a fresh bundle for the seed', () => {
    expect(initialState(config, 7).rng).toEqual(createRng(7).snapshot())
  })

  it('holds no derived values', () => {
    const keys = Object.keys(initialState(config, 7))
    for (const banned of ['income', 'incomePerSecond', 'costs', 'itemCosts', 'derived']) {
      expect(keys).not.toContain(banned)
    }
  })
})

describe('GameEvent', () => {
  it('names the six audio hooks beside the other events', () => {
    const hooks = ['click', 'buy', 'milestone', 'win', 'customerArrived', 'eventStart'] satisfies GameEvent['type'][]
    const others = ['achievementUnlocked', 'toast', 'beforeMoveOn'] satisfies GameEvent['type'][]
    expect(hooks.length + others.length).toBe(9)
  })
})

describe('outbox', () => {
  const raising = {
    raise: (s: ReturnType<typeof initialState>, b: { at: number }) => emit(s, { type: 'click', at: b.at }),
  }

  it('collects events raised by step, and drainOutbox returns them once', () => {
    const step = createStep(config, derive, { raise: raising.raise })
    let s = schedule(initialState(config, 1), { at: 1, kind: 'raise' })
    s = step(s, 2, createRng(1))
    expect(s.outbox).toEqual([{ type: 'click', at: 1 }])
    const first = drainOutbox(s)
    expect(first.events).toEqual([{ type: 'click', at: 1 }])
    expect(drainOutbox(first.state).events).toEqual([])
    expect(Object.isFrozen(first.state)).toBe(true)
  })

  it('is excluded from the serialised form', () => {
    const step = createStep(config, derive, { raise: raising.raise })
    const s = step(schedule(initialState(config, 1), { at: 1, kind: 'raise' }), 2, createRng(1))
    expect(s.outbox.length).toBe(1)
    const json = JSON.stringify(serializeState(s))
    expect(json).not.toContain('outbox')
    expect(json).not.toContain('"click"')
    expect(json).not.toContain('attention')
  })

  it('serialises Big cash as its codec string and round-trips through JSON', () => {
    const s = initialState(config, 3)
    const wire = JSON.parse(JSON.stringify(serializeState(s))) as { cash: unknown; seed: number }
    expect(typeof wire.cash).toBe('string')
    expect(wire.seed).toBe(3)
  })
})

describe('schedule', () => {
  it('orders by time, then insertion', () => {
    let s = initialState(config, 1)
    s = schedule(s, { at: 5, kind: 'a' })
    s = schedule(s, { at: 2, kind: 'b' })
    s = schedule(s, { at: 5, kind: 'c' })
    expect(s.boundaries.map((b) => b.kind)).toEqual(['b', 'a', 'c'])
  })

  it('rejects a non-finite time', () => {
    expect(() => schedule(initialState(config, 1), { at: Number.NaN, kind: 'a' })).toThrow(StateError)
  })
})

describe('time advances only through step', () => {
  it('assigns `time` nowhere in core/state except step.ts and state.ts', () => {
    const dir = new URL('./', import.meta.url)
    const offenders = readdirSync(dir).filter((f) => {
      if (!f.endsWith('.ts') || f.endsWith('.test.ts') || ['step.ts', 'state.ts', 'types.ts'].includes(f)) return false
      return /\btime\s*:/.test(readFileSync(new URL(f, dir), 'utf8'))
    })
    expect(offenders).toEqual([])
  })

  it('leaves time alone in derive, drainOutbox, schedule and emit', () => {
    const s = initialState(config, 1)
    derive(s, { entitlements: new Set() })
    expect(drainOutbox(s).state.time).toBe(0)
    expect(schedule(s, { at: 9, kind: 'x' }).time).toBe(0)
    expect(emit(s, { type: 'toast', at: 0, message: 'hi' }).time).toBe(0)
  })

  it('serialises exactly the saved fields, with boundaries, owned and rng populated', () => {
    let s = initialState(config, 4)
    s = schedule({ ...s, owned: { 'bun-tray': 2 }, revision: 7 }, { at: 3, kind: 'k' })
    const out = serializeState(s)
    expect(Object.keys(out).sort()).toEqual([
      'achievements',
      'arrivedAt',
      'beforeYouGo',
      'boundaries',
      'cash',
      'cashEarned',
      'clicks',
      'conquered',
      'customersServed',
      'debugUsed',
      'dimensionScope',
      'dividendLevels',
      'endOfSlice',
      'eventsCountered',
      'familyCounts',
      'franchiseLevels',
      'grillMaster',
      'highestIncome',
      'location',
      'locationClicks',
      'minigameReadyAt',
      'owned',
      'pending',
      'region',
      'rng',
      'seed',
      'shares',
      'sharesEarned',
      'time',
      'win',
    ])
    expect(out.boundaries).toEqual([{ at: 3, kind: 'k' }])
    expect(out.owned).toEqual({ 'bun-tray': 2 })
    expect(out.rng).toEqual(s.rng)
  })
})
