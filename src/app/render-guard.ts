import { h, render } from 'preact'
import { App } from '../ui/App.tsx'
import type { AppProps } from '../ui/App.tsx'
import type { createProblems } from './problems.ts'

export type RenderGuardDeps = {
  readonly mountPoint: HTMLElement
  readonly problems: ReturnType<typeof createProblems>
  readonly reducedMotion: () => boolean
  // Empty until the settings controller exists. Read last, after the problems, as a draw always has.
  readonly settingsProps: () => Pick<AppProps, 'settings'>
  // Empty until a game is running (Story 9.1).
  readonly customerProps?: () => Pick<AppProps, 'customer'>
  readonly offlineOffersProps?: () => Pick<AppProps, 'offlineOffers'>
  readonly miniGameProps?: () => Pick<AppProps, 'miniGame'>
  // Empty until a game runs (Story 10.1).
  readonly gameProps?: () => Pick<AppProps, 'game'>
  // Empty until a game runs (Story 10.2): what the play screen says and does.
  readonly playProps?: () => Pick<AppProps, 'play'>
  // Where an error caught by the shell's boundary goes (Story 10.2).
  readonly onShellError?: (error: unknown) => void
  // Reloads the page, for the stopped message's button (Story 10.2).
  readonly reload?: () => void
  // Told once, with the error, when a draw fails (Story 10.1): the caller stops what would keep saving over the last good game.
  readonly onBroken?: (error: unknown) => void
}

// A render that throws leaves nothing Preact can safely update, so the page is replaced by a plain message, with no stack
// (owner decision OD3e). `drawing` stops the error report from drawing again from inside the failed draw.
export const createRenderGuard = ({
  mountPoint,
  problems,
  reducedMotion,
  settingsProps,
  customerProps = () => ({}),
  offlineOffersProps = () => ({}),
  miniGameProps = () => ({}),
  gameProps = () => ({}),
  playProps = () => ({}),
  onShellError,
  reload,
  onBroken,
}: RenderGuardDeps) => {
  let drawing = false
  let broken = false
  // `build` runs inside the guard, so a screen whose props cannot be made is the plain message too.
  return (build: () => AppProps) => {
    if (drawing || broken) return
    drawing = true
    try {
      const props = build()
      render(
        h(App, {
          ...props,
          reducedMotion: reducedMotion(),
          problems: {
            ...problems.props(),
            canReport: props.diagnostics !== undefined,
            reportHasSave: props.diagnostics?.includesSave !== false,
            ...(reload === undefined ? {} : { onReload: reload }),
          },
          ...settingsProps(),
          ...customerProps(),
          ...offlineOffersProps(),
          ...miniGameProps(),
          ...gameProps(),
          ...playProps(),
          ...(onShellError === undefined ? {} : { onShellError }),
        }),
        mountPoint,
      )
    } catch (error) {
      console.error(error)
      broken = true
      // First, before the page is replaced and before anything that can fail: a failure there must not leave the game saving.
      try {
        onBroken?.(error)
      } catch (stopError) {
        console.error(stopError)
      }
      problems.record(error)
      // The old tree's subscriptions to the store would otherwise outlive the nodes they draw to.
      try {
        render(null, mountPoint)
      } catch (unmountError) {
        console.error(unmountError)
      }
      const message = document.createElement('p')
      message.setAttribute('role', 'alert')
      message.textContent = 'Something unexpected went wrong. Reload the page to carry on.'
      mountPoint.replaceChildren(message)
    } finally {
      drawing = false
    }
  }
}
