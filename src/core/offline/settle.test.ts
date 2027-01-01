import * as fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'
import { ZERO, decodeBig, encodeBig, fromNumber, sub, toNumber } from '../big/index.ts'
import { applyOverrides } from '../config/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { createCore } from '../index.ts'
import { createSettle } from './settle.ts'
import type { ActiveEvent, Conquered, GameState } from '../index.ts'
import { createRng } from '../rng/index.ts'
import { createContextSource } from '../state/context.ts'
import { StateError } from '../state/error.ts'
import { deepFreeze } from '../state/freeze.ts'
import { schedule } from '../state/state.ts'

const config = tinyConfig()
const core = createCore(config)
const ctx = { entitlements: new Set<string>() }
const { OFFLINE_RATE, OFFLINE_CAP_HOURS, RIVAL_OFFLINE_RATE, RIVAL_GROWTH } = config.balance
const CAP_SECONDS = OFFLINE_CAP_HOURS * 3600

// The reference core of the epic (B-1): the rival's growth already scaled by RIVAL_OFFLINE_RATE, so one step over the
// whole absence moves the rival exactly as the settle's `rivalDt` does. It is a second core, not a hook in production.
const reference = createCore({
  ...config,
  balance: { ...config.balance, RIVAL_GROWTH: RIVAL_GROWTH * RIVAL_OFFLINE_RATE },
})

const record = (location: number, dominanceBonus = 0.2): Conquered => ({
  region: 0,
  location,
  peakShare: 0.97,
  secondsHeld: 30,
  dominance: 0.4,
  startDividendPct: 0.05,
  dominanceBonus,
})

const playing = (patch: Partial<GameState> = {}): GameState => {
  const s = core.initialState(7)
  return deepFreeze({
    ...s,
    time: 400,
    owned: { 'bun-tray': 50 },
    conquered: [record(1), record(2, 0.5)],
    revision: s.revision + 1,
    ...patch,
  })
}

const yoursEvent = (patch: Partial<ActiveEvent> = {}): ActiveEvent => ({
  id: 'rain-shower',
  target: 'yours',
  multiplier: 0.5,
  counterFactor: 0.15,
  counter: ZERO,
  startedAt: 390,
  endsAt: 430,
  ...patch,
})

const withEvent = (state: GameState, event: ActiveEvent): GameState =>
  schedule(deepFreeze({ ...state, activeEvent: event, revision: state.revision + 1 }), {
    at: event.endsAt,
    kind: 'eventEnd',
  })

const near = (a: number, b: number, rel = 1e-9): void => {
  const scale = Math.max(Math.abs(a), Math.abs(b))
  expect(Math.abs(a - b)).toBeLessThanOrEqual(rel * scale + 1e-300)
}

const gain = (after: GameState, before: GameState, key: 'cash' | 'shares' | 'sharesEarned'): number =>
  toNumber(sub(after[key], before[key]))

describe('settleOffline credit (Story 6.1)', () => {
  it('credits Cash by income x offlineRate x credited, dividends counted in income', () => {
    const s = playing()
    const d = core.derive(s, ctx)
    expect(toNumber(d.dividendIncome)).toBeGreaterThan(0)
    const { state, summary } = core.settleOffline(s, 1000)
    near(gain(state, s, 'cash'), toNumber(d.incomePerSecond) * OFFLINE_RATE * 1000)
    expect(summary.creditedSeconds).toBe(1000)
    expect(summary.capped).toBe(false)
    near(toNumber(summary.cashEarned), gain(state, s, 'cash'))
  })

  it('credits Shares and sharesEarned by sharesPerSecond x offlineRate x credited (closes the Story 5.3 deferral)', () => {
    const s = deepFreeze({ ...playing(), shares: fromNumber(4), sharesEarned: fromNumber(9) })
    const d = core.derive(s, ctx)
    expect(toNumber(d.sharesPerSecond)).toBeGreaterThan(0)
    const { state, summary } = core.settleOffline(s, 1000)
    const want = toNumber(d.sharesPerSecond) * OFFLINE_RATE * 1000
    near(gain(state, s, 'shares'), want)
    near(gain(state, s, 'sharesEarned'), want)
    near(toNumber(summary.sharesEarned), want)
    near(toNumber(state.shares) - 4, toNumber(state.sharesEarned) - 9)
  })

  it('earns no Shares from a state with nothing conquered', () => {
    const s = playing({ conquered: [] })
    const { state, summary } = core.settleOffline(s, 1000)
    expect(toNumber(summary.sharesEarned)).toBe(0)
    expect(state.shares).toEqual(s.shares)
    expect(state.sharesEarned).toEqual(s.sharesEarned)
  })

  it('caps the credit at OFFLINE_CAP_HOURS but reports the whole absence', () => {
    const s = playing()
    const d = core.derive(s, ctx)
    const away = CAP_SECONDS + 5000
    const { state, summary } = core.settleOffline(s, away)
    expect(summary.awaySeconds).toBe(away)
    expect(summary.creditedSeconds).toBe(CAP_SECONDS)
    expect(summary.capped).toBe(true)
    near(gain(state, s, 'cash'), toNumber(d.incomePerSecond) * OFFLINE_RATE * CAP_SECONDS)
  })

  it('is not capped at exactly the cap', () => {
    const { summary } = core.settleOffline(playing(), CAP_SECONDS)
    expect(summary.capped).toBe(false)
    expect(summary.creditedSeconds).toBe(CAP_SECONDS)
  })

  it('reads the rate and the cap through derive, from config', () => {
    const tuned = createCore(applyOverrides(config, { OFFLINE_RATE: 0.25, OFFLINE_CAP_HOURS: 0.5 }))
    const s = tuned.initialState(7)
    const d = tuned.derive(deepFreeze({ ...s, owned: { 'bun-tray': 50 } }), ctx)
    expect(d.offlineRate).toBe(0.25)
    expect(d.offlineCapSeconds).toBe(1800)
    const base = core.derive(playing(), ctx)
    expect(base.offlineRate).toBe(OFFLINE_RATE)
    expect(base.offlineCapSeconds).toBe(CAP_SECONDS)
    const owned = deepFreeze({ ...s, owned: { 'bun-tray': 50 } })
    const { state, summary } = tuned.settleOffline(owned, 4000)
    expect(summary.rate).toBe(0.25)
    expect(summary.creditedSeconds).toBe(1800)
    expect(summary.capped).toBe(true)
    near(gain(state, owned, 'cash'), toNumber(d.incomePerSecond) * 0.25 * 1800)
  })
})

describe('settleOffline equivalence with step (Story 6.1)', () => {
  // Purchases off and attention off: `step` with no boundaries is the same game, at full rate and with the rival's
  // growth scaled. Cash is compared over the credited seconds and scaled by the offline rate.
  const compare = (s: GameState, away: number): void => {
    const credited = Math.min(away, CAP_SECONDS)
    const { state, summary } = core.settleOffline(s, away)
    // Scaling the growth also scales the seconds the rival had already run, so the reference starts that many
    // seconds earlier: GROWTH x RATE x (t0 / RATE) is the same exponent as GROWTH x t0.
    const start = deepFreeze({ ...s, arrivedAt: s.time - (s.time - s.arrivedAt) / RIVAL_OFFLINE_RATE })
    const cashRun = reference.step(start, credited, createRng(7))
    const wholeRun = reference.step(start, away, createRng(7))
    near(gain(state, s, 'cash'), gain(cashRun, start, 'cash') * OFFLINE_RATE)
    near(gain(state, s, 'shares'), gain(cashRun, start, 'shares') * OFFLINE_RATE)
    near(gain(state, s, 'sharesEarned'), gain(cashRun, start, 'sharesEarned') * OFFLINE_RATE)
    near(summary.shareAfter, reference.rival.share(wholeRun, ctx))
    near(core.rival.share(state, ctx), reference.rival.share(wholeRun, ctx))
    near(toNumber(core.rival.income(state)), toNumber(reference.rival.income(wholeRun)))
  }

  it('agrees with one step over the whole absence within 1e-9 for a short, an exact and a capped absence', () => {
    for (const away of [1, 600, 5000, CAP_SECONDS, CAP_SECONDS * 3]) compare(playing(), away)
  })

  it('agrees for any holdings, records and absence (property)', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 400 }),
        fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { maxLength: 5 }),
        fc.double({ min: 1, max: 400_000, noNaN: true }),
        fc.double({ min: 0, max: 5000, noNaN: true }),
        (count, bonuses, away, elapsed) => {
          const conquered = bonuses.map((b, i) => record(i + 1, b))
          compare(playing({ owned: { 'bun-tray': count }, conquered, time: elapsed }), away)
        },
      ),
      { numRuns: 200 },
    )
  })
})

describe('settleOffline rival and share (Story 6.1)', () => {
  it('advances the rival by RIVAL_OFFLINE_RATE x the whole absence, capped or not', () => {
    const s = playing({ arrivedAt: 100 })
    const away = CAP_SECONDS * 2
    const { state } = core.settleOffline(s, away)
    expect(state.arrivedAt).toBeCloseTo(100 - RIVAL_OFFLINE_RATE * away, 6)
    near(toNumber(core.rival.income(state)), toNumber(core.rival.incomeAt(0, 0, 300 + RIVAL_OFFLINE_RATE * away)))
    expect(state.time).toBe(s.time)
  })

  it('reports the share before and after, with after below before', () => {
    const s = playing()
    const { state, summary } = core.settleOffline(s, 3000)
    expect(summary.shareBefore).toBe(core.rival.share(s, ctx))
    expect(summary.shareAfter).toBe(core.rival.share(state, ctx))
    expect(summary.shareAfter).toBeLessThan(summary.shareBefore)
  })

  // Pinned from the CI failure on PR #65 (A-1): shareBefore read 1 - 1 ulp and shareAfter 1.
  it('does not raise share by a rounding step (A-1, pinned)', () => {
    const s = playing({ owned: { 'bun-tray': 1260 } })
    const { summary } = core.settleOffline(s, 22617.768424810703)
    expect(summary.shareAfter).toBeLessThanOrEqual(summary.shareBefore)
  })

  it.each([
    { credit: 'plain', beforeYouGo: null },
    { credit: 'boosted', beforeYouGo: { band: 'b', fraction: 0.5 } },
  ])('a fall in share during a qualifying absence implies positive Cash ($credit credit)', ({ beforeYouGo }) => {
    const min = config.balance.WELCOME_BACK_MIN_SECONDS
    const events = [
      null,
      yoursEvent({ endsAt: 410 }),
      yoursEvent({ endsAt: 400 + CAP_SECONDS * 2 }),
      yoursEvent({ id: 'fish-friday-rush', target: 'rival', multiplier: 1.5, endsAt: 420 }),
    ]
    let sawShareLoss = false
    let sawEmptyWithoutCash = false
    for (const count of [0, 5, 50]) {
      for (const conquered of [[], [record(1), record(2)]]) {
        for (const rivalAge of [0, 400, 3600]) {
          const quiet = playing({ owned: { 'bun-tray': count }, conquered, arrivedAt: 400 - rivalAge, beforeYouGo })
          for (const event of events) {
            const departure = event === null ? quiet : withEvent(quiet, event)
            for (const away of [min, CAP_SECONDS, CAP_SECONDS * 2]) {
              const { state, summary } = core.settleOffline(departure, away)
              expect(summary.creditedSeconds).toBeGreaterThanOrEqual(min)
              expect(state.beforeYouGo).toBeNull()
              if (beforeYouGo !== null) expect(summary.rate).toBeGreaterThan(OFFLINE_RATE)
              const cash = toNumber(summary.cashEarned)
              if (summary.shareAfter < summary.shareBefore) {
                sawShareLoss = true
                expect(cash).toBeGreaterThan(0)
              }
              if (count === 0 && conquered.length === 0 && cash === 0) sawEmptyWithoutCash = true
            }
          }
        }
      }
    }
    expect(sawShareLoss).toBe(true)
    expect(sawEmptyWithoutCash).toBe(true)
  })

  it('never raises share, and leaves the place, the win and the records alone (A-1, property)', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5000 }),
        fc.double({ min: 0, max: 1e7, noNaN: true }),
        fc.boolean(),
        (count, away, won) => {
          const s = playing({
            owned: { 'bun-tray': count },
            win: won ? { heldSince: 350, peakShare: 0.96 } : null,
          })
          const { state, summary } = core.settleOffline(s, away)
          expect(summary.shareAfter).toBeLessThanOrEqual(summary.shareBefore)
          expect(state.region).toBe(s.region)
          expect(state.location).toBe(s.location)
          expect(state.conquered).toBe(s.conquered)
          expect(state.owned).toBe(s.owned)
          expect(state.endOfSlice).toBe(s.endOfSlice)
          expect(state.win === null).toBe(s.win === null)
        },
      ),
      { numRuns: 200 },
    )
  })
})

describe('settleOffline does nothing else (Story 6.1)', () => {
  it('runs no win check: a share above the threshold that was never checked does not win', () => {
    const s = playing({ owned: { 'bun-tray': 100_000 }, conquered: [] })
    expect(core.rival.share(s, ctx)).toBeGreaterThanOrEqual(config.balance.WIN_THRESHOLD)
    const { state, summary } = core.settleOffline(s, 60)
    expect(summary.shareAfter).toBeGreaterThanOrEqual(config.balance.WIN_THRESHOLD)
    expect(state.win).toBeNull()
    expect(state.endOfSlice).toBe(false)
    expect(state.outbox).toEqual([])
  })

  it('buys nothing and counts no clicks', () => {
    const s = playing({ grillMaster: 3, clicks: 12, clickTokens: 1, clickTokenAt: 390 })
    const { state } = core.settleOffline(s, 20_000)
    expect(state.owned).toBe(s.owned)
    expect(state.grillMaster).toBe(3)
    expect(state.clicks).toBe(12)
    expect(state.clickTokens).toBe(1)
    expect(state.clickTokenAt).toBe(390)
    expect(state.franchiseLevels).toBe(s.franchiseLevels)
    expect(state.dividendLevels).toBe(s.dividendLevels)
  })

  it('spawns no event or customer: no boundary is added, and the rival event chain is dropped', () => {
    const s = playing({ attention: true })
    const { state } = core.settleOffline(s, 100_000)
    expect(state.boundaries).toEqual([])
    expect(state.activeEvent).toBeNull()
    expect(state.outbox).toEqual([])
  })

  it('keeps a boundary of another kind and leaves time and pending alone', () => {
    const s = schedule(playing({ pending: 0.75 }), { at: 9999, kind: 'someLaterKind' })
    const { state } = core.settleOffline(s, 5000)
    expect(state.boundaries).toEqual([{ at: 9999, kind: 'someLaterKind' }])
    expect(state.pending).toBe(0.75)
    expect(state.time).toBe(400)
  })

  it('keeps a won location won and counts the credited seconds as time held for dominance', () => {
    const s = playing({ win: { heldSince: 380, peakShare: 0.96 } })
    const before = core.dominance.conquer(s)
    const { state } = core.settleOffline(s, 5000)
    expect(state.win?.peakShare).toBe(0.96)
    expect(state.location).toBe(0)
    const after = core.dominance.conquer(state)
    expect(after.secondsHeld).toBeCloseTo(before.secondsHeld + 5000, 9)
    expect(after.dominance).toBeGreaterThanOrEqual(before.dominance)
    // Only credited seconds count: an absence over the cap adds the cap, no more.
    const capped = core.dominance.conquer(core.settleOffline(s, CAP_SECONDS * 4).state)
    expect(capped.secondsHeld).toBeCloseTo(before.secondsHeld + CAP_SECONDS, 6)
  })

  it('does not touch the win of a state that has none', () => {
    expect(core.settleOffline(playing(), 5000).state.win).toBeNull()
  })
})

describe('settleOffline timed effects (Story 6.1)', () => {
  it('applies a yours event as (duration, multiplier) then 1, and agrees with step', () => {
    const s = withEvent(playing(), yoursEvent({ endsAt: 430, multiplier: 0.5 }))
    const base = toNumber(core.derive(deepFreeze({ ...s, activeEvent: null }), ctx).incomePerSecond)
    const { state } = core.settleOffline(s, 100)
    near(gain(state, s, 'cash'), base * OFFLINE_RATE * (30 * 0.5 + 70))
    // The reference steps the same event through its eventEnd boundary (attention off, so none restarts).
    const run = reference.step(s, 100, createRng(7))
    near(gain(state, s, 'cash'), gain(run, s, 'cash') * OFFLINE_RATE)
    expect(run.activeEvent).toBeNull()
  })

  it('limits the segment to the credited seconds when the cap bites', () => {
    // The minimum is 0 only because it must sit below the 36 s cap; it is not what this test checks.
    const tuned = createCore(applyOverrides(config, { OFFLINE_CAP_HOURS: 0.01, WELCOME_BACK_MIN_SECONDS: 0 }))
    const s0 = deepFreeze({ ...tuned.initialState(7), time: 400, owned: { 'bun-tray': 50 } })
    const s = withEvent(s0, yoursEvent({ endsAt: 480, multiplier: 0.5 }))
    const base = toNumber(tuned.derive(s0, ctx).incomePerSecond)
    const { state, summary } = tuned.settleOffline(s, 1000)
    expect(summary.creditedSeconds).toBe(36)
    near(gain(state, s, 'cash'), base * OFFLINE_RATE * 36 * 0.5)
  })

  it('credits an event with no time left, or already past its end, at the plain rate', () => {
    const base = toNumber(core.derive(playing(), ctx).incomePerSecond)
    for (const endsAt of [400, 350]) {
      const over = withEvent(playing(), yoursEvent({ startedAt: 300, endsAt }))
      near(gain(core.settleOffline(over, 100).state, over, 'cash'), base * OFFLINE_RATE * 100)
    }
  })

  it('leaves the next step with attention on to start a fresh event chain', () => {
    const s = withEvent(playing({ attention: true }), yoursEvent())
    const { state } = core.settleOffline(s, 100)
    expect(state.boundaries).toEqual([])
    const next = core.step(state, 1, createRng(7))
    expect(next.boundaries.map((b) => b.kind).sort()).toEqual(['customerSpawn', 'eventStart'])
  })

  it('a rival event changes no Cash and is dropped; share reads the curve alone', () => {
    const plain = playing()
    const s = withEvent(plain, yoursEvent({ target: 'rival', multiplier: 1.5, endsAt: 430 }))
    const a = core.settleOffline(s, 100)
    const b = core.settleOffline(plain, 100)
    near(gain(a.state, s, 'cash'), gain(b.state, plain, 'cash'))
    const odd = withEvent(plain, yoursEvent({ target: 'rival', multiplier: Number.NaN, endsAt: 430 }))
    near(gain(core.settleOffline(odd, 100).state, odd, 'cash'), gain(b.state, plain, 'cash'))
    expect(a.state.activeEvent).toBeNull()
    expect(a.state.boundaries).toEqual([])
    expect(a.summary.shareAfter).toBe(b.summary.shareAfter)
    expect(a.summary.shareBefore).toBe(b.summary.shareBefore)
    expect(a.summary.shareAfter).toBeLessThanOrEqual(a.summary.shareBefore)
  })

  it('keeps shareAfter at or under shareBefore whatever event was running', () => {
    for (const [target, multiplier] of [
      ['yours', 0.5],
      ['yours', 1.5],
      ['rival', 0.5],
      ['rival', 1.5],
    ] as const) {
      const s = withEvent(playing(), yoursEvent({ target, multiplier }))
      const { summary } = core.settleOffline(s, 50)
      expect(summary.shareAfter).toBeLessThanOrEqual(summary.shareBefore)
    }
  })
})

describe('settleOffline summary (Story 6.1)', () => {
  it('carries the eleven fields, and the Big ones decode', () => {
    const s = playing()
    const { summary } = core.settleOffline(s, 4321)
    expect(Object.keys(summary).sort()).toEqual(
      [
        'awaySeconds',
        'boostCashEarned',
        'boostSharesEarned',
        'capped',
        'cashEarned',
        'creditedSeconds',
        'departureEvent',
        'rate',
        'shareAfter',
        'shareBefore',
        'sharesEarned',
      ].sort(),
    )
    expect(summary.awaySeconds).toBe(4321)
    expect(summary.rate).toBe(OFFLINE_RATE)
    expect(typeof summary.shareBefore).toBe('number')
    expect(summary.departureEvent).toBeNull()
    expect(toNumber(decodeBig(encodeBig(summary.cashEarned)))).toBe(toNumber(summary.cashEarned))
  })

  it.each([
    { target: 'yours', id: 'rain-shower', multiplier: 0.75, effective: 30 * 0.75 + 70 },
    { target: 'yours', id: 'rain-shower', multiplier: 1.25, effective: 30 * 1.25 + 70 },
    { target: 'rival', id: 'fish-friday-rush', multiplier: 1.25, effective: 100 },
  ] as const)('records the departure event and its counterfactual effects for $target', (event) => {
    const quiet = playing()
    const s = withEvent(quiet, yoursEvent({ id: event.id, target: event.target, multiplier: event.multiplier }))
    const { state, summary } = core.settleOffline(s, 100)
    const withoutEvent = core.settleOffline(quiet, 100).summary
    const cash = toNumber(summary.cashEarned)
    const quietCash = toNumber(withoutEvent.cashEarned)
    const base = toNumber(core.derive(quiet, ctx).incomeBeforeEvents)
    near(cash, base * OFFLINE_RATE * event.effective)
    near(gain(state, s, 'cash'), cash)
    near(gain(state, s, 'shares'), toNumber(withoutEvent.sharesEarned))
    expect(summary.sharesEarned).toEqual(withoutEvent.sharesEarned)
    expect(summary.shareBefore).toBe(withoutEvent.shareBefore)
    expect(summary.shareAfter).toBe(withoutEvent.shareAfter)
    expect(core.rival.share(s, ctx)).not.toBe(withoutEvent.shareBefore)
    expect(state.activeEvent).toBeNull()
    expect(state.welcomeBack?.summary).toBe(summary)
    expect(summary.departureEvent).toEqual({
      id: event.id,
      name: config.events.find(({ id }) => id === event.id)?.name,
      shareAtDeparture: core.rival.share(s, ctx),
      cashPercent: event.target === 'yours' ? expect.closeTo((100 * (cash - quietCash)) / quietCash, 10) : null,
    })
    expect(Object.isFrozen(summary.departureEvent)).toBe(true)
  })

  it('records the departure event against the same boosted credit when the cap bites', () => {
    const tuned = createCore(applyOverrides(config, { OFFLINE_CAP_HOURS: 0.02, BEFORE_YOU_GO_CAP_HOURS: 0.05 }))
    const quiet = playing({ beforeYouGo: { band: 'b', fraction: 0.5 } })
    const event = yoursEvent({ multiplier: 0.75, endsAt: 600 })
    const s = withEvent(quiet, event)
    const { state, summary } = tuned.settleOffline(s, 1000)
    const withoutEvent = tuned.settleOffline(quiet, 1000).summary
    const figures = tuned.derive(quiet, ctx)
    expect(state.beforeYouGo).toBeNull()
    expect(summary.capped).toBe(true)
    expect(summary.creditedSeconds).toBe(figures.offlineCapSeconds)
    expect(summary.creditedSeconds).toBe(withoutEvent.creditedSeconds)
    expect(summary.creditedSeconds).toBeLessThan(event.endsAt - s.time)
    expect(summary.rate).toBeGreaterThan(OFFLINE_RATE)
    near(
      gain(state, s, 'cash'),
      toNumber(figures.incomeBeforeEvents) * summary.rate * summary.creditedSeconds * event.multiplier,
    )
    near(toNumber(summary.cashEarned), toNumber(withoutEvent.cashEarned) * event.multiplier)
    expect(summary.sharesEarned).toEqual(withoutEvent.sharesEarned)
    expect(summary.boostSharesEarned).toEqual(withoutEvent.boostSharesEarned)
    expect(summary.departureEvent).toMatchObject({ cashPercent: expect.closeTo(-25, 10) })
  })

  it.each([
    { reason: 'the quiet Cash baseline is zero', count: 0, multiplier: 0.75 },
    { reason: 'the Cash credit is identical', count: 5, multiplier: 1 },
  ])('records the departure event without a Cash effect when $reason', ({ count, multiplier }) => {
    const quiet = playing({ owned: { 'bun-tray': count } })
    const s = withEvent(quiet, yoursEvent({ multiplier }))
    const { summary } = core.settleOffline(s, 100)
    const withoutEvent = core.settleOffline(quiet, 100).summary
    expect(summary.cashEarned).toEqual(withoutEvent.cashEarned)
    expect(summary.departureEvent).toMatchObject({ id: 'rain-shower', cashPercent: null })
  })

  it('omits the Cash effect of a neutral event with a fractional end time', () => {
    const quiet = playing({ time: 0 })
    // For these seconds, splitting and rejoining the credit moves it by one floating-point step.
    const event = yoursEvent({ startedAt: 0, endsAt: 12.232052155646635, multiplier: 1 })
    const { summary } = core.settleOffline(withEvent(quiet, event), 85.73785999817225)
    expect(summary.departureEvent).toMatchObject({ id: event.id, cashPercent: null })
  })

  it('uses the event ID as its name when the config has no matching entry', () => {
    const event = yoursEvent({ id: 'unlisted-event' })
    const { summary } = core.settleOffline(withEvent(playing(), event), 100)
    expect(summary.departureEvent).toMatchObject({ id: event.id, name: event.id })
  })

  it('is a frozen, plain result and leaves the input state untouched', () => {
    const s = playing()
    const copy = JSON.stringify(s)
    const { state, summary } = core.settleOffline(s, 100)
    expect(JSON.stringify(s)).toBe(copy)
    expect(Object.isFrozen(state)).toBe(true)
    expect(Object.isFrozen(summary)).toBe(true)
    expect(state.revision).toBeGreaterThan(s.revision)
  })

  it('a zero absence is a no-op even with an event running', () => {
    const s = withEvent(playing({ attention: true }), yoursEvent())
    const { state, summary } = core.settleOffline(s, 0)
    expect(state).toBe(s)
    expect(summary.shareAfter).toBe(summary.shareBefore)
    expect(summary.departureEvent).toBeNull()
  })

  it('a zero absence changes no figure', () => {
    const s = playing()
    const { state, summary } = core.settleOffline(s, 0)
    expect(state.cash).toEqual(s.cash)
    expect(state.shares).toEqual(s.shares)
    expect(state.arrivedAt).toBe(s.arrivedAt)
    expect(summary).toMatchObject({ awaySeconds: 0, creditedSeconds: 0, capped: false, rate: OFFLINE_RATE })
    expect(toNumber(summary.cashEarned)).toBe(0)
    expect(summary.shareAfter).toBe(summary.shareBefore)
  })
})

describe('settleOffline randomness (Story 6.1; the 8 hour benchmark is src/sim/offline-benchmark.test.ts)', () => {
  it('uses no randomness: the rng snapshot is untouched and Math.random is never called', () => {
    const s = playing({ attention: true })
    const spy = vi.spyOn(Math, 'random')
    try {
      const { state } = core.settleOffline(s, 50_000)
      expect(state.rng).toBe(s.rng)
      expect(spy).not.toHaveBeenCalled()
    } finally {
      spy.mockRestore()
    }
  })

  it('gives the same result every time (deterministic)', () => {
    const s = playing()
    expect(core.settleOffline(s, 777)).toEqual(core.settleOffline(s, 777))
  })
})

describe('settleOffline bad input (failure paths, ASVS 2.2.1)', () => {
  it.each([
    ['NaN', Number.NaN],
    ['negative', -1],
    ['negative zero is allowed as zero', -0, true],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['-Infinity', Number.NEGATIVE_INFINITY],
    ['a string', '10'],
    ['null', null],
    ['undefined', undefined],
    ['a bigint', 5n],
  ] as ReadonlyArray<readonly [string, unknown, boolean?]>)('%s', (_name, away, ok) => {
    const call = () => core.settleOffline(playing(), away as unknown as number)
    if (ok === true) expect(call).not.toThrow()
    else expect(call).toThrow(StateError)
  })

  it('refuses an absence the rival clock cannot hold, instead of writing a non-finite arrival time', () => {
    const s = playing({ arrivedAt: -1.7e308 })
    expect(() => core.settleOffline(s, 1e308)).toThrow(StateError)
  })

  it('refuses a won location whose held time cannot move back', () => {
    const s = playing({ win: { heldSince: Number.NEGATIVE_INFINITY, peakShare: 0.96 } })
    expect(() => core.settleOffline(s, 100)).toThrow(StateError)
  })

  it('refuses a state whose location is not in the config rather than guessing', () => {
    expect(() => core.settleOffline(playing({ region: 9 }), 100)).toThrow(StateError)
  })

  it('takes a huge finite absence in its stride', () => {
    const { summary } = core.settleOffline(playing(), 1e12)
    expect(summary.capped).toBe(true)
    expect(Number.isFinite(summary.shareAfter)).toBe(true)
  })
})

describe('settleOffline on a fresh run', () => {
  it('earns nothing when nothing is owned, but still moves the rival', () => {
    const s = core.initialState(3)
    const { state, summary } = core.settleOffline(s, 3600)
    expect(toNumber(summary.cashEarned)).toBe(0)
    expect(state.arrivedAt).toBeCloseTo(-0.1 * 3600, 9)
  })
})

describe('settleOffline reads one context per settle (Story 6.5 deferral)', () => {
  it('derives and measures share with one Set although the supplier flips between calls', () => {
    const sets = [new Set(['a']), new Set(['b'])]
    let reads = 0
    const flip = createContextSource(() => sets[reads++ % 2]!)
    const derive = vi.fn(core.derive)
    const share = vi.fn(core.rival.share)
    const settle = createSettle(config, derive, { share }, flip)
    // A boost makes the settle derive twice and measure share twice, so a read per call would see both sets.
    const waiting = deepFreeze({ ...playing(), beforeYouGo: { band: 'good', fraction: 0.8 } })
    settle(waiting, 4000)
    const seen = new Set([...derive.mock.calls.map((c) => c[1]), ...share.mock.calls.map((c) => c[1])])
    expect(derive.mock.calls.length + share.mock.calls.length).toBeGreaterThanOrEqual(4)
    expect(seen.size).toBe(1)
    expect(reads).toBe(1)
  })
})

describe('settleOffline equivalence beyond the plain run (Story 6.1 deferral)', () => {
  // The Cash over the credited seconds, scaled by the offline rate, against `step` stepping the same event to its end.
  const cashAgrees = (s: GameState, away: number): void => {
    const credited = Math.min(away, CAP_SECONDS)
    const { state } = core.settleOffline(s, away)
    const run = reference.step(s, credited, createRng(7))
    near(gain(state, s, 'cash'), gain(run, s, 'cash') * OFFLINE_RATE)
  }

  it('agrees for any event multiplier, end time and absence (property)', async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: 0.05, max: 4, noNaN: true }),
        fc.double({ min: -50, max: 40_000, noNaN: true }),
        fc.double({ min: 1, max: CAP_SECONDS * 2, noNaN: true }),
        fc.integer({ min: 1, max: 300 }),
        (multiplier, left, away, trays) => {
          const s0 = playing({ owned: { 'bun-tray': trays } })
          const s = withEvent(s0, yoursEvent({ multiplier, startedAt: 300, endsAt: s0.time + left }))
          cashAgrees(s, away)
        },
      ),
      { numRuns: 200 },
    )
  })

  it('credits a finished slice as it does any other state, and leaves the flag alone', () => {
    const s = playing({ endOfSlice: true })
    const { state, summary } = core.settleOffline(s, 3000)
    expect(state.endOfSlice).toBe(true)
    expect(summary.creditedSeconds).toBe(3000)
    near(gain(state, s, 'cash'), toNumber(core.derive(s, ctx).incomePerSecond) * OFFLINE_RATE * 3000)
    expect(state.arrivedAt).toBeCloseTo(s.arrivedAt - RIVAL_OFFLINE_RATE * 3000, 9)
  })

  it('credits only the capped seconds, and still moves the rival by the whole absence', () => {
    // A cap of 0 is refused (config.test.ts), so the tightest cap is a single second.
    const tight = createCore(applyOverrides(config, { OFFLINE_CAP_HOURS: 1 / 3600, WELCOME_BACK_MIN_SECONDS: 0 }))
    const s = deepFreeze({ ...tight.initialState(7), time: 400, owned: { 'bun-tray': 50 } })
    const { state, summary } = tight.settleOffline(s, 5000)
    expect(summary.creditedSeconds).toBeCloseTo(1, 9)
    expect(summary.capped).toBe(true)
    expect(state.welcomeBack?.summary).toBe(summary)
    near(gain(state, s, 'cash'), toNumber(tight.derive(s, ctx).incomePerSecond) * OFFLINE_RATE)
    expect(state.arrivedAt).toBeCloseTo(s.arrivedAt - RIVAL_OFFLINE_RATE * 5000, 9)
  })

  it('moves a win back by the credited seconds, not the whole absence, once the cap bites', () => {
    const s = playing({ time: 400, win: { heldSince: 300, peakShare: 0.9 } })
    const { state } = core.settleOffline(s, CAP_SECONDS * 5)
    expect(state.win!.heldSince).toBe(300 - CAP_SECONDS)
    expect(state.win!.peakShare).toBe(0.9)
  })
})

// Issue 152 (OD6): the record guard is `offersWelcomeBack(credited) && cashEarned > 0`. An empty cart with conquered
// locations earns Shares and no Cash, so it makes no record and no session; the runtime tells the shell about it instead.
describe('settleOffline record guard by cart (issue 152)', () => {
  const MIN = config.balance.WELCOME_BACK_MIN_SECONDS
  const ABSENCES = [MIN - 1, MIN, 2 * 3600, 8 * 3600, 24 * 3600]
  const carts = {
    'an empty cart': playing({ owned: {} }),
    'a tray': playing({ owned: { 'bun-tray': 5 } }),
    nothing: playing({ owned: {}, conquered: [] }),
  }

  // 100 lies between the shortest and the longest absence, so the clamp at 0 is met as well as the plain subtraction.
  describe.each([100, 1000])('with the minigame ready in %d s', (before) => {
    describe.each(Object.entries(carts))('%s', (name, start) => {
      it.each(ABSENCES)('%d s away: the record, the session and the cooldown', (away) => {
        const { state, summary } = core.settleOffline({ ...start, minigameReadyAt: before }, away)
        // Stated from the design, not from the guard: only a cart that earns Cash gets a record, and only from the minimum.
        const earnsCash = name === 'a tray'
        expect(toNumber(summary.cashEarned) > 0).toBe(earnsCash)
        expect(state.welcomeBack !== null).toBe(earnsCash && away >= MIN)
        expect(state.offlineSession).toBeNull()
        expect(state.minigameReadyAt).toBe(Math.max(0, before - away))
        if (name === 'an empty cart') expect(toNumber(summary.sharesEarned)).toBeGreaterThan(0)
        if (name === 'nothing') expect(toNumber(summary.sharesEarned)).toBe(0)
      })
    })
  })

  it('leaves an older record as it was for a Shares-only absence', () => {
    const older = core.settleOffline(carts['a tray'], 3600).state.welcomeBack
    const { state } = core.settleOffline({ ...carts['an empty cart'], welcomeBack: older }, 2 * 3600)
    expect(state.welcomeBack).toBe(older)
  })

  it('spends a waiting boost on a Shares-only absence from the minimum, and keeps it under it', () => {
    const boosted = { ...carts['an empty cart'], beforeYouGo: { band: 'b', fraction: 0.5 } }
    expect(core.settleOffline(boosted, MIN).state.beforeYouGo).toBeNull()
    expect(core.settleOffline(boosted, MIN - 1).state.beforeYouGo).toEqual(boosted.beforeYouGo)
  })
})
