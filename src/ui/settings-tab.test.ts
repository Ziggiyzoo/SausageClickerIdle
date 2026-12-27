// Story 10.3, AC 5: the Epic 7 settings, export, import and Copy diagnostics are in the Settings tab while a game runs, and stay
// where they were when there is no running game to hold a tab (a halted game, a failed load).
import { h } from 'preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { createSnapshotStore } from '../runtime/index.ts'
import { App } from './App.tsx'
import type { AppProps } from './App.tsx'
import { byRole, byTag, fire, installFakeDom, withAttr } from './fake-dom.testing.ts'
import type { FakeNode } from './fake-dom.testing.ts'
import { format } from './format/index.ts'
import { NO_PLAY } from './play.ts'
import type { GameView } from './useGame.ts'

const core = createCore(config)
let dom: ReturnType<typeof installFakeDom> | undefined
afterEach(() => dom?.dispose())

const settings: NonNullable<AppProps['settings']> = {
  settings: {
    numberFormat: 'named',
    buyAmount: 1,
    reducedMotion: false,
    sound: true,
    timing: 'standard',
    keyboardShortcuts: true,
  },
  bulkBuyUnlocked: false,
  examples: { named: '1.23 million', scientific: '1.23e6', logarithmic: 'e6.09' },
  examplesSaid: { named: '1.23 million', scientific: '1.23 times ten to the 6', logarithmic: 'ten to the 6.09' },
  relaxedScale: 2,
  notice: null,
  noticeSeq: 0,
  onNumberFormat: vi.fn(),
  onBuyAmount: vi.fn(),
  onReducedMotion: vi.fn(),
  onSound: vi.fn(),
  onTiming: vi.fn(),
  onKeyboardShortcuts: vi.fn(),
}
const transfer: NonNullable<AppProps['transfer']> = {
  exported: null,
  notice: null,
  noticeSeq: 0,
  onShow: vi.fn(),
  onCopy: vi.fn(),
  onDownload: vi.fn(),
  importView: { stage: 'form', error: null },
  onCheck: vi.fn(),
  onFile: vi.fn(),
  onConfirm: vi.fn(),
  onCancel: vi.fn(),
  onReload: vi.fn(),
}
const diagnostics: NonNullable<AppProps['diagnostics']> = { shown: null, notice: null, noticeSeq: 0, onCopy: vi.fn() }
const problems = { unexpected: false, saveFailing: false, onDismiss: vi.fn() }

const view = (): GameView => {
  const state = core.initialState(1)
  const { store } = createSnapshotStore({ state, derived: core.derive(state, core.context()) }, () => undefined)
  return {
    store,
    core,
    config,
    format: (value) => format(value, { numberFormat: 'named' }),
    keyboardShortcuts: () => true,
  }
}
const draw = (props: AppProps) => {
  dom = installFakeDom()
  dom.draw(h(App, { onShellError: () => {}, play: NO_PLAY, settings, transfer, diagnostics, problems, ...props }))
  return dom.root
}
const running = (): AppProps => ({ game: view() })
const headings = (node: FakeNode, tag: string) => byTag(node, tag).map((n) => n.textContent)
const SECTIONS = ['Preferences', 'Export your save', 'Import a save', 'Diagnostics']

describe('while a game runs', () => {
  it('keeps the settings, export, import and diagnostics out of the page until the Settings tab is opened', () => {
    const root = draw(running())
    const seen = [...headings(root, 'h2'), ...headings(root, 'h3')]
    for (const name of SECTIONS) expect(seen).not.toContain(name)
    expect(byTag(root, 'textarea')).toHaveLength(0)
    expect(root.textContent).not.toContain('Copy diagnostics')
    expect(root.textContent).not.toContain('Number format')
  })

  it('holds them in the Settings tab, as h3 sections under the tab heading', async () => {
    const root = draw(running())
    const tab = byRole(root, 'tab').find((t) => t.textContent === 'Settings')!
    fire(tab, 'click')
    await dom!.flush()
    const panel = byRole(root, 'tabpanel')[0]!
    expect(headings(panel, 'h2')).toEqual(['Settings'])
    expect(headings(panel, 'h3')).toEqual(SECTIONS)
    expect(panel.textContent).toContain('Number format')
    expect(byTag(panel, 'button').map((b) => b.textContent)).toEqual(
      expect.arrayContaining(['Show save text', 'Download save file', 'Check this save', 'Copy diagnostics']),
    )
    expect(withAttr(root, 'id', 'diagnostics-heading')).toHaveLength(1)
    expect(withAttr(root, 'id', 'settings-heading')).toHaveLength(1)
  })

  it('does not draw the import while the game has stopped, and keeps the rest', () => {
    const root = draw({ ...running(), problems: { ...problems, stopped: true } })
    expect(headings(root, 'h2')).toEqual(expect.arrayContaining(['Settings', 'Export your save', 'Diagnostics']))
    expect(headings(root, 'h2')).not.toContain('Import a save')
    expect(byRole(root, 'tab')).toHaveLength(0)
  })
})

describe('with no running game', () => {
  it('draws them where they were, as h2 sections, because there is no tab to hold them', () => {
    const root = draw({})
    expect(headings(root, 'h2')).toEqual(
      expect.arrayContaining(['Settings', 'Export your save', 'Import a save', 'Diagnostics']),
    )
    expect(headings(root, 'h3')).toEqual([])
  })
})
