// Story 7.2, AC 5 to 7: the two plain components the shell shows for a load. They use no hooks (the confirm step is a
// prop the caller owns), so a test can call them and read the tree they return; Playwright (tests/e2e/saves.spec.ts) checks them in a real browser.
import { h } from 'preact'
import type { ComponentChildren, VNode } from 'preact'
import { describe, expect, it, vi } from 'vitest'
import { App } from './App.tsx'
import { LoadFailed } from './LoadFailed.tsx'
import { RestoredNotice } from './RestoredNotice.tsx'

type Tree = { type: string; props: Record<string, unknown>; children: Tree[] } | string

// Expands function components and flattens children into plain elements and strings.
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
// Strings join as they are written; each element is set apart by a space, as a block would be.
const text = (trees: Tree[]): string =>
  trees
    .map((t) => (typeof t === 'string' ? t : ` ${text(t.children)} `))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
const all = (trees: Tree[]): Exclude<Tree, string>[] =>
  trees.flatMap((t) => (typeof t === 'string' ? [] : [t, ...all(t.children)]))
const buttons = (trees: Tree[]) => all(trees).filter((t) => t.type === 'button')

const failures = [
  { slot: 'current', message: 'This save is not valid JSON; it is truncated or damaged.' },
  { slot: 2, message: 'This save failed its checksum; it is truncated or damaged.' },
] as const

const handlers = () => ({ onAskNewGame: vi.fn(), onCancel: vi.fn(), onNewGame: vi.fn() })
const failed = (extra: Record<string, unknown> = {}) =>
  expand(h(LoadFailed, { failures, confirming: false, ...handlers(), ...extra }))
const click = (button: Exclude<Tree, string> | undefined) => (button!.props.onClick as () => void)()

describe('LoadFailed (AC 6)', () => {
  it('says the save could not be loaded and lists each key with its message', () => {
    const words = text(failed())
    expect(words).toContain('could not be loaded')
    expect(words).toContain('Current save')
    expect(words).toContain('Backup 2')
    for (const failure of failures) expect(words).toContain(failure.message)
  })

  it('does not claim to list every save it found, because it stops at the first it cannot pass over', () => {
    const words = text(failed())
    expect(words).not.toContain('These are the saves the game found')
    expect(words).toMatch(/may not show every save/)
  })

  it('announces itself as an alert, so a screen reader reads it on arrival', () => {
    expect(all(failed()).some((t) => t.props.role === 'alert')).toBe(true)
  })

  it('asks first: the new-game button only asks, and nothing is replaced until it is confirmed (WCAG 3.3.6)', () => {
    const on = handlers()
    const tree = expand(h(LoadFailed, { failures, confirming: false, ...on }))
    const [button, ...others] = buttons(tree)
    expect(others).toHaveLength(0)
    expect(text(button!.children)).toMatch(/new game/i)
    click(button)
    expect(on.onAskNewGame).toHaveBeenCalledTimes(1)
    expect(on.onNewGame).not.toHaveBeenCalled()
  })

  it('confirming shows what is replaced, and only the yes button starts the game', () => {
    const on = handlers()
    const tree = expand(h(LoadFailed, { failures, confirming: true, ...on }))
    expect(text(tree)).toMatch(
      /This replaces the saves listed above.*copied into backup 1 first, if it can be read, and.*Start a new game\?/,
    )
    const [yes, no, ...others] = buttons(tree)
    expect(others).toHaveLength(0)
    click(no)
    expect(on.onCancel).toHaveBeenCalledTimes(1)
    expect(on.onNewGame).not.toHaveBeenCalled()
    click(yes)
    expect(on.onNewGame).toHaveBeenCalledTimes(1)
  })

  it('renders the import slot Story 7.4 fills, and nothing for import when there is none', () => {
    const without = text(failed())
    expect(without).not.toMatch(/import/i)
    const slot = h('button', { type: 'button' }, 'Import a save')
    const withSlot = failed({ importSlot: slot })
    expect(text(withSlot)).toContain('Import a save')
    expect(buttons(withSlot)).toHaveLength(2)
  })

  it('shows messages only: a stack in what it was given is not a field it renders', () => {
    const error = new Error('boom')
    const given = [{ slot: 'current' as const, message: 'readable message', stack: error.stack }]
    const words = text(failed({ failures: given }))
    expect(words).toContain('readable message')
    expect(words).not.toContain('boom')
    expect(words).not.toMatch(/\bat .*:\d+:\d+/)
  })

  it('does not break with an empty list (storage that cannot be read)', () => {
    expect(text(failed({ failures: [] }))).toContain('could not be loaded')
  })
})

describe('RestoredNotice announcement (Story 10.6, AC 3)', () => {
  const statusOf = (announcement?: string) =>
    all(
      expand(
        h(RestoredNotice, {
          backup: 1,
          savedAt: 1,
          onDismiss: vi.fn(),
          announcementSeq: announcement === undefined ? 0 : 1,
          ...(announcement === undefined ? {} : { announcement }),
        }),
      ),
    ).find((e) => e.props.role === 'status')!
  it('has an empty status region before it is told to say anything, and says what it is told after', () => {
    expect(text(statusOf().children)).toBe('')
    expect(text(statusOf('Restored from backup 1.').children)).toBe('Restored from backup 1.')
  })
})

describe('RestoredNotice (AC 5)', () => {
  it('says which backup and when it was saved', () => {
    const savedAt = Date.UTC(2026, 11, 20, 9, 30)
    const tree = expand(h(RestoredNotice, { backup: 2, savedAt, announcementSeq: 0, onDismiss: vi.fn() }))
    expect(text(tree)).toContain(`Restored from backup 2 (saved ${new Date(savedAt).toLocaleString()})`)
  })

  it('says an unknown time for a savedAt that is past the largest date', () => {
    const tree = expand(h(RestoredNotice, { backup: 1, savedAt: 9e15, announcementSeq: 0, onDismiss: vi.fn() }))
    expect(text(tree)).toContain('saved an unknown time')
    expect(text(tree)).not.toContain('Invalid Date')
  })

  it('is a status message and can be dismissed', () => {
    const onDismiss = vi.fn()
    const tree = expand(h(RestoredNotice, { backup: 1, savedAt: 0, announcementSeq: 0, onDismiss }))
    expect(all(tree).some((t) => t.props.role === 'status')).toBe(true)
    ;(buttons(tree)[0]!.props.onClick as () => void)()
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })
})

describe('App', () => {
  it('shows the placeholder shop alone by default', () => {
    const words = text(expand(h(App, null)))
    expect(words).toContain('The shop is being built.')
    expect(words).not.toContain('Restored')
  })

  it('shows the notice above the shop', () => {
    const words = text(expand(h(App, { notice: { backup: 3, savedAt: 0, announcementSeq: 0, onDismiss: vi.fn() } })))
    expect(words).toContain('Restored from backup 3')
    expect(words).toContain('The shop is being built.')
  })

  it('shows the failure screen instead of the shop', () => {
    const words = text(expand(h(App, { failure: { failures, confirming: false, ...handlers() } })))
    expect(words).toContain('could not be loaded')
    expect(words).not.toContain('The shop is being built.')
  })
})
