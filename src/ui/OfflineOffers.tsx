// The welcome-back x2 and the before-you-go boost (Story 9.6; WCAG 2.1.1, 2.4.3, 4.1.3). A plain component: the controller owns
// what is offered and said. The section has tabIndex -1: not a tab stop, but where focus goes when the game closes and its
// button is not there to take it back.
export type OfflineOffer = {
  readonly text: string
  readonly label: string
  // False once the offer is taken, empty, or a boost already waits: the text says so and there is nothing to press.
  readonly canPlay: boolean
  readonly onPlay: () => void
}

// What the controller says to a returning player: one sentence per fact of the summary, then the two offers (Story 10.5).
export type WelcomeBackDialogProps = {
  readonly lines: readonly string[]
  readonly offer: OfflineOffer
  readonly boost: OfflineOffer
  // True while a Sausage Catch game is open for an offer: no buttons are drawn under it, and the core would refuse Close.
  readonly playing: boolean
  readonly onClose: () => void
}

export type OfflineOffersProps = {
  readonly announcement: string
  // True while the game is open for an offer: no buttons are drawn under it.
  readonly playing: boolean
  readonly welcomeBack: OfflineOffer | null
  readonly beforeYouGo: OfflineOffer
  // The welcome-back dialog the shell draws (Story 10.5); null when there is no record. Absent in a screen with no shell.
  readonly dialog?: WelcomeBackDialogProps | null
}

// `hosted`: the shell draws the offers itself (the welcome-back dialog, and the Before you go panel in the Upgrades tab), so this
// section keeps only the live region that announces them.
export type OfflineOffersViewProps = OfflineOffersProps & { readonly hosted?: boolean }

export function Offer({ id, offer }: { readonly id: string; readonly offer: OfflineOffer }) {
  return (
    <div>
      <p id={id}>{offer.text}</p>
      {offer.canPlay ? (
        <button type="button" aria-describedby={id} onClick={offer.onPlay}>
          {offer.label}
        </button>
      ) : null}
    </div>
  )
}

export function OfflineOffers({ announcement, playing, welcomeBack, beforeYouGo, hosted }: OfflineOffersViewProps) {
  return (
    <section aria-label="Offline offers" tabIndex={-1}>
      {/* Always in the page, so a screen reader has it before the first change. No role="status": the debug panel owns that. */}
      <div aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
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
