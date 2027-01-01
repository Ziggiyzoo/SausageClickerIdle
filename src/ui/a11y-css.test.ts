// Story 10.6 (WCAG 1.4.11, 2.4.7, 4.1.2; deferred entries on the share bar, the focus ring and the event counter): the
// stylesheet rules the accessibility pass depends on.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('./app.css', import.meta.url), 'utf8')
const variable = (name: string) => new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{3,8})`).exec(css)?.[1]

const luminance = (name: string) => {
  const hex = variable(name)
  if (hex === undefined) throw new Error(`Missing color --${name}`)
  const rgb = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex)
  if (rgb === null) throw new Error(`Expected a six-digit hex color for --${name}, got ${hex}`)
  const linear = (pair: string) => {
    const channel = parseInt(pair, 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(rgb[1]!) + 0.7152 * linear(rgb[2]!) + 0.0722 * linear(rgb[3]!)
}

const contrast = (first: string, second: string) => {
  const a = luminance(first)
  const b = luminance(second)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

describe('the stylesheet (Story 10.6)', () => {
  it('styles short Cash buttons without dimming and meets text and boundary contrast (WCAG 1.4.6, 1.4.11)', () => {
    const rules = [...css.matchAll(/\.buy-short\s*\{([^}]*)\}/g)]
    expect(rules).toHaveLength(1)
    const rule = rules[0]![1]!
    expect(rule).toMatch(/border:\s*2px dashed var\(--line\);/)
    expect(rule).toMatch(/background:\s*var\(--track\);/)
    expect(rule).toMatch(/(^|[;\s])color:\s*var\(--ink\);/)
    expect(rule).not.toMatch(/\bopacity\s*:/)
    expect(contrast('ink', 'track')).toBeGreaterThanOrEqual(7)
    expect(contrast('line', 'paper')).toBeGreaterThanOrEqual(3)
    expect(contrast('line', 'track')).toBeGreaterThanOrEqual(3)
  })

  it.each(['ink', 'paper', 'line', 'track', 'focus'])('defines --%s once for contrast checks', (name) => {
    expect([...css.matchAll(new RegExp(`--${name}\\s*:`, 'g'))]).toHaveLength(1)
  })

  it('keeps the focus ring at 3:1 against the short Cash button fill (WCAG 2.4.13)', () => {
    expect(contrast('focus', 'track')).toBeGreaterThanOrEqual(3)
  })

  it('keeps the short Cash button border as wide as the base button border', () => {
    const buttonRule = /(?:^|\n)button,\s*\[role='tab'\]\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    const shortRule = /\.buy-short\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    const width = /(^|[;\s])border:\s*(\d+px)\s/
    const baseWidth = width.exec(buttonRule)?.[2]
    expect(baseWidth).toBeDefined()
    expect(width.exec(shortRule)?.[2]).toBe(baseWidth)
  })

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
