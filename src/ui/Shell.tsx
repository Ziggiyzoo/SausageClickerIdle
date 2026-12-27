import { slotsFilledIn } from '../data/artSlots.ts'
import { ArtCard } from './ArtCard.tsx'
import { BoostPanel } from './BoostPanel.tsx'
import { ClickArea } from './ClickArea.tsx'
import { Customer } from './Customer.tsx'
import type { CustomerProps } from './Customer.tsx'
import { EventPanel } from './EventPanel.tsx'
import { ItemList } from './ItemList.tsx'
import { LocationStatus } from './LocationStatus.tsx'
import { NO_PLAY } from './play.ts'
import type { PlayProps } from './play.ts'
import { PlayStatus } from './PlayStatus.tsx'
import { ShareBar } from './ShareBar.tsx'
import { Stage } from './Stage.tsx'
import { TabBar } from './TabBar.tsx'

const mapTiles = slotsFilledIn(1).filter((slot) => slot.kind === 'map-tile')

// The tab contents are Story 10.3's; each tab holds a placeholder until then. The Map shows its tile slots, so a Phase 5
// art pass fills them without a layout change. The settings, saving and diagnostics sections of Epic 7 stay where they
// were, below the shell, until 10.3 moves them into the Settings tab.
const PANELS = {
  map: (
    <ul class="map-tiles" aria-label="Locations">
      {mapTiles.map((slot) => (
        <li key={slot.id}>
          <ArtCard slot={slot} />
        </li>
      ))}
    </ul>
  ),
  upgrades: <p>Nothing to show here yet.</p>,
  shares: <p>Nothing to show here yet.</p>,
  achievements: <p>Nothing to show here yet.</p>,
  settings: <p>The settings, saving and diagnostics are further down this page for now.</p>,
}

export type ShellProps = {
  readonly play?: PlayProps
  // Story 9.1's component, drawn on the play screen between the stand and the equipment (Story 10.2).
  readonly customer?: CustomerProps
}

// The play screen (UX-DR1): the share bar across the top, the stand facing the rival, the click, the customer and the item list.
export function Shell({ play = NO_PLAY, customer }: ShellProps) {
  return (
    <div class="play-screen">
      <ShareBar />
      <PlayStatus />
      <EventPanel note={play.eventNote} />
      <Stage />
      <ClickArea play={play} />
      <BoostPanel note={play.boostNote} />
      {customer === undefined ? null : <Customer {...customer} />}
      <LocationStatus play={play} />
      <ItemList play={play} />
      <TabBar panels={PANELS} />
    </div>
  )
}
