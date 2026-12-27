import { h } from 'preact'
import type { Core } from '../core/index.ts'
import type { GameConfig } from '../core/config/index.ts'
import type { Platform } from '../core/ports/index.ts'
import { ImportSave } from '../ui/ImportSave.tsx'
import type { AppProps } from '../ui/App.tsx'
import type { DiagnosticsProps } from '../ui/Diagnostics.tsx'
import type { FocusRow } from '../ui/focus.ts'
import type { BootFailed, BootReady } from './boot.ts'
import { commitToFailed, prepareImport } from './transfer.ts'
import { createTransferController } from './transfer-controller.ts'

export type ShowFailureDeps = {
  readonly core: Core
  readonly config: GameConfig
  readonly platform: Platform
  readonly show: (build: () => AppProps) => void
  // Makes this screen the one the shell's own state (settings, problems) redraws.
  readonly setRedraw: (redraw: () => void) => void
  readonly mount: (game: BootReady) => void
  readonly copy: (text: string) => Promise<void>
  readonly download: (name: string, content: string) => void
  readonly reload: () => void
  readonly reportError: (error: unknown) => void
  // Where a game that was started and then could not be mounted goes: the boot failure screen.
  readonly showBootFailure: (error: unknown) => void
  // Copy diagnostics for this screen, without a save, so an import error can be copied before the reload discards it.
  readonly diagnostics: () => DiagnosticsProps
  // Focus after a control on this screen leaves it (WCAG 2.4.3); absent means nowhere.
  readonly focus?: (row: FocusRow) => void
}

// Every key failed: the player starts a new game or imports a save (Story 7.4, owner decision OD3a).
export const createShowFailure =
  ({
    core,
    config,
    platform,
    show,
    setRedraw,
    mount,
    copy,
    download,
    reload,
    reportError,
    showBootFailure,
    diagnostics,
    focus,
  }: ShowFailureDeps) =>
  (result: BootFailed) => {
    let confirming = false
    const controller = createTransferController({
      prepare: (text) => prepareImport(core, config, text, reportError),
      commit: (prepared) => commitToFailed(result, prepared, platform, reportError),
      replaces: 'saves',
      readFile: (file) => file.text(),
      copy,
      download,
      reload,
      redraw: () => draw(),
      reportError,
      ...(focus === undefined ? {} : { focus }),
    })
    const draw = (): void =>
      show(() => ({
        failure: {
          failures: result.failures,
          confirming,
          onAskNewGame: () => {
            controller.unlessBusy(() => {
              confirming = true
              draw()
            })
          },
          onCancel: () => {
            confirming = false
            draw()
            focus?.('newGameKept')
          },
          // A game started while the import is writing would autosave over it.
          // The screen is left even when the new game cannot be mounted: a game already started would otherwise run beside
          // this screen, and an import written under it would be overwritten by its autosave.
          onNewGame: () => {
            controller.leave(() => {
              let game: BootReady | undefined
              try {
                game = result.startNewGame()
                mount(game)
              } catch (error) {
                try {
                  game?.autosave.stop()
                } finally {
                  try {
                    game?.runtime.stop()
                  } finally {
                    // As in the boot chain: the console and the log first, then the screen.
                    reportError(error)
                    showBootFailure(error)
                  }
                }
              }
            })
          },
          importSlot: h(ImportSave, controller.importProps()),
        },
        diagnostics: diagnostics(),
      }))
    setRedraw(draw)
    draw()
  }
