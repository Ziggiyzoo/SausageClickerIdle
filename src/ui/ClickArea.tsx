import { useRef } from 'preact/hooks'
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

// A touch's pointer is captured by the element it pressed, so its `pointerup` comes here wherever the finger lifts: without
// this check, a finger that slid off would still count.
const liftedOver = (event: PointerEvent): boolean => {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  return (
    event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom
  )
}

// The feedback remounts on every press so its animation restarts. A held key repeats a native button's click; the core's cap
// still bounds it.
// A browser sends no `click` for a tap that overlaps another finger (issue #131), so a touch counts on its own lift, and only
// over the button (WCAG 2.5.2: sliding off cancels, as does a pan's `pointercancel`). The `click` a touch press still earns,
// after a lone tap or a slide off within the touch slop, is ignored rather than canceled: canceling it at `touchend` would
// also cancel a stylus's `click` where a stylus sends touch events (iPad, Android), and a tap's focus. Mouse, pen, keys and
// assistive technology count through `click`. A key's `click` and a simulated one (`element.click()`, the kind assistive
// technology is expected to send) have `detail` 0, so they count even after a touch press that earned no `click` (an overlap,
// a pan), whose type stays here until the next press. One slot holds the latest press of any type, so a mouse or pen held down
// while a finger taps can lose its `click`: rare enough not to track presses per pointer.
export function ClickArea({ play }: { readonly play: PlayProps }) {
  const { feedback } = play
  const pressedBy = useRef('')
  const onPointerDown = (event: PointerEvent) => {
    pressedBy.current = event.pointerType
  }
  const onPointerUp = (event: PointerEvent) => {
    if (event.pointerType === 'touch' && liftedOver(event)) play.onClick()
  }
  const onClick = (event: MouseEvent) => {
    if (event.detail === 0 || pressedBy.current !== 'touch') play.onClick()
  }
  return (
    <div class="click-area">
      <button
        ref={focusFirst}
        type="button"
        class="click-button"
        onClick={onClick}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
      >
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
