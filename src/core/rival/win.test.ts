import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import type { GameConfig } from '../config/index.ts'
import { createCore, drainOutbox } from '../index.ts'
import type { Action, GameState } from '../index.ts'
import { nextPlace } from '../prestige/region.ts'
import { deepFreeze } from '../state/freeze.ts'
import { StateError } from '../state/error.ts'
import { schedule, serializeState } from '../state/state.ts'
import type { BoundaryHandler } from '../state/step.ts'
import { restoreRng } from '../rng/index.ts'
import { createWinCheck } from './win.ts'

// Three locations. A tiny rival (RIVAL_REGION_BASE 0.1, ratio 100, slow growth) is overtaken by
// one Bun Tray, then outgrows the player as time passes, so every phase of the win rules is reachable.
const build = (patch: Partial<GameConfig['balance']> = {}): GameConfig => {
  const base = tinyConfig()
  return {
    ...base,
    balance: {
      ...base.balance,
      START_CASH: 1000,
      RIVAL_REGION_BASE: 0.1,
      RIVAL_LOCATION_STEP: 2,
      RIVAL_LIMIT_RATIO: 100,
      RIVAL_GROWTH: 0.01,
      WIN_THRESHOLD: 0.95,
      ...patch,
    },
    regions: [
      {
        ...base.regions[0]!,
        locations: [
          { id: 'a', name: 'A', rivalName: 'Batterside A', rivalGrowthScale: 1 },
          { id: 'b', name: 'B', rivalName: 'Batterside B', rivalGrowthScale: 1 },
          { id: 'c', name: 'C', rivalName: 'Batterside C', rivalGrowthScale: 1 },
        ],
      },
    ],
  }
}

const config = build()
const core = createCore(config)
const ctx = { entitlements: new Set<string>() }
const rng = () => restoreRng(core.initialState(1).rng)
const buy = (s: GameState, item = 'bun-tray'): GameState => core.apply(s, { type: 'buy', item })
const wins = (s: GameState) => s.outbox.filter((e) => e.type === 'win')
const ofBuys = (n: number): GameState => {
  let s = core.initialState(1)
  for (let i = 0; i < n; i++) s = buy(s)
  return s
}

it('routes through the cutoff region and stops at its final location even when another region exists', () => {
  const first = config.regions[0]!
  const regions = [first, { ...first, id: 'high-street' }, { ...first, id: 'seaside-promenade' }]
  const progression = { ...config, dimensionUnlockRegion: 2, regions }

  expect(nextPlace(progression, { region: 1, location: 1 })).toEqual({ region: 1, location: 2 })
  expect(nextPlace(progression, { region: 1, location: 2 })).toBeNull()
})

describe('the win check runs after an income change (AC 1)', () => {
  it('marks nothing won while share is below WIN_THRESHOLD', () => {
    const s = ofBuys(9)
    expect(core.rival.share(s, ctx)).toBeLessThan(config.balance.WIN_THRESHOLD)
    expect(s.win).toBeNull()
    expect(wins(s)).toHaveLength(0)
  })

  it('marks the location won on the purchase that reaches the threshold, recording peakShare and heldSince', () => {
    const before = ofBuys(9)
    const s = core.apply(deepFreeze({ ...before, time: 7, arrivedAt: 7 }), { type: 'buy', item: 'bun-tray' })
    const share = core.rival.share(s, ctx)
    expect(share).toBeGreaterThanOrEqual(config.balance.WIN_THRESHOLD)
    expect(s.win).toEqual({ heldSince: 7, peakShare: share })
    expect(wins(s)).toEqual([{ type: 'win', at: 7 }])
  })

  it('does not run on a timer: stepping a state that already qualifies marks nothing', () => {
    const qualifying = deepFreeze({ ...ofBuys(10), win: null })
    expect(core.rival.share(qualifying, ctx)).toBeGreaterThanOrEqual(config.balance.WIN_THRESHOLD)
    const stepped = core.step(qualifying, 1, rng())
    expect(stepped.win).toBeNull()
  })

  it('runs at a boundary inside step, at the boundary time, once', () => {
    const raise: BoundaryHandler = (s) => deepFreeze({ ...s, owned: { ...s.owned, 'bun-tray': 100 } })
    const withBoundary = createCore(config, { raise })
    const s0 = schedule(deepFreeze({ ...withBoundary.initialState(1), owned: { 'bun-tray': 1 } }), {
      at: 3,
      kind: 'raise',
    })
    const s1 = withBoundary.step(s0, 10, restoreRng(s0.rng))
    expect(s1.win?.heldSince).toBe(3)
    expect(wins(s1)).toEqual([{ type: 'win', at: 3 }])
  })

  it('does not raise the win again on later income changes', () => {
    let s = ofBuys(10)
    expect(wins(s)).toHaveLength(1)
    s = buy(s)
    s = buy(s)
    expect(wins(s)).toHaveLength(1)
  })

  it('does not mark a win when both incomes are 0', () => {
    const none = createCore(build({ RIVAL_REGION_BASE: 0 }))
    const check = createWinCheck(none.config, none.rival)
    expect(check(none.initialState(1), ctx).win).toBeNull()
  })
})

describe('the threshold itself', () => {
  it('wins on a share exactly at WIN_THRESHOLD', () => {
    const { WIN_THRESHOLD } = config.balance
    const check = createWinCheck(config, { share: () => WIN_THRESHOLD })
    expect(check(core.initialState(1), ctx).win).not.toBeNull()
  })

  it('does not win on the largest share below WIN_THRESHOLD', () => {
    const { WIN_THRESHOLD } = config.balance
    const check = createWinCheck(config, { share: () => WIN_THRESHOLD - Number.EPSILON })
    expect(check(core.initialState(1), ctx).win).toBeNull()
  })
})

describe('a won location (AC 2)', () => {
  const won = (): GameState => {
    const s = ofBuys(10)
    expect(s.win).not.toBeNull()
    return s
  }

  it('stays won while the rival grows and share falls below the threshold (D15)', () => {
    const s = core.step(won(), 5000, rng())
    expect(core.rival.share(s, ctx)).toBeLessThan(config.balance.WIN_THRESHOLD)
    expect(s.win).toEqual(won().win)
  })

  it('raises peakShare with a later purchase and keeps heldSince', () => {
    const w = won()
    const later = buy(w)
    expect(later.win!.heldSince).toBe(w.win!.heldSince)
    expect(later.win!.peakShare).toBeGreaterThan(w.win!.peakShare)
  })

  it('never lowers peakShare when share has fallen and an income change follows', () => {
    const w = won()
    const aged = core.step(w, 5000, rng())
    const next = buy(aged)
    expect(core.rival.share(next, ctx)).toBeLessThan(w.win!.peakShare)
    expect(next.win!.peakShare).toBe(w.win!.peakShare)
  })

  it('offers Move on but advances nothing until it is pressed', () => {
    const s = core.step(won(), 60, rng())
    expect([s.region, s.location]).toEqual([0, 0])
  })

  it('never lowers peakShare, keeps it at most 1 and keeps heldSince fixed, whatever the play (property)', async () => {
    const actions = fc.array(
      fc.oneof(
        fc.constant<'buy'>('buy'),
        fc.double({ min: 0, max: 400, noNaN: true }).map((dt) => ({ dt })),
      ),
      { maxLength: 40 },
    )
    await fc.assert(
      fc.property(actions, (list) => {
        let s = won()
        const { heldSince, peakShare } = s.win!
        const r = rng()
        let peak = peakShare
        for (const a of list) {
          s = a === 'buy' ? buy(s) : core.step(s, a.dt, r)
          expect(s.win!.heldSince).toBe(heldSince)
          expect(s.win!.peakShare).toBeGreaterThanOrEqual(peak)
          expect(s.win!.peakShare).toBeLessThanOrEqual(1)
          peak = s.win!.peakShare
        }
      }),
      { numRuns: 60 },
    )
  })
})

// Three locations, so the third is the region's last (D17).
describe('the final location of the region', () => {
  const press = (s: GameState) => core.apply(s, { type: 'moveOn' })
  const winHere = (from: GameState): GameState => {
    let s = from
    for (let i = 0; i < 100 && s.win === null; i++) s = buy(s)
    expect(s.win).not.toBeNull()
    return s
  }
  const arriveAtFinal = (): GameState => drainOutbox(press(winHere(press(winHere(core.initialState(1)))))).state
  const count = (s: GameState, type: string) => s.outbox.filter((e) => e.type === type).length

  it('raises no regionComplete and records nothing when a middle location is won', () => {
    const s = winHere(core.initialState(1))
    expect(count(s, 'win')).toBe(1)
    expect(count(s, 'regionComplete')).toBe(0)
    expect(s.endOfSlice).toBe(false)
    expect(s.conquered).toEqual([])
  })

  it('raises regionComplete once, sets endOfSlice and records the location as conquered at the win', () => {
    const before = arriveAtFinal()
    expect(before.location).toBe(2)
    expect(before.endOfSlice).toBe(false)
    const s = winHere(before)
    expect(count(s, 'win')).toBe(1)
    expect(s.outbox.filter((e) => e.type === 'regionComplete')).toEqual([
      { type: 'regionComplete', at: s.time, region: 0 },
    ])
    expect(s.endOfSlice).toBe(true)
    expect(s.conquered).toHaveLength(before.conquered.length + 1)
    const record = s.conquered.at(-1)!
    expect(record).toEqual(core.dominance.conquer(s))
    expect([record.region, record.location]).toEqual([0, 2])
    expect(record.peakShare).toBe(s.win!.peakShare)
    expect(record.secondsHeld).toBe(0)
    expect(record.dominance).toBe(core.dominance.score(s.win!.peakShare, 0).dominance)
  })

  it.each([0, 1])('records and emits a single regional final win in region index %i before the cutoff', (region) => {
    const first = config.regions[0]!
    const regions = [first, { ...first, id: 'high-street' }, { ...first, id: 'seaside-promenade' }]
    const tiers = createCore({ ...config, regions, dimensionUnlockRegion: 3 })
    const time = 10
    const s = tiers.checkWin({
      ...tiers.initialState(1),
      time,
      arrivedAt: time,
      region,
      location: 2,
      owned: { 'bun-tray': 100 },
    })

    expect(s.endOfSlice).toBe(false)
    expect([s.region, s.location]).toEqual([region, 2])
    expect(s.win).toMatchObject({ heldSince: time })
    expect(s.conquered).toEqual([tiers.dominance.conquer(s)])
    expect(s.outbox.filter((e) => e.type === 'regionComplete')).toEqual([{ type: 'regionComplete', at: time, region }])

    const later = tiers.checkWin({ ...s, owned: { 'bun-tray': 200 }, revision: s.revision + 1 })
    expect(later.win!.peakShare).toBeGreaterThan(s.win!.peakShare)
    expect(later.conquered).toEqual(s.conquered)
    expect(later.outbox.filter((e) => e.type === 'regionComplete')).toHaveLength(1)
    expect(tiers.applyResult(later, { type: 'moveOn' }).result).toBe('ok')
  })

  it('ends the slice at the configured cutoff even with more regions in the config', () => {
    const first = config.regions[0]!
    const regions = [first, { ...first, id: 'high-street' }, { ...first, id: 'seaside-promenade' }]
    const tiers = createCore({ ...config, regions, dimensionUnlockRegion: 2 })
    const s = tiers.checkWin({ ...tiers.initialState(1), region: 1, location: 2, owned: { 'bun-tray': 100 } })

    expect(s.endOfSlice).toBe(true)
    expect(s.conquered).toEqual([tiers.dominance.conquer(s)])
    expect(s.outbox.filter((e) => e.type === 'regionComplete')).toEqual([
      { type: 'regionComplete', at: s.time, region: 1 },
    ])
    const moved = tiers.applyResult(s, { type: 'moveOn' })
    expect(moved.result).toBe('noNext')
    expect(moved.state).toBe(s)
  })

  it('records and completes once, however many income changes follow', () => {
    let s = winHere(arriveAtFinal())
    const records = s.conquered.length
    for (let i = 0; i < 5; i++) s = core.step(buy(s), 30, rng())
    expect(count(s, 'regionComplete')).toBe(1)
    expect(s.conquered).toHaveLength(records)
    expect(s.endOfSlice).toBe(true)
  })

  it('raises nothing and records nothing again for a state that already has endOfSlice', () => {
    const done = winHere(arriveAtFinal())
    const loaded = deepFreeze({ ...done, win: null, outbox: [] })
    const again = core.checkWin(loaded)
    expect(again).toBe(loaded)
    expect(again.outbox).toEqual([])
    expect(again.endOfSlice).toBe(true)
    expect(again.conquered).toHaveLength(done.conquered.length)
  })

  it('does not add a second record when one already exists for the final location', () => {
    const before = arriveAtFinal()
    const existing = core.dominance.conquer(deepFreeze({ ...before, win: { heldSince: before.time, peakShare: 0.96 } }))
    const s = winHere(deepFreeze({ ...before, conquered: [...before.conquered, existing] }))
    expect(s.conquered).toEqual([...before.conquered, existing])
    expect(count(s, 'regionComplete')).toBe(1)
    expect(s.endOfSlice).toBe(true)
  })

  it('completes at a boundary inside step as well', () => {
    const raise: BoundaryHandler = (s) => deepFreeze({ ...s, owned: { ...s.owned, 'bun-tray': 100 } })
    const withBoundary = createCore(config, { raise })
    const start = deepFreeze({ ...arriveAtFinal(), owned: { 'bun-tray': 1 } })
    const s0 = schedule(deepFreeze({ ...start, boundaries: [] }), { at: start.time + 3, kind: 'raise' })
    const s1 = withBoundary.step(s0, 10, restoreRng(s0.rng))
    expect(s1.endOfSlice).toBe(true)
    expect(s1.outbox.filter((e) => e.type === 'regionComplete')).toEqual([
      { type: 'regionComplete', at: start.time + 3, region: 0 },
    ])
  })

  it('keeps the player in the final location: Move on is refused and nothing changes', () => {
    const s = winHere(arriveAtFinal())
    const r = core.applyResult(s, { type: 'moveOn' })
    expect(r.result).toBe('noNext')
    expect(r.state).toBe(s)
    expect(r.state.endOfSlice).toBe(true)
    expect(core.step(s, 100, rng()).endOfSlice).toBe(true)
  })

  it('completes on the first win when the region has one location (the count is config)', () => {
    const base = build()
    const one = createCore({
      ...base,
      regions: [{ ...base.regions[0]!, locations: [base.regions[0]!.locations[0]!] }],
    })
    let s = one.initialState(1)
    for (let i = 0; i < 100 && s.win === null; i++) s = one.apply(s, { type: 'buy', item: 'bun-tray' })
    expect(s.endOfSlice).toBe(true)
    expect(s.conquered).toHaveLength(1)
  })

  it('serialises endOfSlice with the run', () => {
    expect(serializeState(winHere(arriveAtFinal())).endOfSlice).toBe(true)
    expect(serializeState(core.initialState(1)).endOfSlice).toBe(false)
  })

  it('throws a StateError for a region the config lacks, as buy and Move on do, instead of treating it as not last', () => {
    // A stand-in rival that has already won: the real one throws first, so only this reaches the region lookup.
    const check = createWinCheck(config, { share: () => 1 })
    const corrupt = { ...core.initialState(1), region: 5 }
    expect(() => check(corrupt, ctx)).toThrow(StateError)
    expect(() => check(corrupt, ctx)).toThrow(/no region at index 5/)
  })
})

describe('Move on (AC 3)', () => {
  const press = (s: GameState) => core.applyResult(s, { type: 'moveOn' })

  it('is rejected on a location not yet won, changing nothing', () => {
    const s = ofBuys(3)
    const r = press(s)
    expect(r.result).toBe('notWon')
    expect(r.state).toBe(s)
    expect(core.apply(s, { type: 'moveOn' })).toBe(s)
  })

  it('loads the next location with the rival timer reset to t = 0', () => {
    const s = core.step(ofBuys(10), 100, rng())
    const r = press(s)
    expect(r.result).toBe('ok')
    expect([r.state.region, r.state.location]).toEqual([0, 1])
    expect(r.state.arrivedAt).toBe(s.time)
    expect(toNumber(core.rival.income(r.state))).toBeCloseTo(toNumber(core.rival.base(0, 1)), 12)
    expect(r.state.win).toBeNull()
  })

  it('resets Cash, items and Grill Master', () => {
    let s = core.step(ofBuys(10), 100, rng())
    s = buy(s, 'grill-master')
    const r = press(s)
    expect(toNumber(r.state.cash)).toBe(config.balance.START_CASH)
    expect(r.state.owned).toEqual({})
    expect(r.state.grillMaster).toBe(0)
    expect(toNumber(core.derive(r.state, ctx).incomePerSecond)).toBe(0)
    expect(r.state.revision).toBeGreaterThan(s.revision)
  })

  it('clears the click bucket and keeps the counters, seed, rng stream words and debug flag (D16)', () => {
    let s = ofBuys(10)
    s = core.step(s, 3, rng())
    s = core.apply(s, { type: 'clickBatch', count: 2, window: 1 })
    s = deepFreeze({ ...s, debugUsed: true })
    expect(s.clicks).toBeGreaterThan(0)
    const idle = core.step(s, 1, rng())
    expect(core.applyResult(idle, { type: 'click' }).result).toBe('ok')
    const r = press(idle)
    expect(core.applyResult(r.state, { type: 'click' }).result).toBe('capped')
    expect(core.applyResult(core.step(r.state, 1, rng()), { type: 'click' }).result).toBe('ok')
    expect(r.state.clicks).toBe(idle.clicks)
    expect(r.state.seed).toBe(s.seed)
    expect(r.state.rng).toBe(idle.rng)
    expect(r.state.debugUsed).toBe(true)
    expect(r.state.time).toBe(idle.time)
    expect(r.state.clickTokenAt).toBe(idle.time)
  })

  it('keeps pending time and the boundaries of other kinds but drops the event kinds (D16), and throws on a region outside the config', () => {
    let s = schedule(ofBuys(10), { at: 500, kind: 'later' })
    s = schedule(schedule(s, { at: 20, kind: 'eventStart' }), { at: 30, kind: 'eventEnd' })
    s = deepFreeze({ ...s, pending: 0.25 })
    const kept = press(s).state
    expect(kept.boundaries).toEqual([{ at: 500, kind: 'later' }])
    expect(kept.pending).toBe(0.25)
    expect(() => press(deepFreeze({ ...s, region: 9 }))).toThrow(StateError)
  })

  it('raises a beforeMoveOn event', () => {
    const r = press(ofBuys(10))
    expect(r.state.outbox.filter((e) => e.type === 'beforeMoveOn')).toHaveLength(1)
  })

  it('does not advance beyond the final location of the region (D17), changing nothing', () => {
    let s = ofBuys(10)
    s = press(s).state
    s = deepFreeze({ ...s, win: { heldSince: s.time, peakShare: 0.99 } })
    s = press(s).state
    expect(s.location).toBe(2)
    s = deepFreeze({ ...s, win: { heldSince: s.time, peakShare: 0.99 } })
    const r = press(s)
    expect(r.result).toBe('noNext')
    expect(r.state).toBe(s)
  })

  it('can win the next location after moving on', () => {
    let s = press(ofBuys(10)).state
    expect(s.win).toBeNull()
    for (let i = 0; i < 40 && s.win === null; i++) s = buy(s)
    // Location B's rival starts at twice A's, so it takes more Bun Trays, but it can be won.
    expect(s.win).not.toBeNull()
    expect(s.location).toBe(1)
  })

  it('is deterministic: the same actions give the same state', () => {
    const run = () => {
      const a: Action[] = [{ type: 'moveOn' }, { type: 'buy', item: 'bun-tray' }]
      return JSON.stringify(a.reduce((s, x) => core.apply(s, x), ofBuys(10)))
    }
    expect(run()).toBe(run())
  })
})
