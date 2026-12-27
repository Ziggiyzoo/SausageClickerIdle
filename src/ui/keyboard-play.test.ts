// Story 10.4 at component level: the play area's key handler, the focus on Grill Master and the tab order (WCAG 2.1.1, 2.1.4,
// 2.4.3). Playwright (tests/e2e/keyboard.spec.ts) checks the same in a real browser, where focus and Tab are real.
import { h, render } from 'preact'
import { act } from 'preact/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { createSnapshotStore } from '../runtime/index.ts'
import { format } from './format/index.ts'
import { MiniGameHost } from './MiniGameHost.tsx'
import type { MiniGameHostProps } from './MiniGameHost.tsx'
import { FakeNode, byRole, byTag, fire, installFakeDom } from './fake-dom.testing.ts'
import { NO_PLAY } from './play.ts'
import type { PlayProps } from './play.ts'
import { Shell } from './Shell.tsx'
import { GameContext } from './useGame.ts'
import type { GameView } from './useGame.ts'

const core = createCore(config)
let dom: ReturnType<typeof installFakeDom> | undefined
afterEach(() => dom?.dispose())

const mount = (over: { shortcuts?: boolean; flag?: { on: boolean }; acts?: boolean } = {}) => {
  dom = installFakeDom()
  const state = core.initialState(1)
  const { store } = createSnapshotStore({ state, derived: core.derive(state, core.context()) }, () => undefined)
  const view: GameView = {
    store,
    core,
    config,
    format: (value) => format(value, { numberFormat: 'named' }),
    keyboardShortcuts: () => over.flag?.on ?? over.shortcuts ?? true,
  }
  const play = {
    ...NO_PLAY,
    onClick: vi.fn(),
    onBuy: vi.fn(),
    onBuyNth: vi.fn(() => over.acts ?? true),
    onCycleBuyAmount: vi.fn(() => over.acts ?? true),
  } satisfies PlayProps
  dom.draw(h(GameContext.Provider, { value: view }, h(Shell, { play })))
  return { root: dom.root, play }
}
const playArea = (root: FakeNode) => root.descendants().find((n) => n.className === 'play-area')!
const grillMaster = (root: FakeNode) => byTag(root, 'button').find((b) => b.textContent === 'Click Grill Master')!
const key = (
  node: FakeNode,
  k: string,
  init: { ctrlKey?: boolean; repeat?: boolean; defaultPrevented?: boolean } = {},
) => fire(node, 'keydown', { key: k, ...init }, { bubbles: true })

describe('the play area (AC 1, 5)', () => {
  it('holds the click button, the status and the equipment, and not the tabs', () => {
    const { root } = mount()
    const area = playArea(root)
    expect(area).toBeDefined()
    expect(area.descendants()).toContain(grillMaster(root))
    expect(area.textContent).toContain('Equipment')
    expect(byRole(area, 'tablist')).toHaveLength(0)
    expect(byRole(area, 'tabpanel')).toHaveLength(0)
  })

  it('buys the nth row for each digit, once, when focus is in the play area', () => {
    const { root, play } = mount()
    for (let n = 1; n <= 9; n++) {
      key(grillMaster(root), String(n))
      expect(play.onBuyNth).toHaveBeenCalledTimes(n)
      expect(play.onBuyNth).toHaveBeenLastCalledWith(n - 1)
    }
    expect(play.onCycleBuyAmount).not.toHaveBeenCalled()
    expect(play.onBuy).not.toHaveBeenCalled()
    expect(play.onClick).not.toHaveBeenCalled()
  })

  it('cycles the buy amount once for b and for B', () => {
    const { root, play } = mount()
    key(grillMaster(root), 'b')
    expect(play.onCycleBuyAmount).toHaveBeenCalledTimes(1)
    key(grillMaster(root), 'B')
    expect(play.onCycleBuyAmount).toHaveBeenCalledTimes(2)
    expect(play.onBuyNth).not.toHaveBeenCalled()
  })

  it('marks a key it acted on as handled, so nothing else acts on it too', () => {
    const { root } = mount()
    expect(key(grillMaster(root), '2').defaultPrevented).toBe(true)
    expect(key(grillMaster(root), 'b').defaultPrevented).toBe(true)
  })

  it('leaves a key unhandled when nothing acted: a digit with no row, or B while bulk-buy is locked', () => {
    const { root, play } = mount({ acts: false })
    expect(key(grillMaster(root), '7').defaultPrevented).toBe(false)
    expect(key(grillMaster(root), 'b').defaultPrevented).toBe(false)
    expect(play.onBuyNth).toHaveBeenCalledWith(6)
    expect(play.onCycleBuyAmount).toHaveBeenCalledTimes(1)
  })

  it('acts on a digit pressed on a customer offer button, which is inside the play area (D20)', () => {
    const { root, play } = mount()
    const offer = new FakeNode('button')
    playArea(root).appendChild(offer)
    key(offer, '2')
    expect(play.onBuyNth).toHaveBeenCalledWith(1)
  })

  it('leaves Space and Enter to the browser: no command and the key is not prevented (the e2e test shows one click)', () => {
    const { root, play } = mount()
    for (const k of [' ', 'Enter']) {
      const event = key(grillMaster(root), k)
      expect(event.defaultPrevented).toBe(false)
    }
    expect(play.onClick).not.toHaveBeenCalled()
    expect(play.onBuyNth).not.toHaveBeenCalled()
    expect(play.onCycleBuyAmount).not.toHaveBeenCalled()
  })

  it('does nothing for an unbound key, a chord or a held digit', () => {
    const { root, play } = mount()
    for (const k of ['0', 'a', 'q', 'Tab', 'Escape', 'ArrowLeft', 'F5', '!']) key(grillMaster(root), k)
    key(grillMaster(root), '1', { ctrlKey: true })
    key(grillMaster(root), 'b', { ctrlKey: true })
    key(grillMaster(root), '1', { repeat: true })
    key(grillMaster(root), 'b', { repeat: true })
    expect(play.onBuyNth).not.toHaveBeenCalled()
    expect(play.onCycleBuyAmount).not.toHaveBeenCalled()
    expect(play.onClick).not.toHaveBeenCalled()
  })

  it('does nothing with Keyboard shortcuts off, and Enter is not prevented, so the button still gets it (WCAG 2.1.4)', () => {
    const { root, play } = mount({ shortcuts: false })
    for (const k of ['1', '5', '9', 'b', 'B']) key(grillMaster(root), k)
    expect(play.onBuyNth).not.toHaveBeenCalled()
    expect(play.onCycleBuyAmount).not.toHaveBeenCalled()
    expect(key(grillMaster(root), 'Enter').defaultPrevented).toBe(false)
  })

  it('does nothing when focus is in the tabs or a panel: the digits belong to the play area only (WCAG 2.1.4)', () => {
    const { root, play } = mount()
    const targets = [...byRole(root, 'tab'), ...byRole(root, 'tabpanel'), ...byRole(root, 'tablist')]
    expect(targets.length).toBeGreaterThanOrEqual(7)
    for (const node of targets) {
      key(node, '1')
      key(node, 'b')
    }
    expect(play.onBuyNth).not.toHaveBeenCalled()
    expect(play.onCycleBuyAmount).not.toHaveBeenCalled()
  })

  it('ignores a key that was already handled (defaultPrevented): a game key never also buys', () => {
    const { root, play } = mount()
    key(grillMaster(root), '3', { defaultPrevented: true })
    key(grillMaster(root), 'b', { defaultPrevented: true })
    expect(play.onBuyNth).not.toHaveBeenCalled()
    expect(play.onCycleBuyAmount).not.toHaveBeenCalled()
  })

  it('reads the setting when the key is pressed, so a change with no redraw in between still counts (WCAG 2.1.4)', () => {
    const flag = { on: true }
    const { root, play } = mount({ flag })
    key(grillMaster(root), '1')
    expect(play.onBuyNth).toHaveBeenCalledTimes(1)
    flag.on = false
    key(grillMaster(root), '1')
    key(grillMaster(root), 'b')
    expect(play.onBuyNth).toHaveBeenCalledTimes(1)
    expect(play.onCycleBuyAmount).not.toHaveBeenCalled()
  })

  it('ignores a key pressed while an input method is composing', () => {
    const { root, play } = mount()
    const event = fire(grillMaster(root), 'keydown', { key: '1', isComposing: true }, { bubbles: true })
    expect(event.defaultPrevented).toBe(false)
    expect(play.onBuyNth).not.toHaveBeenCalled()
  })

  it('ignores a key typed into a text field', () => {
    const { root, play } = mount()
    const area = playArea(root)
    for (const tag of ['input', 'textarea', 'select']) {
      const field = new FakeNode(tag)
      area.appendChild(field)
      key(field, '1')
      key(field, 'b')
    }
    const editable = new FakeNode('div')
    ;(editable as unknown as { isContentEditable: boolean }).isContentEditable = true
    area.appendChild(editable)
    key(editable, '1')
    key(editable, 'b')
    expect(play.onBuyNth).not.toHaveBeenCalled()
    expect(play.onCycleBuyAmount).not.toHaveBeenCalled()
  })
})

describe('a mini-game key never reaches the shortcuts (AC 6)', () => {
  const host = (characterKeys: boolean) => {
    const props: MiniGameHostProps = {
      gameId: 'tap-test',
      name: 'Tap test',
      hint: { primary: 'Catch.', keys: 'Arrows.' },
      status: 'playing',
      announcement: '',
      announcementSeq: 0,
      score: 0,
      secondsLeft: 30,
      gameState: {},
      characterKeys,
      result: null,
      onInput: vi.fn(),
      onResume: vi.fn(),
      onClose: vi.fn(),
    }
    dom = installFakeDom()
    dom.draw(h(MiniGameHost, props))
    const area = byRole(dom.root, 'group').find((n) => n.attr('aria-label')?.startsWith('Play area'))!
    return { area, props }
  }

  it('prevents the default of each digit and letter it plays, which is what the shortcut handler checks', () => {
    const { area, props } = host(true)
    for (const k of ['1', '5', 'a', 'd', 'ArrowLeft', ' '])
      expect(fire(area, 'keydown', { key: k }).defaultPrevented).toBe(true)
    expect(props.onInput).toHaveBeenCalledTimes(6)
  })

  it('a game key from a host inside the play area never reaches onBuyNth or onCycleBuyAmount (defaultPrevented)', () => {
    const { root, play } = mount()
    const slot = new FakeNode('div')
    playArea(root).appendChild(slot)
    const props: MiniGameHostProps = {
      gameId: 'tap-test',
      name: 'Tap test',
      hint: { primary: 'Catch.', keys: 'Arrows.' },
      status: 'playing',
      announcement: '',
      announcementSeq: 0,
      score: 0,
      secondsLeft: 30,
      gameState: {},
      characterKeys: true,
      result: null,
      onInput: vi.fn(),
      onResume: vi.fn(),
      onClose: vi.fn(),
    }
    act(() => render(h(MiniGameHost, props), slot as unknown as HTMLElement))
    const area = byRole(slot, 'group').find((n) => n.attr('aria-label')?.startsWith('Play area'))!
    for (const k of ['1', '3', 'a'])
      expect(fire(area, 'keydown', { key: k }, { bubbles: true }).defaultPrevented).toBe(true)
    expect(props.onInput).toHaveBeenCalledTimes(3)
    expect(play.onBuyNth).not.toHaveBeenCalled()
    expect(play.onCycleBuyAmount).not.toHaveBeenCalled()
    act(() => render(null, slot as unknown as HTMLElement))
  })

  it('leaves a digit alone when its letter and digit keys are off, so it is not marked handled there either', () => {
    const { area } = host(false)
    expect(fire(area, 'keydown', { key: '1' }).defaultPrevented).toBe(false)
  })
})

describe('focus and tab order (AC 3, WCAG 2.4.3)', () => {
  it('puts focus on Click Grill Master when the shell first mounts with nothing focused', () => {
    const { root } = mount()
    expect((document as unknown as { activeElement: unknown }).activeElement).toBe(grillMaster(root))
  })

  it('leaves focus alone when something already has it, such as a dialog that opened first', () => {
    dom = installFakeDom()
    const other = new FakeNode('section')
    ;(document as unknown as { activeElement: unknown }).activeElement = other
    const state = core.initialState(1)
    const { store } = createSnapshotStore({ state, derived: core.derive(state, core.context()) }, () => undefined)
    const view: GameView = {
      store,
      core,
      config,
      format: (value) => format(value, { numberFormat: 'named' }),
      keyboardShortcuts: () => true,
    }
    dom.draw(h(GameContext.Provider, { value: view }, h(Shell, { play: NO_PLAY })))
    expect((document as unknown as { activeElement: unknown }).activeElement).toBe(other)
  })

  it('does not take focus back on a redraw once the player has moved it away', () => {
    mount()
    ;(document as unknown as { activeElement: unknown }).activeElement = null
    const state = core.initialState(1)
    const { store } = createSnapshotStore({ state, derived: core.derive(state, core.context()) }, () => undefined)
    const view: GameView = {
      store,
      core,
      config,
      format: (value) => format(value, { numberFormat: 'named' }),
      keyboardShortcuts: () => true,
    }
    dom!.draw(h(GameContext.Provider, { value: view }, h(Shell, { play: NO_PLAY })))
    expect((document as unknown as { activeElement: unknown }).activeElement).toBeNull()
  })

  it('counts the page body and root element as nothing having focus, as a browser reports it', () => {
    for (const holder of ['body', 'documentElement']) {
      dom = installFakeDom()
      const page = document as unknown as Record<string, unknown>
      page[holder] = new FakeNode(holder)
      page['activeElement'] = page[holder]
      const state = core.initialState(1)
      const { store } = createSnapshotStore({ state, derived: core.derive(state, core.context()) }, () => undefined)
      const view: GameView = {
        store,
        core,
        config,
        format: (value) => format(value, { numberFormat: 'named' }),
        keyboardShortcuts: () => true,
      }
      dom.draw(h(GameContext.Provider, { value: view }, h(Shell, { play: NO_PLAY })))
      expect(page['activeElement'], holder).toBe(grillMaster(dom.root))
      dom.dispose()
    }
    dom = undefined
  })

  it('has no positive tabindex anywhere, so Tab follows the order of the page', () => {
    const { root } = mount()
    const stops = root.descendants().filter((n) => n.attr('tabindex') !== undefined)
    expect(stops.length).toBeGreaterThan(0)
    for (const node of stops) expect(Number(node.attr('tabindex'))).toBeLessThanOrEqual(0)
  })

  it('draws the click button, then the equipment, then the tabs, in document order (the e2e test checks the screen order)', () => {
    const { root } = mount()
    const all = root.descendants()
    const at = (node: FakeNode | undefined) => all.indexOf(node!)
    const buys = byTag(root, 'button').filter((b) => b.textContent.startsWith('Buy '))
    expect(buys.length).toBeGreaterThanOrEqual(5)
    expect(at(grillMaster(root))).toBeLessThan(at(buys[0]))
    expect(at(buys.at(-1))).toBeLessThan(at(byRole(root, 'tablist')[0]))
  })

  it('names no buy amount in its key hint, which would give away the bulk-buy unlock, and counts the rows it has', () => {
    const { root } = mount()
    expect(root.textContent).not.toMatch(/buy amount/i)
    expect(root.textContent).toContain(`Keys 1 to ${config.regions[0]!.itemIds.length + 1} buy the equipment`)
    expect(root.textContent).not.toMatch(/above the tabs/)
  })

  it('shows no key hint and no key names while shortcuts are off, so the page never promises a key that does nothing', () => {
    const { root } = mount({ shortcuts: false })
    expect(root.textContent).not.toMatch(/Keys 1 to/)
  })

  it('names each Buy button with the digit that buys it while shortcuts are on, and not when they are off', () => {
    const named = (shortcuts: boolean) =>
      byTag(mount({ shortcuts }).root, 'button')
        .filter((b) => b.textContent.startsWith('Buy '))
        .map((b) => b.attr('aria-keyshortcuts'))
    expect(named(true)).toEqual(['1', '2', '3', '4', '5'])
    dom!.dispose()
    expect(named(false)).toEqual([undefined, undefined, undefined, undefined, undefined])
  })
})
