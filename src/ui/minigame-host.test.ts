// Story 9.3, AC 4, 6, 7 and WCAG 2.1.1, 2.2.1, 4.1.3: the host component as a plain component (the controller owns the
// state). Playwright (tests/e2e/minigames.spec.ts) checks it in a real browser.
import { h } from 'preact'
import type { ComponentChildren, VNode } from 'preact'
import { describe, expect, it, vi } from 'vitest'
import { App } from './App.tsx'
import { MiniGameHost } from './MiniGameHost.tsx'
import type { MiniGameHostProps } from './MiniGameHost.tsx'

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
const buttons = (trees: Tree[]) => all(trees).filter((e) => e.type === 'button')
const named = (trees: Tree[]) => buttons(trees).map((b) => text(b.children))
const labeled = (trees: Tree[], label: string) => all(trees).find((e) => e.props['aria-label'] === label)

const props = (patch: Partial<MiniGameHostProps> = {}): MiniGameHostProps => ({
  gameId: 'tap-test',
  name: 'Tap test',
  hint: { primary: 'Tap as fast as you can.', keys: 'Space or Enter taps.' },
  status: 'playing',
  announcement: '',
  score: 3,
  secondsLeft: 12,
  gameState: {},
  characterKeys: true,
  result: null,
  onInput: () => {},
  onResume: () => {},
  onClose: () => {},
  ...patch,
})
const render = (p: MiniGameHostProps) => expand(h(MiniGameHost, p))

describe('the mini-game host component (Story 9.3)', () => {
  it('is a labeled region with the name and both hint lines as text', () => {
    const tree = render(props())
    expect(labeled(tree, 'Mini-game')?.type).toBe('section')
    expect(text(tree)).toContain('Tap test')
    expect(text(tree)).toContain('Tap as fast as you can.')
    expect(text(tree)).toContain('Space or Enter taps.')
  })

  it('has an always-present polite live region carrying the announcement', () => {
    const live = all(render(props({ announcement: 'Paused. Choose Resume to carry on.' }))).find(
      (e) => e.props['aria-live'] === 'polite',
    )
    expect(text(live!.children)).toBe('Paused. Choose Resume to carry on.')
    expect(all(render(props())).some((e) => e.props['aria-live'] === 'polite')).toBe(true)
  })

  it('shows the score and the time left as plain text, not in the live region', () => {
    const tree = render(props())
    expect(text(tree)).toContain('Score: 3')
    expect(text(tree)).toContain('Time left: 12 seconds')
    const live = all(tree).find((e) => e.props['aria-live'] === 'polite')!
    expect(text(live.children)).not.toContain('Score')
  })
})

describe('input from the play area (Story 9.3, AC 7)', () => {
  it('is a focusable group that stops the page scrolling under a touch', () => {
    const area = labeled(render(props()), 'Play area: Tap test')!
    expect(area.props.tabIndex).toBe(0)
    expect(area.props.role).toBe('group')
    expect((area.props.style as { touchAction: string }).touchAction).toBe('none')
  })

  it('turns a key into GameInput and stops its default, and leaves other keys alone', () => {
    const onInput = vi.fn()
    const area = labeled(render(props({ onInput })), 'Play area: Tap test')!
    const keydown = area.props.onKeyDown as (e: unknown) => void
    const handled = { key: ' ', preventDefault: vi.fn() }
    keydown(handled)
    expect(onInput).toHaveBeenCalledWith({ kind: 'action', name: 'primary' })
    expect(handled.preventDefault).toHaveBeenCalled()
    const tab = { key: 'Tab', preventDefault: vi.fn() }
    keydown(tab)
    expect(onInput).toHaveBeenCalledOnce()
    expect(tab.preventDefault).not.toHaveBeenCalled()
  })

  it('honors the character-keys setting for letters and digits', () => {
    const onInput = vi.fn()
    const area = labeled(render(props({ onInput, characterKeys: false })), 'Play area: Tap test')!
    const keydown = area.props.onKeyDown as (e: unknown) => void
    keydown({ key: 'a', preventDefault: vi.fn() })
    keydown({ key: '1', preventDefault: vi.fn() })
    expect(onInput).not.toHaveBeenCalled()
    keydown({ key: 'ArrowLeft', preventDefault: vi.fn() })
    expect(onInput).toHaveBeenCalledWith({ kind: 'action', name: 'left' })
  })

  it('turns a pointer press into a point inside the area', () => {
    const onInput = vi.fn()
    const area = labeled(render(props({ onInput })), 'Play area: Tap test')!
    const press = area.props.onPointerDown as (e: unknown) => void
    press({
      button: 0,
      isPrimary: true,
      clientX: 150,
      clientY: 75,
      currentTarget: { getBoundingClientRect: () => ({ left: 100, top: 50, width: 100, height: 50 }) },
    })
    expect(onInput).toHaveBeenCalledWith({ kind: 'point', x: 0.5, y: 0.5 })
  })

  it('ignores a right-click and a second finger', () => {
    const onInput = vi.fn()
    const area = labeled(render(props({ onInput })), 'Play area: Tap test')!
    const press = area.props.onPointerDown as (e: unknown) => void
    const rect = () => ({ left: 0, top: 0, width: 100, height: 100 })
    press({ button: 2, isPrimary: true, clientX: 5, clientY: 5, currentTarget: { getBoundingClientRect: rect } })
    press({ button: 0, isPrimary: false, clientX: 5, clientY: 5, currentTarget: { getBoundingClientRect: rect } })
    expect(onInput).not.toHaveBeenCalled()
  })

  it('has native on-screen buttons for Left, Right and Action that send the matching action', () => {
    const onInput = vi.fn()
    const tree = render(props({ onInput }))
    expect(named(tree)).toEqual(expect.arrayContaining(['Left', 'Right', 'Action']))
    for (const [label, name] of [
      ['Left', 'left'],
      ['Right', 'right'],
      ['Action', 'primary'],
    ] as const) {
      const button = buttons(tree).find((b) => text(b.children) === label)!
      ;(button.props.onClick as () => void)()
      expect(onInput).toHaveBeenLastCalledWith({ kind: 'action', name })
    }
  })

  it('makes every touch button at least 44 CSS px', () => {
    for (const b of buttons(render(props()))) {
      expect((b.props.style as { minHeight: string; minWidth: string }).minHeight).toBe('44px')
      expect((b.props.style as { minHeight: string; minWidth: string }).minWidth).toBe('44px')
    }
  })
})

describe('the Paused overlay (Story 9.3, AC 4)', () => {
  const paused = props({ status: 'paused', announcement: 'Paused. Choose Resume to carry on.' })

  it('says Paused, offers a native Resume button and takes the play controls away', () => {
    const tree = render(paused)
    const overlay = labeled(tree, 'Paused')!
    expect(text(overlay.children)).toContain('Paused')
    expect(named(overlay.children)).toEqual(['Resume'])
    expect(labeled(tree, 'Play area: Tap test')).toBeUndefined()
    expect(named(tree)).not.toContain('Action')
  })

  it('resumes from the button', () => {
    const onResume = vi.fn()
    const overlay = labeled(render({ ...paused, onResume }), 'Paused')!
    ;(buttons(overlay.children)[0]!.props.onClick as () => void)()
    expect(onResume).toHaveBeenCalledOnce()
  })

  it('can still be closed while paused', () => {
    expect(named(render(paused))).toContain('Close mini-game')
  })
})

describe('the result (Story 9.3, AC 6)', () => {
  it('shows the score and Close, and no claim when none is offered', () => {
    const tree = render(props({ status: 'finished', result: { score: 7, claimable: false } }))
    expect(text(labeled(tree, 'Result')!.children)).toContain('Your score: 7')
    expect(named(tree)).toContain('Close mini-game')
    expect(named(tree).filter((n) => /claim/i.test(n))).toEqual([])
    expect(labeled(tree, 'Play area: Tap test')).toBeUndefined()
  })

  it('offers a native Claim button only when the host hands a claim over', () => {
    const onClaim = vi.fn()
    const tree = render(props({ status: 'finished', result: { score: 7, claimable: true }, onClaim }))
    const claim = buttons(tree).find((b) => text(b.children) === 'Claim reward')!
    ;(claim.props.onClick as () => void)()
    expect(onClaim).toHaveBeenCalledOnce()
  })

  it('closes from the button', () => {
    const onClose = vi.fn()
    const tree = render(props({ onClose }))
    const close = buttons(tree).find((b) => text(b.children) === 'Close mini-game')!
    ;(close.props.onClick as () => void)()
    expect(onClose).toHaveBeenCalledOnce()
  })
})

describe('in the app (Story 9.3)', () => {
  it('shows the host only when a session is open', () => {
    expect(text(expand(h(App, { reducedMotion: false })))).not.toContain('Tap test')
    expect(text(expand(h(App, { miniGame: props() })))).toContain('Tap test')
  })
})
