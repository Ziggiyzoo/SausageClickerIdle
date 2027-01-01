import { expect, it } from 'vitest'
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
