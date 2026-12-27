// Story 10.6 (WCAG 1.3.1, 4.1.2; deferred entries on list semantics and duplicate names): lists keep their semantics under
// `list-style: none` in Safari with VoiceOver, a dialog is named by its heading, and a landmark does not repeat the name of
// what it holds.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { h } from 'preact'
import type { ComponentChildren, VNode } from 'preact'
import { describe, expect, it, vi } from 'vitest'
import { Offer } from './OfflineOffers.tsx'
import type { WelcomeBackDialogProps } from './OfflineOffers.tsx'
import { WelcomeBack } from './WelcomeBack.tsx'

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
const all = (trees: Tree[]): El[] => trees.flatMap((t) => (typeof t === 'string' ? [] : [t, ...all(t.children)]))
const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sources(join(dir, entry.name))
      : /\.tsx$/.test(entry.name) && !entry.name.endsWith('.test.tsx')
        ? [join(dir, entry.name)]
        : [],
  )

// The opening tags that start at the pattern, read to the `>` that closes them: a `>` inside `{...}` (an arrow function) does not.
const openingTags = (source: string, start: RegExp): string[] => {
  const tags: string[] = []
  for (const match of source.matchAll(start)) {
    let depth = 0
    let end = match.index
    for (; end < source.length; end++) {
      const c = source[end]
      if (c === '{') depth++
      else if (c === '}') depth--
      else if (c === '>' && depth === 0) break
    }
    tags.push(source.slice(match.index, end + 1))
  }
  return tags
}

describe('names and lists (Story 10.6)', () => {
  it('gives every <ul> role="list", because list-style: none drops list semantics in Safari with VoiceOver', () => {
    let seen = 0
    for (const file of sources('src/ui')) {
      const source = readFileSync(file, 'utf8')
      for (const tag of openingTags(source, /<(ul|ol)\b/g)) {
        seen++
        expect(tag, file).toMatch(/role="list"/)
      }
    }
    expect(seen).toBeGreaterThan(5)
  })

  it('names the welcome-back dialog by its heading, and not by a second label that repeats it', () => {
    const offer = { text: 'x', label: 'Play', canPlay: true, cooldown: '', onPlay: vi.fn() }
    const dialog: WelcomeBackDialogProps = {
      lines: ['You were away 1 hour.'],
      offer,
      boost: offer,
      playing: false,
      onClose: vi.fn(),
    }
    const tree = all(expand(h(WelcomeBack, { dialog })))
    const section = tree.find((e) => e.props.role === 'dialog')!
    expect(section.props['aria-label']).toBeUndefined()
    const heading = tree.find((e) => e.type === 'h2')!
    expect(section.props['aria-labelledby']).toBe(heading.props.id)
  })

  it('describes an offer button by its text and by the wait while the game rests', () => {
    const resting = {
      text: 'Offer text.',
      label: 'Play',
      canPlay: true,
      cooldown: 'Sausage Catch is resting. Try again in 5 seconds.',
      onPlay: vi.fn(),
    }
    const tree = all(expand(h(Offer, { id: 'x-offer', offer: resting })))
    const button = tree.find((e) => e.type === 'button')!
    expect(button.props['aria-describedby']).toBe('x-offer x-offer-cooldown')
    expect(tree.find((e) => e.props.id === 'x-offer-cooldown')).toBeDefined()
    const ready = all(expand(h(Offer, { id: 'x-offer', offer: { ...resting, cooldown: '' } })))
    expect(ready.find((e) => e.type === 'button')!.props['aria-describedby']).toBe('x-offer')
    expect(ready.find((e) => e.props.id === 'x-offer-cooldown')).toBeUndefined()
  })
})

describe('the page root (Story 10.6)', () => {
  it('can take focus, so the focus table has a last resort that is never <body>', async () => {
    const { App } = await import('./App.tsx')
    const main = all(expand(h(App as unknown as () => ComponentChildren, {}))).find((e) => e.type === 'main')!
    expect(main.props.tabIndex).toBe(-1)
  })
})
