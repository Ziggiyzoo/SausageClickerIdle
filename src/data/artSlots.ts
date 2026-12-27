import { regions } from './regions.ts'

// The fixed art slots (GDD "Art Style"; Story 10.1, OD6). The interface comes first, so each slot is a plain card with a text
// label until Phase 5 fills it: the layout holds a slot, not an image, and filling one changes no layout.
export type ArtSlotKind = 'stand' | 'rival-shop' | 'customer' | 'map-tile'
export type ArtSlot = {
  readonly id: string
  readonly kind: ArtSlotKind
  readonly label: string
  // The first phase whose game shows this slot; the shell draws a card for each slot at or before the running phase.
  readonly phase: number
}

// One stand and one rival shop per region, in region order (GDD "Level Types"). The names are the GDD's tier and shop
// names, not the placeholder region names in regions.ts: the slots outlive them.
const TIERS = ['Cart', 'Stand', 'Van', 'Stall', 'Kiosk', 'Concession stand', 'Diner', 'Franchise'] as const
const RIVAL_SHOPS = [
  'Fête chip stall',
  'High street chippy',
  'Chip van',
  'Festival chippy',
  'Food-court chippy',
  'Stadium chip kiosk',
  'Sit-down fish restaurant',
  'Chain HQ',
] as const
// The phase each region opens in (GDD "Level Types").
const REGION_PHASES = [1, 2, 2, 3, 3, 3, 3, 3] as const
// The GDD's five customer types and the phase each arrives in.
const CUSTOMERS = [
  ['food-critic', 'Food critic', 1],
  ['bulk-order', 'Bulk order', 1],
  ['investor', 'Investor', 2],
  ['rival-spy', 'Rival spy', 2],
  ['street-performer', 'Street performer', 3],
] as const

export const artSlots: readonly ArtSlot[] = [
  ...TIERS.map((tier, i): ArtSlot => ({
    id: `stand-${i + 1}`,
    kind: 'stand',
    label: `Tier ${i + 1}: ${tier}`,
    phase: REGION_PHASES[i]!,
  })),
  ...RIVAL_SHOPS.map((shop, i): ArtSlot => ({
    id: `rival-shop-${i + 1}`,
    kind: 'rival-shop',
    label: `Rival shop: ${shop}`,
    phase: REGION_PHASES[i]!,
  })),
  ...CUSTOMERS.map(([id, name, phase]): ArtSlot => ({
    id: `customer-${id}`,
    kind: 'customer',
    label: `Customer: ${name}`,
    phase,
  })),
  // Locations are named for regions 1 to 3 only (the rest wait for the Phase 3 update); region 1's are Phase 1.
  ...regions.flatMap((region, r) =>
    region.locations.map((location): ArtSlot => ({
      id: `map-tile-${location.id}`,
      kind: 'map-tile',
      label: `Map tile: ${location.name}`,
      phase: r === 0 ? 1 : 2,
    })),
  ),
]

export const slotsFilledIn = (phase: number): readonly ArtSlot[] => artSlots.filter((slot) => slot.phase <= phase)
