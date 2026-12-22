import { fromNumber, mul } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'
import { StateError } from './error.ts'
import type { GameState, NightShiftLine } from './types.ts'

const SECONDS_PER_HOUR = 3600

// The Night Shift's arithmetic in one place, so `derive` and `apply` agree on it. The level lives in
// `state.dimensionScope.nightShift`.
export const createNightShift = (config: GameConfig) => {
  const { NIGHT_SHIFT_MAX_LEVEL, NIGHT_SHIFT_BASE_HOURS, NIGHT_SHIFT_GROWTH, NIGHT_SHIFT_RATE_STEP } = config.balance
  const { NIGHT_SHIFT_CAP_STEP_HOURS } = config.balance

  // Checked on every derive miss, like the Franchise levels: a corrupt level must not buy an unbounded rate or cap.
  const level = (state: GameState): number => {
    const scope = state.dimensionScope as unknown
    if (typeof scope !== 'object' || scope === null) throw new StateError('the state has no dimensionScope')
    const stored = (scope as GameState['dimensionScope']).nightShift
    if (!Number.isInteger(stored) || stored < 0 || stored > NIGHT_SHIFT_MAX_LEVEL)
      throw new StateError(
        `a Night Shift level must be a whole number from 0 to ${NIGHT_SHIFT_MAX_LEVEL}, got ${String(stored)}`,
      )
    return stored
  }

  return {
    level,
    rateBonus: (held: number): number => NIGHT_SHIFT_RATE_STEP * held,
    capBonusSeconds: (held: number): number => NIGHT_SHIFT_CAP_STEP_HOURS * held * SECONDS_PER_HOUR,
    // Hours of the income the player earns now (before events, dividends included), so the price follows the economy
    // and a rival event in progress does not move it. With no income the price is 0 and a buy refuses it.
    line: (held: number, income: Big): NightShiftLine => ({
      level: held,
      maxLevel: NIGHT_SHIFT_MAX_LEVEL,
      maxed: held >= NIGHT_SHIFT_MAX_LEVEL,
      cost: mul(income, fromNumber(NIGHT_SHIFT_BASE_HOURS * SECONDS_PER_HOUR * NIGHT_SHIFT_GROWTH ** held)),
    }),
  }
}
export type NightShift = ReturnType<typeof createNightShift>
