import type { BalanceConfig, GameConfig, UnlockRule } from '../core/config/index.ts'
import { createSausageCatch, sausageCatchParams } from './sausage-catch/game.ts'
import { MAX_DURATION_MS } from './types.ts'
import type { MiniGame } from './types.ts'

// One line per game. A game takes its parameters from the config and `minigames/` may not import `data/`, so the shell calls
// this with the loaded balance. A game that is not here cannot be opened, so a test game never ships in the release build;
// the test game lives in `fixture.testing.ts` and reaches only the debug build.
export const createGames = (balance: BalanceConfig): readonly MiniGame[] => [
  createSausageCatch(sausageCatchParams(balance)) as MiniGame,
]

export type RegistryEntry = {
  readonly game: MiniGame
  readonly name: string
  readonly unlock: UnlockRule
}

export type Registry = {
  list(): readonly RegistryEntry[]
  get(id: string): RegistryEntry | undefined
  // The games available now. Phase 1 has one dimension, so callers pass `{ dimension: 1 }`.
  unlocked(player: { readonly dimension: number }): readonly RegistryEntry[]
}

const isUnlocked = (rule: UnlockRule, player: { readonly dimension: number }): boolean =>
  rule.kind === 'start' || player.dimension >= rule.dimension

const validUnlock = (rule: unknown): rule is UnlockRule => {
  if (rule === null || typeof rule !== 'object') return false
  const r = rule as { kind?: unknown; dimension?: unknown }
  if (r.kind === 'start') return true
  return r.kind === 'dimension' && typeof r.dimension === 'number' && Number.isInteger(r.dimension) && r.dimension >= 2
}

// Validated config already has an unlock on every game; the check here guards a caller that builds its own config list.
export const createRegistry = (games: readonly MiniGame[], config: GameConfig['minigames']): Registry => {
  const entries: RegistryEntry[] = []
  const seen = new Set<string>()
  for (const game of games) {
    const id = String(game.id)
    if (seen.has(id)) throw new Error(`mini-game "${id}" is registered twice`)
    seen.add(id)
    if (!Number.isFinite(game.maxDurationMs) || game.maxDurationMs <= 0 || game.maxDurationMs > MAX_DURATION_MS)
      throw new Error(
        `mini-game "${id}" has maxDurationMs ${String(game.maxDurationMs)}; it must be above 0 and at most ${MAX_DURATION_MS}`,
      )
    if (
      typeof game.hint?.primary !== 'string' ||
      game.hint.primary === '' ||
      typeof game.hint.keys !== 'string' ||
      game.hint.keys === ''
    )
      throw new Error(`mini-game "${id}" needs hint text for both lines`)
    const entry = config.find((c) => c.id === id)
    if (entry === undefined) throw new Error(`mini-game "${id}" has no entry in the config`)
    if (!validUnlock(entry.unlock)) throw new Error(`mini-game "${id}" has no valid unlock rule in the config`)
    entries.push({ game, name: entry.name, unlock: entry.unlock })
  }
  for (const c of config) {
    if (!seen.has(c.id)) throw new Error(`mini-game "${c.id}" is in the config but has no implementation`)
  }
  const byId = new Map(entries.map((e) => [e.game.id, e]))
  return {
    list: () => entries,
    get: (id) => byId.get(id),
    unlocked: (player) => entries.filter((e) => isUnlocked(e.unlock, player)),
  }
}
