import { LiveRegion } from './LiveRegion.tsx'
import { wonNote } from './play.ts'
import type { PlayProps } from './play.ts'
import { useGame, useGameView } from './useGame.ts'

// The won location and Move on (UX-DR1). Nothing advances until the player presses the button: the win only makes it appear.
// The region takes focus when Move on removes the button that held it (WCAG 2.4.3), so it is focusable but not a tab stop.
export function LocationStatus({ play }: { readonly play: PlayProps }) {
  const { config } = useGameView()
  const next = useGame((s) => {
    // The region's last location is never left (D17), so it has no next one and no button.
    if (s.state.win === null || s.state.endOfSlice) return ''
    return config.regions[s.state.region]?.locations[s.state.location + 1]?.name ?? ''
  })
  // A game that loads already won has said nothing live, so the win is stated as plain text; a live region is mounted empty
  // (Story 10.6), so it is not seeded.
  const loadedWon = useGame((s) => (play.locationNote === '' && s.state.win !== null ? wonNote(config, s.state) : ''))
  return (
    <section aria-label="Location status" tabIndex={-1} class="location-status">
      <LiveRegion text={play.locationNote} seq={play.seq.location} />
      {loadedWon === '' ? null : <p>{loadedWon}</p>}
      {next === '' ? null : (
        <button type="button" onClick={play.onMoveOn}>
          Move on to {next}
        </button>
      )}
    </section>
  )
}
