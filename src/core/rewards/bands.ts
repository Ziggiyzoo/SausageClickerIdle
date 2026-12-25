import type { BAND_IDS, GameConfig } from '../config/index.ts'
import { StateError } from '../state/error.ts'

export type BandId = (typeof BAND_IDS)[number]

// The mini-game never knows rewards exist (architecture 11).
export const createBands = (config: GameConfig) => {
  const games = new Map(config.minigames.map((game) => [game.id, game.bands]))
  // Every game agrees on a band's fraction (the schema checks it), so the first game's table answers for a band id.
  const fractions = new Map(config.minigames[0]!.bands.map((band) => [band.id, band.bandFraction]))

  return {
    // The loop relies on the schema's ascending minScore; the lowest is 0.
    resolveBand(gameId: string, score: number): BandId {
      const table = games.get(gameId)
      if (table === undefined) throw new StateError(`no mini-game "${String(gameId)}"`)
      if (typeof score !== 'number' || !Number.isFinite(score) || score < 0)
        throw new StateError(`a score must be a finite number >= 0, got ${String(score)}`)
      let reached = table[0]!.id
      for (const band of table) if (score >= band.minScore) reached = band.id
      return reached
    },
    // Untrusted input (ASVS 2.2.1): a game id from a client is checked before it is used as a key.
    hasGame(gameId: unknown): gameId is string {
      return typeof gameId === 'string' && games.has(gameId)
    },
    // Untrusted input (ASVS 2.2.1): anything but one of the four ids is undefined, whatever its type.
    fractionOf(band: unknown): number | undefined {
      return typeof band === 'string' ? fractions.get(band as BandId) : undefined
    },
  }
}
