export type BootFailedProps = { readonly onReload: () => void }

const buttonStyle = { minHeight: '44px', minWidth: '44px', font: 'inherit' }

// A boot that failed before any game ran: plain words only, no error text (owner decision OD3e, ASVS 16.5.1). The text of the
// error is in the diagnostics. It says what is wrong and what to do (WCAG 3.3.1, 3.3.3) and is an alert (WCAG 4.1.3).
export function BootFailed({ onReload }: BootFailedProps) {
  return (
    <section aria-labelledby="boot-failed-heading">
      <h2 id="boot-failed-heading">The game could not start</h2>
      <p role="alert">
        The game could not start. Reloading the page usually fixes it. If it does not, press Copy diagnostics below and
        send the text with your report.
      </p>
      <button type="button" onClick={onReload} style={buttonStyle}>
        Reload
      </button>
    </section>
  )
}
