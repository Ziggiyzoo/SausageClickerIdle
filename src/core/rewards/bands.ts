import type { BAND_IDS } from '../config/index.ts'
import type { GameConfig } from '../config/index.ts'
import { StateError } from '../state/error.ts'

export type BandId = (typeof BAND_IDS)[number]

// Pure lookups over the config's score tables. The mini-game never knows rewards exist (architecture 11).
export const createBands = (config: GameConfig) => {
  const games = new Map(config.minigames.map((game) => [game.id, game.bands]))
  // Every game agrees on a band's fraction (the schema checks it), so the first game's table answers for a band id.
  const fractions = new Map(config.minigames[0]!.bands.map((band) => [band.id, band.bandFraction]))

  return {
    // The highest band whose minimum the score reaches. The lowest minimum is 0, so any score from 0 up gets a band.
    resolveBand(gameId: string, score: number): BandId {
      const table = games.get(gameId)
      if (table === undefined) throw new StateError(`no mini-game "${String(gameId)}"`)
      if (typeof score !== 'number' || !Number.isFinite(score) || score < 0)
        throw new StateError(`a score must be a finite number >= 0, got ${String(score)}`)
      let reached = table[0]!.id
      for (const band of table) if (score >= band.minScore) reached = band.id
      return reached
    },
    // Untrusted input (ASVS 2.2.1): anything but one of the four ids is undefined, whatever its type.
    fractionOf(band: unknown): number | undefined {
      return typeof band === 'string' ? fractions.get(band as BandId) : undefined
    },
  }
}
