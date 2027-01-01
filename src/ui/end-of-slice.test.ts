// Story 10.5 at component level: the end-of-slice dialog. It waits for the region-complete achievement, says Phase 1 ends here,
// notes the bulk-buy unlock and offers to keep playing the won location (D17). Playwright (tests/e2e/end-of-slice.spec.ts)
// checks it in a real browser, across a reload.
import { h } from 'preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCore } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { config } from '../data/index.ts'
import { createSnapshotStore } from '../runtime/index.ts'
import { byRole, byTag, fire, installFakeDom, withAttr } from './fake-dom.testing.ts'
import type { FakeNode } from './fake-dom.testing.ts'
import { format } from './format/index.ts'
import { NO_PLAY } from './play.ts'
import type { PlayProps } from './play.ts'
import type { OfflineOffersProps, WelcomeBackNoticeProps } from './OfflineOffers.tsx'
import { Shell } from './Shell.tsx'
import { GameContext } from './useGame.ts'
import type { GameView } from './useGame.ts'

const core = createCore(config)
let dom: ReturnType<typeof installFakeDom> | undefined
afterEach(() => dom?.dispose())

const region = config.regions[0]!
const lastIndex = region.locations.length - 1
const lastName = region.locations[lastIndex]!.name
const fete = config.achievements.find((a) => a.condition.kind === 'endOfSlice')!
const record = (location: number) => ({
  region: 0,
  location,
  peakShare: 0.97,
  secondsHeld: 30,
  dominance: 0.4,
  startDividendPct: 0.05,
  dominanceBonus: 0.2,
})
const finished: Partial<GameState> = {
  location: lastIndex,
  win: { heldSince: 5, peakShare: 0.97 },
  endOfSlice: true,
  conquered: region.locations.map((_, i) => record(i)),
  achievements: [fete.id],
  revision: 1,
}

// The Shares-only notice (issue 152) is controller state, not `welcomeBack`, so the dialog has to wait for it by the shell's word.
const offersWith = (notice: WelcomeBackNoticeProps | null): OfflineOffersProps => ({
  announcement: '',
  announcementSeq: 0,
  playing: false,
  welcomeBack: null,
  beforeYouGo: { text: 'x', label: 'y', canPlay: false, onPlay: () => {} },
  dialog: null,
  notice,
})
const aNotice: WelcomeBackNoticeProps = { lines: ['You were away 2 hours.'], playing: false, onClose: () => {} }

const mount = (
  patch: Partial<GameState> = finished,
  play: Partial<PlayProps> = {},
  notice?: WelcomeBackNoticeProps | null,
) => {
  dom = installFakeDom()
  const state = { ...core.initialState(1), ...patch }
  const { store, publish } = createSnapshotStore(
    { state, derived: core.derive(state, core.context()) },
    () => undefined,
  )
  const view: GameView = {
    store,
    core,
    config,
    format: (value) => format(value, { numberFormat: 'named' }),
    keyboardShortcuts: () => true,
  }
  const tree = (next: Partial<PlayProps>, shown: WelcomeBackNoticeProps | null | undefined) =>
    h(
      GameContext.Provider,
      { value: view },
      h(Shell, {
        play: { ...NO_PLAY, ...next },
        ...(shown === undefined ? {} : { offlineOffers: offersWith(shown) }),
      }),
    )
  dom.draw(tree(play, notice))
  const move = async (next: Partial<GameState>) => {
    const moved = { ...store.getSnapshot().state, ...next }
    publish({ state: moved, derived: core.derive(moved, core.context()) })
    await dom!.flush()
  }
  return {
    root: dom.root,
    move,
    redraw: (next: Partial<PlayProps>, shown: WelcomeBackNoticeProps | null | undefined = notice) =>
      dom!.draw(tree(next, shown)),
  }
}
const dialogs = (root: FakeNode) => byRole(root, 'dialog')
const dialogOf = (root: FakeNode) => {
  expect(dialogs(root), 'one dialog').toHaveLength(1)
  return dialogs(root)[0]!
}
const active = () => (globalThis as { document: { activeElement: unknown } }).document.activeElement

describe('when it shows (AC 3, 4)', () => {
  it('is absent in a game that has not ended its slice', () => {
    expect(dialogs(mount({}).root)).toHaveLength(0)
    const nearly = mount({ location: lastIndex, win: finished.win!, revision: 1 })
    expect(dialogs(nearly.root)).toHaveLength(0)
  })

  it('shows once the slice has ended and the region-complete achievement is held', () => {
    expect(dialogOf(mount().root).attr('aria-labelledby')).toBe('end-of-slice-heading')
  })

  it('waits for the region-complete achievement, so it always follows it, and shows the moment it is held', async () => {
    const { root, move } = mount({ ...finished, achievements: [] })
    expect(dialogs(root)).toHaveLength(0)
    await move({ achievements: [fete.id], revision: 2 })
    expect(dialogs(root)).toHaveLength(1)
  })

  it('is not shown again once Keep playing was pressed in this session', () => {
    expect(dialogs(mount(finished, { endOfSlice: { dismissed: true, unlocked: [] } }).root)).toHaveLength(0)
  })

  it('gives way to the welcome-back dialog, and shows once that is closed', async () => {
    const welcome = {
      summary: {
        awaySeconds: 3600,
        creditedSeconds: 3600,
        cashEarned: core.initialState(1).cash,
        sharesEarned: core.initialState(1).cash,
        boostCashEarned: core.initialState(1).cash,
        boostSharesEarned: core.initialState(1).cash,
        capped: false,
        rate: 0.5,
        shareBefore: 0.5,
        shareAfter: 0.4,
        departureEvent: null,
      },
      claimed: false,
      bonus: null,
    }
    const { root, move } = mount({ ...finished, welcomeBack: welcome })
    expect(dialogs(root)).toHaveLength(0)
    await move({ welcomeBack: null, revision: 2 })
    expect(dialogOf(root).attr('aria-labelledby')).toBe('end-of-slice-heading')
  })
})

describe('with a Shares-only notice (issue 152)', () => {
  it('gives way to the notice, so two dialogs never compete for focus, and shows once it is closed', () => {
    const { root, redraw } = mount(finished, {}, aNotice)
    expect(dialogOf(root).attr('aria-labelledby')).toBe('welcome-back-heading')
    redraw({}, null)
    expect(dialogOf(root).attr('aria-labelledby')).toBe('end-of-slice-heading')
  })
})

describe('what it says (AC 3)', () => {
  it('is a named, focusable, non-modal dialog with the heading Phase 1 ends here', () => {
    const dialog = dialogOf(mount().root)
    expect(dialog.attr('tabindex')).toBe('-1')
    expect(dialog.attr('aria-modal')).toBeUndefined()
    expect(byTag(dialog, 'h2').map((n) => n.textContent)).toEqual(['Phase 1 ends here'])
  })

  it('names the achievement first, when it was unlocked in this session, and not on a reload', () => {
    const fresh = dialogOf(mount(finished, { endOfSlice: { dismissed: false, unlocked: [fete.name] } }).root)
    const lines = byTag(fresh, 'p').map((n) => n.textContent)
    expect(lines[0]).toBe(`Achievement unlocked: ${fete.name}.`)
    dom!.dispose()
    const reloaded = dialogOf(mount(finished).root)
    expect(reloaded.textContent).not.toContain('Achievement unlocked')
    expect(reloaded.textContent).not.toContain(fete.name)
  })

  it('says which location was won and which region is complete', () => {
    const dialog = dialogOf(mount().root)
    expect(dialog.textContent).toContain(`You have won ${lastName}, the last location of ${region.name}.`)
  })

  it('says Phase 1 ends here and that there is no Move on', () => {
    const text = dialogOf(mount().root).textContent
    expect(text).toContain('Phase 1 ends here: there is no further location to move on to.')
  })

  it('notes that bulk-buy is now unlocked, and where to choose the amount', () => {
    const text = dialogOf(mount().root).textContent
    expect(text).toContain('Bulk-buy is now unlocked.')
    expect(text).toContain('Buy amount')
    expect(text).toContain('Settings')
  })

  it('offers to keep playing the won location, naming it and saying every system keeps running (D17)', () => {
    const dialog = dialogOf(mount().root)
    const keep = byTag(dialog, 'button').filter((b) => b.textContent === `Keep playing ${lastName}`)
    expect(keep).toHaveLength(1)
    expect(dialog.textContent).toContain('every system keeps running')
    expect(dialog.textContent).toContain('income')
    expect(dialog.textContent).toContain('rival events')
  })

  it('has Keep playing as its only button, a native one', () => {
    const buttons = byTag(dialogOf(mount().root), 'button')
    expect(buttons.map((b) => b.textContent)).toEqual([`Keep playing ${lastName}`])
    expect(buttons[0]!.attr('type')).toBe('button')
    expect(buttons[0]!.attr('disabled')).toBeUndefined()
  })
})

describe('by keyboard, with no trap (WCAG 2.1.2, 2.4.3)', () => {
  it('Keep playing runs the handler once', () => {
    const onKeepPlaying = vi.fn()
    const { root } = mount(finished, { onKeepPlaying })
    fire(byTag(dialogOf(root), 'button')[0]!, 'click')
    expect(onKeepPlaying).toHaveBeenCalledTimes(1)
  })

  it('takes focus when it appears, and not again on a redraw', () => {
    const { root, redraw } = mount()
    expect(active()).toBe(dialogOf(root))
    const elsewhere = byTag(root, 'button').find((b) => b.textContent === 'Click Grill Master')!
    elsewhere.focus()
    redraw({})
    expect(active()).toBe(elsewhere)
  })

  it('never prevents Tab and has no key handler that holds focus', () => {
    const { root } = mount()
    const button = byTag(dialogOf(root), 'button')[0]!
    for (const key of ['Tab', 'Escape', 'Enter']) {
      expect(fire(button, 'keydown', { key }, { bubbles: true }).defaultPrevented, key).toBe(false)
    }
  })

  it('comes before the play area and is outside it, so the digits and B never act behind it', () => {
    const onBuyNth = vi.fn(() => true)
    const { root } = mount(finished, { onBuyNth })
    const area = root.descendants().find((n) => n.className === 'play-area')!
    const dialog = dialogOf(root)
    expect(root.descendants().indexOf(dialog)).toBeLessThan(root.descendants().indexOf(area))
    expect(area.descendants()).not.toContain(dialog)
    fire(byTag(dialog, 'button')[0]!, 'keydown', { key: '1' }, { bubbles: true })
    expect(onBuyNth).not.toHaveBeenCalled()
    expect(withAttr(root, 'tabindex').filter((n) => Number(n.attr('tabindex')) > 0)).toEqual([])
  })
})
