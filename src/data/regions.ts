import type { GameConfig } from '../core/config/index.ts'

// GDD "Locations and rival names", regions 1 to 3. rivalGrowthScale is 1 until the harness
// says otherwise; the GDD allows 1.0 to 1.5 per location. The rival is always a Batterside branch.
const location = (id: string, name: string, branch: string) => ({
  id,
  name,
  rivalName: `Batterside ${branch}`,
  rivalGrowthScale: 1,
})

export const regions = [
  {
    id: 'village-fete',
    name: 'Village Fête',
    tierLabel: 'Cart',
    itemIds: ['bun-tray', 'condiment-station', 'second-griddle', 'tea-urn'],
    locations: [
      location('parish-green', 'Parish Green', 'Tombola Stall'),
      location('duck-pond-fair', 'Duck Pond Fair', 'Pond Stall'),
      location('scout-hut-jumble', 'Scout Hut Jumble', 'Jumble Stall'),
      location('vicarage-garden-party', 'Vicarage Garden Party', 'Marquee'),
    ],
  },
  {
    id: 'high-street',
    name: 'High Street',
    tierLabel: 'Stand',
    itemIds: ['onion-fryer', 'loyalty-card-scheme'],
    locations: [
      location('market-square', 'Market Square', 'Market Hatch'),
      location('bus-station-parade', 'Bus Station Parade', 'Bus Shelter Chippy'),
      location('bank-holiday-row', 'Bank Holiday Row', 'Bank Holiday Special'),
      location('old-cinema-corner', 'The Old Cinema Corner', 'Matinee Chippy'),
    ],
  },
  {
    id: 'seaside-promenade',
    name: 'Seaside Promenade',
    tierLabel: 'Van',
    itemIds: ['deckchair-delivery', 'pier-pavilion-hatch'],
    locations: [
      location('beach-car-park', 'Beach Car Park', 'Beach Van'),
      location('crazy-golf-corner', 'Crazy Golf Corner', 'Putting Green Chippy'),
      location('pier-entrance', 'The Pier Entrance', 'Pier Pavilion'),
      location('amusement-arcade', 'Amusement Arcade', 'Arcade Fryer'),
    ],
  },
] satisfies GameConfig['regions']
