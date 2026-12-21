import type { GameConfig } from '../core/config/index.ts'

// GDD "Upgrade Trees", Franchise tree. Cost of the next level is baseCost x costGrowth^level Shares.
// `effect` is per level: Sharper Tongs adds it to counter strength (+20%), Open Late multiplies the
// customer interval by it, Float in the Till is minutes of previous income, and the Handbook
// multiplies income by it. Placeholders for the harness to retune (owner decision OD1 allows the base
// costs and growths only); the level limits and effects are the GDD's.
// Story 5.4 retune (OD1, owner to confirm): Float in the Till 20 -> 40 and Franchise Handbook 50 -> 100
// Shares (GDD 20 and 50). At 20 the idle bot bought Float before its second Move on, and a minute of
// previous income won location 3 on arrival (stall-ratio and dividend-band failed); at 50 or 60 the
// Handbook reached the active bot before region 1's last location and cut region time to 2,921 s (target
// min 3,240 with tolerance). Values from 90 up leave active and baseline unchanged, and from 30 to 60 Float is bought alike.
export const franchise = [
  { id: 'sharper-tongs', name: 'Sharper Tongs', maxLevel: 10, baseCost: 10, costGrowth: 2.2, effect: 0.2 },
  { id: 'open-late', name: 'Open Late', maxLevel: 10, baseCost: 15, costGrowth: 2.4, effect: 0.95 },
  { id: 'float-in-the-till', name: 'Float in the Till', maxLevel: 10, baseCost: 40, costGrowth: 2, effect: 1 },
  { id: 'franchise-handbook', name: 'Franchise Handbook', maxLevel: 20, baseCost: 100, costGrowth: 2.8, effect: 1.1 },
] satisfies GameConfig['franchise']
