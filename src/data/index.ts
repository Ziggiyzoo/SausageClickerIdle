import type { GameConfig } from '../core/config/index.ts'
import { achievements, families } from './achievements.ts'
import { balance } from './balance.ts'
import { events } from './events.ts'
import { franchise } from './franchise.ts'
import { items } from './items.ts'
import { minigames } from './minigames.ts'
import { regions } from './regions.ts'

// Small, Big, Huge (GDD "Milestones"): the highest tier a level reaches is the one that applies.
const milestoneTiers = [
  { id: 'small', every: 10 },
  { id: 'big', every: 100 },
  { id: 'huge', every: 1000 },
] satisfies GameConfig['milestoneTiers']

export const config = {
  balance,
  milestoneTiers,
  items,
  regions,
  dimensionUnlockRegion: 3,
  events,
  franchise,
  minigames,
  achievements,
  families,
} satisfies GameConfig
