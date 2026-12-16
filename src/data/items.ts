import type { GameConfig } from '../core/config/index.ts'

// GDD "Items by region", regions 1 to 3. Costs and outputs are placeholders; the item cost
// step is about x12 and the output step about x8. Signature effects are in core/state/signature.ts.
export const items = [
  { id: 'bun-tray', name: 'Bun Tray', baseCost: 10, baseOutput: 0.2 },
  { id: 'condiment-station', name: 'Condiment Station', baseCost: 120, baseOutput: 1.5 },
  { id: 'second-griddle', name: 'Second Griddle', baseCost: 1400, baseOutput: 12 },
  { id: 'tea-urn', name: 'Tea Urn', baseCost: 16000, baseOutput: 95 },
  { id: 'onion-fryer', name: 'Onion Fryer', baseCost: 190000, baseOutput: 750 },
  { id: 'loyalty-card-scheme', name: 'Loyalty Card Scheme', baseCost: 2.3e6, baseOutput: 6000 },
  { id: 'deckchair-delivery', name: 'Deckchair Delivery', baseCost: 28e6, baseOutput: 48000 },
  { id: 'pier-pavilion-hatch', name: 'Pier Pavilion Hatch', baseCost: 340e6, baseOutput: 380000 },
] satisfies GameConfig['items']
