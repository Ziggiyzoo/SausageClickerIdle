import { focusIsFree } from './focus.ts'
import { Offer } from './OfflineOffers.tsx'
import type { WelcomeBackDialogProps, WelcomeBackNoticeProps } from './OfflineOffers.tsx'

export type { WelcomeBackDialogProps, WelcomeBackNoticeProps } from './OfflineOffers.tsx'

// A ref of fixed identity runs when the dialog mounts and not on a redraw, so focus is never taken back from where the player
// moved it (the same trap as ClickArea's `focusFirst`).
// Not when the player is typing, choosing from a list or playing a game (Story 10.6): the arrival is announced politely instead.
const focusOnShow = (dialog: HTMLElement | null) => {
  if (dialog !== null && focusIsFree(document.activeElement)) dialog.focus()
}

// The welcome-back dialog (UX-DR7; WCAG 2.1.2, 2.4.3). Non-modal on purpose: no `aria-modal` and no key handler on Tab, so focus
// can leave it in either direction. It sits before the play area in the page, outside it, so the digits and B never act behind
// it.
export function WelcomeBack({ dialog }: { readonly dialog: WelcomeBackDialogProps }) {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || dialog.playing) return
    event.preventDefault()
    dialog.onClose()
  }
  return (
    <section
      role="dialog"
      aria-labelledby="welcome-back-heading"
      tabIndex={-1}
      class="dialog"
      ref={focusOnShow}
      onKeyDown={onKeyDown}
    >
      <h2 id="welcome-back-heading">Welcome back</h2>
      <ul role="list">
        {dialog.lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {dialog.playing ? (
        <p>Sausage Catch is open. Finish or close it to see your offers.</p>
      ) : (
        <>
          <Offer id="welcome-x2-offer" offer={dialog.offer} />
          <Offer id="welcome-boost-offer" offer={dialog.boost} />
          <button
            type="button"
            aria-describedby={dialog.offer.canPlay ? 'welcome-x2-offer' : undefined}
            onClick={dialog.onClose}
          >
            Close
          </button>
        </>
      )}
    </section>
  )
}

// The same dialog with no offers, for an absence that earned Shares and no Cash (issue 152): nothing is left to claim, so it only
// reports. It is a component of its own, so it mounts (and takes focus) when it follows a record's dialog.
export function WelcomeBackNotice({ notice }: { readonly notice: WelcomeBackNoticeProps }) {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || notice.playing) return
    event.preventDefault()
    notice.onClose()
  }
  return (
    <section
      role="dialog"
      aria-labelledby="welcome-back-heading"
      tabIndex={-1}
      class="dialog"
      ref={focusOnShow}
      onKeyDown={onKeyDown}
    >
      <h2 id="welcome-back-heading">Welcome back</h2>
      <ul role="list">
        {notice.lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {notice.playing ? (
        <p>Sausage Catch is open. Finish or close it to close this message.</p>
      ) : (
        <button type="button" onClick={notice.onClose}>
          Close
        </button>
      )}
    </section>
  )
}
