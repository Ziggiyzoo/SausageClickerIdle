import type { TransferProps } from '../ui/App.tsx'
import type { ExportSaveProps } from '../ui/ExportSave.tsx'
import type { ImportSaveProps, ImportView } from '../ui/ImportSave.tsx'
import type { CommitResult, PrepareResult, PreparedImport } from './transfer.ts'

export type TransferDeps = {
  readonly prepare: (text: string) => PrepareResult
  readonly commit: (prepared: PreparedImport) => Promise<CommitResult>
  // What a confirmed import replaces: a running game (kept as backup 1) or the saves that failed to load.
  readonly replaces: 'game' | 'saves'
  // Absent on the all-keys-failed screen, where there is no game to export.
  readonly exporter?: { text(): string; file(): { readonly name: string; readonly content: string } }
  readonly readFile: (file: File) => Promise<string>
  readonly copy: (text: string) => Promise<void>
  readonly download: (name: string, content: string) => void
  // Boots the imported game through the ordinary load path.
  readonly reload: () => void
  readonly redraw: () => void
}

// A file of 1,048,576 characters is at most three bytes a character; more than that cannot be a save and is not read.
const MAX_FILE_BYTES = 3 * 1024 * 1024
const NOT_CHANGED = 'Your game has not been changed.'

// The state behind the two controls, as plain data for the components. Nothing here touches the DOM or storage; what it
// does is in its dependencies, so a test can press every button with fakes.
export const createTransferController = (deps: TransferDeps) => {
  let exported: string | null = null
  let notice: string | null = null
  let view: ImportView = { stage: 'form', error: null }
  let prepared: PreparedImport | null = null

  const show = (next: ImportView) => {
    view = next
    deps.redraw()
  }
  const check = (text: string) => {
    const result = deps.prepare(text)
    if (!result.ok) {
      prepared = null
      show({ stage: 'form', error: result.message })
      return
    }
    prepared = result.prepared
    show({ stage: 'preview', preview: result.prepared.preview, replaces: deps.replaces })
  }

  const importProps = (): ImportSaveProps => ({
    view,
    onCheck: check,
    onFile: (file) => {
      if (file.size > MAX_FILE_BYTES) {
        show({
          stage: 'form',
          error: `That file is too large to be a save (the limit is 1,048,576 characters). ${NOT_CHANGED}`,
        })
        return
      }
      deps.readFile(file).then(check, () =>
        show({
          stage: 'form',
          error: `That file could not be read. Try copying its text into the box instead. ${NOT_CHANGED}`,
        }),
      )
    },
    onConfirm: () => {
      // The preview is the only thing that can be confirmed, and only once: a second press finds it gone.
      const choice = prepared
      if (choice === null || view.stage !== 'preview') return
      prepared = null
      show({ stage: 'working' })
      deps.commit(choice).then(
        (result) => {
          if (result.ok) deps.reload()
          else if (result.retired) show({ stage: 'stopped', message: result.message })
          else show({ stage: 'form', error: result.message })
        },
        () =>
          show({
            stage: 'stopped',
            message: 'The import stopped unexpectedly. Reload the page to carry on with your saved game.',
          }),
      )
    },
    onCancel: () => {
      prepared = null
      show({ stage: 'form', error: null })
    },
    onReload: deps.reload,
  })

  const exportProps = (): ExportSaveProps | undefined => {
    const exporter = deps.exporter
    if (exporter === undefined) return undefined
    return {
      exported,
      notice,
      onShow: () => {
        exported = exporter.text()
        notice = null
        deps.redraw()
      },
      onCopy: () => {
        const text = exported ?? exporter.text()
        deps.copy(text).then(
          () => {
            notice = 'Copied.'
            deps.redraw()
          },
          () => {
            notice = 'Could not copy. Select the text in the box and copy it yourself.'
            deps.redraw()
          },
        )
      },
      onDownload: () => {
        const { name, content } = exporter.file()
        deps.download(name, content)
      },
    }
  }

  // Both controls as the shell takes them; undefined when there is no game to export from.
  const shellProps = (): TransferProps | undefined => {
    const out = exportProps()
    if (out === undefined) return undefined
    const { view: importView, ...rest } = importProps()
    return { ...out, ...rest, importView }
  }

  return { importProps, exportProps, shellProps }
}
