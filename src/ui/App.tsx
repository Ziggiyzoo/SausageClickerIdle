import { ExportSave } from './ExportSave.tsx'
import type { ExportSaveProps } from './ExportSave.tsx'
import { Customer } from './Customer.tsx'
import type { CustomerProps } from './Customer.tsx'
import { Diagnostics } from './Diagnostics.tsx'
import type { DiagnosticsProps } from './Diagnostics.tsx'
import { ImportSave } from './ImportSave.tsx'
import type { ImportSaveProps } from './ImportSave.tsx'
import { MiniGameHost } from './MiniGameHost.tsx'
import type { MiniGameHostProps } from './MiniGameHost.tsx'
import { OfflineOffers } from './OfflineOffers.tsx'
import type { OfflineOffersProps } from './OfflineOffers.tsx'
import { LoadFailed } from './LoadFailed.tsx'
import type { LoadFailedProps } from './LoadFailed.tsx'
import { Problems } from './Problems.tsx'
import type { ProblemsProps } from './Problems.tsx'
import { RestoredNotice } from './RestoredNotice.tsx'
import type { RestoredNoticeProps } from './RestoredNotice.tsx'
import { SettingsPanel } from './SettingsPanel.tsx'
import type { SettingsPanelProps } from './SettingsPanel.tsx'

// Export and import beside the game (Story 7.4), until Epic 10 gives them a settings screen.
export type TransferProps = ExportSaveProps &
  Omit<ImportSaveProps, 'view'> & { readonly importView: ImportSaveProps['view'] }

export type AppProps = {
  // The all-keys-failed screen, which takes the place of the game.
  readonly failure?: LoadFailedProps
  readonly notice?: RestoredNoticeProps
  readonly transfer?: TransferProps
  // Story 7.6: settings, diagnostics and the shell's own error messages, until Epic 10 arranges them.
  readonly settings?: SettingsPanelProps
  readonly diagnostics?: DiagnosticsProps
  readonly problems?: ProblemsProps
  readonly reducedMotion?: boolean
  // Story 9.1: a customer's visit, until Epic 10 gives it a place on the play screen.
  readonly customer?: CustomerProps
  // Story 9.6: the welcome-back and before-you-go offers, until Epic 10 gives them a place on the play screen.
  readonly offlineOffers?: OfflineOffersProps
  readonly miniGame?: MiniGameHostProps
}

export function App({
  failure,
  notice,
  transfer,
  settings,
  diagnostics,
  problems,
  reducedMotion,
  customer,
  offlineOffers,
  miniGame,
}: AppProps = {}) {
  return (
    <main class={reducedMotion === true ? 'reduced-motion' : undefined}>
      <h1>Sausage Clicker Idle</h1>
      {notice === undefined ? null : <RestoredNotice {...notice} />}
      {failure === undefined ? <p>The shop is being built.</p> : <LoadFailed {...failure} />}
      {customer === undefined ? null : <Customer {...customer} />}
      {offlineOffers === undefined ? null : <OfflineOffers {...offlineOffers} />}
      {miniGame === undefined ? null : <MiniGameHost {...miniGame} reducedMotion={reducedMotion === true} />}
      {problems === undefined ? null : <Problems {...problems} />}
      {settings === undefined ? null : <SettingsPanel {...settings} />}
      {transfer === undefined ? null : (
        <>
          <ExportSave {...transfer} />
          <ImportSave {...transfer} view={transfer.importView} />
        </>
      )}
      {diagnostics === undefined ? null : <Diagnostics {...diagnostics} />}
    </main>
  )
}
