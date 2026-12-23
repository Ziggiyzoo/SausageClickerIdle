import { crossedBy } from '../core/achievements/families.ts'
import type { Core, GameState } from '../core/index.ts'
import { deepFreeze } from '../core/state/freeze.ts'

// Holding everything keeps a hand-built state from tripping an unlock on a run's first action: that runs the win check
// (Story 8.1), which could win the location at once, and the bot would Move on and reset the state the setup builds.
export const holdingEverything = (core: Core, state: GameState): GameState => {
  let held: GameState = deepFreeze({
    ...state,
    achievements: core.config.achievements.map((a) => a.id),
    revision: state.revision + 1,
  })
  // An unlock raises income, which can reach the next threshold of the highest-income family, so repeat until nothing moves.
  for (let round = 0; round < 8; round++) {
    const highestIncome = core.derive(held, core.context()).incomeBeforeEvents
    const probe = deepFreeze({ ...held, highestIncome })
    const familyCounts = Object.fromEntries(
      core.achievements.families(probe).map((line) => {
        const family = core.config.families.find((f) => f.id === line.id)!
        return [line.id, crossedBy(family, line.value)]
      }),
    )
    const same = core.config.families.every((f) => (held.familyCounts[f.id] ?? 0) === familyCounts[f.id])
    held = deepFreeze({ ...probe, familyCounts, revision: probe.revision + 1 })
    if (same) return held
  }
  throw new Error('the unlock counts did not settle')
}
