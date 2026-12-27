import { LiveRegion } from './LiveRegion.tsx'

// A customer's visit (WCAG 2.1.1, 2.2.1, 4.1.3). Take sits right after the customer button, so the free reward is one Tab away
// without opening anything (Story 10.6); the bigger reward and its Play button are behind the customer button. A plain component: the controller owns what is open and said.
// The section has tabIndex -1: not a tab stop, but where focus goes when a dismissed customer takes its buttons with it.
export type CustomerProps = {
  readonly customer: { readonly type: string; readonly name: string } | null
  readonly announcement: string
  // Changes with every message, so the same words twice are announced twice.
  readonly announcementSeq?: number
  // "Sausage Catch is resting. Try again in N seconds." while the game rests, else empty: Play is described by it.
  readonly cooldown?: string
  readonly offer: string
  readonly bigOffer: string
  // True while the customer's Sausage Catch session is open: its stay is stopped, so there is nothing to take or dismiss.
  readonly playing: boolean
  readonly open: boolean
  readonly onOpen: () => void
  readonly onTake: () => void
  readonly onPlay: () => void
  readonly onDismiss: () => void
}

export function Customer({
  customer,
  announcement,
  announcementSeq,
  cooldown,
  offer,
  bigOffer,
  playing,
  open,
  onOpen,
  onTake,
  onPlay,
  onDismiss,
}: CustomerProps) {
  return (
    <section aria-label="Customer" tabIndex={-1}>
      <LiveRegion text={announcement} seq={announcementSeq ?? 0} />
      {customer === null ? null : playing ? (
        // No buttons: the game holds the stay, and Take or Dismiss would be refused while it is open (OD6).
        <p>The {customer.name} is waiting while you play Sausage Catch. Their stay is paused.</p>
      ) : (
        <div>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? 'customer-big-offer' : undefined}
            onClick={onOpen}
          >
            {customer.name}
          </button>
          <button type="button" aria-describedby="customer-offer" onClick={onTake}>
            Take the free reward
          </button>
          <p id="customer-offer">
            {customer.name} is waiting. {offer}
          </p>
          {open ? (
            <>
              <p id="customer-big-offer">{bigOffer}</p>
              {(cooldown ?? '') === '' ? null : <p id="customer-cooldown">{cooldown}</p>}
              <button
                type="button"
                aria-describedby={
                  (cooldown ?? '') === '' ? 'customer-big-offer' : 'customer-big-offer customer-cooldown'
                }
                onClick={onPlay}
              >
                Play Sausage Catch for a bigger reward
              </button>
            </>
          ) : null}
          <button type="button" onClick={onDismiss}>
            Dismiss {customer.name}
          </button>
        </div>
      )}
    </section>
  )
}
