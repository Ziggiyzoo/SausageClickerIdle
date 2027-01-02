import { tinyConfig } from '../core/config/fixture.ts'
import type { GameConfig } from '../core/index.ts'

export const miniConfigPhase2 = (): GameConfig => {
  const base = tinyConfig()
  const tierItems = [base.items.slice(0, 1), base.items.slice(1, 2), base.items.slice(2)]
  return {
    ...base,
    balance: {
      ...base.balance,
      WIN_THRESHOLD: 0.8,
      RIVAL_REGION_STEP: 3,
      RIVAL_LOCATION_STEP: 2,
      RIVAL_GROWTH: 0.00001,
      // Earlier conquests carry forward, so both later windows need room below the dividend ceiling.
      DIVIDEND_MIN: 0.035,
      DIVIDEND_MAX: 0.035,
    },
    items: base.items.map((item) => ({ ...item, baseCost: 3, baseOutput: 1.5 })),
    dimensionUnlockRegion: 3,
    regions: tierItems.map((items, index) => {
      const region = index + 1
      return {
        id: `region-${region}`,
        name: `Region ${region}`,
        tierLabel: `Tier ${region}`,
        itemIds: items.map(({ id }) => id),
        locations: [1, 2, 3, 4].map((location) => ({
          id: `location-${region}-${location}`,
          name: `Location ${location}`,
          rivalName: 'Rival',
          rivalGrowthScale: 1,
        })),
      }
    }),
  }
}
