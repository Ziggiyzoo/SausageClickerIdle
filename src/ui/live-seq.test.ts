// Story 10.6, AC 3 and review finding 4 (WCAG 4.1.3): every component that draws a LiveRegion passes the controller's sequence
// number on. The same words with a new number must be a new node, which a screen reader reads again; a component that forgot
// the number (or passed a constant) would leave every other test green.
import { h } from 'preact'
import type { ComponentChildren } from 'preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { createSnapshotStore } from '../runtime/index.ts'
import { BoostPanel } from './BoostPanel.tsx'
import { ClickArea } from './ClickArea.tsx'
import { Customer } from './Customer.tsx'
import { Diagnostics } from './Diagnostics.tsx'
import { EventPanel } from './EventPanel.tsx'
import { ExportSave } from './ExportSave.tsx'
import { byRole, installFakeDom } from './fake-dom.testing.ts'
import { format } from './format/index.ts'
import { LocationStatus } from './LocationStatus.tsx'
import { OfflineOffers } from './OfflineOffers.tsx'
import { NO_PLAY } from './play.ts'
import type { PlayProps } from './play.ts'
import { RestoredNotice } from './RestoredNotice.tsx'
import { SettingsPanel } from './SettingsPanel.tsx'
import { GameContext } from './useGame.ts'
import type { GameView } from './useGame.ts'

const core = createCore(config)
let dom: ReturnType<typeof installFakeDom> | undefined
afterEach(() => dom?.dispose())

const view = (): GameView => {
  const state = core.initialState(1)
  const { store } = createSnapshotStore({ state, derived: core.derive(state, core.context()) }, () => undefined)
  return { store, core, config, format: (v) => format(v, { numberFormat: 'named' }), keyboardShortcuts: () => true }
}
const inGame = (child: ComponentChildren) => h(GameContext.Provider, { value: view() }, child)
const play = (seq: number): PlayProps => ({
  ...NO_PLAY,
  actionNote: 'Said.',
  achievementNote: 'Said.',
  locationNote: 'Said.',
  seq: { action: seq, achievement: seq, location: seq, event: seq, boost: seq },
})
const offer = { text: 't', label: 'l', canPlay: false, onPlay: vi.fn() }
const settings = {
  numberFormat: 'named',
  buyAmount: 1,
  reducedMotion: false,
  sound: true,
  timing: 'standard',
  keyboardShortcuts: true,
} as const

// Each draws its live regions (every one of them) with the text "Said." and the given sequence number.
const drawn: Record<string, (seq: number) => ComponentChildren> = {
  Customer: (seq) =>
    h(Customer, {
      customer: null,
      announcement: 'Said.',
      announcementSeq: seq,
      offer: '',
      bigOffer: '',
      playing: false,
      open: false,
      onOpen: vi.fn(),
      onTake: vi.fn(),
      onPlay: vi.fn(),
      onDismiss: vi.fn(),
    }),
  OfflineOffers: (seq) =>
    h(OfflineOffers, {
      announcement: 'Said.',
      announcementSeq: seq,
      playing: false,
      welcomeBack: null,
      beforeYouGo: offer,
    }),
  RestoredNotice: (seq) =>
    h(RestoredNotice, { backup: 1, savedAt: 1, announcement: 'Said.', announcementSeq: seq, onDismiss: vi.fn() }),
  Diagnostics: (seq) => h(Diagnostics, { shown: null, notice: 'Said.', noticeSeq: seq, onCopy: vi.fn() }),
  ExportSave: (seq) =>
    h(ExportSave, {
      exported: null,
      notice: 'Said.',
      noticeSeq: seq,
      onShow: vi.fn(),
      onCopy: vi.fn(),
      onDownload: vi.fn(),
    }),
  SettingsPanel: (seq) =>
    h(SettingsPanel, {
      settings,
      bulkBuyUnlocked: false,
      examples: { named: '1.23 million', scientific: '1.23e6', logarithmic: 'e6.09' },
      examplesSaid: { named: '1.23 million', scientific: '1.23 times ten to the 6', logarithmic: 'ten to the 6.09' },
      relaxedScale: 2,
      notice: 'Said.',
      noticeSeq: seq,
      onNumberFormat: vi.fn(),
      onBuyAmount: vi.fn(),
      onReducedMotion: vi.fn(),
      onSound: vi.fn(),
      onTiming: vi.fn(),
      onKeyboardShortcuts: vi.fn(),
    }),
  EventPanel: (seq) => inGame(h(EventPanel, { note: 'Said.', seq })),
  BoostPanel: (seq) => inGame(h(BoostPanel, { note: 'Said.', seq })),
  LocationStatus: (seq) => inGame(h(LocationStatus, { play: play(seq) })),
  ClickArea: (seq) => h(ClickArea, { play: play(seq) }),
}

describe('every live region is keyed on its sequence number (Story 10.6, AC 3)', () => {
  for (const [name, draw] of Object.entries(drawn)) {
    it(`${name}: the same words with a new sequence number are a new node, and with the same number the same node`, () => {
      dom = installFakeDom()
      dom.draw(draw(1))
      const regions = byRole(dom.root, 'status')
      expect(regions.length).toBeGreaterThan(0)
      const first = regions.map((r) => r.children[0])
      dom.draw(draw(1))
      byRole(dom.root, 'status').forEach((r, i) => expect(r.children[0]).toBe(first[i]))
      dom.draw(draw(2))
      byRole(dom.root, 'status').forEach((r, i) => {
        expect(r.textContent).toBe('Said.')
        expect(r.children[0], `region ${i} of ${name}`).not.toBe(first[i])
      })
    })
  }
})
