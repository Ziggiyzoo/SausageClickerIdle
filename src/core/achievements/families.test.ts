// Story 8.4: generated achievement families, on a test config (core tests may not import src/data; the shipped families
// are checked in src/sim/families.test.ts).
import { describe, expect, it } from 'vitest'
import { fromNumber, fromString, mul, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { ConfigError, validateConfig } from '../config/index.ts'
import type { GameConfig } from '../config/index.ts'
import { MAX_SETTLE_ROUNDS, createCore } from '../index.ts'
import type { Core, GameEvent, GameState } from '../index.ts'
import { restoreRng } from '../rng/index.ts'
import { crossedBy, thresholdOf } from './families.ts'
import { deepFreeze } from '../state/freeze.ts'

type Family = GameConfig['families'][number]
const family = (
  id: string,
  counter: Family['counter'],
  base: number,
  step: number,
  names = ['One', 'Two'],
): Family => ({
  id,
  name: id,
  counter,
  base,
  step,
  names,
})
const CLICKS = family('clicks', 'clicks', 10, 10, ['Tap', 'Tap Tap', 'Tap Tap Tap'])
const CASH = family('cash', 'cashEarned', 1e6, 1000)
const COUNTERED = family('countered', 'eventsCountered', 3, 2)

const build = (families: Family[], achievements: GameConfig['achievements'] = []): Core =>
  createCore({ ...tinyConfig(), families, achievements })
const base = (core: Core, patch: Partial<GameState> = {}): GameState => {
  const s = core.initialState(7)
  return deepFreeze({ ...s, time: 400, revision: s.revision + 1, ...patch })
}
const unlockedEvents = (s: GameState) =>
  s.outbox.filter((e): e is Extract<GameEvent, { type: 'achievementUnlocked' }> => e.type === 'achievementUnlocked')
const counts = (s: GameState) => s.familyCounts

describe('AC1: threshold n is base * step^n, from n = 0, read from the family own config', () => {
  const core = build([CLICKS, CASH])

  it.each([
    ['clicks', 0, 10],
    ['clicks', 1, 100],
    ['clicks', 3, 10_000],
    ['cash', 0, 1e6],
    ['cash', 1, 1e9],
    ['cash', 2, 1e12],
  ])('%s threshold %i is %d', (id, n, expected) => {
    expect(toNumber(core.achievements.generated(id, n).threshold)).toBeCloseTo(expected, 6)
  })

  it('takes a different base and step from each family, not one shared pair', () => {
    const odd = build([family('odd', 'clicks', 5, 2)])
    expect([0, 1, 2, 3].map((n) => toNumber(odd.achievements.generated('odd', n).threshold))).toEqual([5, 10, 20, 40])
  })
})

describe('AC2: a family names its counter and its constants as keys, and the config refuses a bad one', () => {
  const refused = (families: unknown[]): string => {
    try {
      validateConfig({ ...tinyConfig(), families })
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError)
      return (error as Error).message
    }
    throw new Error('expected a ConfigError')
  }

  it('accepts a family list and keeps it in order', () => {
    const list = [CLICKS, CASH]
    expect(validateConfig({ ...tinyConfig(), families: list }).families).toEqual(list)
  })

  it('may be empty', () => {
    expect(validateConfig({ ...tinyConfig(), families: [] }).families).toEqual([])
  })

  it.each([
    ['a step of 1, which never advances', { ...CLICKS, step: 1 }, 'families.0.step'],
    ['a step under the 1.01 floor', { ...CLICKS, step: 1.001 }, 'families.0.step'],
    ['an empty family name', { ...CLICKS, name: '' }, 'families.0.name'],
    ['an empty pool name', { ...CLICKS, names: ['Tap', ''] }, 'families.0.names.1'],
    ['a step under 1', { ...CLICKS, step: 0.5 }, 'families.0.step'],
    ['a base of 0', { ...CLICKS, base: 0 }, 'families.0.base'],
    ['a negative base', { ...CLICKS, base: -5 }, 'families.0.base'],
    ['an unknown counter', { ...CLICKS, counter: 'shares' }, 'families.0.counter'],
    ['Grill Master level, which Move on resets', { ...CLICKS, counter: 'grillMasterLevel' }, 'families.0.counter'],
    ['an empty name pool', { ...CLICKS, names: [] }, 'families.0.names'],
    ['a stray key', { ...CLICKS, extra: 1 }, 'families.0'],
    [
      'the id "constructor", which a counts record would read as a function',
      { ...CLICKS, id: 'constructor' },
      'families.0.id',
    ],
    ['a step that is not finite', { ...CLICKS, step: Number.POSITIVE_INFINITY }, 'families.0.step'],
  ])('refuses %s with its path', (_name, bad, path) => {
    expect(refused([bad])).toContain(path)
  })

  it('refuses two families with one id', () => {
    expect(refused([CLICKS, { ...CASH, id: 'clicks' }])).toContain('families.1.id')
  })

  it('refuses a hand-made id in the generated form: the id pattern has no colon, which keeps the id spaces apart', () => {
    try {
      build([CLICKS], [{ id: 'family:clicks:0', name: 'x', condition: { kind: 'endOfSlice' } }])
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError)
      expect((error as Error).message).toContain('achievements.0.id')
      return
    }
    throw new Error('expected a ConfigError')
  })

  it('refuses a whole-number family whose base is not whole', () => {
    expect(refused([{ ...CLICKS, base: 2.5 }])).toContain('families.0.base')
  })
})

describe('AC3: every crossed threshold unlocks and pays ACHIEVEMENT_BONUS each', () => {
  const core = build([CLICKS, COUNTERED])

  it('holds no unlock below the first threshold', () => {
    const s = core.checkWin(base(core, { clicks: 9 }))
    expect(counts(s)).toEqual({})
    expect(unlockedEvents(s)).toEqual([])
  })

  it('unlocks the first at the base exactly, and not before', () => {
    expect(counts(core.checkWin(base(core, { clicks: 10 })))).toEqual({ clicks: 1 })
  })

  it('unlocks every threshold a jump crosses in one evaluation, in order, one event each', () => {
    const s = core.checkWin(base(core, { clicks: 100_000 }))
    expect(counts(s)).toEqual({ clicks: 5 })
    expect(unlockedEvents(s).map((e) => e.id)).toEqual([0, 1, 2, 3, 4].map((n) => `family:clicks:${n}`))
  })

  it('pays ACHIEVEMENT_BONUS for each: the multiplier counts the family unlocks', () => {
    const { ACHIEVEMENT_BONUS } = core.config.balance
    const s = core.checkWin(base(core, { clicks: 1000, owned: { 'bun-tray': 5 } }))
    expect(counts(s)).toEqual({ clicks: 3 })
    expect(core.derive(s, core.context()).achievementMultiplier).toBeCloseTo(1 + 3 * ACHIEVEMENT_BONUS, 12)
  })

  it('counts the hand-made unlocks and every family count together in the bonus', () => {
    const withHand = build(
      [CLICKS, COUNTERED],
      [
        { id: 'a', name: 'A', condition: { kind: 'counter', counter: 'clicks', threshold: 1 } },
        { id: 'b', name: 'B', condition: { kind: 'counter', counter: 'clicks', threshold: 2 } },
      ],
    )
    const s = withHand.checkWin(base(withHand, { clicks: 1000, eventsCountered: 6 }))
    expect(s.achievements).toEqual(['a', 'b'])
    expect(counts(s)).toEqual({ clicks: 3, countered: 2 })
    const { ACHIEVEMENT_BONUS } = withHand.config.balance
    expect(withHand.derive(s, withHand.context()).achievementMultiplier).toBeCloseTo(1 + 7 * ACHIEVEMENT_BONUS, 12)
  })

  it('raises income with each unlock, additively and never multiplied', () => {
    const plain = build([])
    const owned = { 'bun-tray': 5 }
    const none = plain.derive(base(plain, { clicks: 1000, owned }), plain.context())
    const three = core.derive(core.checkWin(base(core, { clicks: 1000, owned })), core.context())
    expect(toNumber(three.incomePerSecond) / toNumber(none.incomePerSecond)).toBeCloseTo(
      1 + 3 * core.config.balance.ACHIEVEMENT_BONUS,
      9,
    )
  })

  it('does not pay twice: evaluating the same state again changes nothing', () => {
    const once = core.checkWin(base(core, { clicks: 1000 }))
    const again = core.checkWin(once)
    expect(counts(again)).toEqual({ clicks: 3 })
    expect(unlockedEvents(again)).toHaveLength(3)
    expect(again.revision).toBe(once.revision)
  })

  it('unlocks the next threshold later, one more, when the counter grows', () => {
    const once = core.checkWin(base(core, { clicks: 1000 }))
    const later = core.checkWin(deepFreeze({ ...once, clicks: 10_000 }))
    expect(counts(later)).toEqual({ clicks: 4 })
    expect(
      unlockedEvents(later)
        .map((e) => e.id)
        .slice(-1),
    ).toEqual(['family:clicks:3'])
  })

  it('evaluates again after a family unlock: its bonus can reach another family threshold', () => {
    const chain = build([family('clicks', 'clicks', 10, 10), family('income', 'highestIncomePerSecond', 1, 1.05)])
    const s = chain.checkWin(base(chain, { clicks: 100_000, owned: { 'bun-tray': 5 } }))
    const d = chain.derive(s, chain.context())
    const income = chain.config.families.find((f) => f.id === 'income')!
    // Every threshold the final income reaches is held, computed apart from the stored count: nothing waits for the next action.
    expect(s.familyCounts.income).toBe(crossedBy(income, d.incomeBeforeEvents))
    const first = chain.derive(base(chain, { clicks: 0, owned: { 'bun-tray': 5 } }), chain.context()).incomeBeforeEvents
    expect(s.familyCounts.income).toBeGreaterThan(crossedBy(income, first))
    expect(toNumber(s.highestIncome)).toBeCloseTo(toNumber(d.incomeBeforeEvents), 9)
  })

  it('runs each family on its own counter', () => {
    const s = core.checkWin(base(core, { clicks: 10, eventsCountered: 12 }))
    expect(counts(s)).toEqual({ clicks: 1, countered: 3 })
  })

  it('never writes a generated id into the stored achievements list', () => {
    const s = core.checkWin(base(core, { clicks: 100_000 }))
    expect(s.achievements).toEqual([])
  })

  it('reads Cash earned, Shares earned and the highest income as Big counters', () => {
    const big = build([
      CASH,
      family('shares', 'sharesEarned', 1e3, 1000),
      family('income', 'highestIncomePerSecond', 1e3, 1000),
    ])
    const s = big.checkWin(
      base(big, {
        cashEarned: fromNumber(2e9),
        sharesEarned: fromNumber(5e3),
        highestIncome: fromNumber(1e3),
      }),
    )
    expect(counts(s)).toEqual({ cash: 2, shares: 1, income: 1 })
  })

  it('reads locations conquered from the records', () => {
    const c = build([family('places', 'locationsConquered', 1, 2)])
    const record = {
      region: 0,
      location: 0,
      peakShare: 0.96,
      secondsHeld: 0,
      dominance: 0.4,
      startDividendPct: 0.05,
      dominanceBonus: 0,
    }
    const s = c.checkWin(base(c, { conquered: [record] }))
    expect(counts(s)).toEqual({ places: 1 })
  })

  it('does not use the held Shares: a Franchise purchase that lowers them takes nothing back', () => {
    const c = build([family('shares', 'sharesEarned', 1e3, 1000)])
    const earned = c.checkWin(base(c, { shares: fromNumber(2000), sharesEarned: fromNumber(2000) }))
    const spent = c.checkWin(deepFreeze({ ...earned, shares: fromNumber(0) }))
    expect(counts(spent)).toEqual({ shares: 1 })
    const none = c.checkWin(base(c, { shares: fromNumber(5000), sharesEarned: fromNumber(10) }))
    expect(counts(none)).toEqual({})
  })
})

describe('crossedBy: the count of thresholds a value has reached', () => {
  const core = build([family('double', 'cashEarned', 1, 2), family('slow', 'cashEarned', 1, 1.01)])
  const earned = (id: string, value: ReturnType<typeof fromNumber>) =>
    core.checkWin(base(core, { cashEarned: value })).familyCounts[id] ?? 0

  it.each([['double'], ['slow']])('%s counts a threshold exactly on it and not a hair below it', (id) => {
    for (const n of [0, 1, 2, 5, 20, 100, 400]) {
      const t = core.achievements.generated(id, n).threshold
      expect(earned(id, t), `${id} at ${n}`).toBe(n + 1)
      if (n > 0) expect(earned(id, fromNumber(toNumber(t) * (1 - 1e-9))), `${id} under ${n}`).toBe(n)
    }
  })

  it('counts exactly from plain-number thresholds, not from thresholdOf', () => {
    const plain = build([family('plain', 'cashEarned', 5, 2)])
    for (let n = 0; n <= 60; n++) {
      const t = 5 * 2 ** n
      const count = (x: number) => plain.checkWin(base(plain, { cashEarned: fromNumber(x) })).familyCounts.plain ?? 0
      // Exactly on a threshold is not asserted: Big pow is inexact for some base and step (deferred-work, Story 8.4).
      expect(count(t * (1 + 1e-9)), `over ${n}`).toBe(n + 1)
      if (n > 0) expect(count(t * (1 - 1e-9)), `under ${n}`).toBe(n)
    }
  })

  it('corrects a logarithm estimate that lands one above the true count', () => {
    // The estimate is 59 for a value a rounding step under threshold 58 of this family; the loop must bring it back to 58.
    const slow = family('slow', 'cashEarned', 1, 1.01)
    expect(crossedBy(slow, mul(thresholdOf(slow, 58), fromNumber(1 - 1e-16)))).toBe(58)
    expect(crossedBy(slow, thresholdOf(slow, 58))).toBe(59)
  })

  it('stops at the largest safe integer for a counter past what a count can hold, and does not hang', () => {
    expect(earned('slow', fromString('1e9000000000000000'))).toBe(Number.MAX_SAFE_INTEGER)
  })
})

describe('AC4: only counters and the unlocked count per family are state; names and thresholds are recomputed', () => {
  const core = build([CLICKS, CASH])

  it('starts at no counts', () => {
    expect(core.initialState(1).familyCounts).toEqual({})
  })

  it('names a threshold from the pool by its index, and numbers the laps', () => {
    const g = (n: number) => core.achievements.generated('clicks', n).name
    expect([0, 1, 2].map(g)).toEqual(['Tap', 'Tap Tap', 'Tap Tap Tap'])
    expect(g(3)).toBe('Tap 2')
    expect(g(7)).toBe('Tap Tap 3')
    expect(g(3)).toBe(g(3))
  })

  it('gives the generated id the family and the index', () => {
    expect(core.achievements.generated('clicks', 2).id).toBe('family:clicks:2')
  })

  it('lists each family with its count, counter value and next threshold', () => {
    const s = core.checkWin(base(core, { clicks: 250 }))
    const [line] = core.achievements.families(s)
    expect(line).toMatchObject({ id: 'clicks', unlocked: 2 })
    expect(toNumber(line!.value)).toBe(250)
    expect(toNumber(line!.next)).toBeCloseTo(1000, 6)
  })

  it('refuses a family or index it does not know, as a plain error', () => {
    expect(() => core.achievements.generated('nope', 0)).toThrow()
    expect(() => core.achievements.generated('clicks', -1)).toThrow()
    expect(() => core.achievements.generated('clicks', 1.5)).toThrow()
  })

  it('keeps the counts through Move on and a step: they are for the whole game', () => {
    const base0 = tinyConfig()
    const region = base0.regions[0]!
    const second = { ...region.locations[0]!, id: 'second', name: 'Second' }
    const two = createCore({
      ...base0,
      families: [CLICKS],
      regions: [{ ...region, locations: [region.locations[0]!, second] }],
    })
    const won = two.checkWin(base(two, { clicks: 1000, win: { heldSince: 400, peakShare: 0.96 } }))
    expect(counts(won)).toEqual({ clicks: 3 })
    const moved = two.apply(won, { type: 'moveOn' })
    expect(moved.location).toBe(1)
    expect(counts(moved)).toEqual({ clicks: 3 })
    expect(counts(two.step(moved, 5, restoreRng(moved.rng)))).toEqual({ clicks: 3 })
  })
})

describe('AC5: the cost is bounded by the thresholds newly crossed, not the total', () => {
  const core = build([CASH, CLICKS])

  // A loop over the thresholds from 0 would need about a billion steps here and never finish inside the test timeout.
  it('finds the count of a counter of 1e3000000001 by logarithm, and raises at most the capped number of events', () => {
    const s = core.checkWin(base(core, { cashEarned: fromString('1e3000000001') }))
    // Thresholds 1e6, 1e9, ... : 10^(6 + 3n) is reached for n up to floor((3000000001 - 6) / 3).
    expect(s.familyCounts.cash).toBe(999_999_999)
    expect(unlockedEvents(s).length).toBeLessThanOrEqual(64)
    expect(unlockedEvents(s).length).toBeGreaterThan(0)
  })

  it('caps at exactly 64 events, the newest 64, and not at 63 or 65', () => {
    const doubling = build([family('double', 'cashEarned', 1, 2)])
    const idsAt = (value: number) =>
      unlockedEvents(doubling.checkWin(base(doubling, { cashEarned: fromNumber(value) }))).map((e) =>
        Number(e.id.split(':')[2]),
      )
    // 2^63 reaches thresholds 0 to 63 (64 of them), 2^64 reaches 0 to 64 (65 of them, the oldest dropped).
    expect(idsAt(2 ** 63 * 1.000001)).toEqual(Array.from({ length: 64 }, (_, n) => n))
    expect(idsAt(2 ** 64 * 1.000001)).toEqual(Array.from({ length: 64 }, (_, n) => n + 1))
  })

  it('raises the events for the newest thresholds when it caps, and the last one is the highest crossed', () => {
    const s = core.checkWin(base(core, { cashEarned: fromString('1e3000000001') }))
    const ids = unlockedEvents(s).map((e) => e.id)
    expect(ids.at(-1)).toBe(`family:cash:${s.familyCounts.cash! - 1}`)
  })

  it('starts from the stored count: one new threshold on a state that already holds thousands raises one event', () => {
    const s0 = core.checkWin(base(core, { cashEarned: fromString('1e3000000001') }))
    const n = s0.familyCounts.cash!
    const next = core.achievements.generated('cash', n).threshold
    const grown = deepFreeze({ ...s0, outbox: [], cashEarned: next })
    const s1 = core.checkWin(grown)
    expect(s1.familyCounts.cash).toBe(n + 1)
    expect(unlockedEvents(s1).map((e) => e.id)).toEqual([`family:cash:${n}`])
  })

  it('is exact at a boundary: a counter one part in a billion under a threshold does not unlock it', () => {
    const t = core.achievements.generated('cash', 4).threshold
    const under = deepFreeze({ ...base(core), cashEarned: fromNumber(toNumber(t) * (1 - 1e-9)) })
    expect(core.checkWin(under).familyCounts.cash).toBe(4)
    const at = deepFreeze({ ...base(core), cashEarned: t })
    expect(core.checkWin(at).familyCounts.cash).toBe(5)
  })
})

describe('an offline settle advances the earned totals, so a family catches up there', () => {
  it('pays the Cash threshold crossed while away, once', () => {
    const core = build([CASH])
    const s = base(core, { owned: { 'bun-tray': 50 }, cashEarned: fromNumber(999_999) })
    const out = core.settleOffline(s, 3600)
    expect(out.state.familyCounts.cash).toBeGreaterThanOrEqual(1)
    expect(unlockedEvents(out.state)[0]!.id).toBe('family:cash:0')
    expect(core.settleOffline(out.state, 0).state.familyCounts).toEqual(out.state.familyCounts)
  })
})

describe('the settle loop is bounded: a cascade that outlasts the round cap stops, and the next evaluation resumes it', () => {
  // Family k waits at the income that k unlocks produce, so each round unlocks exactly one more family: a config whose
  // cascade is longer than any round cap. Each base sits a part in a billion under its trigger to clear float noise.
  const owned = { 'bun-tray': 5 }
  const chain = (): { core: Core; start: GameState; total: number } => {
    const total = MAX_SETTLE_ROUNDS + 40
    const plain = build([])
    const income = toNumber(plain.derive(base(plain, { owned }), plain.context()).incomeBeforeEvents)
    const { ACHIEVEMENT_BONUS } = plain.config.balance
    const families = Array.from({ length: total }, (_, k) =>
      family(`rung-${k}`, 'highestIncomePerSecond', income * (1 + k * ACHIEVEMENT_BONUS) * (1 - 1e-9), 1e6),
    )
    const core = build(families)
    return { core, start: base(core, { owned }), total }
  }
  const held = (s: GameState) => Object.keys(s.familyCounts).length

  it('stops after MAX_SETTLE_ROUNDS rounds, one unlock each, and returns a consistent state', () => {
    const { core, start } = chain()
    const s = core.checkWin(start)
    expect(held(s)).toBe(MAX_SETTLE_ROUNDS)
    expect(unlockedEvents(s)).toHaveLength(MAX_SETTLE_ROUNDS)
    const { ACHIEVEMENT_BONUS } = core.config.balance
    expect(core.derive(s, core.context()).achievementMultiplier).toBeCloseTo(
      1 + MAX_SETTLE_ROUNDS * ACHIEVEMENT_BONUS,
      9,
    )
  })

  it('is shipped at 64 rounds, the figure the architecture and deferred-work state', () => {
    expect(MAX_SETTLE_ROUNDS).toBe(64)
  })

  it('is deterministic: two cores built apart settle the same state to the same result', () => {
    const a = chain()
    const b = chain()
    expect(a.core.checkWin(a.start)).toEqual(b.core.checkWin(b.start))
  })

  it('resumes on the next evaluation and ends once the whole cascade is held', () => {
    const { core, start, total } = chain()
    let s = core.checkWin(start)
    for (let i = 0; i < 4 && held(s) < total; i++) s = core.checkWin(s)
    expect(held(s)).toBe(total)
    // The outbox carries every notice once across the capped and the resumed settles: none lost, none repeated.
    const ids = unlockedEvents(s).map((e) => e.id)
    expect(ids).toHaveLength(total)
    expect(new Set(ids).size).toBe(total)
    expect(core.checkWin(s)).toBe(s)
  })
})
