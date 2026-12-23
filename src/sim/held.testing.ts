import { gte } from '../core/big/index.ts'
import type { Core, GameState } from '../core/index.ts'
import { deepFreeze } from '../core/state/freeze.ts'

// A state that already holds every listed achievement and every family threshold its counters have reached, income
// included. A test that builds a rich state by hand needs it: an unlock found by a run's first action runs the win check
// (Story 8.1), which could win the location at once, and the bot would Move on and reset the state the setup builds.
// Read from the config, so a story that adds achievements or families cannot break such a setup.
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
        let n = 0
        while (gte(line.value, core.achievements.generated(line.id, n).threshold)) n++
        return [line.id, n]
      }),
    )
    const same = core.config.families.every((f) => (held.familyCounts[f.id] ?? 0) === familyCounts[f.id])
    held = deepFreeze({ ...probe, familyCounts, revision: probe.revision + 1 })
    if (same) return held
  }
  throw new Error('the unlock counts did not settle')
}
