// Story 8.1: the achievement framework, the income bonus and the counters, on a test config (core tests may not import
// src/data, and the shipped list is empty until Story 8.2).
import { describe, expect, it } from 'vitest'
import { ZERO, encodeBig, fromNumber, gt, gte, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { ACHIEVEMENT_EVENT_TYPES, ConfigError, validateConfig } from '../config/index.ts'
import type { GameConfig } from '../config/index.ts'
import { createCore } from '../index.ts'
import type { Core, GameEvent, GameState } from '../index.ts'
import { restoreRng } from '../rng/index.ts'
import { claimThrough } from '../state/claim-by-band.testing.ts'
import { deepFreeze } from '../state/freeze.ts'

type Achievement = GameConfig['achievements'][number]
const ach = (id: string, condition: Achievement['condition'], extra: Partial<Achievement> = {}): Achievement => ({
  id,
  name: id,
  condition,
  ...extra,
})
const atLeast = (counter: string, threshold: number, id = `${counter}-${threshold}`): Achievement =>
  ach(id, { kind: 'counter', counter, threshold } as Achievement['condition'])

const build = (achievements: Achievement[], balance: Partial<GameConfig['balance']> = {}): Core => {
  const base = tinyConfig()
  return createCore({ ...base, achievements, balance: { ...base.balance, ...balance } })
}
const ctx = { entitlements: new Set<string>() }
const unlockedEvents = (s: GameState) =>
  s.outbox.filter((e): e is Extract<GameEvent, { type: 'achievementUnlocked' }> => e.type === 'achievementUnlocked')
const owning = (core: Core, owned: Record<string, number> = { 'bun-tray': 50 }, patch: Partial<GameState> = {}) => {
  const s = core.initialState(7)
  return deepFreeze({ ...s, time: 400, owned, revision: s.revision + 1, ...patch })
}
const advance = (core: Core, from: GameState, dt: number): GameState => {
  let s = core.step(from, dt, restoreRng(from.rng))
  for (let i = 0; s.pending > 0 && i < 10_000; i++) s = core.step(s, 0, restoreRng(s.rng))
  return s
}
// One counted click, with a token in the bucket whatever the cap would allow.
const tap = (core: Core, s: GameState): GameState =>
  core.apply(deepFreeze({ ...s, clickTokens: 2, clickTokenAt: s.time }), { type: 'click' })

describe('AC1: the config lists achievements with an id, a condition and an optional unlock', () => {
  const valid = (achievements: unknown[]) => validateConfig({ ...tinyConfig(), achievements })
  const refused = (achievements: unknown[]): string => {
    try {
      valid(achievements)
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError)
      return (error as Error).message
    }
    throw new Error('expected a ConfigError')
  }

  it('takes a counter condition, an event condition and a feature unlock', () => {
    const list = [
      atLeast('clicks', 10),
      ach('first-buy', { kind: 'event', event: 'buy' }),
      ach('big-fete', { kind: 'event', event: 'regionComplete' }, { unlock: 'bulk-buy' }),
      ach('countered', { kind: 'event', event: 'eventCountered', id: 'rain-shower' }, { unlock: 'auto-counter' }),
    ]
    expect(valid(list).achievements).toEqual(list)
  })

  it('may be empty', () => {
    expect(valid([]).achievements).toEqual([])
  })

  it.each([
    ['an unknown counter', [{ id: 'a', name: 'a', condition: { kind: 'counter', counter: 'shares', threshold: 1 } }]],
    ['a negative threshold', [atLeast('clicks', -1)]],
    ['a threshold that is not finite', [atLeast('clicks', Infinity)]],
    ['a duplicate id', [atLeast('clicks', 1, 'x'), atLeast('clicks', 2, 'x')]],
    ['an unknown event type', [ach('a', { kind: 'event', event: 'nonsense' } as never)]],
    ['a self-referential event', [ach('a', { kind: 'event', event: 'achievementUnlocked' } as never)]],
    [
      'an event id on a type that carries none',
      [ach('a', { kind: 'event', event: 'buy', id: 'rain-shower' } as never)],
    ],
    ['an event id that is not in the config', [ach('a', { kind: 'event', event: 'eventStart', id: 'nope' })]],
    ['an unknown unlock', [ach('a', { kind: 'event', event: 'buy' }, { unlock: 'teleport' } as never)]],
    ['an unknown key', [{ ...atLeast('clicks', 1), bonus: 5 }]],
    ['an id that is not kebab-case', [atLeast('clicks', 1, 'Not Kebab')]],
  ])('refuses %s', (_name, list) => {
    expect(refused(list as unknown[])).toMatch(/achievements/)
  })
})

describe('AC2: a condition that becomes true unlocks once', () => {
  it('stores the id, raises achievementUnlocked with the id, and bumps the revision', () => {
    const core = build([atLeast('clicks', 3, 'three-clicks')])
    let s = owning(core, {})
    s = tap(core, { ...s, time: 1 })
    s = tap(core, { ...s, time: 2 })
    expect(s.achievements).toEqual([])
    expect(unlockedEvents(s)).toEqual([])
    const before = s.revision
    s = tap(core, { ...s, time: 3 })
    expect(s.achievements).toEqual(['three-clicks'])
    expect(unlockedEvents(s)).toEqual([{ type: 'achievementUnlocked', at: 3, id: 'three-clicks' }])
    expect(s.revision).toBeGreaterThan(before)
  })

  it('unlocks once: more progress adds no second id and no second event', () => {
    const core = build([atLeast('clicks', 1, 'one-click')])
    let s = tap(core, owning(core, {}))
    const once = s
    for (let i = 0; i < 4; i++) s = tap(core, { ...s, time: s.time + 1 })
    expect(s.achievements).toEqual(['one-click'])
    expect(unlockedEvents(s)).toHaveLength(1)
    expect(unlockedEvents(once)).toHaveLength(1)
  })

  it('is evaluated after a step that moved a Cash total, and an unlock of several keeps config order', () => {
    const core = build([atLeast('cashEarned', 100, 'b-hundred'), atLeast('cashEarned', 50, 'a-fifty')])
    const s0 = owning(core)
    const s = advance(core, s0, 20)
    expect(toNumber(s.cashEarned)).toBeGreaterThanOrEqual(100)
    expect(s.achievements).toEqual(['b-hundred', 'a-fifty'])
    expect(unlockedEvents(s).map((e) => e.id)).toEqual(['b-hundred', 'a-fifty'])
  })

  it('does not unlock one tick below the threshold', () => {
    const core = build([atLeast('cashEarned', 1000, 'thousand')])
    const s = advance(core, owning(core), 10)
    expect(toNumber(s.cashEarned)).toBeLessThan(1000)
    expect(s.achievements).toEqual([])
  })

  it('unlocks on an event condition when the action raises that event, and not on another', () => {
    const core = build([
      ach('first-buy', { kind: 'event', event: 'buy' }),
      ach('a-win', { kind: 'event', event: 'win' }),
    ])
    const s = core.apply(deepFreeze({ ...owning(core, {}), cash: fromNumber(100) }), { type: 'buy', item: 'bun-tray' })
    expect(s.achievements).toEqual(['first-buy'])
  })

  it('unlocks on regionComplete raised by the win check inside the same action', () => {
    // A tiny rival, so one more tray tips the share over the threshold.
    const core = build([ach('fete', { kind: 'event', event: 'regionComplete' }, { unlock: 'bulk-buy' })], {
      RIVAL_REGION_BASE: 0.1,
      RIVAL_LIMIT_RATIO: 100,
      RIVAL_GROWTH: 0.01,
    })
    const rich = owning(core, { 'bun-tray': 50 }, { cash: fromNumber(1e9), arrivedAt: 400 })
    const s = core.apply(rich, { type: 'buy', item: 'bun-tray' })
    expect(s.endOfSlice).toBe(true)
    expect(s.achievements).toEqual(['fete'])
  })

  it('matches an event id: eventCountered for the named event only', () => {
    const event = {
      id: 'rain-shower',
      target: 'rival' as const,
      multiplier: 1.5,
      counterFactor: 1e-6,
      counter: ZERO,
      startedAt: 0,
      endsAt: 100,
    }
    const hit = build([ach('rain', { kind: 'event', event: 'eventCountered', id: 'rain-shower' })])
    const miss = build([ach('fish', { kind: 'event', event: 'eventCountered', id: 'fish-friday-rush' })])
    for (const [core, expected] of [
      [hit, ['rain']],
      [miss, []],
    ] as const) {
      const s = tap(core, owning(core, { 'bun-tray': 20 }, { activeEvent: event }))
      expect(s.eventsCountered).toBe(1)
      expect(s.achievements).toEqual(expected)
    }
  })

  it('is evaluated when a state loads, so a config that gained an achievement unlocks it', () => {
    const old = build([])
    const saved = old.save.encode(owning(old, {}, { clicks: 9 }), { gameVersion: '0.0.0', savedAt: 1, highWater: 1 })
    const grown = build([atLeast('clicks', 5, 'five-clicks')])
    const loaded = grown.save.decode(saved).state
    expect(loaded.achievements).toEqual(['five-clicks'])
    expect(unlockedEvents(loaded)).toHaveLength(1)
  })

  it('lets an unlock lift income enough to win in the same call', () => {
    const core = build([atLeast('clicks', 1, 'one')], { ACHIEVEMENT_BONUS: 1000 })
    const s0 = owning(core, { 'bun-tray': 30 }, { time: 0, arrivedAt: 0 })
    expect(core.rival.share(s0, ctx)).toBeLessThan(core.config.balance.WIN_THRESHOLD)
    const s = tap(core, s0)
    expect(s.achievements).toEqual(['one'])
    expect(s.win).not.toBeNull()
  })
})

describe('AC3: the bonus is additive, 1 + n * ACHIEVEMENT_BONUS', () => {
  const core = build([atLeast('clicks', 1, 'a'), atLeast('clicks', 2, 'b'), atLeast('clicks', 3, 'c')])
  const at = (n: number): GameState =>
    owning(core, { 'bun-tray': 10, 'condiment-station': 4 }, { achievements: ['a', 'b', 'c'].slice(0, n) })
  const income = (n: number) => toNumber(core.derive(at(n), ctx).incomePerSecond)

  it('scales income by 1, 1.01 and 1.03 for none, one and three', () => {
    expect(income(1) / income(0)).toBeCloseTo(1.01, 12)
    expect(income(3) / income(0)).toBeCloseTo(1.03, 12)
    expect(core.derive(at(3), ctx).achievementMultiplier).toBeCloseTo(1.03, 12)
    expect(core.derive(at(0), ctx).achievementMultiplier).toBe(1)
  })

  it('is never multiplied: three give 1.03, not 1.01 cubed', () => {
    expect(Math.abs(income(3) / income(0) - 1.01 ** 3)).toBeGreaterThan(1e-5)
  })

  it('lifts the click share and offline credit, and leaves the flat part of a click alone', () => {
    const flat = core.config.balance.CLICK_FLAT
    const shareOf = (n: number) => toNumber(core.derive(at(n), ctx).clickValue) - flat
    expect(shareOf(3) / shareOf(0)).toBeCloseTo(1.03, 9)
    const away = (n: number) => toNumber(core.settleOffline(at(n), 3600).summary.cashEarned)
    expect(away(3) / away(0)).toBeCloseTo(1.03, 9)
  })

  it('lifts dividends with the location income they are a share of', () => {
    const conquered = [
      {
        region: 0,
        location: 0,
        peakShare: 0.97,
        secondsHeld: 30,
        dominance: 0.4,
        startDividendPct: 0.05,
        dominanceBonus: 0,
      },
    ]
    const multi = createCore({
      ...tinyConfig(),
      achievements: [atLeast('clicks', 1, 'a')],
      regions: [
        {
          ...tinyConfig().regions[0]!,
          locations: ['one', 'two'].map((id) => ({ id, name: id, rivalName: `Batterside ${id}`, rivalGrowthScale: 1 })),
        },
      ],
    })
    const base = owning(multi, { 'bun-tray': 20 }, { location: 1, conquered })
    const with1 = deepFreeze({ ...base, achievements: ['a'] })
    const d0 = multi.derive(base, ctx)
    const d1 = multi.derive(with1, ctx)
    expect(gt(d0.dividendIncome, ZERO)).toBe(true)
    expect(toNumber(d1.dividendIncome) / toNumber(d0.dividendIncome)).toBeCloseTo(1.01, 12)
  })

  it('is exactly 1 with the shipped-style empty list and a state that has none', () => {
    const empty = build([])
    expect(empty.derive(owning(empty), ctx).achievementMultiplier).toBe(1)
  })
})

describe('AC4: a Move on keeps achievements and counters', () => {
  const multi = (): Core => {
    const base = tinyConfig()
    return createCore({
      ...base,
      achievements: [atLeast('clicks', 1, 'a')],
      regions: [
        {
          ...base.regions[0]!,
          locations: ['one', 'two'].map((id) => ({ id, name: id, rivalName: `Batterside ${id}`, rivalGrowthScale: 1 })),
        },
      ],
    })
  }

  it('keeps the unlocked ids and every counter, and the cash reset does not touch them', () => {
    const core = multi()
    const s = deepFreeze({
      ...owning(core),
      achievements: ['a'],
      clicks: 12,
      eventsCountered: 3,
      customersServed: 4,
      cashEarned: fromNumber(5000),
      highestIncome: fromNumber(77),
      sharesEarned: fromNumber(9),
      win: { heldSince: 300, peakShare: 0.97 },
    })
    const moved = core.apply(s, { type: 'moveOn' })
    expect(moved.location).toBe(1)
    expect(moved.achievements).toEqual(['a'])
    expect([moved.clicks, moved.eventsCountered, moved.customersServed]).toEqual([12, 3, 4])
    expect(toNumber(moved.cashEarned)).toBe(5000)
    expect(toNumber(moved.highestIncome)).toBe(77)
    expect(toNumber(moved.sharesEarned)).toBe(9)
    expect(moved.conquered).toHaveLength(1)
  })
})

describe('AC5: the counters', () => {
  const core = build([])

  it('start at zero in a new game, with no achievement unlocked', () => {
    const s = core.initialState(1)
    expect(s.achievements).toEqual([])
    expect([s.customersServed, encodeBig(s.cashEarned), encodeBig(s.highestIncome)]).toEqual([
      0,
      encodeBig(ZERO),
      encodeBig(ZERO),
    ])
  })

  it('count Cash from income over a step, clicks and the welcome-back x2, and never START_CASH or a spend', () => {
    const s0 = owning(core, { 'bun-tray': 50 })
    const income = toNumber(core.derive(s0, ctx).incomePerSecond)
    const stepped = advance(core, s0, 10)
    expect(toNumber(stepped.cashEarned)).toBeCloseTo(income * 10, 6)
    const click = toNumber(core.derive(stepped, ctx).clickValue)
    const clicked = tap(core, stepped)
    expect(toNumber(clicked.cashEarned) - toNumber(stepped.cashEarned)).toBeCloseTo(click, 6)
    const bought = core.apply(deepFreeze({ ...clicked, cash: fromNumber(1000) }), { type: 'buy', item: 'bun-tray' })
    expect(toNumber(bought.cashEarned)).toBe(toNumber(clicked.cashEarned))
    const away = core.settleOffline(clicked, 3600).state
    const claimed = claimThrough(core, away, 'welcomeBack', 'perfect').state
    expect(toNumber(claimed.cashEarned) - toNumber(away.cashEarned)).toBeCloseTo(
      toNumber(away.welcomeBack!.summary.cashEarned) * core.config.balance.MINIGAME_REWARD_CAP,
      6,
    )
  })

  it('track the highest income per second, which does not fall when income does', () => {
    const s = core.apply(deepFreeze({ ...owning(core, {}), cash: fromNumber(1e6) }), { type: 'buy', item: 'bun-tray' })
    const income = toNumber(core.derive(s, ctx).incomeBeforeEvents)
    expect(income).toBeGreaterThan(0)
    expect(toNumber(s.highestIncome)).toBeCloseTo(income, 9)
    const sold = deepFreeze({ ...s, owned: {}, revision: s.revision + 1 })
    expect(toNumber(core.checkWin(sold).highestIncome)).toBeCloseTo(income, 9)
  })

  it('track the income before rival events, so a running event of yours neither raises nor lowers the record', () => {
    const base = owning(core, { 'bun-tray': 20 }, { time: 400 })
    const event = {
      id: core.config.events[0]!.id,
      target: 'yours' as const,
      multiplier: 3,
      counterFactor: 0.15,
      counter: ZERO,
      startedAt: 390,
      endsAt: 500,
    }
    const running = deepFreeze({ ...base, activeEvent: event })
    const d = core.derive(running, ctx)
    expect(toNumber(d.incomePerSecond)).toBeGreaterThan(toNumber(d.incomeBeforeEvents) * 1.5)
    const seen = core.checkWin(running)
    expect(encodeBig(seen.highestIncome)).toBe(encodeBig(d.incomeBeforeEvents))
  })

  it('an offline settle advances the Cash and Shares totals and not clicks, events countered or highest income', () => {
    const s = deepFreeze({
      ...core.checkWin(owning(core, { 'bun-tray': 50 }, { clicks: 5, eventsCountered: 2, conquered: [record()] })),
    })
    const { state, summary } = core.settleOffline(s, 3600)
    expect(gt(summary.cashEarned, ZERO)).toBe(true)
    expect(toNumber(state.cashEarned) - toNumber(s.cashEarned)).toBeCloseTo(toNumber(summary.cashEarned), 6)
    expect(toNumber(state.sharesEarned) - toNumber(s.sharesEarned)).toBeCloseTo(toNumber(summary.sharesEarned), 12)
    expect([state.clicks, state.eventsCountered, state.customersServed]).toEqual([5, 2, 0])
    expect(encodeBig(state.highestIncome)).toBe(encodeBig(s.highestIncome))
  })

  it('an offline settle unlocks a Cash-total achievement, and never records a win', () => {
    const c = build([atLeast('cashEarned', 1000, 'rich')], { ACHIEVEMENT_BONUS: 1000 })
    const s = owning(c, { 'bun-tray': 30 }, { time: 0, arrivedAt: 0 })
    expect(s.win).toBeNull()
    const { state } = c.settleOffline(s, 3600)
    expect(state.achievements).toEqual(['rich'])
    expect(unlockedEvents(state)).toHaveLength(1)
    expect(state.win).toBeNull()
  })

  // Each counter reads its own field: just below the threshold nothing unlocks, at it the achievement does.
  const record = () => ({
    region: 0,
    location: 0,
    peakShare: 0.97,
    secondsHeld: 30,
    dominance: 0.4,
    startDividendPct: 0.05,
    dominanceBonus: 0,
  })
  const cases: [string, (n: number) => Partial<GameState>][] = [
    ['clicks', (n) => ({ clicks: n })],
    ['eventsCountered', (n) => ({ eventsCountered: n })],
    ['customersServed', (n) => ({ customersServed: n })],
    ['cashEarned', (n) => ({ cashEarned: fromNumber(n) })],
    ['sharesEarned', (n) => ({ sharesEarned: fromNumber(n), shares: ZERO })],
    ['highestIncomePerSecond', (n) => ({ highestIncome: fromNumber(n) })],
  ]
  it.each(cases)('%s unlocks at its threshold and not a hair below', (counter, patch) => {
    const c = build([atLeast(counter, 5, 'x')])
    expect(c.checkWin(owning(c, {}, patch(4.999999))).achievements).toEqual([])
    expect(c.checkWin(owning(c, {}, patch(5))).achievements).toEqual(['x'])
  })

  it('locationsConquered counts the conquered records', () => {
    const c = build([atLeast('locationsConquered', 1, 'x')])
    expect(c.checkWin(owning(c, {})).achievements).toEqual([])
    expect(c.checkWin(owning(c, {}, { conquered: [record()] })).achievements).toEqual(['x'])
  })

  it('reads sharesEarned, so spending Shares on the Franchise never takes an unlock back', () => {
    const c = build([atLeast('sharesEarned', 100, 'x')])
    const spent = owning(c, {}, { sharesEarned: fromNumber(150), shares: fromNumber(10) })
    expect(c.checkWin(spent).achievements).toEqual(['x'])
  })

  it('never decrease over a long run of mixed play, to the one-ulp Big rounding, and the run does advance them', () => {
    const c = build([atLeast('cashEarned', 1e4, 'x')])
    const start = owning(c, { 'bun-tray': 40 }, { conquered: [record()] })
    let s = start
    const keys = ['cashEarned', 'sharesEarned', 'highestIncome'] as const
    for (let i = 0; i < 60; i++) {
      const before = s
      s = i % 3 === 0 ? advance(c, s, 37) : i % 3 === 1 ? tap(c, s) : c.settleOffline(s, 500).state
      for (const key of keys) expect(gte(s[key], fromNumber(toNumber(before[key]) * (1 - 1e-12)))).toBe(true)
      expect(s.clicks).toBeGreaterThanOrEqual(before.clicks)
      expect(s.achievements.length).toBeGreaterThanOrEqual(before.achievements.length)
    }
    for (const key of keys) expect(gt(s[key], start[key])).toBe(true)
    expect(s.clicks).toBeGreaterThan(start.clicks)
    expect(s.achievements).toEqual(['x'])
  })
})

describe('review patches (Story 8.1)', () => {
  it('chains: an unlock that lifts income into a win unlocks the achievement waiting for that win', () => {
    const core = build([atLeast('clicks', 1, 'a'), ach('b', { kind: 'event', event: 'win' })], {
      ACHIEVEMENT_BONUS: 1000,
    })
    const s0 = owning(core, { 'bun-tray': 30 }, { time: 0, arrivedAt: 0 })
    expect(core.rival.share(s0, ctx)).toBeLessThan(core.config.balance.WIN_THRESHOLD)
    expect(tap(core, s0).achievements).toEqual(['a', 'b'])
  })

  it('unlocks on an event raised by a boundary inside a step, dated at the boundary and not at the step end', () => {
    const base = tinyConfig()
    const core = createCore({
      ...base,
      events: [base.events[0]!],
      achievements: [ach('rush', { kind: 'event', event: 'eventStart', id: 'fish-friday-rush' })],
    })
    const open = core.apply(core.initialState(1), { type: 'setAttention', on: true })
    const s0 = advance(core, deepFreeze({ ...open, owned: { 'bun-tray': 20 } }), 0)
    const at = s0.boundaries.find((b) => b.kind === 'eventStart')!.at
    const s = advance(core, s0, at - s0.time + 5)
    expect(s.achievements).toEqual(['rush'])
    expect(unlockedEvents(s)).toEqual([{ type: 'achievementUnlocked', at, id: 'rush' }])
  })

  it('unlocked(state, feature) is true only once an achievement that grants the feature is held', () => {
    const core = build([
      atLeast('clicks', 1, 'plain'),
      ach('fete', { kind: 'event', event: 'regionComplete' }, { unlock: 'bulk-buy' }),
    ])
    const none = owning(core, {})
    expect(core.achievements.unlocked(none, 'bulk-buy')).toBe(false)
    const plain = deepFreeze({ ...none, achievements: ['plain'] })
    expect(core.achievements.unlocked(plain, 'bulk-buy')).toBe(false)
    const fete = deepFreeze({ ...none, achievements: ['fete'] })
    expect(core.achievements.unlocked(fete, 'bulk-buy')).toBe(true)
    expect(core.achievements.unlocked(fete, 'auto-counter')).toBe(false)
  })

  it('an offline settle leaves highestIncome behind even when it unlocks, and the next action catches it up', () => {
    const c = build([atLeast('cashEarned', 1000, 'rich')], { ACHIEVEMENT_BONUS: 1000 })
    const s = owning(c, { 'bun-tray': 30 }, { time: 0, arrivedAt: 0 })
    const { state } = c.settleOffline(s, 3600)
    expect(state.achievements).toEqual(['rich'])
    expect(encodeBig(state.highestIncome)).toBe(encodeBig(ZERO))
    const caught = c.checkWin(state)
    expect(toNumber(caught.highestIncome)).toBeCloseTo(toNumber(c.derive(caught, ctx).incomeBeforeEvents), 9)
  })

  it('counts every click of a train exactly as it pays it, and not the Float gift or a spend', () => {
    const c = build([], { CLICK_BURST: 5 })
    const s = owning(c, { 'bun-tray': 10 }, { clickTokens: 5, clickTokenAt: 400 })
    const clicked = c.apply(s, { type: 'clickBatch', count: 4, window: 0 })
    expect(clicked.clicks).toBe(4)
    expect(toNumber(clicked.cashEarned)).toBeCloseTo(toNumber(clicked.cash) - toNumber(s.cash), 9)
    const base = tinyConfig()
    const two = createCore({
      ...base,
      regions: [
        {
          ...base.regions[0]!,
          locations: ['one', 'two'].map((id) => ({ id, name: id, rivalName: `Batterside ${id}`, rivalGrowthScale: 1 })),
        },
      ],
    })
    const won = deepFreeze({
      ...owning(two, { 'bun-tray': 20 }, { franchiseLevels: { 'float-in-the-till': 3 } }),
      win: { heldSince: 300, peakShare: 0.97 },
    })
    const moved = two.apply(won, { type: 'moveOn' })
    expect(toNumber(moved.cash)).toBeGreaterThan(two.config.balance.START_CASH)
    expect(toNumber(moved.cashEarned)).toBe(0)
  })

  it('lists every core event an achievement can wait for, apart from its own', () => {
    const everyType: Record<GameEvent['type'], true> = {
      click: true,
      buy: true,
      milestone: true,
      win: true,
      customerArrived: true,
      regionComplete: true,
      eventStart: true,
      eventCountered: true,
      eventExpired: true,
      achievementUnlocked: true,
      toast: true,
      beforeMoveOn: true,
    }
    expect([...ACHIEVEMENT_EVENT_TYPES].sort()).toEqual(
      Object.keys(everyType)
        .filter((type) => type !== 'achievementUnlocked')
        .sort(),
    )
  })

  it('caps an achievement id at the 64 characters a save holds, and a 64-character id round-trips', () => {
    const long = `a${'b'.repeat(63)}`
    const tooLong = `${long}c`
    expect(() => validateConfig({ ...tinyConfig(), achievements: [atLeast('clicks', 1, tooLong)] })).toThrow(
      ConfigError,
    )
    const c = build([atLeast('clicks', 1, long)])
    const state = deepFreeze({ ...owning(c, {}), achievements: [long] })
    const text = c.save.encode(state, { gameVersion: '0.0.0', savedAt: 1, highWater: 1 })
    expect(c.save.decode(text).state.achievements).toEqual([long])
  })

  it('keeps the welcome-back summary to the absence alone: an offline unlock lifts the returned state, not shareAfter', () => {
    const c = build([atLeast('cashEarned', 1000, 'rich')], { ACHIEVEMENT_BONUS: 1000 })
    const s = owning(c, { 'bun-tray': 30 }, { time: 0, arrivedAt: 0 })
    const { state, summary } = c.settleOffline(s, 3600)
    expect(state.achievements).toEqual(['rich'])
    expect(summary.shareAfter).toBeLessThanOrEqual(summary.shareBefore)
    expect(c.rival.share(state, ctx)).toBeGreaterThan(summary.shareBefore)
    expect(c.rival.share(state, ctx)).toBeGreaterThan(summary.shareAfter)
  })

  it('counts a location as conquered at Move on, not at the win, except at the last location of a region', () => {
    const base = tinyConfig()
    const two = createCore({
      ...base,
      achievements: [atLeast('locationsConquered', 1, 'c')],
      regions: [
        {
          ...base.regions[0]!,
          locations: ['one', 'two'].map((id) => ({ id, name: id, rivalName: `Batterside ${id}`, rivalGrowthScale: 1 })),
        },
      ],
    })
    const won = deepFreeze({ ...owning(two, { 'bun-tray': 20 }), win: { heldSince: 300, peakShare: 0.97 } })
    expect(two.checkWin(won).conquered).toHaveLength(0)
    expect(two.checkWin(won).achievements).toEqual([])
    const moved = two.apply(won, { type: 'moveOn' })
    expect(moved.conquered).toHaveLength(1)
    expect(moved.achievements).toEqual(['c'])
  })

  it('lifts the rival share with each unlock, because the bonus feeds the income the share is read from', () => {
    const c = build([atLeast('clicks', 1, 'a'), atLeast('clicks', 2, 'b')], { ACHIEVEMENT_BONUS: 0.5 })
    const none = owning(c, { 'bun-tray': 30 }, { time: 0, arrivedAt: 0 })
    const one = deepFreeze({ ...none, achievements: ['a'], revision: none.revision + 1 })
    const two = deepFreeze({ ...none, achievements: ['a', 'b'], revision: none.revision + 2 })
    const shares = [none, one, two].map((x) => c.rival.share(x, ctx))
    expect(shares[1]).toBeGreaterThan(shares[0]!)
    expect(shares[2]).toBeGreaterThan(shares[1]!)
  })
})
