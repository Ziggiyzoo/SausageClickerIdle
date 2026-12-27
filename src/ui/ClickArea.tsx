import { LiveRegion } from './LiveRegion.tsx'
import type { PlayProps } from './play.ts'

// The game starts with Grill Master focused (GDD, Controls and Input). A ref callback of fixed identity runs when the button
// mounts and not on a redraw, so focus is never taken back from where the player moved it, and it is left alone when
// something else, such as a dialog that opened first, already has it.
const focusFirst = (button: HTMLButtonElement | null) => {
  const active = document.activeElement
  if (button !== null && (active === null || active === document.body || active === document.documentElement))
    button.focus()
}

// The feedback remounts on every press so its animation restarts. A held key repeats a native button's click; the core's cap
// still bounds it.
export function ClickArea({ play }: { readonly play: PlayProps }) {
  const { feedback } = play
  return (
    <div class="click-area">
      <button ref={focusFirst} type="button" class="click-button" onClick={play.onClick}>
        Click Grill Master
      </button>
      {feedback === null ? null : (
        // Hidden from assistive technology: the polite message below carries an ignored click, and a counted one shows in Cash.
        <span key={feedback.sequence} class="click-feedback" data-click-feedback="true" aria-hidden="true">
          {feedback.text}
        </span>
      )}
      {/* A plain block, not a landmark: it only holds the live regions, which are in the page before their first message. */}
      <div>
        <LiveRegion region="play-messages" text={play.actionNote} seq={play.seq.action} />
        <LiveRegion region="achievements" text={play.achievementNote} seq={play.seq.achievement} />
      </div>
    </div>
  )
}
