import { fromNumber, gt, gte } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import type { CounterName, GameConfig } from '../config/index.ts'
import { deepFreeze } from '../state/freeze.ts'
import { bumpRevision } from '../state/state.ts'
import type { Derived, DeriveContext, GameEvent, GameState } from '../state/types.ts'

type Config = GameConfig['achievements'][number]
export type AchievementFeature = NonNullable<Config['unlock']>
export type AchievementLine = {
  readonly id: string
  readonly name: string
  readonly hidden: boolean
  readonly unlocked: boolean
}

// Shares read `sharesEarned`, which a Franchise purchase leaves alone (OD6).
const READERS: Readonly<Record<CounterName, (state: GameState) => Big>> = {
  clicks: (s) => fromNumber(s.clicks),
  eventsCountered: (s) => fromNumber(s.eventsCountered),
  customersServed: (s) => fromNumber(s.customersServed),
  locationsConquered: (s) => fromNumber(s.conquered.length),
  cashEarned: (s) => s.cashEarned,
  sharesEarned: (s) => s.sharesEarned,
  highestIncomePerSecond: (s) => s.highestIncome,
  grillMasterLevel: (s) => fromNumber(s.grillMaster),
}

// The achievement framework (Story 8.1). `evaluate` runs after every action and boundary, at the end of a step, after an
// offline settle and on a load. It never runs the win check itself: the caller does, because an unlock raises income.
export const createAchievements = (config: GameConfig, derive: (state: GameState, ctx: DeriveContext) => Derived) => {
  const all = config.achievements
  const byFeature = (feature: AchievementFeature): readonly string[] =>
    all.filter((a) => a.unlock === feature).map((a) => a.id)

  // `awayFor` is the absence a settle reports, and only a settle passes it: an absence is not stored, so `absence` is not
  // retroactive, as an event condition is not (it reads the unsaved outbox). The others read saved state.
  const met = (a: Config, state: GameState, awayFor: number | undefined): boolean => {
    const c = a.condition
    switch (c.kind) {
      case 'counter':
        return gte(READERS[c.counter](state), fromNumber(c.threshold))
      case 'itemLevel':
        return (state.owned[c.item] ?? 0) >= c.threshold
      case 'endOfSlice':
        return state.endOfSlice
      case 'winWithoutClicks':
        // `win` stays set until Move on, but the unlock is found when the win is made (the same action or boundary), while
        // the count is still 0; a later click cannot take it back, and a click before the win prevents it.
        return state.win !== null && state.locationClicks === 0
      case 'counterWithoutItem':
        return gte(READERS[c.counter](state), fromNumber(c.threshold)) && (state.owned[c.item] ?? 0) === 0
      case 'absence':
        return awayFor !== undefined && awayFor >= c.seconds
      case 'event':
        // The outbox holds what this action or boundary raised (and anything not yet drained); an unlock is once, so an
        // event seen again changes nothing.
        return state.outbox.some(
          (e) => e.type === c.event && (c.id === undefined || (e as { id?: string }).id === c.id),
        )
    }
  }

  // Callers compare `achievements` to tell an unlock, not the returned object: a rise in the highest income alone returns
  // a new one. `trackIncome` is false for an offline settle, which does not advance the highest income (OD6); the next
  // action or boundary catches it up.
  const evaluate = (state: GameState, ctx: DeriveContext, trackIncome = true, awayFor?: number): GameState => {
    const income = trackIncome ? derive(state, ctx).incomeBeforeEvents : state.highestIncome
    const tracked = gt(income, state.highestIncome) ? deepFreeze({ ...state, highestIncome: income }) : state
    if (all.length === tracked.achievements.length) return tracked
    const held = new Set(tracked.achievements)
    const fresh = all.filter((a) => !held.has(a.id) && met(a, tracked, awayFor))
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

  const unlocked = (state: GameState, feature: AchievementFeature): boolean => {
    const ids = byFeature(feature)
    return state.achievements.some((id) => ids.includes(id))
  }

  // The list the screen draws (Epic 10): config order, the `hidden` flag and whether it is unlocked. A hidden entry that is
  // not unlocked is for the screen to show as a blank.
  const list = (state: GameState): readonly AchievementLine[] => {
    const held = new Set(state.achievements)
    return all.map((a) => ({ id: a.id, name: a.name, hidden: a.hidden === true, unlocked: held.has(a.id) }))
  }

  return { evaluate, unlocked, list }
}
export type Achievements = ReturnType<typeof createAchievements>
