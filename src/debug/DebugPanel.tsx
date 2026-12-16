import { useEffect, useId, useState } from 'preact/hooks'
import { fromString, isFinite } from '../core/big/index.ts'
import type { DebugHooks, Store } from '../runtime/index.ts'

// A string inside this module only. scripts/check-release-bundle.sh fails a production build that
// contains it, which proves the panel was tree-shaken out (architecture 10).
export const SENTINEL = '__SC_DEBUG_PANEL__'

export type DebugItem = { readonly id: string; readonly name: string }
type Props = { hooks: DebugHooks; store: Store; items: readonly DebugItem[] }

// 44 CSS px high targets (WCAG 2.5.5) that wrap rather than scroll at 320 px (1.4.10).
const control = {
  minHeight: '44px',
  minWidth: '44px',
  font: 'inherit',
  boxSizing: 'border-box',
  maxWidth: '100%',
} as const
const row = { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', margin: '8px 0' } as const

// Number('') is 0, so an empty field would otherwise run as a valid zero.
const parseNumber = (text: string, what: string) => {
  if (text.trim() === '') throw new RangeError(`enter ${what}`)
  return Number(text)
}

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

export function DebugPanel({ hooks, store, items }: Props) {
  const id = useId()
  const [message, setMessage] = useState('')
  const [used, setUsed] = useState(store.getSnapshot().state.debugUsed)
  const [seconds, setSeconds] = useState('600')
  const [cash, setCash] = useState('1e6')
  const [itemId, setItemId] = useState(items[0]?.id ?? '')
  const [level, setLevel] = useState('10')

  useEffect(() => store.subscribe(() => setUsed(store.getSnapshot().state.debugUsed)), [store])

  // A failure is announced in text that says what is wrong (WCAG 3.3.1); success says what was done.
  const attempt = (done: string, action: () => void) => (event: Event) => {
    event.preventDefault()
    try {
      action()
      setMessage(done)
    } catch (error) {
      setMessage(`Not done: ${messageOf(error)}`)
    }
  }

  const parseCash = () => {
    if (!/^(\d+(\.\d+)?|\.\d+)(e\+?\d+)?$/i.test(cash.trim()))
      throw new RangeError('enter a number such as 5000 or 1e9')
    const amount = fromString(cash.trim())
    if (!isFinite(amount)) throw new RangeError('that amount is too large')
    return amount
  }

  return (
    <section aria-labelledby={`${id}-h`} data-sc-debug-panel={SENTINEL} style={{ padding: '8px', maxWidth: '100%' }}>
      <h2 id={`${id}-h`}>Debug panel</h2>
      <p>
        Using any control marks this run as debug-used (debugUsed: <strong>{used ? 'yes' : 'no'}</strong>).
      </p>

      <form
        onSubmit={attempt(`Skipped ${seconds} seconds.`, () => hooks.skip(parseNumber(seconds, 'seconds'), 'full'))}
      >
        <fieldset style={{ minWidth: 0 }}>
          <legend>Skip time</legend>
          <div style={row}>
            <label for={`${id}-s`}>Seconds</label>
            <input
              id={`${id}-s`}
              type="number"
              min="0"
              step="any"
              value={seconds}
              onInput={(e) => setSeconds(e.currentTarget.value)}
              style={control}
            />
          </div>
          <div style={row}>
            <label>
              <input
                type="radio"
                name={`${id}-mode`}
                value="full"
                checked
                style={{ minHeight: '24px', minWidth: '24px' }}
              />{' '}
              Full rate
            </label>
            <label>
              <input
                type="radio"
                name={`${id}-mode`}
                value="offline"
                disabled
                style={{ minHeight: '24px', minWidth: '24px' }}
              />{' '}
              Offline (unavailable until Epic 6)
            </label>
          </div>
          <button type="submit" style={control}>
            Skip
          </button>
        </fieldset>
      </form>

      <form onSubmit={attempt(`Granted ${cash} Cash.`, () => hooks.grantCash(parseCash()))}>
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
        onSubmit={attempt(`Set ${itemId} to level ${level}.`, () =>
          hooks.setLevel(itemId, parseNumber(level, 'a level')),
        )}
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
              id={`${id}-l`}
              type="number"
              min="0"
              step="1"
              value={level}
              onInput={(e) => setLevel(e.currentTarget.value)}
              style={control}
            />
            <button type="submit" style={control}>
              Set level
            </button>
          </div>
        </fieldset>
      </form>

      <div style={row}>
        <button type="button" disabled aria-describedby={`${id}-hw`} style={control}>
          Reset highWater
        </button>
        <span id={`${id}-hw`}>Unavailable until the offline guard exists (Epic 6).</span>
      </div>

      <p role="status">{message}</p>
    </section>
  )
}
