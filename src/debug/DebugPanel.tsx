import { useEffect, useId, useRef, useState } from 'preact/hooks'
import { parseCash, parseNumber } from './parse.ts'
import type { DebugHooks, Store } from '../runtime/index.ts'

// A string inside this module only. scripts/check-release-bundle.mjs fails a production build that
// contains it, which proves the panel was tree-shaken out (architecture 10).
export const SENTINEL = '__SC_DEBUG_PANEL__'

export type DebugItem = { readonly id: string; readonly name: string }
// `bands` are the reward band ids, lowest first: the claim's band comes from here until the real mini-game (Epic 9).
// Opens the test mini-game in the host (Story 9.3), so the host can be seen and driven before Sausage Catch exists. `report`
// says what happened, here, because a claim arrives after the panel's click has returned.
export type MiniGameCheck = {
  open(rewards: 'none' | 'claim', report: (text: string) => void): void
}
type Props = {
  hooks: DebugHooks
  store: Store
  items: readonly DebugItem[]
  bands: readonly string[]
  miniGame?: MiniGameCheck
}

// 44 CSS px high targets (WCAG 2.5.5) that wrap rather than scroll at 320 px (1.4.10).
const control = {
  minHeight: '44px',
  minWidth: '44px',
  font: 'inherit',
  boxSizing: 'border-box',
  maxWidth: '100%',
} as const
// outline-offset keeps the 3 px ring clear of the control; the browser default is 1 px, under the 2 px
// that WCAG 2.4.13 asks for.
const focusRing = '[data-sc-debug-panel] :focus-visible { outline: 3px solid #005fcc; outline-offset: 2px }'
const radioLabel = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  minHeight: '44px',
  boxSizing: 'border-box',
} as const
const row = { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', margin: '8px 0' } as const

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

export function DebugStrip() {
  // Words, not only colour (WCAG 1.4.1).
  return (
    <div
      role="note"
      style={{ background: '#000', color: '#fff', padding: '8px', fontWeight: 'bold', textAlign: 'center' }}
    >
      DEBUG BUILD
    </div>
  )
}

export function DebugPanel({ hooks, store, items, bands, miniGame }: Props) {
  const id = useId()
  const [message, setMessage] = useState('')
  const [used, setUsed] = useState(store.getSnapshot().state.debugUsed)
  // A new count remounts the status text, so a repeated identical message is announced again.
  const [count, setCount] = useState(0)
  const secondsField = useRef<HTMLInputElement>(null)
  const levelField = useRef<HTMLInputElement>(null)
  const [seconds, setSeconds] = useState('600')
  const [mode, setMode] = useState<'full' | 'offline'>('full')
  const [cash, setCash] = useState('1e6')
  const [itemId, setItemId] = useState(items[0]?.id ?? '')
  const [level, setLevel] = useState('10')
  const [band, setBand] = useState(bands[0] ?? '')

  useEffect(() => {
    // The value may have changed between render and subscribe.
    setUsed(store.getSnapshot().state.debugUsed)
    return store.subscribe(() => setUsed(store.getSnapshot().state.debugUsed))
  }, [store])

  // A failure is announced in text that says what is wrong (WCAG 3.3.1); success says what was done.
  // Skip and level echo the parsed number; Grant Cash echoes the typed text, trimmed, because a Big
  // has no shorter faithful form than what the user wrote (5e9 stays 5e9).
  const attempt = (action: () => string) => (event: Event) => {
    event.preventDefault()
    try {
      setMessage(action())
    } catch (error) {
      setMessage(`Not done: ${messageOf(error)}`)
    }
    setCount((n) => n + 1)
  }

  return (
    <section aria-labelledby={`${id}-h`} data-sc-debug-panel={SENTINEL} style={{ padding: '8px', maxWidth: '100%' }}>
      <style>{focusRing}</style>
      <h2 id={`${id}-h`}>Debug panel</h2>
      <p>
        Using a control marks this run as debug-used, unless it rejects its arguments before changing anything
        (debugUsed: <strong>{used ? 'yes' : 'no'}</strong>).
      </p>

      <form
        noValidate
        onSubmit={attempt(() => {
          const amount = parseNumber(seconds, 'seconds', secondsField.current?.validity.badInput)
          const summary = hooks.skip(amount, mode)
          if (mode !== 'offline') return `Skipped ${amount} seconds.`
          // The cap clips what is credited, so say so rather than imply the whole skip paid.
          return summary?.capped
            ? `Skipped ${amount} seconds offline; the cap credited ${summary.creditedSeconds} seconds.`
            : `Skipped ${amount} seconds offline.`
        })}
      >
        <fieldset style={{ minWidth: 0 }}>
          <legend>Skip time</legend>
          <div style={row}>
            <label for={`${id}-s`}>Seconds</label>
            <input
              ref={secondsField}
              id={`${id}-s`}
              type="number"
              min="0"
              step="any"
              value={seconds}
              onInput={(e) => setSeconds(e.currentTarget.value)}
              style={control}
            />
          </div>
          <div role="radiogroup" aria-label="Skip mode" style={row}>
            <label style={radioLabel}>
              <input
                type="radio"
                name={`${id}-mode`}
                value="full"
                checked={mode === 'full'}
                onChange={() => setMode('full')}
                style={{ margin: 0 }}
              />
              Full rate
            </label>
            <label style={radioLabel}>
              <input
                type="radio"
                name={`${id}-mode`}
                value="offline"
                checked={mode === 'offline'}
                onChange={() => setMode('offline')}
                style={{ margin: 0 }}
              />
              Offline
            </label>
          </div>
          <button type="submit" style={control}>
            Skip
          </button>
        </fieldset>
      </form>

      <form
        noValidate
        onSubmit={attempt(() => {
          const amount = parseCash(cash)
          hooks.grantCash(amount)
          return `Granted ${cash.trim()} Cash.`
        })}
      >
        <fieldset style={{ minWidth: 0 }}>
          <legend>Grant Cash</legend>
          <div style={row}>
            <label for={`${id}-c`}>Amount</label>
            <input
              id={`${id}-c`}
              type="text"
              inputMode="decimal"
              value={cash}
              onInput={(e) => setCash(e.currentTarget.value)}
              style={control}
            />
            <button type="submit" style={control}>
              Grant
            </button>
          </div>
        </fieldset>
      </form>

      <form
        noValidate
        onSubmit={attempt(() => {
          const amount = parseNumber(level, 'the level', levelField.current?.validity.badInput)
          hooks.setLevel(itemId, amount)
          const name = items.find((item) => item.id === itemId)?.name ?? itemId
          return `Set ${name} to level ${amount}.`
        })}
      >
        <fieldset style={{ minWidth: 0 }}>
          <legend>Set item level</legend>
          <div style={row}>
            <label for={`${id}-i`}>Item</label>
            <select id={`${id}-i`} value={itemId} onChange={(e) => setItemId(e.currentTarget.value)} style={control}>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <label for={`${id}-l`}>Level</label>
            <input
              ref={levelField}
              id={`${id}-l`}
              type="number"
              min="0"
              step="1"
              value={level}
              onInput={(e) => setLevel(e.currentTarget.value)}
              style={control}
            />
            <button type="submit" disabled={itemId === ''} style={control}>
              Set level
            </button>
          </div>
        </fieldset>
      </form>

      <form
        noValidate
        onSubmit={attempt(() => {
          hooks.claimWelcomeBack(band)
          return `Claimed the welcome-back x2 with the ${band} band.`
        })}
      >
        <fieldset style={{ minWidth: 0 }}>
          <legend>Claim with a band</legend>
          <div style={row}>
            <label for={`${id}-b`}>Band</label>
            <select id={`${id}-b`} value={band} onChange={(e) => setBand(e.currentTarget.value)} style={control}>
              {bands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            <button type="submit" disabled={band === ''} aria-describedby={`${id}-bb`} style={control}>
              Claim
            </button>
            <button
              type="button"
              disabled={band === ''}
              aria-describedby={`${id}-bb`}
              onClick={attempt(() => {
                hooks.claimBeforeYouGo(band)
                return `Claimed the before-you-go boost with the ${band} band.`
              })}
              style={control}
            >
              Boost
            </button>
            <span id={`${id}-bb`}>Claim takes the welcome-back x2; Boost is for the next absence.</span>
          </div>
        </fieldset>
      </form>

      {miniGame === undefined ? null : (
        <fieldset style={{ minWidth: 0 }}>
          <legend>Mini-game host check</legend>
          <div style={row}>
            {(
              [
                ['none', 'Open test mini-game'],
                ['claim', 'Open claimable test mini-game'],
              ] as const
            ).map(([rewards, label]) => (
              <button
                key={rewards}
                type="button"
                style={control}
                onClick={() => {
                  miniGame.open(rewards, (text) => {
                    setMessage(text)
                    setCount((n) => n + 1)
                  })
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <div style={row}>
        <button
          type="button"
          aria-describedby={`${id}-hw`}
          onClick={attempt(() => {
            hooks.resetHighWater()
            return 'Reset highWater to the current time.'
          })}
          style={control}
        >
          Reset highWater
        </button>
        <span id={`${id}-hw`}>
          Moves the mark that is saved with the game to now, so the next load credits no absence before it.
        </span>
      </div>

      <p role="status">
        <span key={count}>{message}</span>
      </p>
    </section>
  )
}
