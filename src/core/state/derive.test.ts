import { describe, expect, it } from 'vitest'
import { ZERO, fromNumber, mul, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { createDerive } from './derive.ts'
import { StateError } from './error.ts'
import { bumpRevision, initialState } from './state.ts'
import { deepFreeze } from './freeze.ts'

const config = tinyConfig()
const ctx = { entitlements: new Set<string>() }

describe('derive', () => {
  it('computes income as owned count times base output, summed over items', () => {
    const derive = createDerive(config)
    const s = deepFreeze({ ...initialState(config, 1), owned: { 'bun-tray': 9, 'condiment-station': 2 } })
    expect(toNumber(derive(s, ctx).incomePerSecond)).toBeCloseTo(9 * 0.2 + 2 * 1.5, 12)
  })

  it('prices each item at baseCost times ITEM_COST_GROWTH to the owned count', () => {
    const derive = createDerive(config)
    const s = deepFreeze({ ...initialState(config, 1), owned: { 'bun-tray': 3 } })
    const costs = derive(s, ctx).itemCosts
    expect(toNumber(costs['bun-tray']!)).toBeCloseTo(10 * 1.07 ** 3, 9)
    expect(toNumber(costs['condiment-station']!)).toBeCloseTo(120, 9)
  })

  it('scales income, not click value or income before events, by a "yours" event, and ignores a "rival" one', () => {
    const derive = createDerive(config)
    const base = deepFreeze({ ...initialState(config, 1), owned: { 'bun-tray': 20 } })
    const event = {
      id: 'e',
      target: 'yours' as const,
      multiplier: 0.5,
      counterFactor: 0.1,
      counter: ZERO,
      startedAt: 0,
      endsAt: 9,
    }
    const quiet = derive(base, ctx)
    expect(toNumber(quiet.incomeBeforeEvents)).toBe(toNumber(quiet.incomePerSecond))
    // Same revision, other event: the memo must not serve the stale entry.
    const hit = derive(deepFreeze({ ...base, activeEvent: event }), ctx)
    expect(toNumber(hit.incomePerSecond)).toBeCloseTo(toNumber(quiet.incomePerSecond) * 0.5, 12)
    expect(toNumber(hit.incomeBeforeEvents)).toBeCloseTo(toNumber(quiet.incomePerSecond), 12)
    expect(toNumber(hit.clickValue)).toBeCloseTo(toNumber(quiet.clickValue), 12)
    const rival = derive(deepFreeze({ ...base, activeEvent: { ...event, target: 'rival' as const } }), ctx)
    expect(toNumber(rival.incomePerSecond)).toBeCloseTo(toNumber(quiet.incomePerSecond), 12)
  })

  it('serves a fresh income when only the event multiplier differs on an unchanged revision', () => {
    const derive = createDerive(config)
    const base = deepFreeze({ ...initialState(config, 1), owned: { 'bun-tray': 20 } })
    const event = {
      id: 'e',
      target: 'yours' as const,
      multiplier: 0.5,
      counterFactor: 0.1,
      counter: ZERO,
      startedAt: 0,
      endsAt: 9,
    }
    const half = derive(deepFreeze({ ...base, activeEvent: event }), ctx)
    const seventy = derive(deepFreeze({ ...base, activeEvent: { ...event, multiplier: 0.7 } }), ctx)
    expect(toNumber(seventy.incomePerSecond)).toBeCloseTo(toNumber(half.incomePerSecond) * 1.4, 12)
  })

  it('returns the memoised object on an unchanged revision', () => {
    const derive = createDerive(config)
    const s = initialState(config, 1)
    expect(derive(s, ctx)).toBe(derive(s, ctx))
  })

  it('recomputes after the revision changes', () => {
    const derive = createDerive(config)
    const a = initialState(config, 1)
    const b = bumpRevision(deepFreeze({ ...a, owned: { 'bun-tray': 5 } }))
    const first = derive(a, ctx)
    expect(derive(b, ctx)).not.toBe(first)
    expect(toNumber(derive(b, ctx).incomePerSecond)).toBeCloseTo(1, 12)
  })

  it('does not serve one fork the other fork result when both reach the same revision', () => {
    const derive = createDerive(config)
    const root = initialState(config, 1)
    const left = bumpRevision(deepFreeze({ ...root, owned: { 'bun-tray': 1 } }))
    const right = bumpRevision(deepFreeze({ ...root, owned: { 'bun-tray': 9 } }))
    expect(left.revision).toBe(right.revision)
    expect(toNumber(derive(left, ctx).incomePerSecond)).toBeCloseTo(0.2, 12)
    expect(toNumber(derive(right, ctx).incomePerSecond)).toBeCloseTo(1.8, 12)
  })

  it('recomputes for a different entitlements set', () => {
    const derive = createDerive(config)
    const s = initialState(config, 1)
    expect(derive(s, ctx)).not.toBe(derive(s, { entitlements: new Set(['x']) }))
  })

  it('keeps one memo per entitlements set, so alternating contexts do not evict each other', () => {
    const derive = createDerive(config)
    const s = initialState(config, 1)
    const other = { entitlements: new Set<string>() }
    const first = derive(s, ctx)
    const second = derive(s, other)
    expect(derive(s, ctx)).toBe(first)
    expect(derive(s, other)).toBe(second)
  })
})

// Retro F15: derive memoises on revision, owned and grillMaster. `click` and a failed `buy` do
// not bump the revision, which is right only while derive reads nothing they change. This fails
// when derive reads a state field that is not in the key, or when a new GameState field has not
// been classified here.
describe('derive memo key covers every state field derive reads', () => {
  const MEMO_KEY = [
    'revision',
    'owned',
    'grillMaster',
    'activeEvent',
    'customerBoost',
    'conquered',
    'dividendLevels',
    'franchiseLevels',
    'achievements',
    // Story 8.4: the generated unlock counts feed the bonus beside the hand-made list.
    'familyCounts',
    'dimensionScope',
    'beforeYouGo',
    // Issue #133: a dividend upgrade is priced on the best income, so a move on does not make it nearly free.
    'highestIncome',
    'region',
    'location',
  ]
  // Not read by derive: changing any of these must not change what derive returns.
  const NOT_AN_INPUT = [
    'seed',
    // Story 6.3: a pending offer and a cooldown time; neither feeds income.
    'welcomeBack',
    'minigameReadyAt',
    // Story 9.1: the customer present; no income reads it (Story 9.2's rewards act through timed effects and Cash).
    'customer',
    // Story 9.6: the mini-game open for an offline reward; it is a seed and a route, and feeds no income.
    'offlineSession',
    'time',
    'pending',
    'cash',
    // Shares accrue in step and feed nothing (Story 5.3); a Franchise purchase spends them and bumps the revision.
    'shares',
    'sharesEarned',
    'clicks',
    // Story 7.1: a count for achievements and the save; it feeds nothing.
    'eventsCountered',
    'locationClicks',
    // Story 8.1: the other achievement counters; they unlock achievements (which are in the key) and feed no income.
    'customersServed',
    'cashEarned',
    'clickTokens',
    'clickTokenAt',
    'boundaries',
    'rng',
    'attention',
    'debugUsed',
    'outbox',
    // Rival income varies with time, so it lives in core.rival, never in the memoised Derived.
    'arrivedAt',
    // The win record is written by the win check from share; derive never reads it.
    'win',
    // Raised once at the region's last win; derive never reads it.
    'endOfSlice',
  ]

  // Story 5.1: dividends read the list and the player's place. The win check appends the final
  // location's record without bumping the revision, so the key holds the list by identity.
  it('serves a fresh result when only the conquered list differs on an unchanged revision', () => {
    const derive = createDerive(config)
    const base = deepFreeze({ ...initialState(config, 1), owned: { 'bun-tray': 20 }, location: 1 })
    const record = {
      region: 0,
      location: 0,
      peakShare: 0.96,
      secondsHeld: 0,
      dominance: 0,
      startDividendPct: 0.05,
      dominanceBonus: 0,
    }
    const quiet = derive(base, ctx)
    const paid = derive(deepFreeze({ ...base, conquered: [record] }), ctx)
    expect(toNumber(paid.incomePerSecond)).toBeCloseTo(toNumber(quiet.incomePerSecond) * 1.05, 12)
    // The same list object and revision, a different place: the key must hold `location` and `region`
    // themselves, for the record is now the current location's own and pays nothing.
    const list = [record]
    const here = deepFreeze({ ...base, conquered: list })
    expect(toNumber(derive(here, ctx).dividendIncome)).toBeGreaterThan(0)
    expect(toNumber(derive(deepFreeze({ ...here, location: 0 }), ctx).dividendIncome)).toBe(0)
    expect(toNumber(derive(deepFreeze({ ...here, location: 0, region: 1 }), ctx).dividendIncome)).toBeGreaterThan(0)
  })

  it('serves a fresh result when only the family counts differ on an unchanged revision', () => {
    const derive = createDerive(config)
    const base = deepFreeze({ ...initialState(config, 1), owned: { 'bun-tray': 20 } })
    const quiet = derive(base, ctx)
    const paid = derive(deepFreeze({ ...base, familyCounts: { clicks: 3 } }), ctx)
    expect(toNumber(paid.incomePerSecond)).toBeCloseTo(
      toNumber(quiet.incomePerSecond) * (1 + 3 * config.balance.ACHIEVEMENT_BONUS),
      9,
    )
  })

  it('serves a fresh result when only the customer boost differs on an unchanged revision (Story 9.2)', () => {
    const derive = createDerive(config)
    const base = deepFreeze({ ...initialState(config, 1), owned: { 'bun-tray': 20 } })
    const plain = derive(base, ctx)
    const boosted = derive(deepFreeze({ ...base, customerBoost: { multiplier: 2, endsAt: 30 } }), ctx)
    expect(toNumber(boosted.incomePerSecond)).toBeCloseTo(toNumber(plain.incomePerSecond) * 2, 9)
    expect(toNumber(boosted.incomeBeforeBoost)).toBeCloseTo(toNumber(plain.incomePerSecond), 9)
    expect(derive(base, ctx).incomePerSecond).toEqual(plain.incomePerSecond)
  })

  // The achievement pass raises the best income without bumping the revision.
  it('serves a fresh result when only the highest income differs on an unchanged revision (issue #133)', () => {
    const derive = createDerive(config)
    const won = {
      region: 0,
      location: 0,
      peakShare: 0.96,
      secondsHeld: 0,
      dominance: 0,
      startDividendPct: 0.05,
      dominanceBonus: 0,
    }
    const base = deepFreeze({ ...initialState(config, 1), owned: { 'bun-tray': 20 }, location: 1, conquered: [won] })
    const now = derive(base, ctx)
    const best = mul(now.incomeBeforeEvents, fromNumber(10))
    const raised = derive(deepFreeze({ ...base, highestIncome: best }), ctx)
    expect(toNumber(raised.dividends[0]!.upgradeCost)).toBeCloseTo(toNumber(now.dividends[0]!.upgradeCost) * 10, 6)
    expect(raised.incomeBeforeEvents).toEqual(now.incomeBeforeEvents)
    expect(derive(base, ctx).dividends[0]!.upgradeCost).toEqual(now.dividends[0]!.upgradeCost)
  })

  // Issue #143: one figure for the prices that read the best income, and the line the Upgrades tab shows.
  it('exposes the best income the prices read', () => {
    const derive = createDerive(config)
    const base = deepFreeze({ ...initialState(config, 1), owned: { 'bun-tray': 20 } })
    const now = derive(base, ctx).incomeBeforeEvents
    expect(derive(base, ctx).bestIncome).toEqual(now)
    const savedBestHigher = deepFreeze({ ...base, highestIncome: mul(now, fromNumber(10)) })
    expect(derive(savedBestHigher, ctx).bestIncome).toEqual(savedBestHigher.highestIncome)
    const savedBestLower = deepFreeze({ ...base, highestIncome: mul(now, fromNumber(0.1)) })
    expect(derive(savedBestLower, ctx).bestIncome).toEqual(now)
    // A rival event or a Food critic's boost scales the income after the best income is taken, so neither moves it.
    const event = {
      id: 'e',
      target: 'yours' as const,
      multiplier: 0.5,
      counterFactor: 0.1,
      counter: ZERO,
      startedAt: 0,
      endsAt: 9,
    }
    const boost = { multiplier: 2, endsAt: 30 }
    for (const moved of [{ activeEvent: event }, { customerBoost: boost }]) {
      expect(derive(deepFreeze({ ...savedBestLower, ...moved }), ctx).bestIncome).toEqual(now)
      expect(derive(deepFreeze({ ...savedBestHigher, ...moved }), ctx).bestIncome).toEqual(
        savedBestHigher.highestIncome,
      )
    }
    const boosted = derive(deepFreeze({ ...savedBestLower, customerBoost: boost }), ctx)
    expect(boosted.nightShift.cost).toEqual(derive(savedBestLower, ctx).nightShift.cost)
  })

  it('serves a fresh result when only the pending boost differs on an unchanged revision', () => {
    const derive = createDerive(config)
    const base = deepFreeze({ ...initialState(config, 1), owned: { 'bun-tray': 20 } })
    const plain = derive(base, ctx)
    const boosted = derive(deepFreeze({ ...base, beforeYouGo: { band: 'perfect', fraction: 1 } }), ctx)
    expect(boosted.offlineRate).toBeGreaterThan(plain.offlineRate)
    expect(boosted.offlineCapSeconds).toBeGreaterThan(plain.offlineCapSeconds)
    expect(derive(base, ctx).offlineRate).toBe(plain.offlineRate)
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -0.1, 1.5, '0.8'])(
    'refuses a pending boost whose fraction is %s, as a corrupt Night Shift level is refused',
    (fraction) => {
      const derive = createDerive(config)
      const base = deepFreeze({ ...initialState(config, 1), owned: { 'bun-tray': 20 } })
      const bad = deepFreeze({ ...base, beforeYouGo: { band: 'perfect', fraction: fraction as number } })
      expect(() => derive(bad, ctx)).toThrow(StateError)
    },
  )

  it.each([0, 1])('accepts a pending boost whose fraction is exactly %s', (fraction) => {
    const derive = createDerive(config)
    const base = deepFreeze({ ...initialState(config, 1), owned: { 'bun-tray': 20 } })
    expect(() => derive(deepFreeze({ ...base, beforeYouGo: { band: 'bad', fraction } }), ctx)).not.toThrow()
  })

  it('every GameState field is either in the key or documented as not an input', () => {
    const fields = Object.keys(initialState(config, 1)).sort()
    expect([...MEMO_KEY, ...NOT_AN_INPUT].sort()).toEqual(fields)
  })

  it('derive reads only fields in the memo key', () => {
    const read = new Set<string>()
    const real = deepFreeze({ ...initialState(config, 1), owned: { 'bun-tray': 12 }, grillMaster: 3 })
    const spy = new Proxy(real, {
      get: (target, key, receiver) => {
        if (typeof key === 'string') read.add(key)
        return Reflect.get(target, key, receiver)
      },
    })
    createDerive(config)(spy, ctx)
    expect(read.size).toBeGreaterThan(0)
    expect([...read].filter((k) => !MEMO_KEY.includes(k))).toEqual([])
  })
})
