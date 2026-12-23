import { ZERO, add, div, fromNumber, gt, gte, mul, sub, toNumber } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'
import { NO_CONTEXT } from './context.ts'
import type { ContextSource } from './context.ts'
import { deepFreeze } from './freeze.ts'
import type { ActiveEvent, Derived, DeriveContext, GameState } from './types.ts'

// The auto-counter (Story 8.5, owner decision OD7): with Not Today, Chippy unlocked it fills a running event's counter by
// itself, AUTO_COUNTER_RATE * clickValue * counterStrength per second, on top of the player's clicks. It has no switch.
// It is not a click: no Cash, no bucket, no counted click, so it cannot break Cod Almighty's zero-click rule or a click
// family. `step` asks it for the progress of each stretch of time and for the time the goal is reached; derive's figures
// are constant between boundaries and actions, so both are exact.
export type AutoCounter = {
  // The event with `seconds` of progress added, or null when the auto-counter is not running.
  readonly progress: (state: GameState, seconds: number) => ActiveEvent | null
  // The time the counter reaches its goal if nothing changes first; null when the auto-counter is not running.
  readonly dueAt: (state: GameState) => number | null
}

export const NO_AUTO_COUNTER: AutoCounter = { progress: () => null, dueAt: () => null }

export const createAutoCounter = (
  config: GameConfig,
  derive: (state: GameState, ctx: DeriveContext) => Derived,
  unlocked: (state: GameState) => boolean,
  context: ContextSource = NO_CONTEXT,
): AutoCounter => {
  const { AUTO_COUNTER_RATE } = config.balance

  // Counter progress per second, or null when there is none to make.
  const running = (state: GameState): { event: ActiveEvent; derived: Derived; rate: Big } | null => {
    const event = state.activeEvent
    if (event === null || !(AUTO_COUNTER_RATE > 0) || !unlocked(state)) return null
    const derived = derive(state, context())
    return {
      event,
      derived,
      rate: mul(derived.clickValue, fromNumber(AUTO_COUNTER_RATE * derived.counterStrength)),
    }
  }

  return {
    progress: (state, seconds) => {
      const now = running(state)
      if (now === null) return null
      return deepFreeze({ ...now.event, counter: add(now.event.counter, mul(now.rate, fromNumber(seconds))) })
    },
    dueAt: (state) => {
      const now = running(state)
      if (now === null) return null
      // The goal is the one a click's counter is held to: this location's income before events.
      const goal = mul(now.derived.locationIncomeBeforeEvents, fromNumber(now.event.counterFactor))
      if (gte(now.event.counter, goal)) return state.time
      // No click value means no progress; dividing by it would read as an event that is countered at once.
      if (!gt(now.rate, ZERO)) return null
      const seconds = toNumber(div(sub(goal, now.event.counter), now.rate))
      return Number.isFinite(seconds) && seconds >= 0 ? state.time + seconds : null
    },
  }
}
