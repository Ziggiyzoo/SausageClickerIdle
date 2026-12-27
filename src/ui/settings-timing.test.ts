// Story 10.6, AC 1 (D36, WCAG 2.2.1): the Timing setting is a radio group of three levels, each described in words.
import { h } from 'preact'
import type { ComponentChildren, VNode } from 'preact'
import { describe, expect, it, vi } from 'vitest'
import { SettingsPanel } from './SettingsPanel.tsx'
import type { SettingsPanelProps } from './SettingsPanel.tsx'

type Tree = { type: string; props: Record<string, unknown>; children: Tree[] } | string
type El = Exclude<Tree, string>
const expand = (node: ComponentChildren): Tree[] => {
  if (node === null || node === undefined || typeof node === 'boolean') return []
  if (Array.isArray(node)) return node.flatMap(expand)
  if (typeof node === 'string' || typeof node === 'number') return [String(node)]
  const vnode = node as VNode<Record<string, unknown>>
  if (typeof vnode.type === 'function')
    return expand((vnode.type as (props: Record<string, unknown>) => ComponentChildren)(vnode.props))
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

const props = (over: Partial<SettingsPanelProps> = {}): SettingsPanelProps => ({
  settings: {
    numberFormat: 'named',
    buyAmount: 1,
    reducedMotion: false,
    sound: true,
    timing: 'standard',
    keyboardShortcuts: true,
  },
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
const tree = (over: Partial<SettingsPanelProps> = {}) => expand(h(SettingsPanel, props(over)))
const radios = (trees: Tree[]) => all(trees).filter((e) => e.type === 'input' && e.props.type === 'radio')

describe('the Timing setting (Story 10.6, AC 1)', () => {
  it('is a group named Timing with three radio buttons: Standard, Relaxed (x2) and Customers wait', () => {
    const t = tree()
    const group = all(t).find((e) => e.type === 'fieldset')!
    expect(text(all(group.children).find((e) => e.type === 'legend')!.children)).toBe('Timing')
    const names = radios(group.children).map((r) => {
      const label = all(group.children).find((l) => l.type === 'label' && all(l.children).includes(r))!
      return text(label.children)
    })
    expect(names).toEqual(['Standard', 'Relaxed (x2)', 'Customers wait'])
    expect(radios(t).map((r) => r.props.value)).toEqual(['standard', 'relaxed', 'wait'])
    expect(new Set(radios(t).map((r) => r.props.name)).size).toBe(1)
  })

  it('checks the stored level and only that one', () => {
    for (const level of ['standard', 'relaxed', 'wait'] as const) {
      const checked = radios(tree({ settings: { ...props().settings, timing: level } }))
        .filter((r) => r.props.checked === true)
        .map((r) => r.props.value)
      expect(checked).toEqual([level])
    }
  })

  it('passes the chosen level to its handler', () => {
    const p = props()
    const wait = radios(expand(h(SettingsPanel, p))).find((r) => r.props.value === 'wait')!
    ;(wait.props.onChange as (event: unknown) => void)({ currentTarget: { value: 'wait', checked: true } })
    expect(p.onTiming).toHaveBeenCalledWith('wait')
  })

  it('describes each level in words, by what it does to a customer and to a mini-game, with the factor', () => {
    const words = text(tree({ relaxedScale: 2 }))
    expect(words).toMatch(/Standard: customers stay, and mini-games last, their usual time/i)
    expect(words).toMatch(/Relaxed: customers stay, and mini-games last, 2 times as long/i)
    expect(words).toMatch(/Customers wait: a customer stays until you serve or dismiss it/i)
    expect(words).toMatch(/mini-games last 2 times as long/i)
    expect(text(tree({ relaxedScale: 3 }))).toMatch(/3 times as long/)
  })

  it('has no Relaxed timing checkbox any more', () => {
    const boxes = all(tree()).filter((e) => e.type === 'input' && e.props.type === 'checkbox')
    expect(boxes.map((b) => b.props.id)).not.toContain('setting-relaxed-timing')
  })

  it('has radio rows at least 44 CSS px high, so a pointer can press them (2.5.5)', () => {
    const labels = all(tree()).filter(
      (l) => l.type === 'label' && all(l.children).some((c) => c.props.type === 'radio'),
    )
    expect(labels).toHaveLength(3)
    for (const l of labels) expect(String((l.props.style as { minHeight?: string })?.minHeight)).toBe('44px')
  })
})
