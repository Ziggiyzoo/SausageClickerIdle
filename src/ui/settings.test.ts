// Story 7.6, AC 1, 3, 5, 6 and WCAG 2.2.1, 2.3.3, 3.3.2, 4.1.3: the settings, diagnostics and problem components as plain
// components (no hooks; the caller owns the state). Playwright (tests/e2e/settings.spec.ts) checks them in a real browser.
import { readFileSync } from 'node:fs'
import { h } from 'preact'
import type { ComponentChildren, VNode } from 'preact'
import { describe, expect, it, vi } from 'vitest'
import { App } from './App.tsx'
import type { AppProps } from './App.tsx'
import { Diagnostics } from './Diagnostics.tsx'
import { Problems } from './Problems.tsx'
import { SettingsPanel } from './SettingsPanel.tsx'
import type { SettingsPanelProps } from './SettingsPanel.tsx'

type Tree = { type: string; props: Record<string, unknown>; children: Tree[] } | string
type El = Exclude<Tree, string>

const expand = (node: ComponentChildren): Tree[] => {
  if (node === null || node === undefined || typeof node === 'boolean') return []
  if (Array.isArray(node)) return node.flatMap(expand)
  if (typeof node === 'string' || typeof node === 'number') return [String(node)]
  const vnode = node as VNode<Record<string, unknown>>
  if (typeof vnode.type === 'function') {
    const render = vnode.type as (props: Record<string, unknown>) => ComponentChildren
    return expand(render(vnode.props))
  }
  const { children, ...props } = vnode.props
  return [{ type: String(vnode.type), props, children: expand(children as ComponentChildren) }]
}
const text = (trees: Tree[]): string =>
  trees
    .map((t) => (typeof t === 'string' ? t : ` ${text(t.children)} `))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
const all = (trees: Tree[]): El[] => trees.flatMap((t) => (typeof t === 'string' ? [] : [t, ...all(t.children)]))
const byType = (trees: Tree[], type: string) => all(trees).filter((t) => t.type === type)
// A control is named by the label that wraps it or points at its id (WCAG 3.3.2, 4.1.2).
const controlNamed = (trees: Tree[], name: RegExp): El | undefined => {
  const label = byType(trees, 'label').find((l) => name.test(text(l.children)))
  if (label === undefined) return undefined
  const inside = all(label.children).find((e) => e.type === 'input' || e.type === 'select')
  if (inside !== undefined) return inside
  const target = label.props.htmlFor
  return all(trees).find((e) => e.props.id === target && (e.type === 'input' || e.type === 'select'))
}
const changed = (el: El | undefined, value: string | boolean) =>
  (el!.props.onChange as (event: unknown) => void)({
    currentTarget: { value: String(value), checked: value === true },
    target: { value: String(value), checked: value === true },
  })

const settings = {
  numberFormat: 'named',
  buyAmount: 1,
  reducedMotion: false,
  sound: true,
  timing: 'standard',
  keyboardShortcuts: true,
} as const
const panelProps = (over: Partial<SettingsPanelProps> = {}): SettingsPanelProps => ({
  settings,
  bulkBuyUnlocked: false,
  examples: { named: '1.23 million', scientific: '1.23e6', logarithmic: 'e6.09' },
  examplesSaid: { named: '1.23 million', scientific: '1.23 times ten to the 6', logarithmic: 'ten to the 6.09' },
  relaxedScale: 2,
  notice: null,
  noticeSeq: 0,
  onNumberFormat: vi.fn(),
  onBuyAmount: vi.fn(),
  onReducedMotion: vi.fn(),
  onSound: vi.fn(),
  onTiming: vi.fn(),
  onKeyboardShortcuts: vi.fn(),
  ...over,
})
const panel = (over: Partial<SettingsPanelProps> = {}) => expand(h(SettingsPanel, panelProps(over)))

describe('SettingsPanel (AC 1)', () => {
  it('describes a written example in words, so the option is not read letter by letter, and describes nothing for Named', () => {
    const scientific = panel({ settings: { ...settings, numberFormat: 'scientific' } })
    const select = controlNamed(scientific, /number format/i)!
    const description = all(scientific).find((e) => e.props.id === select.props['aria-describedby'])
    expect(text(description!.children)).toBe('Scientific: 1.23 times ten to the 6')
    expect(select.props['aria-describedby']).toBeDefined()
    expect(controlNamed(panel(), /number format/i)!.props['aria-describedby']).toBeUndefined()
  })

  it('has a heading and a labeled control for each setting', () => {
    const tree = panel({ bulkBuyUnlocked: true })
    expect(byType(tree, 'h2').map((e) => text(e.children))).toContain('Settings')
    for (const name of [/number format/i, /buy amount/i, /reduced motion/i, /sound/i, /keyboard shortcuts/i])
      expect(controlNamed(tree, name), String(name)).toBeDefined()
  })

  it('hides the buy amount while bulk-buy is locked, and draws nothing that names it (the unlock is Story 8.5)', () => {
    const tree = panel({ bulkBuyUnlocked: false })
    expect(controlNamed(tree, /buy amount/i)).toBeUndefined()
    expect(text(tree)).not.toMatch(/buy amount/i)
    expect(controlNamed(tree, /number format/i)).toBeDefined()
  })

  it('shows the buy amount once bulk-buy is unlocked, with x1, x10, x100 and max', () => {
    const select = controlNamed(panel({ bulkBuyUnlocked: true }), /buy amount/i)!
    expect(select.type).toBe('select')
    expect(byType(select.children, 'option').map((o) => text(o.children))).toEqual(['x1', 'x10', 'x100', 'Max'])
  })

  it('offers the three number formats, each with an example, and marks the stored one', () => {
    const select = controlNamed(panel({ settings: { ...settings, numberFormat: 'scientific' } }), /number format/i)!
    const options = byType(select.children, 'option')
    expect(options.map((o) => text(o.children))).toEqual([
      'Named (1.23 million)',
      'Scientific (1.23e6)',
      'Logarithmic (e6.09)',
    ])
    expect(options.map((o) => o.props.value)).toEqual(['named', 'scientific', 'logarithmic'])
    expect(select.props.value).toBe('scientific')
  })

  it('shows each switch as a checkbox in the state that is stored', () => {
    const tree = panel({ settings: { ...settings, reducedMotion: true, sound: false } })
    const state = (name: RegExp) => [controlNamed(tree, name)!.props.type, controlNamed(tree, name)!.props.checked]
    expect(state(/reduced motion/i)).toEqual(['checkbox', true])
    expect(state(/sound/i)).toEqual(['checkbox', false])
    expect(state(/keyboard shortcuts/i)).toEqual(['checkbox', true])
  })

  it('passes each change to its handler', () => {
    const props = panelProps({ bulkBuyUnlocked: true })
    const tree = expand(h(SettingsPanel, props))
    changed(controlNamed(tree, /number format/i), 'logarithmic')
    changed(controlNamed(tree, /buy amount/i), '10')
    changed(controlNamed(tree, /reduced motion/i), true)
    changed(controlNamed(tree, /sound/i), false)
    changed(controlNamed(tree, /keyboard shortcuts/i), false)
    expect(props.onNumberFormat).toHaveBeenCalledWith('logarithmic')
    expect(props.onBuyAmount).toHaveBeenCalledWith('10')
    expect(props.onReducedMotion).toHaveBeenCalledWith(true)
    expect(props.onSound).toHaveBeenCalledWith(false)
    expect(props.onKeyboardShortcuts).toHaveBeenCalledWith(false)
  })

  it('says what the Relaxed timing level does and by how much (WCAG 2.2.1)', () => {
    const words = text(panel({ relaxedScale: 2 }))
    expect(words).toMatch(/customers stay/i)
    expect(words).toMatch(/mini-games/i)
    expect(words).toMatch(/2 times as long|twice as long|2x|2 ×|×2/i)
    expect(text(panel({ relaxedScale: 3 }))).toMatch(/3 times as long|3x|3 ×|×3/i)
  })

  it('says the shortcuts work only while the play area has focus (WCAG 2.1.4, D20)', () => {
    expect(text(panel())).toMatch(/only while the play area has focus/i)
  })

  it('says what the shortcuts are, and no longer says there are none (Story 10.4)', () => {
    const words = text(panel())
    expect(words).not.toMatch(/no keyboard shortcuts/i)
    expect(words).toMatch(/1 to 9/)
    expect(words).not.toMatch(/buy amount/i)
  })

  it('says the equipment keys work on the play screen but not the tabs, and the game keys only in the game itself', () => {
    const words = text(panel())
    expect(words).toMatch(/1 to 9 buy equipment.*play screen except the tab bar and its panels/i)
    expect(words).toMatch(/mini-game.*only while the game's own play area has focus/i)
    expect(words).not.toMatch(/click button, the customer/i)
  })

  it('names the B key beside the Buy amount control once bulk-buy is unlocked, and ties it to the control (Story 10.4)', () => {
    const tree = panel({ bulkBuyUnlocked: true })
    expect(text(tree)).toMatch(/\bB\b.*next amount/)
    const select = controlNamed(tree, /buy amount/i)!
    const hint = all(tree).find((e) => e.props.id === select.props['aria-describedby'])
    expect(hint).toBeDefined()
    expect(text(hint!.children)).toMatch(/\bB\b/)
  })

  it('describes the shortcuts by what they reach, not by where they are on the screen (WCAG 1.3.3)', () => {
    expect(text(panel())).not.toMatch(/above the tabs|below|left|right of/i)
  })

  it('keeps an always-mounted status region for the save notice (WCAG 4.1.3)', () => {
    const quiet = byType(panel({ notice: null }), 'div').find((p) => p.props.role === 'status')
    expect(quiet).toBeDefined()
    expect(text(quiet!.children)).toBe('')
    const loud = byType(panel({ notice: 'Could not be saved.' }), 'div').find((p) => p.props.role === 'status')
    expect(text(loud!.children)).toBe('Could not be saved.')
  })

  it('makes every row a target of at least 44 CSS px (WCAG 2.5.5)', () => {
    const tree = panel({ bulkBuyUnlocked: true })
    for (const label of byType(tree, 'label')) {
      const style = label.props.style as { minHeight?: string } | undefined
      expect(style?.minHeight, text(label.children)).toBe('44px')
    }
  })
})

describe('Diagnostics (AC 5)', () => {
  const props = (over = {}) => ({ shown: null, notice: null, noticeSeq: 0, onCopy: vi.fn(), ...over })

  it('has a Copy diagnostics button and says the text includes the save', () => {
    const tree = expand(h(Diagnostics, props()))
    const button = byType(tree, 'button').find((b) => /copy diagnostics/i.test(text(b.children)))
    expect(button).toBeDefined()
    expect(text(tree)).toMatch(/includes (your|a copy of your) save/i)
    ;(button!.props.onClick as () => void)()
  })

  it('calls onCopy when pressed', () => {
    const on = props()
    const tree = expand(h(Diagnostics, on))
    ;(byType(tree, 'button')[0]!.props.onClick as () => void)()
    expect(on.onCopy).toHaveBeenCalledTimes(1)
  })

  it('keeps a status region mounted for the result, and shows the text to copy by hand when given', () => {
    const quiet = expand(h(Diagnostics, props()))
    expect(byType(quiet, 'div').some((p) => p.props.role === 'status')).toBe(true)
    expect(byType(quiet, 'textarea')).toHaveLength(0)
    const shown = expand(h(Diagnostics, props({ shown: '{"gameVersion":"0.1.0"}', notice: 'Could not copy.' })))
    const box = byType(shown, 'textarea')[0]!
    expect(box.props.readOnly).toBe(true)
    expect(box.props.value).toBe('{"gameVersion":"0.1.0"}')
    expect(text(shown)).toContain('Could not copy.')
  })
})

describe('Problems (AC 6, owner decision OD3e)', () => {
  const props = (over = {}) => ({ unexpected: false, saveFailing: false, onDismiss: vi.fn(), ...over })

  it('draws nothing while all is well', () => {
    expect(text(expand(h(Problems, props())))).toBe('')
  })

  it('says something unexpected went wrong, plainly, with a way to report it', () => {
    const tree = expand(h(Problems, props({ unexpected: true })))
    const words = text(tree)
    expect(words).toMatch(/something unexpected went wrong/i)
    expect(words).toMatch(/copy diagnostics/i)
    expect(all(tree).some((e) => e.props.role === 'alert')).toBe(true)
  })

  it('does not point at a Copy diagnostics button the screen does not have', () => {
    const words = text(expand(h(Problems, props({ unexpected: true, canReport: false }))))
    expect(words).toMatch(/something unexpected went wrong/i)
    expect(words).not.toMatch(/copy diagnostics/i)
  })

  it('can be dismissed', () => {
    const on = props({ unexpected: true })
    const tree = expand(h(Problems, on))
    const button = byType(tree, 'button').find((b) => /dismiss/i.test(text(b.children)))
    ;(button!.props.onClick as () => void)()
    expect(on.onDismiss).toHaveBeenCalledTimes(1)
  })

  it('says the game is not being saved, why it may be, and what to do (WCAG 3.3.1, 3.3.3)', () => {
    const tree = expand(h(Problems, props({ saveFailing: true })))
    const words = text(tree)
    expect(words).toMatch(/could not be saved on this device/i)
    expect(words).toMatch(/storage/i)
    expect(words).toMatch(/download your save|export your save/i)
    expect(all(tree).some((e) => e.props.role === 'alert')).toBe(true)
    expect(byType(tree, 'button')).toHaveLength(0)
  })
})

describe('App (AC 3)', () => {
  const rootOf = (props: AppProps) => byType(expand(h(App, props)), 'main')[0]!
  const classes = (el: El) => String(el.props.class ?? el.props.className ?? '').split(/\s+/)

  // Story 10.6 moved the class to `document.documentElement` (the render guard sets it; src/app/render-guard.test.ts), so an overlay
  // or the debug panel outside <main> is covered. Before: this test expected the class on <main>.
  it('no longer puts the reduced-motion class on <main>, which would leave everything outside it moving', () => {
    expect(classes(rootOf({ reducedMotion: true }))).not.toContain('reduced-motion')
  })

  it('shows the settings, the problems and the diagnostics where given', () => {
    const tree = expand(
      h(App, {
        settings: panelProps(),
        problems: { unexpected: true, saveFailing: false, onDismiss: vi.fn() },
        diagnostics: { shown: null, notice: null, noticeSeq: 0, onCopy: vi.fn() },
      }),
    )
    const words = text(tree)
    expect(words).toContain('Settings')
    expect(words).toMatch(/something unexpected went wrong/i)
    expect(words).toMatch(/copy diagnostics/i)
  })
})

describe('the stylesheet (AC 3, WCAG 2.2.2, 2.3.3)', () => {
  const css = readFileSync(new URL('./app.css', import.meta.url), 'utf8')
  const rule = (selector: string) => {
    const start = css.indexOf(selector)
    return start < 0 ? '' : css.slice(start, css.indexOf('}', start))
  }

  it('removes animation, transition and smooth scrolling under .reduced-motion', () => {
    const body = rule('.reduced-motion')
    expect(body).toMatch(/animation:\s*none\s*!important/)
    expect(body).toMatch(/transition:\s*none\s*!important/)
    expect(body).toMatch(/scroll-behavior:\s*auto/)
  })

  it('reaches every descendant and its pseudo-elements', () => {
    expect(css).toMatch(/\.reduced-motion\s*\*/)
    expect(css).toMatch(/\.reduced-motion\s*\*::before/)
    expect(css).toMatch(/\.reduced-motion\s*\*::after/)
  })
})
