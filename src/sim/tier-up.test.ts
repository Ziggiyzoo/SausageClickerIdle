import { expect, it } from 'vitest'
import { fromNumber } from '../core/big/index.ts'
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
