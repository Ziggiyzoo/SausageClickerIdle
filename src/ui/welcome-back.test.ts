// Story 10.5 at component level: the welcome-back dialog's markup, keyboard and focus (WCAG 2.1.2, 2.4.3). Playwright
// (tests/e2e/welcome-back.spec.ts) checks it in a real browser. The words are the controller's job
// (src/app/offline-offers-controller.test.ts); here they are fixed text.
import { h } from 'preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { createSnapshotStore } from '../runtime/index.ts'
import { byRole, byTag, fire, installFakeDom, withAttr } from './fake-dom.testing.ts'
import type { FakeNode } from './fake-dom.testing.ts'
import { format } from './format/index.ts'
import type { OfflineOffersProps } from './OfflineOffers.tsx'
import { NO_PLAY } from './play.ts'
import type { PlayProps } from './play.ts'
import { Shell } from './Shell.tsx'
import { GameContext } from './useGame.ts'
import type { GameView } from './useGame.ts'
import type { WelcomeBackDialogProps } from './WelcomeBack.tsx'
import type { WelcomeBackNoticeProps } from './OfflineOffers.tsx'

const core = createCore(config)
let dom: ReturnType<typeof installFakeDom> | undefined
afterEach(() => dom?.dispose())

const LINES = [
  'You were away 20 hours.',
  'Time credited: 8 hours.',
  'The offline cap was hit, so only the first 8 hours counted.',
  'Cash earned: 5000.',
  'Shares earned: 40.',
  'Your market share was 62% when you left and is 58% now, so the rival pulled ahead by 4 points.',
]
const SPEND = 'Spend your Shares on Franchise upgrades in the Shares tab.'
const EVENT =
  'Rival event when you left: Fish Friday rush, which ended while you were away. Market share when you left: −1.5 points, not counted in the figures above.'

const dialogProps = (over: Partial<WelcomeBackDialogProps> = {}): WelcomeBackDialogProps => ({
  lines: LINES,
  offer: {
    text: 'Play Sausage Catch to claim up to 4000 more Cash.',
    label: 'Play Sausage Catch to claim the welcome-back bonus',
    canPlay: true,
    onPlay: () => {},
  },
  boost: {
    text: 'Before you go next time: play Sausage Catch for a boost.',
    label: 'Play Sausage Catch for a before-you-go boost',
    canPlay: true,
    onPlay: () => {},
  },
  playing: false,
  onClose: () => {},
  ...over,
})
const offersWith = (
  dialog: WelcomeBackDialogProps | null | undefined,
  notice?: WelcomeBackNoticeProps | null,
): OfflineOffersProps => ({
  announcement: '',
  announcementSeq: 0,
  playing: false,
  welcomeBack: null,
  beforeYouGo: { text: 'x', label: 'y', canPlay: false, onPlay: () => {} },
  ...(dialog === undefined ? {} : { dialog }),
  ...(notice === undefined ? {} : { notice }),
})

const mount = (dialog: WelcomeBackDialogProps | null | undefined, play: Partial<PlayProps> = {}) => {
  dom = installFakeDom()
  const state = core.initialState(1)
  const { store } = createSnapshotStore({ state, derived: core.derive(state, core.context()) }, () => undefined)
  const view: GameView = {
    store,
    core,
    config,
    format: (value) => format(value, { numberFormat: 'named' }),
    keyboardShortcuts: () => true,
  }
  const tree = (next: WelcomeBackDialogProps | null | undefined) =>
    h(
      GameContext.Provider,
      { value: view },
      h(Shell, { play: { ...NO_PLAY, ...play }, offlineOffers: offersWith(next) }),
    )
  dom.draw(tree(dialog))
  return { root: dom.root, redraw: (next: WelcomeBackDialogProps | null) => dom!.draw(tree(next)) }
}
const dialogOf = (root: FakeNode) => {
  const found = byRole(root, 'dialog')
  expect(found, 'one dialog').toHaveLength(1)
  return found[0]!
}
const names = (node: FakeNode) => byTag(node, 'button').map((b) => b.textContent.trim())
const playArea = (root: FakeNode) => root.descendants().find((n) => n.className === 'play-area')!

describe('the dialog (AC 1)', () => {
  it('is drawn only while there is a record', () => {
    expect(byRole(mount(null).root, 'dialog')).toHaveLength(0)
    expect(byRole(mount(undefined).root, 'dialog')).toHaveLength(0)
    expect(byRole(mount(dialogProps()).root, 'dialog')).toHaveLength(1)
  })

  it('is a named, focusable, non-modal dialog with a heading', () => {
    const dialog = dialogOf(mount(dialogProps()).root)
    // Named by its heading, not by a second label that repeats it (Story 10.6).
    expect(dialog.attr('aria-labelledby')).toBe(byTag(dialog, 'h2')[0]!.attr('id'))
    expect(dialog.attr('aria-label')).toBeUndefined()
    expect(dialog.attr('tabindex')).toBe('-1')
    // Not aria-modal: the rest of the page stays reachable, so there is no focus trap (WCAG 2.1.2).
    expect(dialog.attr('aria-modal')).toBeUndefined()
    const headings = byTag(dialog, 'h2')
    expect(headings.map((n) => n.textContent)).toEqual(['Welcome back'])
  })

  it('lists every line of the summary as text, in order', () => {
    const dialog = dialogOf(mount(dialogProps()).root)
    const items = byTag(dialog, 'li').map((n) => n.textContent)
    expect(items).toEqual(LINES)
  })

  it('renders the supplied optional lines as list items', () => {
    const lines = [...LINES, EVENT, SPEND]
    const { root, redraw } = mount(dialogProps({ lines }))
    const items = () => byTag(dialogOf(root), 'li').map((node) => node.textContent)
    expect(items()).toEqual(lines)
    redraw(dialogProps())
    expect(items()).toEqual(LINES)
  })

  it('shows the x2 offer, the before-you-go offer and Close, each with a native button, in reading order', () => {
    const dialog = dialogOf(mount(dialogProps()).root)
    expect(names(dialog)).toEqual([
      'Play Sausage Catch to claim the welcome-back bonus',
      'Play Sausage Catch for a before-you-go boost',
      'Close',
    ])
    for (const b of byTag(dialog, 'button')) {
      expect(b.attr('type')).toBe('button')
      expect(b.attr('disabled')).toBeUndefined()
      expect(b.attr('tabindex')).toBeUndefined()
    }
    expect(dialog.textContent).toContain('Play Sausage Catch to claim up to 4000 more Cash.')
    expect(dialog.textContent).toContain('Before you go next time')
  })

  it('describes each play button by its offer text, so the figures are read with it', () => {
    const dialog = dialogOf(mount(dialogProps()).root)
    const play = byTag(dialog, 'button').slice(0, 2)
    for (const b of play) {
      const target = withAttr(dialog, 'id', b.attr('aria-describedby')!)
      expect(target, b.textContent).toHaveLength(1)
    }
    expect(new Set(play.map((b) => b.attr('aria-describedby'))).size).toBe(2)
  })

  // Escape closes the dialog and Close does the same, so both must say that an unclaimed x2 is given up.
  it('describes Close by the x2 offer text while the x2 can still be played, and not otherwise', () => {
    const dialog = dialogOf(mount(dialogProps()).root)
    const close = byTag(dialog, 'button').find((b) => b.textContent.trim() === 'Close')!
    const target = withAttr(dialog, 'id', close.attr('aria-describedby')!)
    expect(target).toHaveLength(1)
    expect(target[0]!.textContent).toBe('Play Sausage Catch to claim up to 4000 more Cash.')
    const claimed = dialogOf(
      mount(dialogProps({ offer: { ...dialogProps().offer, canPlay: false, text: 'You claimed 9 more Cash.' } })).root,
    )
    const plain = byTag(claimed, 'button').find((b) => b.textContent.trim() === 'Close')!
    expect(plain.attr('aria-describedby')).toBeUndefined()
  })

  it('draws no play button for an offer that cannot be played, only its text', () => {
    const dialog = dialogOf(
      mount(
        dialogProps({
          offer: { ...dialogProps().offer, text: 'You claimed 3200 more Cash with Sausage Catch.', canPlay: false },
          boost: { ...dialogProps().boost, text: 'Your before-you-go boost is waiting.', canPlay: false },
        }),
      ).root,
    )
    expect(names(dialog)).toEqual(['Close'])
    expect(dialog.textContent).toContain('You claimed 3200 more Cash with Sausage Catch.')
    expect(dialog.textContent).toContain('Your before-you-go boost is waiting.')
  })

  it('draws no buttons but says the game is open while it is played, so nothing is pressed under it', () => {
    const dialog = dialogOf(mount(dialogProps({ playing: true })).root)
    expect(names(dialog)).toEqual([])
    expect(dialog.textContent).toContain('Sausage Catch is open')
    expect(dialog.textContent).toContain('Finish or close it')
    // The facts stay: they are what the game is being played for.
    expect(byTag(dialog, 'li').map((n) => n.textContent)).toEqual(LINES)
  })

  it('gives the play buttons their own handlers', () => {
    const onPlay = vi.fn()
    const onBoost = vi.fn()
    const dialog = dialogOf(
      mount(
        dialogProps({
          offer: { ...dialogProps().offer, onPlay },
          boost: { ...dialogProps().boost, onPlay: onBoost },
        }),
      ).root,
    )
    const [x2, boost] = byTag(dialog, 'button')
    fire(x2!, 'click')
    fire(boost!, 'click')
    expect(onPlay).toHaveBeenCalledTimes(1)
    expect(onBoost).toHaveBeenCalledTimes(1)
  })
})

describe('by keyboard, with no trap (AC 2; WCAG 2.1.2, 2.4.3)', () => {
  it('closes from the Close button', () => {
    const onClose = vi.fn()
    const dialog = dialogOf(mount(dialogProps({ onClose })).root)
    fire(
      byTag(dialog, 'button').find((b) => b.textContent === 'Close')!,
      'click',
    )
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closes on Escape, wherever focus is inside it', () => {
    const onClose = vi.fn()
    const dialog = dialogOf(mount(dialogProps({ onClose })).root)
    fire(byTag(dialog, 'button')[0]!, 'keydown', { key: 'Escape' }, { bubbles: true })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('leaves an Escape that was already handled, or typed during composition, alone', () => {
    const onClose = vi.fn()
    const dialog = dialogOf(mount(dialogProps({ onClose })).root)
    fire(byTag(dialog, 'button')[0]!, 'keydown', { key: 'Escape', defaultPrevented: true }, { bubbles: true })
    fire(byTag(dialog, 'button')[0]!, 'keydown', { key: 'Escape', isComposing: true }, { bubbles: true })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('does not close on Escape while the game is open, because the core would refuse', () => {
    const onClose = vi.fn()
    const dialog = dialogOf(mount(dialogProps({ onClose, playing: true })).root)
    fire(dialog, 'keydown', { key: 'Escape' }, { bubbles: true })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('ignores every other key and never prevents Tab, so focus can leave in either direction', () => {
    const onClose = vi.fn()
    const dialog = dialogOf(mount(dialogProps({ onClose })).root)
    for (const key of ['Tab', 'Enter', ' ', 'ArrowDown', '1', 'b']) {
      const event = fire(byTag(dialog, 'button')[0]!, 'keydown', { key }, { bubbles: true })
      expect(event.defaultPrevented, key).toBe(false)
    }
    expect(onClose).not.toHaveBeenCalled()
  })

  it('takes focus when it appears, and does not take it back on a later redraw', () => {
    const { root, redraw } = mount(dialogProps())
    const dialog = dialogOf(root)
    expect((globalThis as { document: { activeElement: unknown } }).document.activeElement).toBe(dialog)
    const elsewhere = byTag(root, 'button').find((b) => b.textContent === 'Click Grill Master')!
    elsewhere.focus()
    redraw(dialogProps({ lines: [...LINES, 'One more line.'] }))
    expect((globalThis as { document: { activeElement: unknown } }).document.activeElement).toBe(elsewhere)
  })

  it('comes before the play area in the page, so Tab goes from the dialog into the game, and is not in it', () => {
    const { root } = mount(dialogProps())
    const order = root.descendants()
    const dialog = dialogOf(root)
    const area = playArea(root)
    expect(order.indexOf(dialog)).toBeLessThan(order.indexOf(area))
    expect(area.descendants()).not.toContain(dialog)
    expect(withAttr(root, 'tabindex').filter((n) => Number(n.attr('tabindex')) > 0)).toEqual([])
  })

  it('leaves the digits and B to the page: pressed in the dialog, they buy and cycle nothing', () => {
    const onBuyNth = vi.fn(() => true)
    const onCycleBuyAmount = vi.fn(() => true)
    const { root } = mount(dialogProps(), { onBuyNth, onCycleBuyAmount })
    const inside = byTag(dialogOf(root), 'button')[0]!
    for (const key of ['1', '2', '5', 'b', 'B']) fire(inside, 'keydown', { key }, { bubbles: true })
    expect(onBuyNth).not.toHaveBeenCalled()
    expect(onCycleBuyAmount).not.toHaveBeenCalled()
  })
})

// Issue 152: a qualifying absence that earned Shares and no Cash has no record and no offers; the same dialog tells the player.
const NOTICE_LINES = [
  'You were away 2 hours.',
  'Time credited: 2 hours.',
  'The offline cap was not hit.',
  'Shares earned: 97.2.',
  'Spend your Shares on Franchise upgrades in the Shares tab.',
  'You earned no Cash, so there is no x2 to claim.',
]
const noticeProps = (over: Partial<WelcomeBackNoticeProps> = {}): WelcomeBackNoticeProps => ({
  lines: NOTICE_LINES,
  playing: false,
  onClose: () => {},
  ...over,
})
const mountNotice = (notice: WelcomeBackNoticeProps | null, dialog: WelcomeBackDialogProps | null = null) => {
  dom = installFakeDom()
  const state = core.initialState(1)
  const { store } = createSnapshotStore({ state, derived: core.derive(state, core.context()) }, () => undefined)
  const view: GameView = {
    store,
    core,
    config,
    format: (value) => format(value, { numberFormat: 'named' }),
    keyboardShortcuts: () => true,
  }
  const tree = (next: WelcomeBackNoticeProps | null) =>
    h(
      GameContext.Provider,
      { value: view },
      h(Shell, { play: { ...NO_PLAY }, offlineOffers: offersWith(dialog, next) }),
    )
  dom.draw(tree(notice))
  return { root: dom.root, redraw: (next: WelcomeBackNoticeProps | null) => dom!.draw(tree(next)) }
}

describe('the Shares-only notice (issue 152, AC 5)', () => {
  it('is drawn only while there is a notice', () => {
    expect(byRole(mountNotice(null).root, 'dialog')).toHaveLength(0)
    expect(byRole(mountNotice(noticeProps()).root, 'dialog')).toHaveLength(1)
  })

  it('is the same named, focusable, non-modal dialog with the Welcome back heading', () => {
    const dialog = dialogOf(mountNotice(noticeProps()).root)
    expect(dialog.attr('aria-labelledby')).toBe(byTag(dialog, 'h2')[0]!.attr('id'))
    expect(dialog.attr('tabindex')).toBe('-1')
    expect(dialog.attr('aria-modal')).toBeUndefined()
    expect(byTag(dialog, 'h2').map((n) => n.textContent)).toEqual(['Welcome back'])
  })

  it('lists every line as text and draws only a Close button, with no play button', () => {
    const dialog = dialogOf(mountNotice(noticeProps()).root)
    expect(byTag(dialog, 'li').map((n) => n.textContent)).toEqual(NOTICE_LINES)
    expect(names(dialog)).toEqual(['Close'])
    const [close] = byTag(dialog, 'button')
    expect(close!.attr('type')).toBe('button')
    expect(dialog.textContent).not.toContain('Play Sausage Catch')
  })

  it('renders the supplied optional lines as list items', () => {
    const base = NOTICE_LINES.filter((line) => line !== SPEND)
    const lines = [...base, EVENT, SPEND]
    const { root, redraw } = mountNotice(noticeProps({ lines }))
    const items = () => byTag(dialogOf(root), 'li').map((node) => node.textContent)
    expect(items()).toEqual(lines)
    redraw(noticeProps({ lines: base }))
    expect(items()).toEqual(base)
  })

  it('closes from the Close button and on Escape, and leaves a handled or composing Escape alone', () => {
    const onClose = vi.fn()
    const dialog = dialogOf(mountNotice(noticeProps({ onClose })).root)
    fire(byTag(dialog, 'button')[0]!, 'click')
    expect(onClose).toHaveBeenCalledTimes(1)
    fire(byTag(dialog, 'button')[0]!, 'keydown', { key: 'Escape' }, { bubbles: true })
    expect(onClose).toHaveBeenCalledTimes(2)
    fire(byTag(dialog, 'button')[0]!, 'keydown', { key: 'Escape', defaultPrevented: true }, { bubbles: true })
    fire(byTag(dialog, 'button')[0]!, 'keydown', { key: 'Escape', isComposing: true }, { bubbles: true })
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('offers no Close and ignores Escape while a game is open, as the record dialog does', () => {
    const onClose = vi.fn()
    const dialog = dialogOf(mountNotice(noticeProps({ onClose, playing: true })).root)
    expect(names(dialog)).toEqual([])
    expect(dialog.textContent).toContain('Sausage Catch is open. Finish or close it to close this message.')
    fire(dialog, 'keydown', { key: 'Escape' }, { bubbles: true })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('never prevents Tab, so focus can leave in either direction', () => {
    const onClose = vi.fn()
    const dialog = dialogOf(mountNotice(noticeProps({ onClose })).root)
    for (const key of ['Tab', 'Enter', ' ', '1', 'b']) {
      const event = fire(byTag(dialog, 'button')[0]!, 'keydown', { key }, { bubbles: true })
      expect(event.defaultPrevented, key).toBe(false)
    }
    expect(onClose).not.toHaveBeenCalled()
  })

  it('takes focus when it appears, and does not take it back on a later redraw', () => {
    const { root, redraw } = mountNotice(noticeProps())
    const dialog = dialogOf(root)
    expect((globalThis as { document: { activeElement: unknown } }).document.activeElement).toBe(dialog)
    const elsewhere = byTag(root, 'button').find((b) => b.textContent === 'Click Grill Master')!
    elsewhere.focus()
    redraw(noticeProps({ lines: [...NOTICE_LINES, 'One more line.'] }))
    expect((globalThis as { document: { activeElement: unknown } }).document.activeElement).toBe(elsewhere)
  })

  it('comes before the play area and outside it', () => {
    const { root } = mountNotice(noticeProps())
    const order = root.descendants()
    expect(order.indexOf(dialogOf(root))).toBeLessThan(order.indexOf(playArea(root)))
    expect(playArea(root).descendants()).not.toContain(dialogOf(root))
  })

  it('leaves the record dialog to take the slot when both are given', () => {
    const dialog = dialogOf(mountNotice(noticeProps(), dialogProps()).root)
    expect(byTag(dialog, 'li').map((n) => n.textContent)).toEqual(LINES)
    expect(names(dialog)).toContain('Play Sausage Catch to claim the welcome-back bonus')
  })
})
