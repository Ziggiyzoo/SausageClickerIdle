// Story 9.6, WCAG 2.1.1, 2.4.3 and 4.1.3: the offline offers as a plain component (no hooks; the controller owns the state).
// Playwright (tests/e2e/offline-offers.spec.ts) checks it in a real browser.
import { h } from 'preact'
import type { ComponentChildren, VNode } from 'preact'
import { describe, expect, it, vi } from 'vitest'
import { App } from './App.tsx'
import { OfflineOffers } from './OfflineOffers.tsx'
import type { OfflineOffersProps } from './OfflineOffers.tsx'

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

const props = (patch: Partial<OfflineOffersProps> = {}): OfflineOffersProps => ({
  announcement: '',
  announcementSeq: 0,
  playing: false,
  welcomeBack: {
    text: 'Welcome back. You were away 8 hours and earned 5000 Cash.',
    label: 'Play Sausage Catch to claim the welcome-back bonus',
    canPlay: true,
    onPlay: () => {},
  },
  beforeYouGo: {
    text: 'Before you go: play Sausage Catch to lift what you earn while you are away.',
    label: 'Play Sausage Catch for a before-you-go boost',
    canPlay: true,
    onPlay: () => {},
  },
  ...patch,
})
const render = (p: OfflineOffersProps) => expand(h(OfflineOffers, p))

describe('the offline offers component (Story 9.6)', () => {
  it('is a named region that takes focus from the shell but is not a tab stop', () => {
    const region = all(render(props())).find((e) => e.type === 'section')!
    expect(region.props['aria-label']).toBe('Offline offers')
    expect(region.props.tabIndex).toBe(-1)
  })

  it('shows each offer and a native button to play it, in reading order', () => {
    const tree = render(props())
    expect(buttons(tree).map((b) => text(b.children))).toEqual([
      'Play Sausage Catch to claim the welcome-back bonus',
      'Play Sausage Catch for a before-you-go boost',
    ])
    for (const b of buttons(tree)) {
      expect(b.props.type).toBe('button')
      expect(b.props.tabIndex).toBeUndefined()
      expect(b.props.role).toBeUndefined()
      expect(b.props.disabled).toBeUndefined()
    }
    expect(text(tree)).toContain('Welcome back. You were away 8 hours and earned 5000 Cash.')
  })

  it('describes each button by the offer text, so the figures are read with it', () => {
    const tree = render(props())
    for (const b of buttons(tree)) {
      const target = all(tree).find((e) => e.props.id === b.props['aria-describedby'])
      expect(target, text(b.children)).toBeDefined()
    }
  })

  it('plays from its own button', () => {
    const onPlay = vi.fn()
    const onBoost = vi.fn()
    const tree = render(
      props({
        welcomeBack: { ...props().welcomeBack!, onPlay },
        beforeYouGo: { ...props().beforeYouGo, onPlay: onBoost },
      }),
    )
    ;(buttons(tree)[0]!.props.onClick as () => void)()
    ;(buttons(tree)[1]!.props.onClick as () => void)()
    expect(onPlay).toHaveBeenCalledTimes(1)
    expect(onBoost).toHaveBeenCalledTimes(1)
  })

  it('shows the text and no button for an offer that cannot be played (taken, empty, or a boost waiting)', () => {
    const tree = render(
      props({
        welcomeBack: { ...props().welcomeBack!, text: 'You claimed 3200 more with Sausage Catch.', canPlay: false },
        beforeYouGo: { ...props().beforeYouGo, text: 'Your before-you-go boost is waiting.', canPlay: false },
      }),
    )
    expect(buttons(tree)).toEqual([])
    expect(text(tree)).toContain('You claimed 3200 more with Sausage Catch.')
    expect(text(tree)).toContain('Your before-you-go boost is waiting.')
  })

  it('leaves out the welcome-back when there is none', () => {
    expect(buttons(render(props({ welcomeBack: null }))).map((b) => text(b.children))).toEqual([
      'Play Sausage Catch for a before-you-go boost',
    ])
  })

  it('draws no buttons while the game is open, so nothing is pressed under it', () => {
    const tree = render(props({ playing: true }))
    expect(buttons(tree)).toEqual([])
    expect(text(tree)).toContain('Sausage Catch is open.')
  })

  // Story 10.6 (AC 3): the region is a role="status" LiveRegion, not an aria-live attribute. Before: aria-live="polite" and no status role.
  it('announces through a role="status" live region that is in the page before anything is said', () => {
    const quiet = all(render(props())).find((e) => e.props.role === 'status')
    expect(quiet).toBeDefined()
    expect(text(quiet!.children)).toBe('')
    const said = all(render(props({ announcement: 'Sausage Catch is resting.' }))).find(
      (e) => e.props.role === 'status',
    )
    expect(text(said!.children)).toBe('Sausage Catch is resting.')
    expect(all(render(props())).some((e) => e.props['aria-live'] !== undefined)).toBe(false)
  })

  it('is part of the App when the shell supplies it', () => {
    expect(
      all(expand(h(App, { offlineOffers: props() }))).some((e) => e.props['aria-label'] === 'Offline offers'),
    ).toBe(true)
    expect(all(expand(h(App, { reducedMotion: false }))).some((e) => e.props['aria-label'] === 'Offline offers')).toBe(
      false,
    )
  })
})

// Story 10.3: the before-you-go offer is drawn in the Upgrades tab, so a running game's offers section must not draw it too.
// Story 10.5: the welcome-back offer moves into the welcome-back dialog, so the hosted section keeps only the live region.
describe('a before-you-go offer hosted by the Upgrades tab', () => {
  it('is left out of the offers section, which keeps only the live region (the welcome-back offer is in the dialog)', () => {
    const tree = expand(h(OfflineOffers, { ...props(), hosted: true }))
    const words = text(tree)
    expect(words).not.toContain('Welcome back.')
    expect(buttons(tree)).toEqual([])
    expect(words).not.toContain('Before you go')
    expect(all(tree).filter((e) => e.props.id === 'before-you-go-offer')).toHaveLength(0)
    expect(all(tree).some((e) => e.props.role === 'status')).toBe(true)
  })

  it('is drawn there when it is not hosted, as before', () => {
    const tree = render(props())
    expect(all(tree).filter((e) => e.props.id === 'before-you-go-offer')).toHaveLength(1)
  })

  it('is handed to the Upgrades tab: App draws OfflineOffers with the hosted flag (the e2e page-wide count of 2 checks each is drawn once)', () => {
    const names: string[] = []
    const walk = (node: ComponentChildren): void => {
      if (Array.isArray(node)) return node.forEach(walk)
      if (node === null || typeof node !== 'object') return
      const v = node as VNode<{ children?: ComponentChildren; hosted?: boolean }>
      if (typeof v.type === 'function') names.push(`${v.type.name}${v.props.hosted === true ? ':hosted' : ''}`)
      walk(v.props.children)
    }
    const never = {} as never
    walk(App({ game: never, play: never, onShellError: () => {}, offlineOffers: props() }))
    expect(names).toContain('OfflineOffers:hosted')
  })
})
