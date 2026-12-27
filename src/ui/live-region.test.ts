// Story 10.6, AC 3 (WCAG 4.1.3): the one live region. `role="status"`, never `aria-live` alone, and a keyed child so that a
// message with a new sequence number is a new node, which a screen reader announces even when the words are identical.
import { h } from 'preact'
import { afterEach, describe, expect, it } from 'vitest'
import { installFakeDom, byRole } from './fake-dom.testing.ts'
import { LiveRegion } from './LiveRegion.tsx'

let dom: ReturnType<typeof installFakeDom> | undefined
afterEach(() => dom?.dispose())

describe('LiveRegion (Story 10.6, AC 3)', () => {
  it('is a role="status" element with no aria-live attribute, empty when it has no message', () => {
    dom = installFakeDom()
    dom.draw(h(LiveRegion, { text: '', seq: 0 }))
    const [region] = byRole(dom.root, 'status')
    expect(region).toBeDefined()
    expect(region!.attr('aria-live')).toBeUndefined()
    expect(region!.textContent).toBe('')
  })

  it('shows the message text', () => {
    dom = installFakeDom()
    dom.draw(h(LiveRegion, { text: 'Bought Bun Tray.', seq: 1 }))
    expect(byRole(dom.root, 'status')[0]!.textContent).toBe('Bought Bun Tray.')
  })

  it('keeps the same node while the sequence is the same, so a redraw is not announced', () => {
    dom = installFakeDom()
    dom.draw(h(LiveRegion, { text: 'Hello.', seq: 1 }))
    const node = byRole(dom.root, 'status')[0]!.children[0]
    dom.draw(h(LiveRegion, { text: 'Hello.', seq: 1 }))
    expect(byRole(dom.root, 'status')[0]!.children[0]).toBe(node)
  })

  it('replaces the node when the sequence changes, even for identical text, so it is announced again', () => {
    dom = installFakeDom()
    dom.draw(h(LiveRegion, { text: 'Same.', seq: 1 }))
    const first = byRole(dom.root, 'status')[0]!.children[0]
    dom.draw(h(LiveRegion, { text: 'Same.', seq: 2 }))
    const second = byRole(dom.root, 'status')[0]!.children[0]
    expect(second).not.toBe(first)
    expect(byRole(dom.root, 'status')[0]!.textContent).toBe('Same.')
  })
})
