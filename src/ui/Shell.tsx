import type { ComponentChildren } from 'preact'
import { AchievementsTab } from './AchievementsTab.tsx'
import { BoostPanel } from './BoostPanel.tsx'
import { ClickArea } from './ClickArea.tsx'
import { Customer } from './Customer.tsx'
import type { CustomerProps } from './Customer.tsx'
import { EventPanel } from './EventPanel.tsx'
import { ItemList } from './ItemList.tsx'
import { LocationStatus } from './LocationStatus.tsx'
import { MapTab } from './MapTab.tsx'
import type { OfflineOffersProps } from './OfflineOffers.tsx'
import type { PlayProps } from './play.ts'
import { PlayStatus } from './PlayStatus.tsx'
import { ShareBar } from './ShareBar.tsx'
import { SharesTab } from './SharesTab.tsx'
import { Stage } from './Stage.tsx'
import { TabBar } from './TabBar.tsx'
import { UpgradesTab } from './UpgradesTab.tsx'

export type ShellProps = {
  readonly play: PlayProps
  readonly customer?: CustomerProps
  // The before-you-go offer, drawn in the Upgrades tab (Story 10.3).
  readonly offlineOffers?: OfflineOffersProps
  // What the Settings tab holds: the settings, saving and diagnostics sections of Epic 7. App owns their props.
  readonly settingsTab?: ComponentChildren
}

export function Shell({ play, customer, offlineOffers, settingsTab }: ShellProps) {
  const panels = {
    map: <MapTab />,
    upgrades: <UpgradesTab play={play} offlineOffers={offlineOffers} />,
    shares: <SharesTab play={play} />,
    achievements: <AchievementsTab />,
    settings: settingsTab ?? null,
  }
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
      <TabBar panels={panels} />
    </div>
  )
}
