import type { ActionName, GameInput } from '../minigames/types.ts'
import { keyToInput, pointToInput } from './input/index.ts'

// A running mini-game (WCAG 2.1.1, 2.2.1, 4.1.3). A plain component: the controller owns the session. The play area is a
// focusable group and not a button, so Space plays the game instead of also activating a control; the on-screen buttons are
// native buttons for touch. The score and the time left are text, not a live region, which would speak every frame.
export type MiniGameHostProps = {
  readonly gameId: string
  readonly name: string
  readonly hint: { readonly primary: string; readonly keys: string }
  readonly status: 'playing' | 'paused' | 'finished'
  readonly announcement: string
  readonly score: number
  readonly secondsLeft: number
  // For the game's own view (Story 9.4); the generic text is enough for any game until then.
  readonly gameState: unknown
  // The "Keyboard shortcuts" setting: whether letter and digit keys play (WCAG 2.1.4).
  readonly characterKeys: boolean
  readonly result: { readonly score: number; readonly claimable: boolean } | null
  readonly onInput: (input: GameInput) => void
  readonly onResume: () => void
  // Present only when the host handed a claim over (`rewards: 'claim'`).
  readonly onClaim?: () => void
  readonly onClose: () => void
}

// 44 CSS px touch targets (WCAG 2.5.5).
const control = {
  minHeight: '44px',
  minWidth: '44px',
  font: 'inherit',
  boxSizing: 'border-box',
  maxWidth: '100%',
} as const
const row = { display: 'flex', flexWrap: 'wrap', gap: '8px', margin: '8px 0' } as const
const area = {
  minHeight: '120px',
  border: '2px solid currentColor',
  padding: '8px',
  boxSizing: 'border-box',
  touchAction: 'none',
} as const

const ON_SCREEN: readonly { readonly label: string; readonly name: ActionName }[] = [
  { label: 'Left', name: 'left' },
  { label: 'Right', name: 'right' },
  { label: 'Action', name: 'primary' },
]

export function MiniGameHost({
  name,
  hint,
  status,
  announcement,
  score,
  secondsLeft,
  characterKeys,
  result,
  onInput,
  onResume,
  onClaim,
  onClose,
}: MiniGameHostProps) {
  return (
    <section aria-label="Mini-game" tabIndex={-1}>
      <h2>{name}</h2>
      <p>{hint.primary}</p>
      <p>{hint.keys}</p>
      <div aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
      {status === 'finished' ? null : (
        <p>
          Score: {score}. Time left: {secondsLeft} seconds.
        </p>
      )}
      {status === 'playing' ? (
        <>
          <div
            role="group"
            aria-label={`Play area: ${name}`}
            tabIndex={0}
            style={area}
            onKeyDown={(event) => {
              const input = keyToInput(event, { characterKeys })
              if (input === null) return
              event.preventDefault()
              onInput(input)
            }}
            onPointerDown={(event) => {
              // The main button or first finger only: a right-click or a second finger is not a press.
              if (event.button !== 0 || !event.isPrimary) return
              const input = pointToInput(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect())
              if (input !== null) onInput(input)
            }}
          >
            Play here.
          </div>
          <div style={row}>
            {ON_SCREEN.map(({ label, name: action }) => (
              <button
                key={action}
                type="button"
                style={control}
                onClick={() => onInput({ kind: 'action', name: action })}
              >
                {label}
              </button>
            ))}
          </div>
        </>
      ) : null}
      {status === 'paused' ? (
        <div role="group" aria-label="Paused" tabIndex={-1}>
          <h3>Paused</h3>
          <p>Your time has stopped. Nothing is lost.</p>
          <button type="button" style={control} onClick={onResume}>
            Resume
          </button>
        </div>
      ) : null}
      {status === 'finished' && result !== null ? (
        <div role="group" aria-label="Result" tabIndex={-1}>
          <p>Your score: {result.score}</p>
          {result.claimable && onClaim !== undefined ? (
            <button type="button" style={control} onClick={onClaim}>
              Claim reward
            </button>
          ) : null}
        </div>
      ) : null}
      <button type="button" style={control} onClick={onClose}>
        Close mini-game
      </button>
    </section>
  )
}
