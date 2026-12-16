import { ONE, fromNumber, mul, pow } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'

export type MilestoneCounts = { readonly small: number; readonly big: number; readonly huge: number }

// Level arithmetic, not iteration: a bulk jump across any number of milestones costs the same as
// one level. Config validation guarantees each tier's `every` is a multiple of the one before.
// Tier ids are fixed by the GDD (small, big, huge); only their spacing is tunable.
export const createMilestones = (config: GameConfig) => {
  const every = (id: string): number => {
    const tier = config.milestoneTiers.find((t) => t.id === id)
    if (tier === undefined) throw new Error(`milestoneTiers needs a "${id}" tier`)
    return tier.every
  }
  const smallEvery = every('small')
  const bigEvery = every('big')
  const hugeEvery = every('huge')
  const { MILESTONE_SMALL, MILESTONE_BIG } = config.balance
  const small = fromNumber(MILESTONE_SMALL)
  const big = fromNumber(MILESTONE_BIG)

  // Milestones of each tier at or below `level`, counting a level only at its highest tier.
  const counts = (level: number): MilestoneCounts => ({
    small: Math.floor(level / smallEvery) - Math.floor(level / bigEvery),
    big: Math.floor(level / bigEvery) - Math.floor(level / hugeEvery),
    huge: Math.floor(level / hugeEvery),
  })

  return {
    tier: (level: number): 'small' | 'big' | 'huge' | null => {
      if (!(level > 0)) return null
      if (level % hugeEvery === 0) return 'huge'
      if (level % bigEvery === 0) return 'big'
      return level % smallEvery === 0 ? 'small' : null
    },
    counts,
    // Huge levels add no multiplier here; signature effects arrive with Story 2.5.
    multiplier: (level: number): Big => {
      const c = counts(level)
      return c.small === 0 && c.big === 0 ? ONE : mul(pow(small, c.small), pow(big, c.big))
    },
    bigCount: (level: number): number => counts(level).big,
    // Milestone levels in (from, to], every tier counted, so a jump of many levels counts each.
    crossed: (from: number, to: number): number =>
      Math.max(0, Math.floor(to / smallEvery) - Math.floor(from / smallEvery)),
  }
}
