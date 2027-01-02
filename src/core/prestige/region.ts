import type { GameConfig } from '../config/index.ts'
import { StateError } from '../state/error.ts'
import type { GameState } from '../state/types.ts'

type Place = Pick<GameState, 'region' | 'location'>

export const nextPlace = (
  config: Pick<GameConfig, 'regions' | 'dimensionUnlockRegion'>,
  { region, location }: Place,
): Place | null => {
  const current = config.regions[region]
  if (current === undefined) throw new StateError(`no region at index ${String(region)}`)

  const nextLocation = location + 1
  if (nextLocation < current.locations.length) return { region, location: nextLocation }

  // The one-based cutoff is the first zero-based index outside this slice.
  const nextRegion = region + 1
  return nextRegion < config.dimensionUnlockRegion ? { region: nextRegion, location: 0 } : null
}
