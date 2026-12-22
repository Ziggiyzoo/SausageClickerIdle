import { LoadFailed } from './LoadFailed.tsx'
import type { LoadFailedProps } from './LoadFailed.tsx'
import { RestoredNotice } from './RestoredNotice.tsx'
import type { RestoredNoticeProps } from './RestoredNotice.tsx'

export type AppProps = {
  // The all-keys-failed screen, which takes the place of the game.
  readonly failure?: LoadFailedProps
  readonly notice?: RestoredNoticeProps
}

export function App({ failure, notice }: AppProps = {}) {
  return (
    <main>
      <h1>Sausage Clicker Idle</h1>
      {notice === undefined ? null : <RestoredNotice {...notice} />}
      {failure === undefined ? <p>The shop is being built.</p> : <LoadFailed {...failure} />}
    </main>
  )
}
