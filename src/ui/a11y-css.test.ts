// Story 10.6 (WCAG 1.4.11, 2.4.7, 4.1.2; deferred entries on the share bar, the focus ring and the event counter): the
// stylesheet rules the accessibility pass depends on.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('./app.css', import.meta.url), 'utf8')
const variable = (name: string) => new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{3,8})`).exec(css)?.[1]

describe('the stylesheet (Story 10.6)', () => {
  it('gives the share bar fill a system color in forced-colors mode, so it does not vanish', () => {
    expect(css).toMatch(/@media \(forced-colors: active\)\s*\{[^}]*\.share-bar-fill\s*\{[^}]*background:\s*Highlight/)
  })

  it('gives the focus ring its own color, not the accent the selected tab underline uses', () => {
    expect(variable('focus')).toBeDefined()
    expect(variable('focus')).not.toBe(variable('accent'))
  })

  it('sets an accent color on the event counter, so its fill is not left to the browser default', () => {
    expect(css).toMatch(/\.event-details progress\s*\{[^}]*accent-color:\s*var\(--accent\)/)
  })

  it('has a visually-hidden class that keeps text for a screen reader and takes no room', () => {
    const rule = /\.visually-hidden\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(rule).toMatch(/position:\s*absolute/)
    expect(rule).toMatch(/width:\s*1px/)
    expect(rule).not.toMatch(/display:\s*none|visibility:\s*hidden/)
  })
})
