import type { GameConfig } from '../core/config/index.ts'

// Reward bands (GDD "Mini-games"): the fractions are the GDD's (40, 60, 80 and 100% of MINIGAME_REWARD_CAP). The
// minimum scores are the GDD's Sausage Catch figures, on the game's own score: sausages caught
// minus a penalty per burnt one. Epic 9 may retune them by playtest once the game exists.
export const minigames = [
  {
    id: 'sausage-catch',
    name: 'Sausage Catch',
    // GDD "Mini-games": available from the start.
    unlock: { kind: 'start' },
    bands: [
      { id: 'bad', minScore: 0, bandFraction: 0.4 },
      { id: 'ok', minScore: 10, bandFraction: 0.6 },
      { id: 'good', minScore: 16, bandFraction: 0.8 },
      { id: 'perfect', minScore: 22, bandFraction: 1 },
    ],
  },
] satisfies GameConfig['minigames']
