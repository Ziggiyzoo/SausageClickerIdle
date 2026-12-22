import { ExportSave } from './ExportSave.tsx'
import type { ExportSaveProps } from './ExportSave.tsx'
import { ImportSave } from './ImportSave.tsx'
import type { ImportSaveProps } from './ImportSave.tsx'
import { LoadFailed } from './LoadFailed.tsx'
import type { LoadFailedProps } from './LoadFailed.tsx'
import { RestoredNotice } from './RestoredNotice.tsx'
import type { RestoredNoticeProps } from './RestoredNotice.tsx'

// Export and import beside the game (Story 7.4), until Epic 10 gives them a settings screen.
export type TransferProps = ExportSaveProps &
  Omit<ImportSaveProps, 'view'> & { readonly importView: ImportSaveProps['view'] }

export type AppProps = {
  // The all-keys-failed screen, which takes the place of the game.
  readonly failure?: LoadFailedProps
  readonly notice?: RestoredNoticeProps
  readonly transfer?: TransferProps
}

export function App({ failure, notice, transfer }: AppProps = {}) {
  return (
    <main>
      <h1>Sausage Clicker Idle</h1>
      {notice === undefined ? null : <RestoredNotice {...notice} />}
      {failure === undefined ? <p>The shop is being built.</p> : <LoadFailed {...failure} />}
      {transfer === undefined ? null : (
        <>
          <ExportSave {...transfer} />
          <ImportSave {...transfer} view={transfer.importView} />
        </>
      )}
    </main>
  )
}
