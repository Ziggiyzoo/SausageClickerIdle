// Story 9.5 acceptance tests: the bigger reward of a customer, claimed from a finished mini-game session. Core tests may not
// import src/data, so the values come from the tiny config, whose customer balance is the GDD's as of Story 9.5 (x5 for 60 s,
// 900 s of income, cap 0.8; the shipped values have been x3.5 and 300 s since the post-Epic-9 balance fix, which these tests do not read) and whose Sausage Catch bands are 0, 25, 50 and 75.
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import type { GameConfig } from '../config/index.ts'
import { createCore, restoreRng, serializeState } from '../index.ts'
import type { Action, Core, CustomerType, GameState } from '../index.ts'
import { deepFreeze } from '../state/freeze.ts'

const GAME = 'sausage-catch'
const withBalance = (patch: Partial<GameConfig['balance']>): GameConfig => {
  const base = tinyConfig()
  return { ...base, balance: { ...base.balance, ...patch } }
}
const ONLY: Record<CustomerType, Partial<GameConfig['balance']>> = {
  'food-critic': { CUSTOMER_WEIGHT_CRITIC: 1, CUSTOMER_WEIGHT_BULK: 0 },
  'bulk-order': { CUSTOMER_WEIGHT_CRITIC: 0, CUSTOMER_WEIGHT_BULK: 1 },
}
const make = (type: CustomerType, patch: Partial<GameConfig['balance']> = {}) =>
  createCore(withBalance({ ...ONLY[type], ...patch }))

const visited = (core: Core, owned = 30, seed = 1): GameState => {
  const start = core.apply(core.initialState(seed), { type: 'setAttention', on: true })
  let s: GameState = deepFreeze({ ...start, owned: { 'bun-tray': owned }, revision: start.revision + 1 })
  const rng = restoreRng(s.rng)
  for (let i = 0; i < 2000 && s.customer === null; i++) s = core.step(s, 1, rng)
  expect(s.customer).not.toBeNull()
  return s
}
const income = (core: Core, s: GameState): number => toNumber(core.derive(s, core.context()).incomePerSecond)
const start: Action = { type: 'startCustomerGame', gameId: GAME }
const claim = (score: number): Action => ({ type: 'claimCustomerGame', gameId: GAME, score })
const playing = (core: Core, s = visited(core)): GameState => {
  const out = core.applyResult(s, start)
  expect(out.result).toBe('ok')
  return out.state
}
const bands = (core: Core) => core.config.minigames[0]!.bands
const CAP = 0.8

describe('the bands behind a score (Story 9.5, AC 1)', () => {
  const core = make('food-critic')

  it('maps a score to the highest band reached, and the lowest band to any non-negative score', () => {
    const table = bands(core)
    expect(core.bands.resolveBand(GAME, 0)).toBe(table[0]!.id)
    for (const [i, band] of table.entries()) {
      expect(core.bands.resolveBand(GAME, band.minScore)).toBe(band.id)
      if (i > 0) expect(core.bands.resolveBand(GAME, band.minScore - 0.5)).toBe(table[i - 1]!.id)
    }
    expect(core.bands.resolveBand(GAME, 1e9)).toBe(table.at(-1)!.id)
  })
})

describe.each<CustomerType>(['food-critic', 'bulk-order'])(
  'the bigger reward of a %s (Story 9.5, AC 2 and 3)',
  (type) => {
    const core = make(type)
    const b = core.config.balance

    it.each(bands(core).map((band) => [band.id, band.minScore, band.bandFraction] as const))(
      'pays the ad-equivalent x cap x the %s band fraction',
      (_id, score, fraction) => {
        const s = playing(core)
        const rate = income(core, s)
        const { state, result } = core.applyResult(s, claim(score))
        expect(result).toBe('ok')
        if (type === 'food-critic') {
          const multiplier = 1 + (b.CUSTOMER_CRITIC_BIG_MULTIPLIER - 1) * CAP * fraction
          expect(state.customerBoost).toEqual({ multiplier, endsAt: s.time + b.CUSTOMER_CRITIC_BIG_SECONDS })
          expect(income(core, state)).toBeCloseTo(rate * multiplier, 6)
          expect(state.cash).toEqual(s.cash)
        } else {
          const lump = rate * b.CUSTOMER_BULK_BIG_SECONDS * CAP * fraction
          expect(toNumber(state.cash) - toNumber(s.cash)).toBeCloseTo(lump, 3)
          expect(toNumber(state.cashEarned) - toNumber(s.cashEarned)).toBeCloseTo(lump, 3)
          expect(state.customerBoost).toBeNull()
        }
      },
    )

    it('counts one customer served, removes the customer and starts the shared cooldown', () => {
      const s = playing(core)
      const { state } = core.applyResult(s, claim(0))
      expect(state.customer).toBeNull()
      expect(state.customersServed).toBe(s.customersServed + 1)
      expect(state.minigameReadyAt).toBe(s.time + b.MINIGAME_COOLDOWN)
      expect(state.boundaries.some((x) => x.kind === 'customerLeave')).toBe(false)
    })

    it('never pays below the free reward, whatever the band and the retune', () => {
      const low = make(type, {
        MINIGAME_REWARD_CAP: 0.1,
        CUSTOMER_CRITIC_BIG_MULTIPLIER: 1.5,
        CUSTOMER_BULK_BIG_SECONDS: 100,
      })
      const s = playing(low)
      const rate = income(low, s)
      const { state } = low.applyResult(s, claim(0))
      if (type === 'food-critic') {
        expect(state.customerBoost!.multiplier).toBe(low.config.balance.CUSTOMER_CRITIC_FREE_MULTIPLIER)
      } else {
        const free = rate * low.config.balance.CUSTOMER_BULK_FREE_SECONDS
        expect(toNumber(state.cash) - toNumber(s.cash)).toBeCloseTo(free, 3)
      }
    })

    it('runs the win check on the claim itself, so a win already due is recorded there (review finding V3)', () => {
      const open = core.apply(core.initialState(1), { type: 'setAttention', on: true })
      const threshold = core.config.balance.WIN_THRESHOLD
      let stale: GameState | null = null
      for (let k = 1; k < 5000 && stale === null; k++) {
        const held = deepFreeze({ ...open, owned: { 'bun-tray': k }, revision: open.revision + 1 })
        if (core.rival.share(held, core.context()) >= threshold) stale = held
      }
      expect(stale).not.toBeNull()
      const present = deepFreeze({
        ...stale!,
        customer: { type, arrivedAt: 0, leavesAt: 15, session: { gameId: GAME, seed: 1, remaining: 15 } },
      })
      const { state, result } = core.applyResult(present, claim(1e6))
      expect(result).toBe('ok')
      expect(state.win).not.toBeNull()
      expect(state.outbox.some((e) => e.type === 'win')).toBe(true)
    })

    it('is never below the free reward for any score (property)', () => {
      const free = make(type)
      fc.assert(
        fc.property(fc.double({ min: 0, max: 500, noNaN: true }), (score) => {
          const s = playing(free)
          const rate = income(free, s)
          const { state } = free.applyResult(s, claim(score))
          if (type === 'food-critic') {
            expect(state.customerBoost!.multiplier).toBeGreaterThanOrEqual(b.CUSTOMER_CRITIC_FREE_MULTIPLIER)
          } else {
            expect(toNumber(state.cash) - toNumber(s.cash)).toBeGreaterThanOrEqual(
              rate * b.CUSTOMER_BULK_FREE_SECONDS - 1e-6,
            )
          }
        }),
        { numRuns: 25 },
      )
    })

    it('pays no Shares, Dimension scope or anything permanent', () => {
      const s = playing(core)
      const { state } = core.applyResult(s, claim(1e6))
      expect(state.shares).toEqual(s.shares)
      expect(state.sharesEarned).toEqual(s.sharesEarned)
      expect(state.dimensionScope).toEqual(s.dimensionScope)
      expect(state.franchiseLevels).toEqual(s.franchiseLevels)
      expect(state.dividendLevels).toEqual(s.dividendLevels)
      expect(state.conquered).toEqual(s.conquered)
      expect(state.achievements).toEqual(s.achievements)
      expect(state.owned).toEqual(s.owned)
      expect(state.grillMaster).toBe(s.grillMaster)
    })
  },
)

describe('the duration of a critic boost (Story 9.5, AC 2)', () => {
  it('keeps the duration of a critic boost at the free one or above, whatever the retune (review finding V1)', () => {
    const short = make('food-critic', { CUSTOMER_CRITIC_BIG_SECONDS: 5 })
    const s = playing(short)
    const { state } = short.applyResult(s, claim(1e6))
    expect(state.customerBoost!.endsAt).toBe(s.time + short.config.balance.CUSTOMER_CRITIC_FREE_SECONDS)
    expect(short.customerReward('food-critic', GAME, 1e6).seconds).toBe(
      short.config.balance.CUSTOMER_CRITIC_FREE_SECONDS,
    )
  })
})

describe('a new customer boost never replaces a stronger running one (OD17, GDD D30)', () => {
  const core = make('food-critic')
  const b = core.config.balance
  const best = bands(core).at(-1)!
  const worst = bands(core)[0]!
  const strongest = 1 + (b.CUSTOMER_CRITIC_BIG_MULTIPLIER - 1) * CAP * best.bandFraction

  // The cooldown (180 s) outlasts a bigger boost (60 s), so a second bigger claim over one needs the cooldown cleared by hand.
  const ready = (s: GameState): GameState => deepFreeze({ ...s, minigameReadyAt: 0 })

  // A running bigger boost, then a second critic at the table `gap` seconds later.
  const second = (score: number, gap: number) => {
    const first = core.applyResult(playing(core), claim(score)).state
    const rng = restoreRng(first.rng)
    const later = deepFreeze({
      ...core.step(first, gap, rng),
      customer: { type: 'food-critic' as const, arrivedAt: 0, leavesAt: first.time + gap + 99 },
    })
    return { first, later }
  }

  it('keeps the stronger boost and its end when a free Take comes while it runs, and still serves the customer', () => {
    const { first, later } = second(best.minScore, 10)
    expect(first.customerBoost!.multiplier).toBe(strongest)
    expect(strongest).toBeGreaterThan(b.CUSTOMER_CRITIC_FREE_MULTIPLIER)
    const out = core.applyResult(later, { type: 'serveCustomer' })
    expect(out.result).toBe('ok')
    expect(out.state.customerBoost).toEqual(first.customerBoost)
    expect(out.state.boundaries.filter((x) => x.kind === 'customerBoostEnd')).toEqual([
      { at: first.customerBoost!.endsAt, kind: 'customerBoostEnd' },
    ])
    expect(out.state.customersServed).toBe(later.customersServed + 1)
    expect(out.state.customer).toBeNull()
  })

  it('keeps it against a weaker bigger reward too, and replaces it with an equal or a stronger one', () => {
    const { first, later } = second(best.minScore, 10)
    const weaker = core.applyResult(playing(core, ready(later)), claim(worst.minScore)).state
    expect(weaker.customerBoost).toEqual(first.customerBoost)
    const { later: again } = second(worst.minScore, 10)
    const stronger = core.applyResult(playing(core, ready(again)), claim(best.minScore)).state
    expect(stronger.customerBoost).toEqual({
      multiplier: strongest,
      endsAt: again.time + b.CUSTOMER_CRITIC_BIG_SECONDS,
    })
    const equal = core.applyResult(playing(core, ready(later)), claim(best.minScore)).state
    expect(equal.customerBoost).toEqual({ multiplier: strongest, endsAt: later.time + b.CUSTOMER_CRITIC_BIG_SECONDS })
    expect(equal.boundaries.filter((x) => x.kind === 'customerBoostEnd')).toHaveLength(1)
  })

  it('lets a free Take set the boost again once the stronger one has ended', () => {
    const { later } = second(best.minScore, b.CUSTOMER_CRITIC_BIG_SECONDS + 1)
    expect(later.customerBoost).toBeNull()
    const out = core.applyResult(later, { type: 'serveCustomer' }).state
    expect(out.customerBoost!.multiplier).toBe(b.CUSTOMER_CRITIC_FREE_MULTIPLIER)
  })
})

describe('a boost never feeds market share (OD13) after the bigger reward', () => {
  it('leaves the income before the boost alone', () => {
    const core = make('food-critic')
    const s = playing(core)
    const { state } = core.applyResult(s, claim(1e6))
    const d = core.derive(state, core.context())
    expect(toNumber(d.incomeBeforeBoost)).toBeCloseTo(toNumber(core.derive(s, core.context()).incomeBeforeBoost), 6)
    expect(toNumber(d.incomePerSecond)).toBeGreaterThan(toNumber(d.incomeBeforeBoost))
  })
})

describe('opening the session (Story 9.5, AC 4; OD6)', () => {
  const core = make('food-critic')

  it('records the game and a seed from the minigame stream, advances only that stream, and stops the stay', () => {
    const s = visited(core)
    const { state, result } = core.applyResult(s, start)
    expect(result).toBe('ok')
    const session = state.customer!.session!
    expect(session.gameId).toBe(GAME)
    expect(Number.isInteger(session.seed) && session.seed >= 0 && session.seed < 2 ** 32).toBe(true)
    expect(session.remaining).toBeCloseTo(s.customer!.leavesAt - s.time, 9)
    expect(state.boundaries.some((b) => b.kind === 'customerLeave')).toBe(false)
    const drawn = restoreRng(s.rng)
    expect(session.seed).toBe(Math.floor(drawn.stream('minigame').next() * 2 ** 32))
    expect(state.rng.minigame).toEqual(drawn.snapshot().minigame)
    expect(state.rng.events).toEqual(s.rng.events)
    expect(state.rng.customers).toEqual(s.rng.customers)
  })

  it('draws from a live generator the caller passes, and keeps it in step with the state', () => {
    const s = visited(core)
    const live = restoreRng(s.rng)
    const { state } = core.applyResult(s, start, live)
    expect(live.snapshot()).toEqual(state.rng)
    expect(() => core.step(state, 1, live)).not.toThrow()
  })

  it('holds the customer while the session is open: nothing the game does makes it leave', () => {
    const s = playing(core)
    const later = core.step(s, 600, restoreRng(s.rng))
    expect(later.customer?.session).toBeDefined()
    expect(later.customer!.type).toBe('food-critic')
  })

  it('refuses a second start, a Take and a Dismiss while the session is open, with the same state object', () => {
    const s = playing(core)
    for (const action of [start, { type: 'serveCustomer' }, { type: 'dismissCustomer' }] as const) {
      const out = core.applyResult(s, action)
      expect(out.result).toBe('inSession')
      expect(out.state).toBe(s)
    }
  })

  it('refuses an unknown game id and no customer, state unchanged', () => {
    const s = visited(core)
    for (const gameId of ['nope', '', 7, null, undefined, '__proto__'] as unknown[]) {
      const out = core.applyResult(s, { type: 'startCustomerGame', gameId } as Action)
      expect(out.result).toBe('unknown')
      expect(out.state).toBe(s)
    }
    const none = core.applyResult(core.initialState(1), start)
    expect(none.result).toBe('noCustomer')
  })

  it('is refused during the cooldown, state unchanged', () => {
    const s = visited(core)
    const cooling = deepFreeze({ ...s, minigameReadyAt: s.time + 50 })
    const out = core.applyResult(cooling, start)
    expect(out.result).toBe('cooldown')
    expect(out.state).toBe(cooling)
  })
})

describe('the edges of the start, the claim and the draw (Story 9.5, review finding 10)', () => {
  const core = make('food-critic')

  it('starts and claims at the very instant the cooldown ends, and not a moment before', () => {
    const s = visited(core)
    expect(s.time).toBeGreaterThan(0)
    expect(core.applyResult(deepFreeze({ ...s, minigameReadyAt: s.time }), start).result).toBe('ok')
    expect(core.applyResult(deepFreeze({ ...s, minigameReadyAt: s.time + 1e-6 }), start).result).toBe('cooldown')
    const open = playing(core, s)
    expect(core.applyResult(deepFreeze({ ...open, minigameReadyAt: open.time }), claim(1e6)).result).toBe('ok')
    expect(core.applyResult(deepFreeze({ ...open, minigameReadyAt: open.time + 1e-6 }), claim(1e6)).result).toBe(
      'cooldown',
    )
  })

  it('refuses a live generator that has moved on from the state it was handed with', () => {
    const s = visited(core)
    const live = restoreRng(s.rng)
    live.stream('minigame').next()
    expect(() => core.applyResult(s, start, live)).toThrow(/rng does not match/)
  })

  it('ignores a stray leaving while a session is open: the customer at the game table is never cleared by it', () => {
    const open = playing(core)
    const leavesAt = open.customer!.leavesAt
    const stray = deepFreeze({
      ...open,
      boundaries: [...open.boundaries, { at: leavesAt, kind: 'customerLeave' }].sort((a, b) => a.at - b.at),
    })
    const out = core.step(stray, leavesAt - stray.time + 5, restoreRng(stray.rng))
    expect(out.time).toBeGreaterThan(leavesAt)
    expect(out.customer?.session).toEqual(open.customer!.session)
  })
})

describe('closing the session (Story 9.5, AC 4; OD6)', () => {
  const core = make('bulk-order')

  it('pays nothing, starts no cooldown, and returns the customer to its remaining stay', () => {
    const s = visited(core)
    const open = playing(core, s)
    // Time passes while the session is open and the stay does not shrink.
    const rng = restoreRng(open.rng)
    const later = core.step(open, 40, rng)
    const { state, result } = core.applyResult(later, { type: 'endCustomerGame' })
    expect(result).toBe('ok')
    expect(state.cash).toEqual(later.cash)
    expect(state.customersServed).toBe(s.customersServed)
    expect(state.minigameReadyAt).toBe(s.minigameReadyAt)
    expect(state.customer!.session).toBeUndefined()
    const leave = state.boundaries.find((b) => b.kind === 'customerLeave')!
    expect(leave.at).toBeCloseTo(later.time + open.customer!.session!.remaining, 9)
    const gone = core.step(state, open.customer!.session!.remaining + 0.5, rng)
    expect(gone.customer).toBeNull()
  })

  it('is refused with no session or no customer, with the same state object', () => {
    const s = visited(core)
    expect(core.applyResult(s, { type: 'endCustomerGame' })).toMatchObject({ state: s, result: 'noSession' })
    const none = core.initialState(1)
    expect(core.applyResult(none, { type: 'endCustomerGame' })).toMatchObject({ state: none, result: 'noCustomer' })
  })

  it('lets the next spawn carry on after a long session: the spawn chain is not left without a next customer', () => {
    const s = playing(core)
    const rng = restoreRng(s.rng)
    const later = core.step(s, 2000, rng)
    const { state } = core.applyResult(later, { type: 'endCustomerGame' })
    // The spawn that fell due while the customer was held was dropped, so the chain restarts from the next step's `prepare`.
    let next: GameState = state
    for (let i = 0; i < 3000 && (next.customer === null || next.customer.arrivedAt === state.customer!.arrivedAt); i++)
      next = core.step(next, 1, rng)
    expect(next.customer).not.toBeNull()
    expect(next.customer!.arrivedAt).toBeGreaterThan(state.customer!.arrivedAt)
  })
})

describe('the claim (Story 9.5, AC 5 and 6)', () => {
  const core = make('food-critic')

  it('is rejected during the cooldown with the state unchanged', () => {
    const s = playing(core)
    const cooling = deepFreeze({ ...s, minigameReadyAt: s.time + 10 })
    const out = core.applyResult(cooling, claim(1e6))
    expect(out.result).toBe('cooldown')
    expect(out.state).toBe(cooling)
  })

  it('is rejected for a customer already served, gone or dismissed', () => {
    const s = playing(core)
    const paid = core.applyResult(s, claim(1e6))
    const again = core.applyResult(paid.state, claim(1e6))
    expect(again.result).toBe('noCustomer')
    expect(again.state).toBe(paid.state)
    const moved = deepFreeze({ ...s, customer: null })
    expect(core.applyResult(moved, claim(0))).toMatchObject({ state: moved, result: 'noCustomer' })
  })

  it('is rejected without a session, so a claim can only follow a started game', () => {
    const s = visited(core)
    const out = core.applyResult(s, claim(1e6))
    expect(out.result).toBe('noSession')
    expect(out.state).toBe(s)
  })

  it('never takes a band from the caller: a band field, a wrong game or a bad score is refused', () => {
    const s = playing(core)
    const bad: unknown[] = [
      { type: 'claimCustomerGame', band: 'perfect' },
      { type: 'claimCustomerGame', gameId: GAME, band: 'perfect' },
      { type: 'claimCustomerGame', gameId: 'other', score: 10 },
      { type: 'claimCustomerGame', gameId: GAME, score: -1 },
      { type: 'claimCustomerGame', gameId: GAME, score: Number.NaN },
      { type: 'claimCustomerGame', gameId: GAME, score: Number.POSITIVE_INFINITY },
      { type: 'claimCustomerGame', gameId: GAME, score: '75' },
      { type: 'claimCustomerGame', gameId: GAME },
    ]
    for (const action of bad) {
      const out = core.applyResult(s, action as Action)
      expect(out.result).toBe('unknown')
      expect(out.state).toBe(s)
    }
  })

  describe('a session whose customer a Move on or a settle cleared', () => {
    const base = tinyConfig()
    const moving = createCore({
      ...base,
      balance: {
        ...base.balance,
        START_CASH: 1000,
        RIVAL_REGION_BASE: 0.1,
        RIVAL_LOCATION_STEP: 2,
        RIVAL_LIMIT_RATIO: 100,
        ...ONLY['food-critic'],
      },
      regions: [
        {
          ...base.regions[0]!,
          locations: ['a', 'b', 'c'].map((id) => ({
            id,
            name: id,
            rivalName: `Batterside ${id}`,
            rivalGrowthScale: 1,
          })),
        },
      ],
    })
    // Won first, so waiting for the customer cannot lose the win; then a session is open on the customer.
    const wonPlaying = (): GameState => {
      let s = moving.apply(moving.initialState(1), { type: 'setAttention', on: true })
      for (let i = 0; i < 100 && s.win === null; i++) s = moving.apply(s, { type: 'buy', item: 'bun-tray' })
      expect(s.win).not.toBeNull()
      const rng = restoreRng(s.rng)
      while (s.customer === null) s = moving.step(s, 1, rng)
      return playing(moving, s)
    }

    it('is refused after a real Move on, with the same state object', () => {
      const open = wonPlaying()
      const moved = moving.applyResult(open, { type: 'moveOn' })
      expect(moved.result).toBe('ok')
      expect(moved.state.customer).toBeNull()
      const out = moving.applyResult(moved.state, claim(1e6))
      expect(out.result).toBe('noCustomer')
      expect(out.state).toBe(moved.state)
    })

    it('is refused after a real offline settle, with the same state object', () => {
      const settled = moving.settleOffline(wonPlaying(), 3600).state
      expect(settled.customer).toBeNull()
      const out = moving.applyResult(settled, claim(1e6))
      expect(out.result).toBe('noCustomer')
      expect(out.state).toBe(settled)
    })
  })

  it('keeps the unsaved things unsaved: the session never reaches a save', () => {
    const s = playing(core)
    expect(JSON.stringify(serializeState(s))).not.toContain('session')
  })

  it('the minigame stream and the unsaved session are all a start changes, and the same seed draws the same session seed', () => {
    const before = visited(core, 30, 5)
    const a = playing(core, before)
    const b = playing(core, visited(core, 30, 5))
    expect(a.customer!.session!.seed).toBe(b.customer!.session!.seed)
    const changed = (Object.keys(a) as (keyof GameState)[]).filter((key) => !Object.is(a[key], before[key]))
    for (const key of changed) expect(['customer', 'rng', 'boundaries'], String(key)).toContain(key)
    expect(a.rng.minigame).not.toEqual(before.rng.minigame)
    expect({ ...a.rng, minigame: null }).toEqual({ ...before.rng, minigame: null })
  })

  it('draws nothing when the session ends: only a start moves the stream', () => {
    const open = playing(core)
    const { state } = core.applyResult(open, { type: 'endCustomerGame' })
    expect(state.rng).toBe(open.rng)
  })
})

describe('the reward a shell can announce (Story 9.5, AC 3)', () => {
  it('reports the band, the boost and its duration, or the seconds of income, exactly as the claim pays them', () => {
    const critic = make('food-critic')
    const good = bands(critic).find((b) => b.id === 'good')!
    expect(critic.customerReward('food-critic', GAME, good.minScore)).toEqual({
      band: 'good',
      multiplier: 1 + 4 * CAP * good.bandFraction,
      seconds: 60,
    })
    const bulk = make('bulk-order')
    const lump = bulk.customerReward('bulk-order', GAME, 0)
    expect(lump).toMatchObject({ band: 'bad', multiplier: null })
    expect(lump.seconds).toBeCloseTo(900 * CAP * 0.4, 9)
  })

  it('refuses what a claim would refuse', () => {
    const core = make('food-critic')
    expect(() => core.customerReward('food-critic', 'nope', 1)).toThrow()
    expect(() => core.customerReward('food-critic', GAME, -1)).toThrow()
  })
})
