import type { NumberFormat } from './format/index.ts'
import { BUY_AMOUNTS } from './settings-values.ts'
import type { SettingsValues } from './settings-values.ts'

export type SettingsPanelProps = {
  readonly settings: SettingsValues
  // The control is not drawn while bulk-buy is locked (Fete Worse Than Death unlocks it, Story 8.5); the stored value
  // is kept.
  readonly bulkBuyUnlocked: boolean
  // One sample number in each format, so the choice can be seen before it is made.
  readonly examples: Readonly<Record<NumberFormat, string>>
  // What Relaxed timing multiplies customer stay and mini-game time by.
  readonly relaxedScale: number
  readonly notice: string | null
  readonly onNumberFormat: (value: string) => void
  readonly onBuyAmount: (value: string) => void
  readonly onReducedMotion: (on: boolean) => void
  readonly onSound: (on: boolean) => void
  readonly onRelaxedTiming: (on: boolean) => void
  readonly onKeyboardShortcuts: (on: boolean) => void
  // Renders as "Preferences" so the Settings tab's own heading is not repeated.
  readonly nested?: boolean
}

// Each row is one label that wraps its control, so the whole row is the target (WCAG 2.5.5) and the name is the label text
// (WCAG 3.3.2, 4.1.2). A hint is tied to its control with aria-describedby. The notice is an always-mounted polite live
// region (WCAG 4.1.3), as `aria-live` and not `role="status"` so the debug panel's own status stays the page's only one.
const row = { display: 'flex', alignItems: 'center', gap: '8px', minHeight: '44px' }
const box = { width: '24px', height: '24px' }
const hintStyle = { margin: '0 0 8px 0' }

const FORMAT_LABELS: Readonly<Record<NumberFormat, string>> = {
  named: 'Named',
  scientific: 'Scientific',
  logarithmic: 'Logarithmic',
}
const AMOUNT_LABELS = { 1: 'x1', 10: 'x10', 100: 'x100', max: 'Max' } as const

type SwitchProps = {
  readonly id: string
  readonly label: string
  readonly hint: string
  readonly checked: boolean
  readonly onChange: (on: boolean) => void
}
function Switch({ id, label, hint, checked, onChange }: SwitchProps) {
  return (
    <div>
      <label style={row}>
        <input
          type="checkbox"
          id={id}
          style={box}
          checked={checked}
          aria-describedby={`${id}-hint`}
          onChange={(event) => onChange(event.currentTarget.checked)}
        />
        {label}
      </label>
      <p id={`${id}-hint`} style={hintStyle}>
        {hint}
      </p>
    </div>
  )
}

export function SettingsPanel({
  settings,
  bulkBuyUnlocked,
  examples,
  relaxedScale,
  notice,
  onNumberFormat,
  onBuyAmount,
  onReducedMotion,
  onSound,
  onRelaxedTiming,
  onKeyboardShortcuts,
  nested,
}: SettingsPanelProps) {
  return (
    <section aria-labelledby="settings-heading">
      {nested === true ? <h3 id="settings-heading">Preferences</h3> : <h2 id="settings-heading">Settings</h2>}
      <p>These stay on this device. Importing a save does not change them.</p>
      <label style={row}>
        Number format
        <select
          id="setting-number-format"
          value={settings.numberFormat}
          style={{ minHeight: '44px', font: 'inherit' }}
          onChange={(event) => onNumberFormat(event.currentTarget.value)}
        >
          {(Object.keys(FORMAT_LABELS) as NumberFormat[]).map((name) => (
            <option key={name} value={name}>
              {`${FORMAT_LABELS[name]} (${examples[name]})`}
            </option>
          ))}
        </select>
      </label>
      {bulkBuyUnlocked ? (
        <div>
          <label style={row}>
            Buy amount
            <select
              id="setting-buy-amount"
              aria-describedby="setting-buy-amount-hint"
              value={String(settings.buyAmount)}
              style={{ minHeight: '44px', font: 'inherit' }}
              onChange={(event) => onBuyAmount(event.currentTarget.value)}
            >
              {BUY_AMOUNTS.map((amount) => (
                <option key={amount} value={String(amount)}>
                  {AMOUNT_LABELS[amount]}
                </option>
              ))}
            </select>
          </label>
          <p id="setting-buy-amount-hint" style={hintStyle}>
            With the Keyboard shortcuts setting on, B in the play area picks the next amount.
          </p>
        </div>
      ) : null}
      <Switch
        id="setting-reduced-motion"
        label="Reduced motion"
        hint="Removes animation. Your device's own reduced-motion choice also turns this on."
        checked={settings.reducedMotion}
        onChange={onReducedMotion}
      />
      <Switch
        id="setting-sound"
        label="Sound"
        hint="Sound effects on or off. There are no sounds in this version yet."
        checked={settings.sound}
        onChange={onSound}
      />
      <Switch
        id="setting-relaxed-timing"
        label="Relaxed timing"
        hint={`Customers stay, and mini-games last, ${relaxedScale} times as long.`}
        checked={settings.relaxedTiming}
        onChange={onRelaxedTiming}
      />
      <Switch
        id="setting-keyboard-shortcuts"
        label="Keyboard shortcuts"
        hint="Keys 1 to 9 buy equipment. They work only while the play area has focus, which is the play screen except the tab bar and its panels. Letter and digit keys also play a mini-game, but only while the game's own play area has focus. Space, Enter and Tab always work."
        checked={settings.keyboardShortcuts}
        onChange={onKeyboardShortcuts}
      />
      <p aria-live="polite" aria-atomic="true">
        {notice}
      </p>
    </section>
  )
}
