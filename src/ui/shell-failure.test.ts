// Story 10.1: what the player reads when the game stops or could not start, and which screen wins in App.
import { h } from 'preact'
import type { ComponentChildren, VNode } from 'preact'
import { describe, expect, it, vi } from 'vitest'
import { App } from './App.tsx'
import { BootFailed } from './BootFailed.tsx'
import { Diagnostics } from './Diagnostics.tsx'
import { Problems } from './Problems.tsx'

type Tree = { type: string; props: Record<string, unknown>; children: Tree[] } | string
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
const all = (trees: Tree[]): Exclude<Tree, string>[] =>
  trees.flatMap((t) => (typeof t === 'string' ? [] : [t, ...all(t.children)]))
const alerts = (trees: Tree[]) => all(trees).filter((t) => t.props.role === 'alert')

const base = { unexpected: false, saveFailing: false, onDismiss: () => {} }

describe('the stopped message', () => {
  it('is an alert that says the game has stopped and does not claim the save is safe', () => {
    const tree = expand(h(Problems, { ...base, stopped: true }))
    expect(alerts(tree)).toHaveLength(1)
    expect(text(tree)).toMatch(/game has stopped/)
    // No claim about the save either way: there may be none, or it may be the one that failed.
    expect(text(tree)).not.toMatch(/saved|last save|save is safe/i)
    expect(text(tree)).toMatch(/Reload the page to start again/)
  })

  it('has no Dismiss button, and hides the generic unexpected message beside it', () => {
    const tree = expand(h(Problems, { ...base, stopped: true, unexpected: true }))
    expect(alerts(tree)).toHaveLength(1)
    expect(all(tree).filter((t) => t.type === 'button')).toHaveLength(0)
    expect(text(tree)).not.toMatch(/Something unexpected/)
  })

  it('does not say the diagnostics include a save when they hold none', () => {
    const without = text(expand(h(Problems, { ...base, unexpected: true, reportHasSave: false })))
    expect(without).toMatch(/Copy diagnostics/)
    expect(without).not.toMatch(/includes your save/)
    expect(text(expand(h(Problems, { ...base, unexpected: true })))).toMatch(/includes your save/)
  })
})

describe('diagnostics wording', () => {
  const props = { shown: null, notice: null, onCopy: () => {} }
  it('says the text holds no save on a screen with no game', () => {
    expect(text(expand(h(Diagnostics, { ...props, includesSave: false })))).toMatch(/holds no save/)
    expect(text(expand(h(Diagnostics, props)))).toMatch(/includes your save/)
  })
})

describe('the boot failure screen', () => {
  it('is a plain alert with a Reload button and no error text', () => {
    const onReload = vi.fn()
    const tree = expand(h(BootFailed, { onReload }))
    expect(alerts(tree)).toHaveLength(1)
    const reload = all(tree).find((t) => t.type === 'button')!
    expect(text(reload.children)).toBe('Reload')
    ;(reload.props.onClick as () => void)()
    expect(onReload).toHaveBeenCalledTimes(1)
  })

  it('takes the place of the game in App, and hides the generic problems beside it', () => {
    const game = {} as never
    const tree = expand(
      h(App, {
        game,
        bootFailed: { onReload: () => {} },
        problems: { ...base, unexpected: true },
        diagnostics: { shown: null, notice: null, onCopy: () => {} },
      }),
    )
    expect(text(tree)).toMatch(/could not start/)
    expect(text(tree)).not.toMatch(/Something unexpected/)
    expect(text(tree)).not.toMatch(/shop is being built/)
  })

  it('leaves out the shell and every other game part when the boot failed, whatever props came with it', () => {
    const never = {} as never
    const vnode = App({
      game: never,
      customer: never,
      offlineOffers: never,
      miniGame: never,
      problems: { ...base, unexpected: true, stopped: true },
      bootFailed: { onReload: () => {} },
    })
    const names: string[] = []
    const walk = (node: ComponentChildren): void => {
      if (Array.isArray(node)) return node.forEach(walk)
      if (node === null || typeof node !== 'object') return
      const v = node as VNode<{ children?: ComponentChildren }>
      if (typeof v.type === 'function') names.push(v.type.name)
      walk(v.props.children)
    }
    walk(vnode)
    expect(names).toContain('BootFailed')
    for (const part of ['Shell', 'Customer', 'OfflineOffers', 'MiniGameHost', 'Problems', 'Provider'])
      expect(names).not.toContain(part)
  })
})
