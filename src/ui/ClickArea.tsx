import type { PlayProps } from './play.ts'
import { useGame, useGameView } from './useGame.ts'

// Grill Master's click (FR47). The feedback is text that remounts on every press, so a CSS animation plays again, and it plays
// whether or not the cap counted the click: an ignored click is shown as such in words as well (WCAG 1.4.1), and said politely
// in the messages below (WCAG 4.1.3). Pressing a held key repeats a native button's click, which the core's cap still bounds.
export function ClickArea({ play }: { readonly play: PlayProps }) {
  const { format } = useGameView()
  const value = useGame((s) => format(s.derived.clickValue))
  const { feedback } = play
  return (
    <div class="click-area">
      <button type="button" class="click-button" onClick={play.onClick}>
        Click Grill Master
      </button>
      {feedback === null ? null : (
        // Hidden from assistive technology: the polite message below carries an ignored click, and a counted one shows in Cash.
        <span key={feedback.sequence} class="click-feedback" data-click-feedback="true" aria-hidden="true">
          {feedback.counted ? `+£${value}` : 'Too fast: that click did not count.'}
        </span>
      )}
      <section aria-label="Play messages">
        <div aria-live="polite" aria-atomic="true">
          {play.actionNote}
        </div>
      </section>
    </div>
  )
}
