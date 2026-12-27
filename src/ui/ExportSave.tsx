import { LiveRegion } from './LiveRegion.tsx'

export type ExportSaveProps = {
  readonly exported: string | null
  readonly notice: string | null
  readonly noticeSeq?: number
  readonly onShow: () => void
  readonly onCopy: () => void
  readonly onDownload: () => void
  readonly nested?: boolean
}

const buttonStyle = { minHeight: '44px', minWidth: '44px', font: 'inherit' }

// The save text is shown in a read-only box, as text, so it can be
// selected and copied by hand where the clipboard is not available.
export function ExportSave({ exported, notice, noticeSeq, onShow, onCopy, onDownload, nested }: ExportSaveProps) {
  const Heading = nested === true ? 'h3' : 'h2'
  return (
    <section aria-labelledby="export-heading">
      <Heading id="export-heading">Export your save</Heading>
      <p>
        Keep a copy of your game, or move it to another device. The text and the file hold your whole save and nothing
        else.
      </p>
      <button type="button" onClick={onShow} style={buttonStyle}>
        Show save text
      </button>{' '}
      <button type="button" onClick={onDownload} style={buttonStyle}>
        Download save file
      </button>
      {exported === null ? null : (
        <div>
          <label htmlFor="export-text">Save text</label>
          <textarea
            id="export-text"
            readOnly
            rows={4}
            value={exported}
            spellcheck={false}
            style={{ display: 'block', width: '100%', boxSizing: 'border-box', font: 'inherit' }}
            onFocus={(event) => event.currentTarget.select()}
          />
          <button type="button" onClick={onCopy} style={buttonStyle}>
            Copy save text
          </button>
        </div>
      )}
      <LiveRegion text={notice ?? ''} seq={noticeSeq ?? 0} />
    </section>
  )
}
