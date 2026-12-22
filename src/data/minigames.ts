import type { GameConfig } from '../core/config/index.ts'

// Reward bands (GDD "Mini-games"): the fractions are the GDD's (40, 60, 80 and 100% of MINIGAME_REWARD_CAP). The
// minimum scores are owner-to-confirm placeholders on a 0 to 100 scale (Story 6.3, owner decision OD5), not the
// GDD's Sausage Catch 0 / 10 / 16 / 22: Epic 9 sets the real score table when the game exists, by playtest.
export const minigames = [
  {
    id: 'sausage-catch',
    name: 'Sausage Catch',
    bands: [
      { id: 'bad', minScore: 0, bandFraction: 0.4 },
      { id: 'ok', minScore: 25, bandFraction: 0.6 },
      { id: 'good', minScore: 50, bandFraction: 0.8 },
      { id: 'perfect', minScore: 75, bandFraction: 1 },
    ],
  },
] satisfies GameConfig['minigames']
