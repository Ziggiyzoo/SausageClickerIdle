import type { ActionName, GameInput } from '../minigames/types.ts'
import { SAUSAGE_CATCH_ID } from '../minigames/sausage-catch/game.ts'
import type { CatchState } from '../minigames/sausage-catch/game.ts'
import { keyToInput, pointToInput } from './input/index.ts'
import { SausageCatchView } from './SausageCatchView.tsx'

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
  readonly gameState: unknown
  readonly reducedMotion?: boolean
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
  // No padding: a press maps to a lane by its fraction of this box, so the lanes must fill it.
  padding: 0,
  boxSizing: 'border-box',
  touchAction: 'none',
} as const

const ON_SCREEN: readonly { readonly label: string; readonly name: ActionName }[] = [
  { label: 'Left', name: 'left' },
  { label: 'Right', name: 'right' },
  { label: 'Action', name: 'primary' },
]

// A pointer click on a button leaves focus there, so the play area's key handler would stop hearing the keys. A keyboard
// activation has no pointer (detail 0) and keeps its focus, so Space on a button does not turn into the game's own Space.
const refocusPlayArea = (event: { detail: number; currentTarget: HTMLElement }) => {
  if (event.detail === 0) return
  event.currentTarget.closest('section')?.querySelector<HTMLElement>('[aria-label^="Play area"]')?.focus()
}

export function MiniGameHost({
  gameId,
  name,
  hint,
  status,
  announcement,
  score,
  secondsLeft,
  gameState,
  reducedMotion,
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
              if (event.button !== 0 || !event.isPrimary) return
              // Capture ties the drag to this press: a mouse keeps sending moves after it leaves the box, and a press that
              // began on a button and slid in never moves the catcher.
              event.currentTarget.setPointerCapture(event.pointerId)
              const input = pointToInput(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect())
              if (input !== null) onInput(input)
            }}
            // A drag is a move while this box holds the pointer (see onPointerDown); past the box it is clamped, so it
            // lands in the edge lane.
            onPointerMove={(event) => {
              if ((event.buttons & 1) === 0 || !event.isPrimary) return
              if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
              const rect = event.currentTarget.getBoundingClientRect()
              const clamp = (n: number, from: number, size: number) => Math.min(Math.max(n, from), from + size)
              const input = pointToInput(
                clamp(event.clientX, rect.left, rect.width),
                clamp(event.clientY, rect.top, rect.height),
                rect,
              )
              if (input !== null) onInput(input)
            }}
          >
            {gameId === SAUSAGE_CATCH_ID ? (
              <SausageCatchView state={gameState as CatchState} reducedMotion={reducedMotion === true} />
            ) : (
              <p style={{ margin: '8px' }}>Play here.</p>
            )}
          </div>
          <div style={row}>
            {ON_SCREEN.map(({ label, name: action }) => (
              <button
                key={action}
                type="button"
                style={control}
                onClick={(event) => {
                  onInput({ kind: 'action', name: action })
                  refocusPlayArea(event)
                }}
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
        {status === 'finished' && result?.claimable === true && onClaim !== undefined
          ? 'Close without claiming'
          : 'Close mini-game'}
      </button>
    </section>
  )
}
