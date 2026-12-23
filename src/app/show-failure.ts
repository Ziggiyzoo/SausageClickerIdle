import { h } from 'preact'
import type { Core } from '../core/index.ts'
import type { GameConfig } from '../core/config/index.ts'
import type { Platform } from '../core/ports/index.ts'
import { ImportSave } from '../ui/ImportSave.tsx'
import type { AppProps } from '../ui/App.tsx'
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
}

// Every key failed: the player starts a new game or imports a save (Story 7.4, owner decision OD3a).
export const createShowFailure =
  ({ core, config, platform, show, setRedraw, mount, copy, download, reload, reportError }: ShowFailureDeps) =>
  (result: BootFailed) => {
    let confirming = false
    const controller = createTransferController({
      prepare: (text) => prepareImport(core, config, text),
      commit: (prepared) => commitToFailed(result, prepared, platform, reportError),
      replaces: 'saves',
      readFile: (file) => file.text(),
      copy,
      download,
      reload,
      redraw: () => draw(),
      reportError,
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
          },
          // A game started while the import is writing would autosave over it.
          onNewGame: () => {
            controller.leave(() => mount(result.startNewGame()))
          },
          importSlot: h(ImportSave, controller.importProps()),
        },
      }))
    setRedraw(draw)
    draw()
  }
