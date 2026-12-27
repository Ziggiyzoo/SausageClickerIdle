import type { TransferProps } from '../ui/App.tsx'
import type { FocusRow } from '../ui/focus.ts'
import type { ExportSaveProps } from '../ui/ExportSave.tsx'
import type { ImportSaveProps, ImportView } from '../ui/ImportSave.tsx'
import type { CommitResult, PrepareResult, PreparedImport } from './transfer.ts'

export type TransferDeps = {
  readonly prepare: (text: string) => PrepareResult
  readonly commit: (prepared: PreparedImport) => Promise<CommitResult>
  // What a confirmed import replaces: a running game (kept in your backups) or the saves that failed to load.
  readonly replaces: 'game' | 'saves'
  // Absent on the all-keys-failed screen, where there is no game to export.
  readonly exporter?: { text(): string; file(): { readonly name: string; readonly content: string } }
  readonly readFile: (file: File) => Promise<string>
  readonly copy: (text: string) => Promise<void>
  readonly download: (name: string, content: string) => void
  // Boots the imported game through the ordinary load path.
  readonly reload: () => void
  readonly redraw: () => void
  // Where an error nobody can act on goes (the problems log, so Copy diagnostics holds it). Must not throw.
  readonly reportError: (error: unknown) => void
  // Puts focus where the focus table says when the control that held it has left the page (WCAG 2.4.3). Absent means nowhere.
  readonly focus?: (row: FocusRow) => void
  // Whether the import screen is in the page. A read or a commit can settle after the player has gone to another tab, and
  // focus must not then be pulled to Click Grill Master. Absent means yes.
  readonly onScreen?: () => boolean
}

// A file of 1,048,576 characters is at most three bytes a character; more than that cannot be a save and is not read.
const MAX_FILE_BYTES = 3 * 1024 * 1024
const NOT_CHANGED = 'Your game has not been changed.'

export const createTransferController = (deps: TransferDeps) => {
  let exported: string | null = null
  let notice: string | null = null
  let noticeSeq = 0
  let view: ImportView = { stage: 'form', error: null }
  // The last text the player gave, put back in the box when the form returns so that nothing is typed twice (WCAG 3.3.7).
  let lastText = ''
  // Set when the screen this belongs to is left: a read or a commit still in flight must then draw nothing and start nothing.
  let disposed = false
  let prepared: PreparedImport | null = null
  // Counts the texts taken in, so a file that is slow to read cannot replace what was pasted or confirmed since.
  let taken = 0

  const show = (next: ImportView) => {
    if (disposed) return
    view = next
    deps.redraw()
  }
  const check = (text: string) => {
    if (disposed) return
    taken++
    lastText = text
    const result = deps.prepare(text)
    if (!result.ok) {
      prepared = null
      show({ stage: 'form', error: result.message, text })
      return
    }
    prepared = result.prepared
    show({ stage: 'preview', preview: result.prepared.preview, replaces: deps.replaces })
    focusIfShown('importPreview')
  }

  const focusIfShown = (row: FocusRow) => {
    if (deps.onScreen?.() ?? true) deps.focus?.(row)
  }

  const importProps = (): ImportSaveProps => ({
    view,
    onCheck: check,
    onFile: (file) => {
      if (disposed) return
      if (file.size > MAX_FILE_BYTES) {
        show({
          stage: 'form',
          error: `That file is too large to be a save (the limit is 1,048,576 characters). ${NOT_CHANGED}`,
          text: lastText,
        })
        return
      }
      const mine = ++taken
      // A result that arrives after anything else was taken in, or after the form was left, is dropped.
      const current = () => mine === taken && view.stage === 'form'
      deps.readFile(file).then(
        (text) => {
          if (current()) check(text)
        },
        (error: unknown) => {
          deps.reportError(error)
          if (current())
            show({
              stage: 'form',
              error: `That file could not be read. Try copying its text into the box instead. ${NOT_CHANGED}`,
              text: lastText,
            })
        },
      )
    },
    onConfirm: () => {
      // The preview is the only thing that can be confirmed, and only once: a second press finds it gone.
      const choice = prepared
      if (disposed || choice === null || view.stage !== 'preview') return
      prepared = null
      show({ stage: 'working' })
      focusIfShown('importWorking')
      deps.commit(choice).then(
        (result) => {
          if (result.ok) deps.reload()
          else {
            show(
              result.retired
                ? { stage: 'stopped', message: result.message }
                : { stage: 'form', error: result.message, text: lastText },
            )
            if (!disposed) focusIfShown('importFailed')
          }
        },
        (error: unknown) => {
          deps.reportError(error)
          show({
            stage: 'stopped',
            message: 'The import stopped unexpectedly. Reload the page to carry on with your saved game.',
          })
          if (!disposed) focusIfShown('importFailed')
        },
      )
    },
    onCancel: () => {
      prepared = null
      show({ stage: 'form', error: null, text: lastText })
      deps.focus?.('importCanceled')
    },
    onReload: deps.reload,
  })

  const exportProps = (): ExportSaveProps | undefined => {
    const exporter = deps.exporter
    if (exporter === undefined) return undefined
    // The save is encoded and checked each time, so a clock or state that cannot be written is a message, not a silent click.
    const attempt = (act: () => void) => {
      try {
        act()
      } catch (error) {
        deps.reportError(error)
        notice = 'The save could not be prepared for export. Reload the page and try again.'
        noticeSeq += 1
        deps.redraw()
      }
    }
    return {
      exported,
      notice,
      noticeSeq,
      onShow: () =>
        attempt(() => {
          exported = exporter.text()
          notice = null
          deps.redraw()
        }),
      onCopy: () =>
        attempt(() => {
          // Made again: a file downloaded since the last look is of a later save than the text on show.
          const text = exporter.text()
          exported = text
          deps.copy(text).then(
            () => {
              notice = 'Copied.'
              noticeSeq += 1
              deps.redraw()
            },
            () => {
              notice = 'Could not copy. Select the text in the box and copy it yourself.'
              noticeSeq += 1
              deps.redraw()
            },
          )
        }),
      onDownload: () =>
        attempt(() => {
          const { name, content } = exporter.file()
          deps.download(name, content)
        }),
    }
  }

  const shellProps = (): TransferProps | undefined => {
    const out = exportProps()
    if (out === undefined) return undefined
    const { view: importView, ...rest } = importProps()
    return { ...out, ...rest, importView }
  }

  // True from the confirmation until the import has stopped or the page reloads: nothing else may start a game or a write.
  const busy = (): boolean => view.stage === 'working'

  // For a button that must not act while the import is being written: it runs `act` unless busy, and says whether it did.
  const unlessBusy = (act: () => void): boolean => {
    if (busy()) return false
    act()
    return true
  }

  // Leaves this screen for a game, unless busy: a file still being read must not draw the screen over the game, nor a later
  // confirmation write over it. The screen is disposed only once `act` has returned: if starting the game throws, the player
  // is still on this screen and its import must still work.
  const leave = (act: () => void): boolean =>
    unlessBusy(() => {
      act()
      disposed = true
      taken++
    })

  return { importProps, exportProps, shellProps, busy, unlessBusy, leave }
}
