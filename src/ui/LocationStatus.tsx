import { LiveRegion } from './LiveRegion.tsx'
import { moveOnDestination, wonNote } from './play.ts'
import type { PlayProps } from './play.ts'
import { useGame, useGameView } from './useGame.ts'

// The won location and Move on (UX-DR1). Nothing advances until the player presses the button: the win only makes it appear.
// The region takes focus when Move on removes the button that held it (WCAG 2.4.3), so it is focusable but not a tab stop.
export function LocationStatus({ play }: { readonly play: PlayProps }) {
  const { config } = useGameView()
  const next = useGame((s) => moveOnDestination(config, s.state))
  // A game that loads already won has said nothing live, so the win is stated as plain text; a live region is mounted empty
  // (Story 10.6), so it is not seeded.
  const loadedWon = useGame((s) => (play.locationNote === '' && s.state.win !== null ? wonNote(config, s.state) : ''))
  return (
    <section aria-label="Location status" tabIndex={-1} class="location-status">
      <LiveRegion text={play.locationNote} seq={play.seq.location} />
      {loadedWon === '' ? null : <p>{loadedWon}</p>}
      {next === undefined ? null : (
        <button type="button" onClick={play.onMoveOn}>
          Move on to {next.name}
        </button>
      )}
    </section>
  )
}
