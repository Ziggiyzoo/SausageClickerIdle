import { describe, expect, it } from 'vitest'
import { applyOverrides, createCore } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { ZERO, fromNumber, toNumber } from '../core/big/index.ts'
import { config } from '../data/index.ts'
import { runOne } from './run.ts'
import { createPaybackPolicy } from './policy.ts'
import { PROFILES } from './profiles.ts'

const stateWith = (core: ReturnType<typeof createCore>, patch: Partial<GameState>): GameState => ({
  ...core.initialState(1),
  ...patch,
})

describe('paybackPolicy', () => {
  const core = createCore(config)

  it('considers what buy accepts: Grill Master and the current region items', () => {
    expect(core.buyable(core.initialState(1))).toEqual([
      'grill-master',
      'bun-tray',
      'condiment-station',
      'second-griddle',
      'tea-urn',
    ])
  })

  it('buys the lowest cost / delta-income: Bun Tray when idle, Grill Master when clicking', () => {
    const state = stateWith(core, { cash: fromNumber(1000) })
    expect(createPaybackPolicy(core, PROFILES.idle!)(state)?.item).toBe('bun-tray')
    expect(createPaybackPolicy(core, PROFILES.active!)(state)?.item).toBe('grill-master')
  })

  it('never chooses an item from a later region, even when it would pay back fastest, because buy refuses it', () => {
    // Onion Fryer (region 2, items index 4) made absurdly cheap: unrestricted it would win.
    const cheap = createCore(applyOverrides(core.config, { 'items.4.baseCost': 0.001 }))
    const state = stateWith(cheap, { cash: fromNumber(1000) })
    for (const profile of Object.values(PROFILES)) {
      const choice = createPaybackPolicy(cheap, profile)(state)
      expect(cheap.buyable(state)).toContain(choice?.item)
      expect(choice?.item).not.toBe('onion-fryer')
    }
  })

  it('chooses a milestone-gated item when the next milestone is within the lookahead', () => {
    // Bun Tray at 9 levels is one level from the x1.25 milestone, so its bundle pays back
    // faster than the cheaper-looking single purchases; with lookahead 1 and 8 owned it cannot
    // see the milestone and picks the other item.
    const owned = { 'bun-tray': 8, 'condiment-station': 0 }
    const state = stateWith(core, { owned, cash: fromNumber(1e6), revision: 1 })
    const near = createCore(applyOverrides(core.config, { MILESTONE_LOOKAHEAD: 10 }))
    const blind = createCore(applyOverrides(core.config, { MILESTONE_LOOKAHEAD: 1 }))
    const withSight = createPaybackPolicy(near, PROFILES.idle!)(state)?.item
    const withoutSight = createPaybackPolicy(blind, PROFILES.idle!)(state)?.item
    expect(withSight).toBe('bun-tray')
    expect(withoutSight).not.toBe('bun-tray')
  })

  it('chooses as it would without a running event: it values purchases on income before events', () => {
    // A cut that scales items but not clicks would tip a clicking profile from Bun Tray to Grill Master.
    const rain = {
      id: 'rain-shower',
      target: 'yours',
      multiplier: 0.05,
      counterFactor: 0.15,
      counter: ZERO,
      startedAt: 0,
      endsAt: 20,
    } as const
    const quiet = stateWith(core, { grillMaster: 110, cash: fromNumber(1e9), revision: 1 })
    const busy = { ...quiet, activeEvent: rain, revision: 2 }
    for (const profile of [PROFILES.active!, PROFILES.baseline!]) {
      expect(createPaybackPolicy(core, profile)(quiet)?.item).toBe('bun-tray')
      expect(createPaybackPolicy(core, profile)(busy)).toEqual(createPaybackPolicy(core, profile)(quiet))
    }
  })

  it('values an item at what it adds to income with dividends: a conquered location tips a clicker to the item', () => {
    // Dividends are paid on item income, so they raise an item's gain and leave the click's gain alone.
    const bare = stateWith(core, { cash: fromNumber(1e9), grillMaster: 60, location: 1, revision: 1 })
    const paying = {
      ...bare,
      revision: 2,
      conquered: [
        {
          region: 0,
          location: 0,
          peakShare: 0.96,
          secondsHeld: 0,
          dominance: 1,
          startDividendPct: 1,
          dominanceBonus: 0,
        },
      ],
    }
    const active = createPaybackPolicy(core, PROFILES.active!)
    expect(active(bare)?.item).toBe('grill-master')
    expect(active(paying)?.item).toBe('bun-tray')
  })

  // Story 5.2: an upgrade competes with the items on payback in seconds of income, the cost over what it adds.
  describe('dividend upgrades', () => {
    const record = (location: number, pct: number) => ({
      region: 0,
      location,
      peakShare: 0.96,
      secondsHeld: 0,
      dominance: 0,
      startDividendPct: pct,
      dominanceBonus: 0,
    })
    const playing = (c: ReturnType<typeof createCore>, conquered = [record(0, 0.03)]) =>
      stateWith(c, { cash: fromNumber(1e15), owned: { 'bun-tray': 30 }, location: 1, conquered, revision: 1 })

    it('chooses the upgrade when it pays back faster than any item, at the line cost', () => {
      const cheap = createCore(applyOverrides(core.config, { DIVIDEND_UPGRADE_SECONDS: 0.0001 }))
      const state = playing(cheap)
      for (const profile of [PROFILES.idle!, PROFILES.active!]) {
        const choice = createPaybackPolicy(cheap, profile)(state)
        expect(choice?.dividend).toEqual({ region: 0, location: 0 })
        expect(choice?.cost).toEqual(cheap.derive(state, { entitlements: new Set() }).dividends[0]!.upgradeCost)
      }
    })

    it('prefers an item when the upgrade is dear, and never offers an upgrade for the current location', () => {
      const dear = createCore(applyOverrides(core.config, { DIVIDEND_UPGRADE_SECONDS: 1e9 }))
      expect(createPaybackPolicy(dear, PROFILES.idle!)(playing(dear))?.dividend).toBeUndefined()
      const cheap = createCore(applyOverrides(core.config, { DIVIDEND_UPGRADE_SECONDS: 0.0001 }))
      const own = playing(cheap, [record(1, 0.03)])
      expect(createPaybackPolicy(cheap, PROFILES.idle!)(own)?.dividend).toBeUndefined()
    })

    describe('with two places to upgrade', () => {
      const cheap = createCore(applyOverrides(core.config, { DIVIDEND_UPGRADE_SECONDS: 0.0001 }))
      const two = (first: ReturnType<typeof record>, second: ReturnType<typeof record>, levels = {}) =>
        stateWith(cheap, {
          cash: fromNumber(1e15),
          owned: { 'bun-tray': 30 },
          location: 2,
          conquered: [first, second],
          dividendLevels: levels,
          revision: 1,
        })
      const pick = (state: ReturnType<typeof two>) => createPaybackPolicy(cheap, PROFILES.idle!)(state)?.dividend

      it('picks the place with the lower payback: the cheaper one at equal gain', () => {
        expect(pick(two(record(0, 0.03), record(1, 0.03), { '0.0': 3 }))).toEqual({ region: 0, location: 1 })
      })

      it('picks the place whose step adds more when the prices are equal (the other is clamped by the cap)', () => {
        expect(pick(two(record(0, 0.14), record(1, 0.03)))).toEqual({ region: 0, location: 1 })
      })

      it('leaves a maxed place out whatever its price, and takes the other', () => {
        expect(pick(two(record(0, 0.15), record(1, 0.03), { '1.1': 0 }))).toEqual({ region: 0, location: 1 })
        expect(pick(two(record(0, 0.03), record(1, 0.15)))).toEqual({ region: 0, location: 0 })
      })
    })

    it('skips an upgrade at the cap', () => {
      const capped = createCore(
        applyOverrides(core.config, {
          DIVIDEND_UPGRADE_SECONDS: 0.0001,
          DIVIDEND_CAP: 0.03,
          DIVIDEND_MAX: 0.03,
          DIVIDEND_MIN: 0.03,
        }),
      )
      expect(createPaybackPolicy(capped, PROFILES.idle!)(playing(capped))?.dividend).toBeUndefined()
    })

    it('buys upgrades in a run, and the core accepts what the policy picks', () => {
      const cheap = createCore(applyOverrides(core.config, { DIVIDEND_UPGRADE_SECONDS: 0.5 }))
      const r = runOne(cheap, PROFILES.active!, 1)
      expect(r.fault).toBeNull()
      expect(r.stats.purchases.dividend ?? 0).toBeGreaterThan(0)
    })
  })

  // Story 5.4: Franchise upgrades are bought with Shares, which nothing else spends, so they never wait for Cash.
  describe('Franchise upgrades', () => {
    const ctx = { entitlements: new Set<string>() }
    const holding = (
      shares: number,
      patch: Partial<GameState> = {},
      c: ReturnType<typeof createCore> = core,
    ): GameState =>
      stateWith(c, {
        shares: fromNumber(shares),
        sharesEarned: fromNumber(shares),
        owned: { 'bun-tray': 30 },
        location: 1,
        revision: 1,
        ...patch,
      })
    const pick = (state: GameState, profile = PROFILES.idle!) => createPaybackPolicy(core, profile)(state)
    // Priced from the shipped config, so a retune of the costs does not break the tests.
    const price = (id: string) =>
      toNumber(core.derive(core.initialState(1), ctx).franchise.find((l) => l.id === id)!.cost)
    const float = price('float-in-the-till')
    const handbook = price('franchise-handbook')

    it('offers none without the Shares for one', () => {
      expect(pick(holding(0))?.franchise).toBeUndefined()
      expect(pick(holding(float - 1))?.franchise).toBeUndefined()
    })

    it('buys at exactly the line cost, not only above it', () => {
      expect(pick(holding(float))?.franchise).toBe('float-in-the-till')
      expect(pick(holding(handbook))?.franchise).toBe('franchise-handbook')
    })

    it('buys Franchise Handbook at the line cost when it is affordable, whatever the Cash', () => {
      const state = holding(handbook + 1, { cash: ZERO })
      for (const profile of [PROFILES.idle!, PROFILES.active!]) {
        const choice = pick(state, profile)
        expect(choice?.franchise).toBe('franchise-handbook')
        expect(choice?.cost).toEqual(core.derive(state, ctx).franchise.find((l) => l.id === 'franchise-handbook')!.cost)
      }
    })

    it('takes Float in the Till when only it is affordable and there is a next location to move on to', () => {
      expect(float).toBeLessThan(handbook)
      expect(pick(holding(float + 1))?.franchise).toBe('float-in-the-till')
    })

    it('values Float in the Till at nothing in a region final location, where there is no Move on', () => {
      const last = core.config.regions[0]!.locations.length - 1
      expect(pick(holding(float + 1, { location: last }))?.franchise).toBeUndefined()
    })

    it('ranks the affordable ones by payback: the Handbook ahead of the Float', () => {
      expect(pick(holding(handbook + float))?.franchise).toBe('franchise-handbook')
    })

    it('never buys Sharper Tongs or Open Late: they add no income the bot can value in Phase 1', () => {
      const capped = holding(1e12, {
        franchiseLevels: { 'franchise-handbook': 20, 'float-in-the-till': 10 },
      })
      expect(pick(capped)?.franchise).toBeUndefined()
    })

    it('skips a maxed upgrade', () => {
      const state = holding(1e12, { franchiseLevels: { 'franchise-handbook': 20 } })
      expect(pick(state)?.franchise).toBe('float-in-the-till')
    })

    it('buys in a run, and the core accepts what the policy picks', () => {
      const r = runOne(core, PROFILES.idle!, 1)
      expect(r.fault).toBeNull()
      expect(r.stats.purchases.franchise ?? 0).toBeGreaterThan(0)
      expect(Object.values(r.stats.franchise).reduce((a, b) => a + b, 0)).toBe(r.stats.purchases.franchise)
    })
  })

  it('returns the cost of the next level of the chosen item', () => {
    const choice = createPaybackPolicy(core, PROFILES.idle!)(core.initialState(1))
    expect(choice?.item).toBe('bun-tray')
    expect(choice?.cost.toNumber()).toBe(10)
  })

  it('handles ITEM_COST_GROWTH of 1 (linear bundle cost) near a milestone and runs on', () => {
    const flat = createCore(applyOverrides(core.config, { ITEM_COST_GROWTH: 1, MILESTONE_LOOKAHEAD: 10 }))
    const state = stateWith(flat, {
      owned: { 'condiment-station': 8 },
      cash: fromNumber(1e6),
      revision: 1,
    })
    expect(createPaybackPolicy(flat, PROFILES.idle!)(state)?.item).toBe('condiment-station')
    const result = runOne(flat, PROFILES.idle!, 1, { endTime: 100 })
    expect(result.fault).toBeNull()
  })
})
