import type { GameConfig } from '../core/config/index.ts'

// GDD "Locations and rival names", regions 1 to 3. rivalGrowthScale is 1 until the harness
// says otherwise; the GDD allows 1.0 to 1.5 per location.
const location = (id: string, name: string) => ({ id, name, rivalGrowthScale: 1 })

export const regions = [
  {
    id: 'village-fete',
    name: 'Village Fête',
    itemIds: ['bun-tray', 'condiment-station', 'second-griddle', 'tea-urn'],
    locations: [
      location('parish-green', 'Parish Green'),
      location('duck-pond-fair', 'Duck Pond Fair'),
      location('scout-hut-jumble', 'Scout Hut Jumble'),
      location('vicarage-garden-party', 'Vicarage Garden Party'),
    ],
  },
  {
    id: 'market-town',
    name: 'Market Town',
    itemIds: ['onion-fryer', 'loyalty-card-scheme'],
    locations: [
      location('market-square', 'Market Square'),
      location('bus-station-parade', 'Bus Station Parade'),
      location('bank-holiday-row', 'Bank Holiday Row'),
      location('old-cinema-corner', 'The Old Cinema Corner'),
    ],
  },
  {
    id: 'seaside',
    name: 'Seaside',
    itemIds: ['deckchair-delivery', 'pier-pavilion-hatch'],
    locations: [
      location('beach-car-park', 'Beach Car Park'),
      location('crazy-golf-corner', 'Crazy Golf Corner'),
      location('pier-entrance', 'The Pier Entrance'),
      location('amusement-arcade', 'Amusement Arcade'),
    ],
  },
] satisfies GameConfig['regions']
