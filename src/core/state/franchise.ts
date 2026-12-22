import { fromNumber, mul, pow } from '../big/index.ts'
import { FRANCHISE_IDS } from '../config/index.ts'
import type { GameConfig } from '../config/index.ts'
import { StateError } from './error.ts'
import type { FranchiseLine, GameState } from './types.ts'

export const SECONDS_PER_MINUTE = 60
// The one definition: the core's offline cap and Night Shift price and the harness's hours all read it.
export const SECONDS_PER_HOUR = SECONDS_PER_MINUTE * 60

// The Franchise tree's arithmetic, kept in one place so `derive`, `apply` and Move on agree on it.
export const createFranchise = (config: GameConfig) => {
  const entries = new Map<string, GameConfig['franchise'][number]>(config.franchise.map((f) => [f.id, f]))
  const effect = (id: string): number => entries.get(id)!.effect

  // A stored level is checked wherever it is read: a corrupt save must not buy a discount or an
  // unbounded multiplier. Keys outside the four are refused too.
  const levels = (state: GameState): ReadonlyMap<string, number> => {
    const out = new Map<string, number>()
    for (const [id, level] of Object.entries(state.franchiseLevels)) {
      const entry = entries.get(id)
      if (entry === undefined) throw new StateError(`unknown Franchise upgrade "${id}"`)
      if (!Number.isInteger(level) || level < 0 || level > entry.maxLevel)
        throw new StateError(
          `a Franchise level must be a whole number from 0 to ${entry.maxLevel}, got ${String(level)}`,
        )
      out.set(id, level)
    }
    return out
  }

  const lines = (held: ReadonlyMap<string, number>): FranchiseLine[] =>
    config.franchise.map((f) => {
      const level = held.get(f.id) ?? 0
      return {
        id: f.id,
        level,
        maxLevel: f.maxLevel,
        maxed: level >= f.maxLevel,
        cost: mul(fromNumber(f.baseCost), pow(fromNumber(f.costGrowth), level)),
      }
    })

  return {
    has: (id: string): boolean => entries.has(id),
    levels,
    lines,
    // Reads state directly, not derive.
    counterStrength: (state: GameState): number =>
      1 + effect(FRANCHISE_IDS.tongs) * (levels(state).get(FRANCHISE_IDS.tongs) ?? 0),
    handbook: (held: ReadonlyMap<string, number>): number =>
      effect(FRANCHISE_IDS.handbook) ** (held.get(FRANCHISE_IDS.handbook) ?? 0),
    openLate: (held: ReadonlyMap<string, number>): number =>
      effect(FRANCHISE_IDS.openLate) ** (held.get(FRANCHISE_IDS.openLate) ?? 0),
    floatSeconds: (state: GameState): number =>
      SECONDS_PER_MINUTE * effect(FRANCHISE_IDS.float) * (levels(state).get(FRANCHISE_IDS.float) ?? 0),
  }
}
export type Franchise = ReturnType<typeof createFranchise>
