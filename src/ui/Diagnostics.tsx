import { LiveRegion } from './LiveRegion.tsx'

export type DiagnosticsProps = {
  // Set when the clipboard refused, so the text can be copied by hand.
  readonly shown: string | null
  readonly notice: string | null
  readonly noticeSeq?: number
  readonly onCopy: () => void
  // False on a screen with no game, where the text holds no save. Absent means true.
  readonly includesSave?: boolean
  readonly nested?: boolean
}

const buttonStyle = { minHeight: '44px', minWidth: '44px', font: 'inherit' }

// The text includes the player's save, and this says so before it is copied (architecture 9.4).
export function Diagnostics({ shown, notice, noticeSeq, onCopy, includesSave, nested }: DiagnosticsProps) {
  const Heading = nested === true ? 'h3' : 'h2'
  return (
    <section aria-labelledby="diagnostics-heading">
      <Heading id="diagnostics-heading">Diagnostics</Heading>
      <p>
        Copy diagnostics gives a text that {includesSave === false ? 'holds no save but' : 'includes your save,'} the
        game and browser version, and recent errors. Web addresses, file paths and e-mail addresses are taken out of the
        errors, but the text is not checked for anything else. Share it only with someone who is helping you with a
        problem.
      </p>
      <button type="button" onClick={onCopy} style={buttonStyle}>
        Copy diagnostics
      </button>
      <LiveRegion text={notice ?? ''} seq={noticeSeq ?? 0} />
      {shown === null ? null : (
        <div>
          <label htmlFor="diagnostics-text">Diagnostics text</label>
          <textarea
            id="diagnostics-text"
            readOnly
            rows={6}
            value={shown}
            spellcheck={false}
            style={{ display: 'block', width: '100%', boxSizing: 'border-box', font: 'inherit' }}
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
      )}
    </section>
  )
}
