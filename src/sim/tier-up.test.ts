import { expect, it } from 'vitest'
import { fromNumber, toNumber } from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import { config } from '../data/index.ts'

it.each([
  ['high-street', 'onion-fryer', 'Onion Fryer', 190_000, 750],
  ['high-street', 'loyalty-card-scheme', 'Loyalty Card Scheme', 2_300_000, 6_000],
  ['seaside-promenade', 'deckchair-delivery', 'Deckchair Delivery', 28_000_000, 48_000],
  ['seaside-promenade', 'pier-pavilion-hatch', 'Pier Pavilion Hatch', 340_000_000, 380_000],
])('ships the GDD cost and output for %s equipment %s', (regionId, id, name, baseCost, baseOutput) => {
  expect(config.items.find((item) => item.id === id)).toEqual({ id, name, baseCost, baseOutput })
  expect(config.regions.find((region) => region.itemIds.includes(id))?.id).toBe(regionId)
})

it('offers and sells shipped equipment from every reached region at each location', () => {
  const core = createCore(config)
  const initial = core.initialState(1)
  for (const [region, { locations }] of config.regions.entries()) {
    const reached = ['grill-master', ...config.regions.slice(0, region + 1).flatMap(({ itemIds }) => itemIds)]
    const future = config.regions.slice(region + 1).flatMap(({ itemIds }) => itemIds)
    for (const [location] of locations.entries()) {
      const state = { ...initial, region, location, cash: fromNumber(1e12) }
      expect(core.buyable(state), `${region}.${location}`).toEqual(reached)
      for (const item of reached) expect(core.applyResult(state, { type: 'buy', item }).result).toBe('ok')
      for (const item of future) {
        const out = core.applyResult(state, { type: 'buy', item })
        expect(out.result).toBe('locked')
        expect(out.state).toBe(state)
      }
    }
  }
})

it('moves from Cart to Stand to Van with Cash income scaled only by the Fête achievement', () => {
  const core = createCore(config)
  const ctx = { entitlements: new Set<string>() }
  const owned = { 'bun-tray': 5 }
  const initial = { ...core.initialState(1), owned }
  const cartIncome = toNumber(core.derive(initial, ctx).incomePerSecond)
  expect(cartIncome).toBeGreaterThan(0)
  const feteAwards = ['fete-worse-than-death']
  const feteMultiplier = 1 + config.balance.ACHIEVEMENT_BONUS * feteAwards.length

  let state = initial
  for (const [region, tierLabel] of ['Stand', 'Van'].entries()) {
    const departure = {
      ...state,
      location: config.regions[region]!.locations.length - 1,
      win: { heldSince: state.time, peakShare: config.balance.WIN_THRESHOLD },
    }
    const moved = core.applyResult(departure, { type: 'moveOn' })
    expect(moved.result).toBe('ok')
    expect(moved.state).toMatchObject({ region: region + 1, location: 0 })
    expect(config.regions[moved.state.region]!.tierLabel).toBe(tierLabel)
    expect(moved.state.achievements).toEqual(feteAwards)
    expect(moved.state.familyCounts).toEqual(initial.familyCounts)
    // Isolate the same equipment setup from the dividends earned by departure.
    const restocked = { ...moved.state, owned, conquered: [] }
    expect(toNumber(core.derive(restocked, ctx).incomePerSecond)).toBeCloseTo(cartIncome * feteMultiplier, 10)
    state = restocked
  }
})

it('produces the same Onion Fryer Cash income as a Stand and a Van', () => {
  const core = createCore(config)
  const ctx = { entitlements: new Set<string>() }
  const state = { ...core.initialState(1), owned: { 'onion-fryer': 1 } }
  const { baseOutput } = config.items.find(({ id }) => id === 'onion-fryer')!

  const standIncome = toNumber(core.derive({ ...state, region: 1 }, ctx).incomePerSecond)
  const vanIncome = toNumber(core.derive({ ...state, region: 2 }, ctx).incomePerSecond)

  expect(standIncome).toBeCloseTo(baseOutput, 10)
  expect(vanIncome).toBeCloseTo(baseOutput, 10)
  expect(vanIncome).toBeCloseTo(standIncome, 10)
})
