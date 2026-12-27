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
  return (
    <section aria-label="Location status" tabIndex={-1} class="location-status">
      <div aria-live="polite" aria-atomic="true">
        {play.locationNote}
      </div>
      {next === '' ? null : (
        <button type="button" onClick={play.onMoveOn}>
          Move on to {next}
        </button>
      )}
    </section>
  )
}
