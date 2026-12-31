export type ProblemsProps = {
  readonly unexpected: boolean
  readonly saveFailing: boolean
  readonly onDismiss: () => void
  // False on a screen with no Copy diagnostics button (the all-keys-failed screen has no game to export), so the message
  // does not point at a control that is not there. Absent means true.
  readonly canReport?: boolean
  // False when the diagnostics hold no save (a screen with no game). Absent means true.
  readonly reportHasSave?: boolean
  // The runtime halted after a core failure (Story 10.1). It cannot be dismissed: nothing runs until the page is reloaded.
  readonly stopped?: boolean
  // With `stopped`: what stopped the game was a page of it opened later, which now saves it (fix one-tab-saves), not an
  // error. Nothing needs reporting, and this page's own save notice no longer matters.
  readonly superseded?: boolean
  readonly onReload?: () => void
}

const buttonStyle = { minHeight: '44px', minWidth: '44px', font: 'inherit' }

// Plain words only: no error text and no stack reach the screen (owner decision OD3e, ASVS 16.5.1). The text of the error
// is in the diagnostics. Each message says what is wrong and what to do (WCAG 3.3.1, 3.3.3) and is an alert (WCAG 4.1.3).
export function Problems({
  unexpected,
  saveFailing,
  onDismiss,
  canReport,
  reportHasSave,
  stopped,
  superseded,
  onReload,
}: ProblemsProps) {
  return (
    <>
      {stopped === true ? (
        <>
          {superseded === true ? (
            <p role="alert">
              This game was opened in another tab or window, which now saves it. This one has stopped and will not save
              again. Reload the page to carry on here from the latest save.
            </p>
          ) : (
            <p role="alert">
              The game has stopped because of an error, and it will not save again. Reload the page to start again.
              {canReport === false ? '' : ' To report it, press Copy diagnostics below.'}
            </p>
          )}
          {onReload === undefined ? null : (
            <button type="button" onClick={onReload} style={buttonStyle}>
              Reload
            </button>
          )}
        </>
      ) : null}
      {saveFailing && !(stopped === true && superseded === true) ? (
        <p role="alert">
          Your game could not be saved on this device. Storage may be full or blocked. Your progress since the last save
          is at risk: use Download save file under Export your save to keep a copy, and free some space on this device.
        </p>
      ) : null}
      {unexpected && stopped !== true ? (
        <div>
          <p role="alert">
            Something unexpected went wrong. Reloading the page usually clears it.
            {canReport === false
              ? ''
              : reportHasSave === false
                ? ' To report it, press Copy diagnostics below.'
                : ' To report it, press Copy diagnostics below; the text includes your save.'}
          </p>
          <button type="button" onClick={onDismiss} style={buttonStyle}>
            Dismiss
          </button>
        </div>
      ) : null}
    </>
  )
}
