import { useState } from 'preact/hooks'

// Its own section, outside the debug panel, so the panel's tab order and button names are untouched. `report` says what
// happened here because a claim arrives after the click has returned.
export type MiniGameCheckDeps = {
  open(game: 'test' | 'sausage-catch', rewards: 'none' | 'claim', report: (text: string) => void): void
}

const control = {
  minHeight: '44px',
  minWidth: '44px',
  font: 'inherit',
  boxSizing: 'border-box',
  maxWidth: '100%',
} as const
// outline-offset keeps the 3 px ring clear of the control (WCAG 2.4.13), as in the panel.
const focusRing = '[data-sc-minigame-check] :focus-visible { outline: 3px solid #005fcc; outline-offset: 2px }'

export function MiniGameCheck({ open }: MiniGameCheckDeps) {
  const [message, setMessage] = useState('')
  const [count, setCount] = useState(0)
  const report = (text: string) => {
    setMessage(text)
    setCount((n) => n + 1)
  }
  return (
    <section aria-label="Mini-game host check" data-sc-minigame-check="" style={{ padding: '8px', maxWidth: '100%' }}>
      <style>{focusRing}</style>
      <h2>Mini-game host check</h2>
      <p>
        Opens the test game or Sausage Catch in the host, with and without a reward hand-over. Nothing is paid either
        way. Until a customer offers it (Story 9.5), this is the only way to play Sausage Catch.
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        <button type="button" style={control} onClick={() => open('test', 'none', report)}>
          Open test mini-game (rewards off)
        </button>
        <button type="button" style={control} onClick={() => open('test', 'claim', report)}>
          Open test mini-game (rewards on)
        </button>
        <button type="button" style={control} onClick={() => open('sausage-catch', 'none', report)}>
          Open Sausage Catch (rewards off)
        </button>
        <button type="button" style={control} onClick={() => open('sausage-catch', 'claim', report)}>
          Open Sausage Catch (rewards on)
        </button>
      </div>
      <p aria-live="polite">
        <span key={count}>{message}</span>
      </p>
    </section>
  )
}
