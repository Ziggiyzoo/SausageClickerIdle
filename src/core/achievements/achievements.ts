import { fromNumber, gt, gte, isFinite, lt } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'
import { deepFreeze } from '../state/freeze.ts'
import { READERS } from './counters.ts'
import type { Family } from './families.ts'
import { MAX_EVENTS_PER_FAMILY, crossedBy, generatedId, generatedName, thresholdOf } from './families.ts'
import { bumpRevision } from '../state/state.ts'
import type { Derived, DeriveContext, GameEvent, GameState } from '../state/types.ts'

type Config = GameConfig['achievements'][number]
export const HIDDEN_NAME = 'Hidden achievement'
export type AchievementFeature = NonNullable<Config['unlock']>
export type AchievementLine = {
  readonly id: string
  readonly name: string
  readonly hidden: boolean
  readonly unlocked: boolean
}
export type FamilyLine = {
  readonly id: string
  readonly name: string
  readonly counter: Family['counter']
  readonly value: Big
  readonly unlocked: number
  readonly next: Big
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
      case 'regionComplete': {
        const region = c.region - 1
        const places = config.regions[region]?.locations
        if (places === undefined) return false
        return state.conquered.some((place) => place.region === region && place.location === places.length - 1)
      }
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

  // The next threshold of a family is read on every evaluation, so it is kept until the count moves.
  const nextOf = new Map<string, { readonly count: number; readonly at: Big }>()
  const next = (family: Family, count: number): Big => {
    const hit = nextOf.get(family.id)
    if (hit?.count === count) return hit.at
    const at = thresholdOf(family, count)
    nextOf.set(family.id, { count, at })
    return at
  }

  const raise = (state: GameState): { counts: Record<string, number>; events: GameEvent[] } | null => {
    let counts: Record<string, number> | null = null
    const events: GameEvent[] = []
    for (const family of config.families) {
      const have = state.familyCounts[family.id] ?? 0
      const value = READERS[family.counter](state)
      if (!isFinite(value) || lt(value, next(family, have))) continue
      const reached = crossedBy(family, value)
      if (reached <= have) continue
      counts ??= { ...state.familyCounts }
      counts[family.id] = reached
      for (let n = Math.max(have, reached - MAX_EVENTS_PER_FAMILY); n < reached; n++)
        events.push({ type: 'achievementUnlocked', at: state.time, id: generatedId(family, n) })
    }
    return counts === null ? null : { counts, events }
  }

  // Callers compare `achievements` and `familyCounts` to tell an unlock, not the returned object: a rise in the highest
  // income alone returns a new one. `trackIncome` is false for an offline settle, which does not advance the highest
  // income (OD6); the next action or boundary catches it up.
  const evaluate = (state: GameState, ctx: DeriveContext, trackIncome = true, awayFor?: number): GameState => {
    const income = trackIncome ? derive(state, ctx).incomeBeforeEvents : state.highestIncome
    const tracked = gt(income, state.highestIncome) ? deepFreeze({ ...state, highestIncome: income }) : state
    const held = new Set(tracked.achievements)
    const fresh = all.length === held.size ? [] : all.filter((a) => !held.has(a.id) && met(a, tracked, awayFor))
    const raised = raise(tracked)
    if (fresh.length === 0 && raised === null) return tracked
    const events: GameEvent[] = [
      ...fresh.map((a): GameEvent => ({ type: 'achievementUnlocked', at: tracked.time, id: a.id })),
      ...(raised?.events ?? []),
    ]
    // derive reads the unlocked list and the counts, so the revision bumps as it does for a purchase.
    return bumpRevision(
      deepFreeze({
        ...tracked,
        achievements: fresh.length === 0 ? tracked.achievements : [...tracked.achievements, ...fresh.map((a) => a.id)],
        familyCounts: raised?.counts ?? tracked.familyCounts,
        outbox: [...tracked.outbox, ...events],
      }),
    )
  }

  // The ids of each feature, built once: `unlocked` is asked on every step and every buy.
  const featureIds = new Map<AchievementFeature, ReadonlySet<string>>()
  const unlocked = (state: GameState, feature: AchievementFeature): boolean => {
    let ids = featureIds.get(feature)
    if (ids === undefined) {
      ids = new Set(byFeature(feature))
      featureIds.set(feature, ids)
    }
    return state.achievements.some((id) => ids.has(id))
  }

  // A hidden achievement's name is withheld until it unlocks, here and not in the screen, so no caller can print it early
  // (Story 10.3). The id is kept: it is the key callers match on, and no screen prints it.
  const list = (state: GameState): readonly AchievementLine[] => {
    const held = new Set(state.achievements)
    return all.map((a) => {
      const unlocked = held.has(a.id)
      const hidden = a.hidden === true
      return { id: a.id, name: hidden && !unlocked ? HIDDEN_NAME : a.name, hidden, unlocked }
    })
  }

  const familyById = new Map(config.families.map((f) => [f.id, f]))
  const familyOf = (id: string): Family => {
    const family = familyById.get(id)
    if (family === undefined) throw new RangeError(`no achievement family "${id}"`)
    return family
  }

  const families = (state: GameState): readonly FamilyLine[] =>
    config.families.map((f) => {
      const have = state.familyCounts[f.id] ?? 0
      return {
        id: f.id,
        name: f.name,
        counter: f.counter,
        value: READERS[f.counter](state),
        unlocked: have,
        next: next(f, have),
      }
    })

  // Never stored, so a retune re-prices old counts (architecture 9.1: a retune that invalidates a count ships a migration).
  const generated = (id: string, n: number): { id: string; name: string; threshold: Big } => {
    if (!Number.isSafeInteger(n) || n < 0)
      throw new RangeError(`a threshold index is a whole number from 0, got ${String(n)}`)
    const family = familyOf(id)
    return { id: generatedId(family, n), name: generatedName(family, n), threshold: thresholdOf(family, n) }
  }

  return { evaluate, unlocked, list, families, generated }
}
export type Achievements = ReturnType<typeof createAchievements>
