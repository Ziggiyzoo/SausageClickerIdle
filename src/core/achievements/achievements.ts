import { fromNumber, gt, gte } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import type { CounterName, GameConfig } from '../config/index.ts'
import { deepFreeze } from '../state/freeze.ts'
import { bumpRevision } from '../state/state.ts'
import type { Derived, DeriveContext, GameEvent, GameState } from '../state/types.ts'

type Config = GameConfig['achievements'][number]
export type AchievementFeature = NonNullable<Config['unlock']>

// One reader per named counter. Shares read `sharesEarned`, which a Franchise purchase leaves alone (OD6).
const READERS: Readonly<Record<CounterName, (state: GameState) => Big>> = {
  clicks: (s) => fromNumber(s.clicks),
  eventsCountered: (s) => fromNumber(s.eventsCountered),
  customersServed: (s) => fromNumber(s.customersServed),
  locationsConquered: (s) => fromNumber(s.conquered.length),
  cashEarned: (s) => s.cashEarned,
  sharesEarned: (s) => s.sharesEarned,
  highestIncomePerSecond: (s) => s.highestIncome,
}

// The achievement framework (Story 8.1). `evaluate` runs after every action and boundary, at the end of a step, after an
// offline settle and on a load. It never runs the win check itself: the caller does, because an unlock raises income.
export const createAchievements = (config: GameConfig, derive: (state: GameState, ctx: DeriveContext) => Derived) => {
  const list = config.achievements
  const byFeature = (feature: AchievementFeature): readonly string[] =>
    list.filter((a) => a.unlock === feature).map((a) => a.id)

  const met = (a: Config, state: GameState): boolean => {
    const c = a.condition
    if (c.kind === 'counter') return gte(READERS[c.counter](state), fromNumber(c.threshold))
    // The outbox holds what this action or boundary raised (and anything not yet drained); an unlock is once, so an event
    // seen again changes nothing.
    return state.outbox.some((e) => e.type === c.event && (c.id === undefined || (e as { id?: string }).id === c.id))
  }

  // The same object when nothing changed, so a caller can tell by identity. `trackIncome` is false for an offline settle,
  // which does not advance the highest income (OD6); the next action or boundary catches it up.
  const evaluate = (state: GameState, ctx: DeriveContext, trackIncome = true): GameState => {
    const income = trackIncome ? derive(state, ctx).incomeBeforeEvents : state.highestIncome
    const tracked = gt(income, state.highestIncome) ? deepFreeze({ ...state, highestIncome: income }) : state
    if (list.length === tracked.achievements.length) return tracked
    const held = new Set(tracked.achievements)
    const fresh = list.filter((a) => !held.has(a.id) && met(a, tracked))
    if (fresh.length === 0) return tracked
    const events: GameEvent[] = fresh.map((a) => ({ type: 'achievementUnlocked', at: tracked.time, id: a.id }))
    // derive reads the unlocked list, so the revision bumps as it does for a purchase.
    return bumpRevision(
      deepFreeze({
        ...tracked,
        achievements: [...tracked.achievements, ...fresh.map((a) => a.id)],
        outbox: [...tracked.outbox, ...events],
      }),
    )
  }

  // Whether an unlocked achievement grants a quality-of-life feature (Story 8.5 reads this).
  const unlocked = (state: GameState, feature: AchievementFeature): boolean => {
    const ids = byFeature(feature)
    return state.achievements.some((id) => ids.includes(id))
  }

  return { evaluate, unlocked }
}
export type Achievements = ReturnType<typeof createAchievements>
