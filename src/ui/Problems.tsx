export type ProblemsProps = {
  readonly unexpected: boolean
  readonly saveFailing: boolean
  readonly onDismiss: () => void
  // False on a screen with no Copy diagnostics button (the all-keys-failed screen has no game to export), so the message
  // does not point at a control that is not there. Absent means true.
  readonly canReport?: boolean
}

const buttonStyle = { minHeight: '44px', minWidth: '44px', font: 'inherit' }

// Plain words only: no error text and no stack reach the screen (owner decision OD3e, ASVS 16.5.1). The text of the error
// is in the diagnostics. Each message says what is wrong and what to do (WCAG 3.3.1, 3.3.3) and is an alert (WCAG 4.1.3).
export function Problems({ unexpected, saveFailing, onDismiss, canReport }: ProblemsProps) {
  return (
    <>
      {saveFailing ? (
        <div role="alert">
          <p>
            Your game could not be saved on this device. Storage may be full or blocked. Your progress since the last
            save is at risk: use Download save file under Export your save to keep a copy, and free some space on this
            device.
          </p>
        </div>
      ) : null}
      {unexpected ? (
        <div role="alert">
          <p>
            Something unexpected went wrong. Reloading the page usually clears it.
            {canReport === false ? '' : ' To report it, press Copy diagnostics below; the text includes your save.'}
          </p>
          <button type="button" onClick={onDismiss} style={buttonStyle}>
            Dismiss
          </button>
        </div>
      ) : null}
    </>
  )
}
