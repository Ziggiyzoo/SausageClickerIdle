// Story 10.1, AC 1, 3, 6 at component level: the shell's regions, tab pattern and placeholder cards. Playwright
// (tests/e2e/shell-layout.spec.ts) checks layout, focus and motion in a real browser.
import { h } from 'preact'
import { afterEach, describe, expect, it } from 'vitest'
import { createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { createSnapshotStore } from '../runtime/index.ts'
import { format } from './format/index.ts'
import { byRole, fire, installFakeDom, withAttr } from './fake-dom.testing.ts'
import { Shell } from './Shell.tsx'
import { GameContext } from './useGame.ts'
import type { GameView } from './useGame.ts'

const core = createCore(config)
let dom: ReturnType<typeof installFakeDom> | undefined
afterEach(() => dom?.dispose())

const mount = () => {
  dom = installFakeDom()
  const state = core.initialState(1)
  const { store } = createSnapshotStore({ state, derived: core.derive(state, core.context()) }, () => undefined)
  const view: GameView = { store, core, config, format: (value) => format(value, { numberFormat: 'named' }) }
  dom.draw(h(GameContext.Provider, { value: view }, h(Shell, null)))
  return dom.root
}

describe('the shell', () => {
  it('shows the share bar as a progressbar with a numeric value and label', () => {
    const root = mount()
    const [bar] = byRole(root, 'progressbar')
    expect(bar).toBeDefined()
    expect(bar!.attr('aria-valuenow')).toMatch(/^\d+(\.\d)?$/)
    expect(bar!.attr('aria-label') ?? bar!.attr('aria-labelledby')).toBeTruthy()
    expect(root.textContent).toMatch(/\d+(\.\d)?%/)
  })

  it('puts the share bar before the stand and the rival, and those before the item list', () => {
    const root = mount()
    const order = root.descendants()
    const at = (node: unknown) => order.indexOf(node as (typeof order)[number])
    const bar = byRole(root, 'progressbar')[0]
    const stand = withAttr(root, 'data-art-slot', 'stand-1')[0]
    const rival = withAttr(root, 'data-art-slot', 'rival-shop-1')[0]
    const items = withAttr(root, 'aria-label', 'Equipment')[0]
    expect(at(bar)).toBeLessThan(at(stand))
    expect(at(stand)).toBeLessThan(at(rival))
    expect(at(rival)).toBeLessThan(at(items))
  })

  it('lists the items of region 1 below, with formatted costs', () => {
    const root = mount()
    const [list] = withAttr(root, 'aria-label', 'Equipment')
    for (const id of config.regions[0]!.itemIds) {
      const item = config.items.find((i) => i.id === id)!
      expect(list!.textContent).toContain(item.name)
    }
    expect(list!.textContent).toContain('Grill Master')
  })

  it('renders a placeholder card with a text label for each Phase 1 art slot, and no image', () => {
    const root = mount()
    const ids = withAttr(root, 'data-art-slot').map((n) => n.attr('data-art-slot'))
    expect(ids).toEqual(
      expect.arrayContaining(['stand-1', 'rival-shop-1', 'customer-food-critic', 'customer-bulk-order']),
    )
    for (const card of withAttr(root, 'data-art-slot')) expect(card.textContent.trim()).not.toBe('')
    expect(root.descendants().some((n) => n.localName === 'img')).toBe(false)
  })

  it('has a tablist of exactly the five Phase 1 tabs, one selected, each tied to a panel', () => {
    const root = mount()
    const [list] = byRole(root, 'tablist')
    expect(list).toBeDefined()
    const tabs = byRole(root, 'tab')
    expect(tabs.map((t) => t.textContent)).toEqual(['Map', 'Upgrades', 'Shares', 'Achievements', 'Settings'])
    expect(tabs.map((t) => t.attr('aria-selected'))).toEqual(['true', 'false', 'false', 'false', 'false'])
    expect(tabs.map((t) => t.attr('tabindex'))).toEqual(['0', '-1', '-1', '-1', '-1'])
    const panels = byRole(root, 'tabpanel')
    expect(panels).toHaveLength(1)
    expect(panels[0]!.attr('aria-labelledby')).toBe(tabs[0]!.attr('id'))
    expect(tabs[0]!.attr('aria-controls')).toBe(panels[0]!.attr('id'))
    expect(root.textContent).not.toMatch(/Dimension|Arcade/)
  })

  it('moves the selection with the arrow keys', async () => {
    const root = mount()
    await dom!.flush()
    fire(byRole(root, 'tab')[0]!, 'keydown', { key: 'ArrowRight' })
    await dom!.flush()
    expect(byRole(root, 'tab').map((t) => t.attr('aria-selected'))).toEqual([
      'false',
      'true',
      'false',
      'false',
      'false',
    ])
    fire(byRole(root, 'tab')[1]!, 'keydown', { key: 'End' })
    await dom!.flush()
    expect(byRole(root, 'tab')[4]!.attr('aria-selected')).toBe('true')
  })

  it('shows the map tile placeholders in the Map panel', () => {
    const root = mount()
    const tiles = withAttr(root, 'data-art-slot').filter((n) => n.attr('data-art-slot')!.startsWith('map-tile-'))
    expect(tiles).toHaveLength(config.regions[0]!.locations.length)
  })
})
