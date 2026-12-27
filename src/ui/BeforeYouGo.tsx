import { Offer } from './OfflineOffers.tsx'
import type { OfflineOffersProps } from './OfflineOffers.tsx'

// The before-you-go boost, offered in the Upgrades tab so a player sees it where they spend (Story 10.3). The offers controller
// owns what is said and done; the region takes focus when the game it opened closes (WCAG 2.4.3), so it is focusable and not
// a tab stop. The announcement is the always-mounted live region of the offers section, outside the tab.
export function BeforeYouGo({ offers }: { readonly offers: OfflineOffersProps }) {
  return (
    <section aria-labelledby="before-you-go-heading" tabIndex={-1}>
      <h3 id="before-you-go-heading">Before you go</h3>
      {offers.playing ? (
        <p>Sausage Catch is open. Finish or close it to see your offer.</p>
      ) : (
        <Offer id="before-you-go-offer" offer={offers.beforeYouGo} />
      )}
    </section>
  )
}
