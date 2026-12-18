import { describe, expect, it } from 'vitest'
import { toNumber } from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import { config } from '../data/index.ts'

// Core tests may not import src/data, so the shipped region 1 values are checked here.
describe('rival values for the shipped region 1 locations', () => {
  const core = createCore(config)
  const { RIVAL_REGION_BASE, RIVAL_LOCATION_STEP, RIVAL_LIMIT_RATIO, RIVAL_GROWTH } = config.balance

  it('has a base stepping up by RIVAL_LOCATION_STEP, a ceiling at RIVAL_LIMIT_RATIO times it, and a growth per location', () => {
    const locations = config.regions[0]!.locations
    expect(locations).toHaveLength(4)
    locations.forEach((location, i) => {
      const base = RIVAL_REGION_BASE * RIVAL_LOCATION_STEP ** i
      expect(toNumber(core.rival.base(0, i)), location.id).toBeCloseTo(base, 9)
      expect(toNumber(core.rival.limit(0, i)), location.id).toBeCloseTo(base * RIVAL_LIMIT_RATIO, 9)
      expect(core.rival.growth(0, i), location.id).toBeCloseTo(RIVAL_GROWTH * location.rivalGrowthScale, 15)
    })
  })

  it('has region 1 in order, each location with its rival branch name (GDD "Locations and rival names")', () => {
    const [region] = config.regions
    expect(region!.name).toBe('Village Fête')
    expect(region!.locations.map((l) => [l.name, l.rivalName])).toEqual([
      ['Parish Green', 'Batterside Tombola Stall'],
      ['Duck Pond Fair', 'Batterside Pond Stall'],
      ['Scout Hut Jumble', 'Batterside Jumble Stall'],
      ['Vicarage Garden Party', 'Batterside Marquee'],
    ])
  })

  it('names a rival branch for every location of every region', () => {
    for (const region of config.regions)
      for (const location of region.locations)
        expect(location.rivalName.startsWith('Batterside '), location.id).toBe(true)
  })

  it('starts the first location at the rival base with the player at 0 share', () => {
    const s = core.initialState(1)
    expect(toNumber(core.rival.income(s))).toBeCloseTo(RIVAL_REGION_BASE, 12)
    expect(core.rival.share(s, { entitlements: new Set() })).toBe(0)
  })
})
