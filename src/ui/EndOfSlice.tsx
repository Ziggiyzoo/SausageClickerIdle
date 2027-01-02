import type { PlayProps } from './play.ts'
import { SLICE_END_TITLE } from './play.ts'
import { focusIsFree } from './focus.ts'
import { useGame, useGameView } from './useGame.ts'

// Same trap as WelcomeBack's `focusOnShow`: only a mount takes focus.
const focusOnShow = (dialog: HTMLElement | null) => {
  if (dialog !== null && focusIsFree(document.activeElement)) dialog.focus()
}

// Wait for the welcome-back dialog and the Shares-only notice (issue 152) to close so they can take focus first.
export function EndOfSlice({ play, waiting = false }: { readonly play: PlayProps; readonly waiting?: boolean }) {
  const { config } = useGameView()
  const open = useGame((s) => s.state.endOfSlice && s.state.welcomeBack === null)
  const regionName = useGame((s) => config.regions[s.state.region]?.name ?? 'the region')
  const placeName = useGame((s) => config.regions[s.state.region]?.locations[s.state.location]?.name ?? 'this location')
  if (!open || waiting || play.endOfSlice.dismissed) return null
  return (
    <section role="dialog" aria-labelledby="end-of-slice-heading" tabIndex={-1} class="dialog" ref={focusOnShow}>
      <h2 id="end-of-slice-heading">{SLICE_END_TITLE}</h2>
      <p>
        You have won {placeName}, the last location of {regionName}.
      </p>
      <p>There is no further location to move on to.</p>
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
