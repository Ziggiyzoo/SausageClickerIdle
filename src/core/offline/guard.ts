import type { GameConfig } from '../config/index.ts'
import { StateError } from '../state/error.ts'

export type WallReading = {
  readonly highWater: number | null
  readonly wallGapSeconds: number
}

const MS_PER_DAY = 86_400_000

// Pure: the caller reads the clock and holds highWater. Architecture 7.2 and 8.3.
export const createClockGuard = (config: GameConfig) => {
  const { BACKGROUND_MAX_GAP_SECONDS, WELCOME_BACK_MIN_SECONDS, CLOCK_JUMP_MAX_DAYS } = config.balance
  const maxJumpMs = CLOCK_JUMP_MAX_DAYS * MS_PER_DAY

  return {
    // A bad highWater is a bad save, not a bad clock, so it throws.
    read(highWater: number | null, wallNow: number): WallReading {
      if (highWater !== null && (typeof highWater !== 'number' || !Number.isFinite(highWater)))
        throw new StateError(`highWater must be a finite number or null, got ${String(highWater)}`)
      if (typeof wallNow !== 'number' || !Number.isFinite(wallNow)) return { highWater, wallGapSeconds: 0 }
      // With no highWater there is nothing to jump from: the first reading is adopted.
      if (highWater === null) return { highWater: wallNow, wallGapSeconds: 0 }
      const gapMs = wallNow - highWater
      if (!(gapMs > 0) || gapMs > maxJumpMs) return { highWater, wallGapSeconds: 0 }
      return { highWater: wallNow, wallGapSeconds: gapMs / 1000 }
    },
    isAway: (wallGapSeconds: number): boolean => wallGapSeconds > BACKGROUND_MAX_GAP_SECONDS,
    // Nothing credited is nothing to welcome back to, even with a minimum of 0.
    offersWelcomeBack: (creditedSeconds: number): boolean =>
      creditedSeconds > 0 && creditedSeconds >= WELCOME_BACK_MIN_SECONDS,
  }
}
