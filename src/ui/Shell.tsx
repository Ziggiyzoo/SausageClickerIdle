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
import { handlePlayKey } from './input/index.ts'
import { Stage } from './Stage.tsx'
import { TabBar } from './TabBar.tsx'
import { UpgradesTab } from './UpgradesTab.tsx'
import { useGameView } from './useGame.ts'

export type ShellProps = {
  readonly play: PlayProps
  readonly customer?: CustomerProps
  readonly offlineOffers?: OfflineOffersProps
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
  const { keyboardShortcuts } = useGameView()
  const shortcuts = () => keyboardShortcuts?.() ?? true
  return (
    <div class="play-screen">
      {/* The play area is everything but the tabs: a digit typed in a tab's panel or a field is not a purchase. */}
      <div class="play-area" onKeyDown={(event) => handlePlayKey(event, shortcuts(), play)}>
        <ShareBar />
        <PlayStatus />
        <EventPanel note={play.eventNote} />
        <Stage />
        <ClickArea play={play} />
        <BoostPanel note={play.boostNote} />
        {customer === undefined ? null : <Customer {...customer} />}
        <LocationStatus play={play} />
        <ItemList play={play} shortcuts={shortcuts()} />
      </div>
      <TabBar panels={panels} />
    </div>
  )
}
