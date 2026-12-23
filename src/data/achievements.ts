import type { GameConfig } from '../core/config/index.ts'

// The achievement list (GDD "Meta-Progression"). Story 8.1 builds the framework and ships the list empty; Story 8.2
// adds the hand-made core set, 8.3 the hidden jokes and 8.4 the generated families, each threshold a key here or in
// balance.ts (owner decisions OD1 and OD2). While it is empty the income bonus is neutral and no run unlocks anything.
export const achievements: GameConfig['achievements'] = []
