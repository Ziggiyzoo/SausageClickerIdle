import type { PlayProps } from './play.ts'

// The feedback remounts on every press so its animation restarts. A held key repeats a native button's click; the core's cap
// still bounds it.
export function ClickArea({ play }: { readonly play: PlayProps }) {
  const { feedback } = play
  return (
    <div class="click-area">
      <button type="button" class="click-button" onClick={play.onClick}>
        Click Grill Master
      </button>
      {feedback === null ? null : (
        // Hidden from assistive technology: the polite message below carries an ignored click, and a counted one shows in Cash.
        <span key={feedback.sequence} class="click-feedback" data-click-feedback="true" aria-hidden="true">
          {feedback.text}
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
