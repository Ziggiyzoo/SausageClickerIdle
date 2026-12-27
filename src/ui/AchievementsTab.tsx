import { shownNumber } from './play.ts'
import { Num } from './Figure.tsx'
import { useGame, useGameView, useSay } from './useGame.ts'

const countOf = (counts: Readonly<Record<string, number>>, held: number): number =>
  Object.values(counts).reduce((n, count) => n + count, held)

// The core's list withholds a locked hidden achievement's name (Story 10.3), so this prints `name` as it is and the words
// "locked" or "unlocked" carry the state (WCAG 1.4.1).
export function AchievementsTab() {
  const { core, store, format } = useGameView()
  const say = useSay()
  // Selected as the saved lists themselves: they keep their identity until an unlock changes them.
  const held = useGame((s) => s.state.achievements)
  const counts = useGame((s) => s.state.familyCounts)
  const multiplier = useGame((s) => s.derived.achievementMultiplier)
  const state = store.getSnapshot().state
  const total = countOf(counts, held.length)
  return (
    <>
      <p>
        Achievement bonus: +{shownNumber((multiplier - 1) * 100)}% income from {total}{' '}
        {total === 1 ? 'achievement' : 'achievements'}
      </p>
      <section aria-label="Your achievements">
        <h3>Achievements</h3>
        <ul aria-label="Achievements" role="list">
          {core.achievements.list(state).map((a) => (
            <li key={a.id}>
              {a.name}: {a.unlocked ? 'unlocked' : 'locked'}
            </li>
          ))}
        </ul>
      </section>
      <section aria-label="Milestones">
        <h3>Milestones</h3>
        <ul aria-label="Milestone families" role="list">
          {core.achievements.families(state).map((f) => (
            <li key={f.id}>
              {f.name}: {f.unlocked} unlocked, next at <Num visual={format(f.next)} spoken={say(f.next)} />
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
