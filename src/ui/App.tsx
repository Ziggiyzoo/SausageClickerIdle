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
import { Shell } from './Shell.tsx'
import { ShellBoundary } from './ShellBoundary.tsx'
import type { PlayProps } from './play.ts'
import { SettingsPanel } from './SettingsPanel.tsx'
import type { SettingsPanelProps } from './SettingsPanel.tsx'
import { GameContext } from './useGame.ts'
import type { GameView } from './useGame.ts'
import { BootFailed } from './BootFailed.tsx'
import type { BootFailedProps } from './BootFailed.tsx'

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
  // Story 10.1: the running game the shell reads (UX-DR1), and the screen for a boot that failed.
  readonly game?: GameView
  readonly bootFailed?: BootFailedProps
  // Both are required whenever `game` is set and running; App throws without them.
  readonly play?: PlayProps
  readonly onShellError?: (error: unknown) => void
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
  game,
  bootFailed,
  play,
  onShellError,
}: AppProps = {}) {
  // A halted game's controls would dispatch to a runtime that is gone, so they are not drawn.
  const stopped = problems?.stopped === true
  const running = bootFailed === undefined && !stopped
  // A shell with no handlers draws dead buttons, and one with no error route blanks silently on a failed redraw.
  if (game !== undefined && running && play === undefined) throw new Error('A running game needs the play screen')
  if (game !== undefined && running && onShellError === undefined)
    throw new Error('A running game needs the shell error handler')
  return (
    <main class={reducedMotion === true ? 'reduced-motion' : undefined}>
      <h1>Sausage Clicker Idle</h1>
      {notice === undefined ? null : <RestoredNotice {...notice} />}
      {bootFailed === undefined ? null : <BootFailed {...bootFailed} />}
      {failure !== undefined ? (
        <LoadFailed {...failure} />
      ) : game !== undefined && running ? (
        <GameContext.Provider value={game}>
          <ShellBoundary onError={onShellError!}>
            <Shell play={play!} customer={customer} />
          </ShellBoundary>
        </GameContext.Provider>
      ) : bootFailed === undefined && !stopped ? (
        <p>The shop is being built.</p>
      ) : null}
      {customer === undefined || game !== undefined || !running ? null : <Customer {...customer} />}
      {offlineOffers === undefined || !running ? null : <OfflineOffers {...offlineOffers} />}
      {miniGame === undefined || !running ? null : (
        <MiniGameHost {...miniGame} reducedMotion={reducedMotion === true} />
      )}
      {problems === undefined || bootFailed !== undefined ? null : <Problems {...problems} />}
      {settings === undefined ? null : <SettingsPanel {...settings} />}
      {transfer === undefined ? null : (
        <>
          <ExportSave {...transfer} />
          {stopped ? null : <ImportSave {...transfer} view={transfer.importView} />}
        </>
      )}
      {diagnostics === undefined ? null : <Diagnostics {...diagnostics} />}
    </main>
  )
}
