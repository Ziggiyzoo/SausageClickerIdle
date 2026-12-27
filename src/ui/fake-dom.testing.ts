// A small fake DOM, enough for Preact to render components in the node test environment. It stands in for a DOM library
// (no new dependency, OD3); Playwright checks the same screens in a real browser.
import { render } from 'preact'
import type { ComponentChildren } from 'preact'
import { act } from 'preact/test-utils'

type Listener = (this: FakeNode, event: FakeEvent) => void
export type FakeEvent = {
  type: string
  key?: string
  repeat?: boolean
  isComposing?: boolean
  altKey?: boolean
  ctrlKey?: boolean
  metaKey?: boolean
  target: FakeNode
  currentTarget: FakeNode
  defaultPrevented: boolean
  preventDefault: () => void
  stopPropagation: () => void
}

export class FakeNode {
  readonly nodeType: number
  readonly nodeName: string
  readonly localName: string
  childNodes: FakeNode[] = []
  parentNode: FakeNode | null = null
  attrs: Record<string, string> = {}
  listeners: Record<string, Listener[]> = {}
  data = ''
  style: Record<string, unknown> & { setProperty: (k: string, v: string) => void } = {
    setProperty(this: Record<string, unknown>, k: string, v: string) {
      this[k] = v
    },
  }
  constructor(name: string, nodeType = 1) {
    this.localName = name
    this.nodeName = nodeType === 1 ? name.toUpperCase() : name
    this.nodeType = nodeType
  }
  get firstChild(): FakeNode | null {
    return this.childNodes[0] ?? null
  }
  get nextSibling(): FakeNode | null {
    const siblings = this.parentNode?.childNodes
    return siblings === undefined ? null : (siblings[siblings.indexOf(this) + 1] ?? null)
  }
  get parentElement(): FakeNode | null {
    return this.parentNode
  }
  get children(): FakeNode[] {
    return this.childNodes.filter((c) => c.nodeType === 1)
  }
  get className(): string {
    return this.attrs['class'] ?? ''
  }
  set className(value: string) {
    this.attrs['class'] = value
  }
  appendChild(child: FakeNode): FakeNode {
    return this.insertBefore(child, null)
  }
  insertBefore(child: FakeNode, ref: FakeNode | null): FakeNode {
    child.parentNode?.removeChild(child)
    child.parentNode = this
    const at = ref === null ? -1 : this.childNodes.indexOf(ref)
    if (at < 0) this.childNodes.push(child)
    else this.childNodes.splice(at, 0, child)
    return child
  }
  removeChild(child: FakeNode): FakeNode {
    const at = this.childNodes.indexOf(child)
    if (at >= 0) this.childNodes.splice(at, 1)
    child.parentNode = null
    return child
  }
  remove(): void {
    this.parentNode?.removeChild(this)
  }
  setAttribute(name: string, value: unknown): void {
    this.attrs[name.toLowerCase()] = String(value)
  }
  removeAttribute(name: string): void {
    delete this.attrs[name.toLowerCase()]
  }
  addEventListener(type: string, listener: Listener): void {
    ;(this.listeners[type] ??= []).push(listener)
  }
  removeEventListener(type: string, listener: Listener): void {
    this.listeners[type] = (this.listeners[type] ?? []).filter((l) => l !== listener)
  }
  focus(): void {
    ;(globalThis as { document?: { activeElement?: unknown } }).document!.activeElement = this
  }
  get textContent(): string {
    return this.nodeType === 3 ? this.data : this.childNodes.map((c) => c.textContent).join('')
  }
  // Properties Preact assigns directly (id, tabIndex, value, hidden) are read back as attributes.
  attr(name: string): string | undefined {
    const lower = name.toLowerCase()
    if (lower in this.attrs) return this.attrs[lower]
    const own = (this as unknown as Record<string, unknown>)[name]
    return own === undefined || own === null ? undefined : String(own)
  }
  descendants(): FakeNode[] {
    return this.childNodes.flatMap((c) => (c.nodeType === 1 ? [c, ...c.descendants()] : []))
  }
}

const textNode = (data: string) => {
  const node = new FakeNode('#text', 3)
  node.data = data
  return node
}

// Installs `document` and returns the root to render into. The previous global is restored by `dispose`.
export const installFakeDom = () => {
  const previous = (globalThis as { document?: unknown }).document
  ;(globalThis as { document?: unknown }).document = {
    // Null until something takes focus, as `body` stands for "nothing" in a browser.
    activeElement: null,
    createElement: (name: string) => new FakeNode(name),
    createElementNS: (_ns: string, name: string) => new FakeNode(name),
    createTextNode: textNode,
  }
  const root = new FakeNode('div')
  return {
    root,
    // Inside `act`, so the effects of the render run before the call returns.
    draw: (vnode: ComponentChildren) => void act(() => render(vnode, root as unknown as HTMLElement)),
    // Renders without `act`: the effects stay queued, so a test can publish between a render and its subscription.
    drawQueued: (vnode: ComponentChildren) => void render(vnode, root as unknown as HTMLElement),
    // Preact runs effects after paint, from a timer: `act` runs them and the renders they cause at once.
    flush: async () => {
      await act(() => undefined)
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
      await act(() => undefined)
    },
    dispose: () => {
      render(null, root as unknown as HTMLElement)
      ;(globalThis as { document?: unknown }).document = previous
    },
  }
}

export const byRole = (root: FakeNode, role: string): FakeNode[] =>
  root.descendants().filter((n) => n.attr('role') === role)
export const byTag = (root: FakeNode, tag: string): FakeNode[] => root.descendants().filter((n) => n.localName === tag)
export const withAttr = (root: FakeNode, name: string, value?: string): FakeNode[] =>
  root.descendants().filter((n) => (value === undefined ? n.attr(name) !== undefined : n.attr(name) === value))

export const fire = (
  node: FakeNode,
  type: string,
  init: {
    key?: string
    repeat?: boolean
    isComposing?: boolean
    altKey?: boolean
    ctrlKey?: boolean
    metaKey?: boolean
    defaultPrevented?: boolean
  } = {},
  // Real keyboard events bubble; the default stays off so the tests of earlier stories fire on one node as before.
  options: { bubbles?: boolean } = {},
): FakeEvent => {
  const { defaultPrevented, ...rest } = init
  let stopped = false
  const event: FakeEvent = {
    type,
    ...rest,
    target: node,
    currentTarget: node,
    defaultPrevented: defaultPrevented === true,
    preventDefault: () => {
      event.defaultPrevented = true
    },
    stopPropagation: () => {
      stopped = true
    },
  }
  for (let at: FakeNode | null = node; at !== null; at = options.bubbles === true ? at.parentNode : null) {
    event.currentTarget = at
    for (const listener of at.listeners[type] ?? []) listener.call(at, event)
    if (stopped) break
  }
  return event
}
