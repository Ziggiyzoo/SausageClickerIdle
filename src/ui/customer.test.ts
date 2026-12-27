// Story 9.1, AC 5 and WCAG 2.1.1, 2.2.1, 4.1.3: the customer component as a plain component (no hooks; the controller owns
// the state). Playwright (tests/e2e/customers.spec.ts) checks it in a real browser.
import { h } from 'preact'
import type { ComponentChildren, VNode } from 'preact'
import { describe, expect, it, vi } from 'vitest'
import { App } from './App.tsx'
import { Customer } from './Customer.tsx'
import type { CustomerProps } from './Customer.tsx'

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

const props = (patch: Partial<CustomerProps> = {}): CustomerProps => ({
  customer: { type: 'food-critic', name: 'Food critic' },
  announcement: 'A Food critic has arrived.',
  announcementSeq: 1,
  cooldown: '',
  offer: 'Income x2 for 30 seconds.',
  bigOffer: 'Play Sausage Catch for up to income x4.2 for 60 seconds, by your score.',
  playing: false,
  open: false,
  onOpen: () => {},
  onTake: () => {},
  onPlay: () => {},
  onDismiss: () => {},
  ...patch,
})
const render = (p: CustomerProps) => expand(h(Customer, p))

describe('the customer component (Story 9.1, AC 5)', () => {
  it('shows the customer as a native button, and a native button to dismiss it', () => {
    const tree = render(props())
    const named = buttons(tree).map((b) => text(b.children))
    expect(named).toEqual(['Food critic', 'Take the free reward', 'Dismiss Food critic'])
    for (const b of buttons(tree)) expect(b.props.type).toBe('button')
    // Native buttons are keyboard operable: nothing takes them out of the tab order or fakes a role.
    for (const b of buttons(tree)) {
      expect(b.props.tabIndex).toBeUndefined()
      expect(b.props.role).toBeUndefined()
      expect(b.props.disabled).toBeUndefined()
    }
  })

  it('announces through a role="status" live region that is present before any customer arrives (Story 10.6, AC 3)', () => {
    const empty = render(props({ customer: null, announcement: '' }))
    const live = all(empty).find((e) => e.props.role === 'status')
    expect(live).toBeDefined()
    expect(buttons(empty)).toEqual([])
    const arrived = all(render(props())).find((e) => e.props.role === 'status')
    expect(text(arrived!.children)).toBe('A Food critic has arrived.')
  })

  it('has no aria-live attribute, because role="status" carries it, and is a named region', () => {
    const tree = render(props())
    expect(all(tree).some((e) => e.props['aria-live'] !== undefined)).toBe(false)
    expect(all(tree).some((e) => e.type === 'section' && e.props['aria-label'] === 'Customer')).toBe(true)
  })

  it('opens the offer line from the customer button and says it is expanded', () => {
    const onOpen = vi.fn()
    const closed = render(props({ onOpen }))
    const opener = buttons(closed)[0]!
    expect(opener.props['aria-expanded']).toBe(false)
    ;(opener.props.onClick as () => void)()
    expect(onOpen).toHaveBeenCalledTimes(1)
    const open = render(props({ open: true }))
    expect(buttons(open)[0]!.props['aria-expanded']).toBe(true)
    const target = buttons(open)[0]!.props['aria-controls']
    expect(all(open).find((e) => e.props.id === target)).toBeDefined()
  })

  it('points aria-controls at nothing while the offer line is not in the page', () => {
    expect(buttons(render(props({ open: false })))[0]!.props['aria-controls']).toBeUndefined()
  })

  it('dismisses from its own button', () => {
    const onDismiss = vi.fn()
    const dismiss = buttons(render(props({ onDismiss }))).find((b) => text(b.children).startsWith('Dismiss'))!
    ;(dismiss.props.onClick as () => void)()
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('names the Bulk order too', () => {
    const tree = render(props({ customer: { type: 'bulk-order', name: 'Bulk order' } }))
    expect(buttons(tree).map((b) => text(b.children))).toEqual([
      'Bulk order',
      'Take the free reward',
      'Dismiss Bulk order',
    ])
  })

  it('is part of the App when the shell supplies it', () => {
    expect(all(expand(h(App, { customer: props() }))).some((e) => e.props['aria-label'] === 'Customer')).toBe(true)
    expect(all(expand(h(App, { reducedMotion: false }))).some((e) => e.props['aria-label'] === 'Customer')).toBe(false)
  })

  it('shows the free offer and Take at once, and the bigger offer and Play only while the customer button is open (Stories 9.2, 10.6)', () => {
    const closed = render(props({ open: false }))
    expect(buttons(closed).map((b) => text(b.children))).toEqual([
      'Food critic',
      'Take the free reward',
      'Dismiss Food critic',
    ])
    const free = all(closed).find((e) => e.props.id === 'customer-offer')!
    expect(text(free.children)).toBe('Food critic is waiting. Income x2 for 30 seconds.')
    const open = render(props({ open: true }))
    expect(buttons(open).map((b) => text(b.children))).toEqual([
      'Food critic',
      'Take the free reward',
      'Play Sausage Catch for a bigger reward',
      'Dismiss Food critic',
    ])
    const offer = all(open).find((e) => e.props.id === 'customer-big-offer')!
    expect(text(offer.children)).toBe('Play Sausage Catch for up to income x4.2 for 60 seconds, by your score.')
    expect(text(open)).not.toContain('not ready yet')
  })

  it('takes the reward from the Take button, which is a plain keyboard-operable button', () => {
    const onTake = vi.fn()
    const take = buttons(render(props({ open: true, onTake }))).find(
      (b) => text(b.children) === 'Take the free reward',
    )!
    expect(take.props.type).toBe('button')
    expect(take.props.tabIndex).toBeUndefined()
    expect(take.props.disabled).toBeUndefined()
    ;(take.props.onClick as () => void)()
    expect(onTake).toHaveBeenCalledTimes(1)
  })
})

describe('the bigger-reward choice (Story 9.5)', () => {
  it('is a native, keyboard-operable button that starts the game', () => {
    const onPlay = vi.fn()
    const play = buttons(render(props({ open: true, onPlay }))).find(
      (b) => text(b.children) === 'Play Sausage Catch for a bigger reward',
    )!
    expect(play.props.type).toBe('button')
    expect(play.props.tabIndex).toBeUndefined()
    expect(play.props.disabled).toBeUndefined()
    expect(play.props.role).toBeUndefined()
    ;(play.props.onClick as () => void)()
    expect(onPlay).toHaveBeenCalledTimes(1)
  })

  it('while the game is open shows that the stay is paused, with no Take, Dismiss or second Play button', () => {
    const tree = render(props({ open: true, playing: true }))
    expect(buttons(tree)).toEqual([])
    expect(text(tree)).toContain('The Food critic is waiting while you play Sausage Catch')
  })
})

describe('Take and the cooldown (Story 10.6, AC 2 and 5)', () => {
  it('puts Take immediately after the customer button, before Dismiss, with the offer closed (AC 2)', () => {
    const names = buttons(render(props({ open: false }))).map((b) => text(b.children))
    expect(names.indexOf('Take the free reward')).toBe(names.indexOf('Food critic') + 1)
    expect(names.indexOf('Dismiss Food critic')).toBeGreaterThan(names.indexOf('Take the free reward'))
  })

  it('describes Take by the free offer, so its name need not be the whole story', () => {
    const take = buttons(render(props())).find((b) => text(b.children) === 'Take the free reward')!
    expect(take.props['aria-describedby']).toBe('customer-offer')
  })

  it('describes Play by the wait, shown as text, while the game is resting (AC 5)', () => {
    const wait = 'Sausage Catch is resting. Try again in 12 seconds.'
    const tree = render(props({ open: true, cooldown: wait }))
    const play = buttons(tree).find((b) => text(b.children) === 'Play Sausage Catch for a bigger reward')!
    const id = play.props['aria-describedby'] as string
    expect(id).toBeDefined()
    expect(text(all(tree).find((e) => e.props.id === id.split(' ').at(-1))!.children)).toBe(wait)
  })

  it('describes Play by the offer alone, with no wait text, when the game is ready', () => {
    const tree = render(props({ open: true, cooldown: '' }))
    const play = buttons(tree).find((b) => text(b.children) === 'Play Sausage Catch for a bigger reward')!
    expect(play.props['aria-describedby']).toBe('customer-big-offer')
    expect(all(tree).find((e) => e.props.id === 'customer-cooldown')).toBeUndefined()
    expect(text(tree)).not.toMatch(/resting/)
  })
})
