// The welcome-back x2 and the before-you-go boost (Story 9.6; WCAG 2.1.1, 2.4.3, 4.1.3). A plain component: the controller owns
// what is offered and said. The section has tabIndex -1: not a tab stop, but where focus goes when the game closes and its
// button is not there to take it back.
import { LiveRegion } from './LiveRegion.tsx'

export type OfflineOffer = {
  readonly text: string
  readonly label: string
  // "Sausage Catch is resting. Try again in N seconds." while the game rests, else empty: the Play button is described by it
  // before it is pressed (Story 10.6, WCAG 3.3.2).
  readonly cooldown?: string
  // False once the offer is taken, empty, or a boost already waits: the text says so and there is nothing to press.
  readonly canPlay: boolean
  readonly onPlay: () => void
}

export type WelcomeBackDialogProps = {
  readonly lines: readonly string[]
  readonly offer: OfflineOffer
  readonly boost: OfflineOffer
  // True while a Sausage Catch game is open for an offer: no buttons are drawn under it, and the core would refuse Close.
  readonly playing: boolean
  readonly onClose: () => void
}

// The informational welcome-back for an absence that earned Shares and no Cash (issue 152): no record behind it, so no offers.
export type WelcomeBackNoticeProps = {
  readonly lines: readonly string[]
  // A before-you-go game is open: as for the record dialog, Close and Escape wait until it ends.
  readonly playing: boolean
  readonly onClose: () => void
}

export type OfflineOffersProps = {
  readonly announcement: string
  readonly announcementSeq: number
  // True while the game is open for an offer: no buttons are drawn under it.
  readonly playing: boolean
  readonly welcomeBack: OfflineOffer | null
  readonly beforeYouGo: OfflineOffer
  // The welcome-back dialog the shell draws (Story 10.5); null when there is no record. Absent in a screen with no shell.
  readonly dialog?: WelcomeBackDialogProps | null
  // Shown only when `dialog` is null: an older record keeps the slot, and the notice follows its Close.
  readonly notice?: WelcomeBackNoticeProps | null
}

// `hosted`: the shell draws the offers itself (the welcome-back dialog, and the Before you go panel in the Upgrades tab), so this
// section keeps only the live region that announces them.
export type OfflineOffersViewProps = OfflineOffersProps & { readonly hosted?: boolean }

export function Offer({ id, offer }: { readonly id: string; readonly offer: OfflineOffer }) {
  return (
    <div>
      <p id={id}>{offer.text}</p>
      {offer.canPlay && (offer.cooldown ?? '') !== '' ? <p id={`${id}-cooldown`}>{offer.cooldown}</p> : null}
      {offer.canPlay ? (
        <button
          type="button"
          aria-describedby={(offer.cooldown ?? '') === '' ? id : `${id} ${id}-cooldown`}
          onClick={offer.onPlay}
        >
          {offer.label}
        </button>
      ) : null}
    </div>
  )
}

export function OfflineOffers({
  announcement,
  announcementSeq,
  playing,
  welcomeBack,
  beforeYouGo,
  hosted,
}: OfflineOffersViewProps) {
  return (
    <section aria-label="Offline offers" tabIndex={-1}>
      <LiveRegion text={announcement} seq={announcementSeq} />
      {hosted === true ? null : playing ? (
        <p>Sausage Catch is open. Finish or close it to see your offers.</p>
      ) : (
        <>
          {welcomeBack === null ? null : <Offer id="welcome-back-offer" offer={welcomeBack} />}
          <Offer id="before-you-go-offer" offer={beforeYouGo} />
        </>
      )}
    </section>
  )
}
