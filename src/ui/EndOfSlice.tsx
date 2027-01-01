import type { PlayProps } from './play.ts'
import { focusIsFree } from './focus.ts'
import { useGame, useGameView } from './useGame.ts'

// Same trap as WelcomeBack's `focusOnShow`: only a mount takes focus.
const focusOnShow = (dialog: HTMLElement | null) => {
  if (dialog !== null && focusIsFree(document.activeElement)) dialog.focus()
}

// The end-of-slice dialog (UX-DR8, FR14, D17; WCAG 2.1.2, 2.4.3). It waits for the region-complete achievement, so it always
// follows it, and for the welcome-back dialog and the Shares-only notice (`waiting`, issue 152) to be closed, so two dialogs never
// compete for focus. "Keep playing" is held by
// the play controller for the session only, so a reload shows this again; the achievement line is the controller's too, so it
// appears only for an unlock this session saw. The bulk-buy note is unconditional: Fête Worse Than Death, which this waits
// for, is what unlocks bulk-buy (FR39).
export function EndOfSlice({ play, waiting = false }: { readonly play: PlayProps; readonly waiting?: boolean }) {
  const { config } = useGameView()
  const held = useGame((s) =>
    config.achievements
      .filter((a) => a.condition.kind === 'endOfSlice')
      .every((a) => s.state.achievements.includes(a.id)),
  )
  const open = useGame((s) => s.state.endOfSlice && s.state.welcomeBack === null)
  const regionName = useGame((s) => config.regions[s.state.region]?.name ?? 'the region')
  const placeName = useGame((s) => config.regions[s.state.region]?.locations[s.state.location]?.name ?? 'this location')
  if (!open || !held || waiting || play.endOfSlice.dismissed) return null
  return (
    <section role="dialog" aria-labelledby="end-of-slice-heading" tabIndex={-1} class="dialog" ref={focusOnShow}>
      <h2 id="end-of-slice-heading">Phase 1 ends here</h2>
      {play.endOfSlice.unlocked.map((name) => (
        <p key={name}>Achievement unlocked: {name}.</p>
      ))}
      <p>
        You have won {placeName}, the last location of {regionName}.
      </p>
      <p>Phase 1 ends here: there is no further location to move on to.</p>
      <p>Bulk-buy is now unlocked. Choose x10, x100 or Max with the Buy amount setting in the Settings tab.</p>
      <p>
        You can keep playing {placeName}, and every system keeps running: your income, Shares, dividends, rival events,
        customers and offline earnings.
      </p>
      <button type="button" onClick={play.onKeepPlaying}>
        Keep playing {placeName}
      </button>
    </section>
  )
}
