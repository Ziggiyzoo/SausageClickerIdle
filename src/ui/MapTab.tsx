import { slotsFilledIn } from '../data/artSlots.ts'
import { ArtCard } from './ArtCard.tsx'
import { moveOnDestination } from './play.ts'
import { useGame, useGameView } from './useGame.ts'

const mapTiles = slotsFilledIn(1).filter((slot) => slot.kind === 'map-tile')

// Each location's state is a word, so no color or position carries it (WCAG 1.4.1). The tiles stay as art slots, so a Phase 5
// art pass fills them without a layout change.
export function MapTab() {
  const { config } = useGameView()
  const region = useGame((s) => s.state.region)
  const location = useGame((s) => s.state.location)
  const won = useGame((s) => s.state.win !== null)
  const ended = useGame((s) => s.state.endOfSlice)
  const next = useGame((s) => moveOnDestination(config, s.state))
  const places = config.regions[region]?.locations ?? []
  const stateOf = (i: number): string => {
    if (i < location) return 'Won'
    if (i > location) return i === location + 1 && next !== undefined ? 'Next: ready to move on' : 'Locked'
    if (!won) return 'Current'
    if (next !== undefined) return 'Current, won: ready to move on'
    // The core never leaves a region's last location, so there is nothing to move on to (D17).
    return ended ? 'Current, won: the region is complete' : 'Current, won: the last location of the region'
  }
  return (
    <>
      <h3>{config.regions[region]?.name ?? 'The region'}</h3>
      <ul aria-label="Locations" class="location-list" role="list">
        {places.map((place, i) => (
          <li key={place.id}>
            {place.name}: {stateOf(i)}
          </li>
        ))}
      </ul>
      <h3>Map tiles</h3>
      <ul class="map-tiles" aria-label="Map tiles" role="list">
        {mapTiles.map((slot) => (
          <li key={slot.id}>
            <ArtCard slot={slot} />
          </li>
        ))}
      </ul>
    </>
  )
}
