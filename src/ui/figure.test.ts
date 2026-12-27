// Story 10.6, AC 6 (WCAG 1.3.1): a figure whose spoken words differ from its written form is drawn twice, the written form
// hidden from assistive technology and the words visually hidden, so a screen reader reads words and a sighted player sees the
// number. A figure whose words are the same is drawn once.
import { h } from 'preact'
import type { ComponentChildren, VNode } from 'preact'
import { describe, expect, it } from 'vitest'
import { Num } from './Figure.tsx'

type Tree = { type: string; props: Record<string, unknown>; children: Tree[] } | string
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

describe('Num (Story 10.6, AC 6)', () => {
  it('draws a figure once, as text, when the words are the same as the written form', () => {
    expect(expand(h(Num, { visual: '1.23 million', spoken: '1.23 million' }))).toEqual(['1.23 million'])
  })

  it('draws the written form hidden from assistive technology beside the words, visually hidden, when they differ', () => {
    const [shown, said] = expand(h(Num, { visual: '1.23e45', spoken: '1.23 times ten to the 45' })) as Exclude<
      Tree,
      string
    >[]
    expect(shown!.props['aria-hidden']).toBe('true')
    expect(shown!.children).toEqual(['1.23e45'])
    expect(said!.props.class).toBe('visually-hidden')
    expect(said!.children).toEqual(['1.23 times ten to the 45'])
  })
})
