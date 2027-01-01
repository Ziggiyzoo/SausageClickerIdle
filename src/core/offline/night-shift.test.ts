// Story 6.5: the Night Shift purchase.
import { describe, expect, it } from 'vitest'
import { ZERO, fromNumber, sub, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { ConfigError } from '../config/index.ts'
import { StateError } from '../state/error.ts'
import { createCore } from '../index.ts'
import type { GameState } from '../index.ts'
import { deepFreeze } from '../state/freeze.ts'
import { DIMENSION_SCOPE_KEYS, serializeState } from '../state/state.ts'

const config = tinyConfig()
const core = createCore(config)
const {
  BEFORE_YOU_GO_CAP_HOURS,
  BEFORE_YOU_GO_RATE,
  MINIGAME_REWARD_CAP,
  NIGHT_SHIFT_BASE_HOURS,
  NIGHT_SHIFT_CAP_STEP_HOURS,
  NIGHT_SHIFT_GROWTH,
  NIGHT_SHIFT_MAX_LEVEL,
  NIGHT_SHIFT_RATE_STEP,
  OFFLINE_CAP_HOURS,
  OFFLINE_RATE,
} = config.balance
const HOUR = 3600
const ctx = core.context()

const rich = (level = 0, patch: Partial<GameState> = {}): GameState => {
  const s = core.initialState(7)
  return deepFreeze({
    ...s,
    time: 400,
    owned: { 'bun-tray': 50 },
    cash: fromNumber(1e9),
    dimensionScope: { nightShift: level },
    revision: s.revision + 1,
    ...patch,
  })
}
const buy = (state: GameState) => core.applyResult(state, { type: 'buyNightShift' })
const incomeOf = (state: GameState) => toNumber(core.derive(state, ctx).incomeBeforeEvents)

describe('the cost (AC 1)', () => {
  it('is hours of the best income: BASE_HOURS * 3600 * GROWTH^level * income', () => {
    for (let level = 0; level < NIGHT_SHIFT_MAX_LEVEL; level++) {
      const state = rich(level)
      const line = core.derive(state, ctx).nightShift
      expect(line.level).toBe(level)
      expect(toNumber(line.cost) / incomeOf(state)).toBeCloseTo(
        NIGHT_SHIFT_BASE_HOURS * HOUR * NIGHT_SHIFT_GROWTH ** level,
        6,
      )
    }
  })

  // Issue #143: Move on resets the items, so a price on the income now was nearly free straight after a move.
  it('is priced on the best income when it is above the current income', () => {
    const now = incomeOf(rich(0))
    for (let level = 0; level < NIGHT_SHIFT_MAX_LEVEL; level++) {
      const state = rich(level, { highestIncome: fromNumber(now * 1000) })
      expect(toNumber(core.derive(state, ctx).nightShift.cost) / (now * 1000)).toBeCloseTo(
        NIGHT_SHIFT_BASE_HOURS * HOUR * NIGHT_SHIFT_GROWTH ** level,
        6,
      )
    }
  })

  it('is priced on the current income once it passes the best', () => {
    const state = rich(1, { highestIncome: fromNumber(1) })
    expect(incomeOf(state)).toBeGreaterThan(1)
    expect(toNumber(core.derive(state, ctx).nightShift.cost) / incomeOf(state)).toBeCloseTo(
      NIGHT_SHIFT_BASE_HOURS * HOUR * NIGHT_SHIFT_GROWTH,
      6,
    )
  })

  it('does not rise when an item is bought below the best income', () => {
    const before = rich(0, { highestIncome: fromNumber(incomeOf(rich(0)) * 1000) })
    const after = core.apply(before, { type: 'buy', item: 'bun-tray' })
    expect(after.owned['bun-tray']).toBe(51)
    expect(incomeOf(after)).toBeGreaterThan(incomeOf(before))
    expect(core.derive(after, ctx).nightShift.cost).toEqual(core.derive(before, ctx).nightShift.cost)
  })

  it('refuses Cash for the current-income price after the move', () => {
    const now = incomeOf(rich(0))
    const moved = rich(0, {
      highestIncome: fromNumber(now * 1000),
      cash: fromNumber(now * NIGHT_SHIFT_BASE_HOURS * HOUR * 1.01),
    })
    const { state, result } = buy(moved)
    expect(result).toBe('insufficient')
    expect(state).toBe(moved)
  })

  it('follows income, so it rises with it', () => {
    const small = core.derive(rich(0), ctx).nightShift.cost
    const large = core.derive(rich(0, { owned: { 'bun-tray': 90 } }), ctx).nightShift.cost
    expect(toNumber(large)).toBeGreaterThan(toNumber(small))
  })

  it('counts dividends: it is priced on income before events, not on the location alone', () => {
    const three = createCore({
      ...config,
      regions: [
        {
          ...config.regions[0]!,
          locations: ['a', 'b', 'c'].map((id) => ({
            id,
            name: id,
            rivalName: `Batterside ${id}`,
            rivalGrowthScale: 1,
          })),
        },
      ],
    })
    const conquered = {
      region: 0,
      location: 0,
      peakShare: 0.96,
      secondsHeld: 0,
      dominance: 0,
      startDividendPct: 0.5,
      dominanceBonus: 0,
    }
    const base = three.initialState(7)
    const state = deepFreeze({
      ...base,
      location: 1,
      conquered: [conquered],
      owned: { 'bun-tray': 50 },
      cash: fromNumber(1e9),
      revision: base.revision + 1,
    })
    const d = three.derive(state, three.context())
    expect(toNumber(d.dividendIncome)).toBeGreaterThan(0)
    const hours = NIGHT_SHIFT_BASE_HOURS * HOUR
    expect(toNumber(d.nightShift.cost)).toBeCloseTo(toNumber(d.incomeBeforeEvents) * hours, -2)
    expect(toNumber(d.nightShift.cost)).toBeGreaterThan(toNumber(d.locationIncomeBeforeEvents) * hours * 1.01)
  })

  it('reads the hours and the growth from config, not from the code', () => {
    const tuned = createCore({
      ...config,
      balance: { ...config.balance, NIGHT_SHIFT_BASE_HOURS: 0.5, NIGHT_SHIFT_GROWTH: 4 },
    })
    const state = rich(2)
    const line = tuned.derive(state, tuned.context()).nightShift
    expect(toNumber(line.cost) / toNumber(tuned.derive(state, tuned.context()).incomeBeforeEvents)).toBeCloseTo(
      0.5 * HOUR * 4 ** 2,
      6,
    )
  })

  it('is measured before rival events and a critic boost, so neither moves the price', () => {
    // A saved best above the income makes the `max` path the one under test; without it the price is on the current income.
    for (const highestIncome of [ZERO, fromNumber(incomeOf(rich(0)) * 1000)]) {
      const base = rich(0, { highestIncome })
      const event = {
        id: 'rain-shower',
        target: 'yours' as const,
        multiplier: 0.5,
        counterFactor: 0.3,
        counter: ZERO,
        startedAt: 400,
        endsAt: 460,
      }
      const cost = core.derive(base, ctx).nightShift.cost
      const hit = deepFreeze({ ...base, activeEvent: event, revision: base.revision + 1 })
      expect(core.derive(hit, ctx).nightShift.cost).toEqual(cost)
      const boosted = deepFreeze({
        ...base,
        customerBoost: { multiplier: 2, endsAt: 430 },
        revision: base.revision + 1,
      })
      expect(core.derive(boosted, ctx).nightShift.cost).toEqual(cost)
    }
  })

  it('is priced on the saved best income when nothing is earned now, as straight after a Move on', () => {
    const best = 1e6
    const state = rich(0, { owned: {}, grillMaster: 0, highestIncome: fromNumber(best) })
    expect(incomeOf(state)).toBe(0)
    expect(toNumber(core.derive(state, ctx).nightShift.cost) / (best * NIGHT_SHIFT_BASE_HOURS * HOUR)).toBeCloseTo(1, 9)
    const { state: bought, result } = buy({ ...state, cash: fromNumber(best * NIGHT_SHIFT_BASE_HOURS * HOUR * 2) })
    expect(result).toBe('ok')
    expect(bought.dimensionScope.nightShift).toBe(1)
  })

  it('is 0 with no income, and a buy is then refused rather than given away', () => {
    const none = rich(0, { owned: {}, grillMaster: 0, highestIncome: ZERO })
    expect(toNumber(core.derive(none, ctx).nightShift.cost)).toBe(0)
    const { state, result } = buy(none)
    expect(result).toBe('insufficient')
    expect(state).toBe(none)
  })
})

describe('buying a level (AC 2)', () => {
  it('raises the offline rate and the cap by the config step, and charges the derived cost', () => {
    const before = rich(0)
    const cost = core.derive(before, ctx).nightShift.cost
    const { state, result } = buy(before)
    expect(result).toBe('ok')
    expect(state.dimensionScope.nightShift).toBe(1)
    expect(toNumber(sub(before.cash, state.cash))).toBeCloseTo(toNumber(cost), 3)
    expect(state.revision).toBe(before.revision + 1)
    expect(state.outbox).toEqual([{ type: 'buy', at: before.time }])
    const d = core.derive(state, ctx)
    expect(d.offlineRate).toBeCloseTo(OFFLINE_RATE + NIGHT_SHIFT_RATE_STEP, 12)
    expect(d.offlineCapSeconds).toBe((OFFLINE_CAP_HOURS + NIGHT_SHIFT_CAP_STEP_HOURS) * HOUR)
  })

  // The gate reads `line.cost`; a charge on any other price would leave the player out of pocket or the gate a lie.
  it('charges the best-income price after a move, not the price on the current income', () => {
    const now = incomeOf(rich(0))
    const before = rich(0, { highestIncome: fromNumber(now * 1000) })
    const cost = core.derive(before, ctx).nightShift.cost
    const { state, result } = buy(before)
    expect(result).toBe('ok')
    const charged = toNumber(sub(before.cash, state.cash))
    expect(charged).toBeCloseTo(toNumber(cost), 3)
    expect(charged).toBeGreaterThan(now * NIGHT_SHIFT_BASE_HOURS * HOUR * 100)
  })

  it('stacks a step per level up to the maximum', () => {
    let state = rich(0)
    for (let level = 1; level <= NIGHT_SHIFT_MAX_LEVEL; level++) {
      state = buy(state).state
      const d = core.derive(state, ctx)
      expect(d.offlineRate).toBeCloseTo(OFFLINE_RATE + NIGHT_SHIFT_RATE_STEP * level, 12)
      expect(d.offlineCapSeconds).toBe((OFFLINE_CAP_HOURS + NIGHT_SHIFT_CAP_STEP_HOURS * level) * HOUR)
    }
    expect(state.dimensionScope.nightShift).toBe(NIGHT_SHIFT_MAX_LEVEL)
  })

  it('adds to the before-you-go boost, as the architecture lists them together', () => {
    const state = buy(rich(2, { beforeYouGo: { band: 'perfect', fraction: 1 } })).state
    const d = core.derive(state, ctx)
    expect(d.offlineRate).toBeCloseTo(
      OFFLINE_RATE + BEFORE_YOU_GO_RATE * MINIGAME_REWARD_CAP + NIGHT_SHIFT_RATE_STEP * 3,
      12,
    )
    expect(d.offlineCapSeconds).toBe(
      (OFFLINE_CAP_HOURS + BEFORE_YOU_GO_CAP_HOURS * MINIGAME_REWARD_CAP + NIGHT_SHIFT_CAP_STEP_HOURS * 3) * HOUR,
    )
  })

  it('earns more for an absence once bought', () => {
    const before = rich(0)
    const after = buy(before).state
    const away = 12 * HOUR
    const plain = toNumber(core.settleOffline(before, away).summary.cashEarned)
    const night = toNumber(core.settleOffline(after, away).summary.cashEarned)
    const income = incomeOf(before)
    expect(plain).toBeCloseTo(income * OFFLINE_RATE * OFFLINE_CAP_HOURS * HOUR, -3)
    expect(night).toBeCloseTo(
      income * (OFFLINE_RATE + NIGHT_SHIFT_RATE_STEP) * (OFFLINE_CAP_HOURS + NIGHT_SHIFT_CAP_STEP_HOURS) * HOUR,
      -3,
    )
  })

  it('is kept by a settle', () => {
    const state = buy(rich(0)).state
    expect(core.settleOffline(state, 7200).state.dimensionScope.nightShift).toBe(1)
  })

  it('is kept by Move on, which is not a dimension reset', () => {
    const roomy = createCore({
      ...config,
      regions: [
        {
          ...config.regions[0]!,
          locations: ['a', 'b'].map((id) => ({ id, name: id, rivalName: `Batterside ${id}`, rivalGrowthScale: 1 })),
        },
      ],
    })
    const start = deepFreeze({
      ...roomy.initialState(7),
      owned: { 'bun-tray': 50 },
      win: { heldSince: 1, peakShare: 0.96 },
      dimensionScope: { nightShift: 2 },
      revision: 1,
    })
    const after = roomy.applyResult(start, { type: 'moveOn' })
    expect(after.result).toBe('ok')
    expect(after.state.dimensionScope).toBe(start.dimensionScope)
    expect(roomy.derive(after.state, roomy.context()).offlineRate).toBeCloseTo(
      OFFLINE_RATE + 2 * NIGHT_SHIFT_RATE_STEP,
      12,
    )
  })

  it('rejects an unaffordable purchase with the same state object', () => {
    const poor = rich(0, { cash: ZERO })
    const { state, result } = buy(poor)
    expect(result).toBe('insufficient')
    expect(state).toBe(poor)
  })

  it('rejects cash one unit short of the cost, and accepts exactly the cost', () => {
    const base = rich(0)
    const cost = core.derive(base, ctx).nightShift.cost
    const short = deepFreeze({ ...base, cash: sub(cost, fromNumber(1)) })
    expect(buy(short).result).toBe('insufficient')
    expect(buy(deepFreeze({ ...base, cash: cost })).result).toBe('ok')
  })

  it('rejects a purchase at the maximum level with the same state object', () => {
    const maxed = rich(NIGHT_SHIFT_MAX_LEVEL)
    expect(core.derive(maxed, ctx).nightShift.maxed).toBe(true)
    const { state, result } = buy(maxed)
    expect(result).toBe('maxed')
    expect(state).toBe(maxed)
  })

  it('ignores a payload on the action, so nothing from outside chooses the level or the price', () => {
    const state = rich(0)
    const hostile = core.applyResult(state, { type: 'buyNightShift', level: 5, cost: 0 } as never)
    expect(hostile.state.dimensionScope.nightShift).toBe(1)
  })

  it('refuses a stored level that is not a whole number within the maximum', () => {
    for (const bad of [-1, 1.5, NIGHT_SHIFT_MAX_LEVEL + 1, Number.NaN, Infinity])
      expect(() => core.derive(rich(bad), ctx)).toThrow(StateError)
  })

  it('refuses a state with no dimensionScope at all', () => {
    expect(() => core.derive(rich(0, { dimensionScope: undefined as never }), ctx)).toThrow(StateError)
  })
})

describe('the dimensionScope key (AC 3)', () => {
  it('stores the level under dimensionScope, starting at 0', () => {
    expect(core.initialState(1).dimensionScope).toEqual({ nightShift: 0 })
  })

  it('has a registry that lists every key of the scope, Night Shift among them', () => {
    expect(DIMENSION_SCOPE_KEYS).toContain('nightShift')
    expect([...DIMENSION_SCOPE_KEYS].sort()).toEqual(Object.keys(core.initialState(1).dimensionScope).sort())
    expect([...DIMENSION_SCOPE_KEYS].sort()).toEqual(Object.keys(buy(rich(0)).state.dimensionScope).sort())
  })

  it.each([[null], [{}], [[]], [{ nightShift: 'x' }], [{ nightShift: -1 }], [{ nightShift: 1.5 }]])(
    'repairs a malformed scope %j on load to level 0, so a bad save cannot stop derive',
    (bad) => {
      const loaded = core.normalizeLoaded(deepFreeze({ ...rich(0), dimensionScope: bad as never }))
      expect(loaded.dimensionScope).toEqual({ nightShift: 0 })
      expect(() => core.derive(loaded, ctx)).not.toThrow()
    },
  )

  it('rebuilds a scope that carries extra keys, so an unknown key is not saved back', () => {
    const loaded = core.normalizeLoaded(
      deepFreeze({ ...rich(0), dimensionScope: { nightShift: 2, extra: 9 } as never }),
    )
    expect(loaded.dimensionScope).toEqual({ nightShift: 2 })
    expect(serializeState(loaded).dimensionScope).toEqual({ nightShift: 2 })
  })

  it('keeps the paid levels when a retune lowers the maximum: the level is capped, not reset', () => {
    const lowered = createCore({ ...config, balance: { ...config.balance, NIGHT_SHIFT_MAX_LEVEL: 2 } })
    const loaded = lowered.normalizeLoaded(deepFreeze({ ...rich(0), dimensionScope: { nightShift: 4 } }))
    expect(loaded.dimensionScope).toEqual({ nightShift: 2 })
  })

  it('is saved with the run, and a load that has none gets level 0', () => {
    const bought = buy(rich(0)).state
    expect(serializeState(bought).dimensionScope).toEqual({ nightShift: 1 })
    const old = deepFreeze({ ...rich(0), dimensionScope: undefined as never })
    expect(core.normalizeLoaded(old).dimensionScope).toEqual({ nightShift: 0 })
    expect(core.normalizeLoaded(bought)).toBe(bought)
  })

  it('serves a fresh result when only the level differs on an unchanged revision', () => {
    const a = rich(0)
    const b = deepFreeze({ ...a, dimensionScope: { nightShift: 2 } })
    expect(core.derive(a, ctx).offlineRate).toBeCloseTo(OFFLINE_RATE, 12)
    expect(core.derive(b, ctx).offlineRate).toBeCloseTo(OFFLINE_RATE + 2 * NIGHT_SHIFT_RATE_STEP, 12)
  })
})

describe('the offline-rate ceiling', () => {
  const withBalance = (patch: Record<string, number>) => ({ ...config, balance: { ...config.balance, ...patch } })
  const failure = (input: unknown): ConfigError => {
    try {
      createCore(input)
    } catch (e) {
      if (e instanceof ConfigError) return e
      throw e
    }
    throw new Error('expected createCore to throw ConfigError')
  }

  it('accepts a rate that can reach exactly 1 with a perfect boost and every level', () => {
    // 0.55 + 0.25 * 0.8 + 5 * 0.05 = 1, the most the rule allows.
    const exact = withBalance({ OFFLINE_RATE: 0.55, NIGHT_SHIFT_RATE_STEP: 0.05 })
    expect(() => createCore(exact)).not.toThrow()
    const d = createCore(exact)
    const top = deepFreeze({
      ...d.initialState(1),
      owned: { 'bun-tray': 5 },
      beforeYouGo: { band: 'perfect', fraction: 1 },
      dimensionScope: { nightShift: 5 },
    })
    expect(d.derive(top, d.context()).offlineRate).toBeLessThanOrEqual(1 + 1e-12)
  })

  it('rejects a config whose boost and Night Shift together could push the rate above 1', () => {
    expect(failure(withBalance({ NIGHT_SHIFT_RATE_STEP: 0.07 })).path).toBe('balance.OFFLINE_RATE')
    expect(failure(withBalance({ BEFORE_YOU_GO_RATE: 1 })).path).toBe('balance.OFFLINE_RATE')
    expect(failure(withBalance({ OFFLINE_RATE: 0.9 })).path).toBe('balance.OFFLINE_RATE')
  })

  it('words the ceiling as passive absence income only, apart from the welcome-back claim', () => {
    // The claim pays outside the ceiling, so the message must say so rather than promise that being away never out-earns playing.
    const { message } = failure(withBalance({ OFFLINE_RATE: 0.9 }))
    expect(message).toContain('passive')
    expect(message).toContain('welcome-back')
    expect(message).toContain('x2 in the GDD')
    expect(message).toContain('not counted')
  })

  it('rejects a zero base price while levels exist, since a price of 0 is never sold', () => {
    expect(failure(withBalance({ NIGHT_SHIFT_BASE_HOURS: 0 })).path).toBe('balance.NIGHT_SHIFT_BASE_HOURS')
    expect(() => createCore(withBalance({ NIGHT_SHIFT_BASE_HOURS: 0, NIGHT_SHIFT_MAX_LEVEL: 0 }))).not.toThrow()
  })

  it('rejects a Night Shift price that would overflow at the maximum level', () => {
    expect(failure(withBalance({ NIGHT_SHIFT_GROWTH: 1e300 })).path).toBe('balance.NIGHT_SHIFT_GROWTH')
  })
})
