import type { ComponentChildren } from 'preact'

// Plain data, so a stack or a raw save cannot reach the screen: only what the reader wrote for a player to read.
export type LoadFailure = { readonly slot: 'current' | 1 | 2 | 3; readonly message: string }
export type LoadFailedProps = {
  readonly failures: readonly LoadFailure[]
  // Starting over is the player's choice and the only thing that lets a save be written over the damaged keys.
  readonly onNewGame: () => void
  // Where Story 7.4 puts the import control (owner decision OD3a). Nothing is shown for import until then.
  readonly importSlot?: ComponentChildren
}

const label = (slot: LoadFailure['slot']) => (slot === 'current' ? 'Current save' : `Backup ${slot}`)

// Epic 10 arranges this into the shell. Plain markup, with real headings, a list and a button, so it works by keyboard
// and with a screen reader without more.
export function LoadFailed({ failures, onNewGame, importSlot }: LoadFailedProps) {
  return (
    <section role="alert" aria-labelledby="load-failed-heading">
      <h2 id="load-failed-heading">Your saved game could not be loaded</h2>
      <p>
        Nothing has been changed or deleted. These are the saves the game found, and why each one could not be used.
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
      <p>
        Starting a new game replaces the saves listed here the next time the game saves. Until you choose, nothing is
        written over them.
      </p>
      <button type="button" onClick={onNewGame} style={{ minHeight: '44px', minWidth: '44px', font: 'inherit' }}>
        Start a new game
      </button>
      {importSlot}
    </section>
  )
}
