import type { ComponentChildren } from 'preact'
import type { SlotName } from '../runtime/index.ts'

// Plain data, so a stack or a raw save cannot reach the screen: only what the reader wrote for a player to read.
export type LoadFailure = { readonly slot: SlotName; readonly message: string }
export type LoadFailedProps = {
  readonly failures: readonly LoadFailure[]
  // Shows the confirmation in place of the first button. State lives with the caller so that a test can render either.
  readonly confirming: boolean
  readonly onAskNewGame: () => void
  readonly onCancel: () => void
  // The player's choice, and the only thing that lets a save be written over the damaged keys.
  readonly onNewGame: () => void
  // Where the import control goes (owner decision OD3a); the screen shows nothing for import when it is absent.
  readonly importSlot?: ComponentChildren
}

const label = (slot: LoadFailure['slot']) => (slot === 'current' ? 'Current save' : `Backup ${slot}`)
const buttonStyle = { minHeight: '44px', minWidth: '44px', font: 'inherit' }

// Epic 10 arranges this into the shell. Plain markup, with real headings, a list and buttons. Screen reader behaviour is
// unchecked: see the Epic 10 entry in deferred-work.md.
export function LoadFailed({ failures, confirming, onAskNewGame, onCancel, onNewGame, importSlot }: LoadFailedProps) {
  return (
    <section role="alert" aria-labelledby="load-failed-heading">
      <h2 id="load-failed-heading">Your saved game could not be loaded</h2>
      <p>
        Nothing has been changed or deleted. The game stopped looking at the first save it could not safely pass over,
        so the list below may not show every save in storage.
      </p>
      {failures.length > 0 ? (
        <ul>
          {failures.map((failure) => (
            <li key={failure.slot}>
              <strong>{label(failure.slot)}:</strong> {failure.message}
            </li>
          ))}
        </ul>
      ) : null}
      {confirming ? (
        // Starting over cannot be undone (WCAG 3.3.6), so it takes a second, explicit choice. Focus moves here because
        // the button that was pressed is gone.
        <div role="group" aria-labelledby="load-failed-confirm">
          <p id="load-failed-confirm" tabIndex={-1} ref={(element) => element?.focus()}>
            This replaces the saves listed above, and any other saves in storage, the next time the game saves. The text
            of the current save is copied into backup 1 first, if it can be read, and later saves can push it out. Start
            a new game?
          </p>
          <button type="button" onClick={onNewGame} style={buttonStyle}>
            Yes, start a new game
          </button>{' '}
          <button type="button" onClick={onCancel} style={buttonStyle}>
            No, keep the saves
          </button>
        </div>
      ) : (
        <>
          <p>Until you choose, nothing is written over them.</p>
          <button type="button" onClick={onAskNewGame} style={buttonStyle}>
            Start a new game
          </button>
        </>
      )}
      {importSlot}
    </section>
  )
}
