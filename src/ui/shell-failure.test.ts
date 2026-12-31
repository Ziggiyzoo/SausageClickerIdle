// Story 10.1: what the player reads when the game stops or could not start, and which screen wins in App.
import { h } from 'preact'
import type { ComponentChildren, VNode } from 'preact'
import { describe, expect, it, vi } from 'vitest'
import { App } from './App.tsx'
import { NO_PLAY } from './play.ts'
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

// Fix one-tab-saves: what a page reads when a page of the game opened later has taken the save.
describe('the taken-over message', () => {
  const props = { ...base, stopped: true, superseded: true }
  it('is one alert that names the other tab or window, says this page will not save, and how to carry on here', () => {
    const tree = expand(h(Problems, props))
    expect(alerts(tree)).toHaveLength(1)
    expect(text(alerts(tree))).toBe(
      'This game was opened in another tab or window, which now saves it. This one has stopped and will not save again. ' +
        'Reload the page to carry on here from the latest save.',
    )
  })

  it('speaks of no error and points at no diagnostics, since nothing went wrong', () => {
    const said = text(expand(h(Problems, props)))
    expect(said).not.toMatch(/error|Copy diagnostics/i)
  })

  it('offers Reload, at least 44 px, outside the alert, and nothing to dismiss', () => {
    const onReload = vi.fn()
    const tree = expand(h(Problems, { ...props, unexpected: true, onReload }))
    const buttons = all(tree).filter((t) => t.type === 'button')
    expect(buttons.map((b) => text(b.children))).toEqual(['Reload'])
    expect(buttons[0]!.props.style).toMatchObject({ minHeight: '44px', minWidth: '44px' })
    expect(all(alerts(tree)).filter((t) => t.type === 'button')).toHaveLength(0)
    ;(buttons[0]!.props.onClick as () => void)()
    expect(onReload).toHaveBeenCalledTimes(1)
  })

  it("drops this page's own not-saved notice, which no longer matters, and keeps it for a game stopped by an error", () => {
    expect(text(expand(h(Problems, { ...props, saveFailing: true })))).not.toMatch(/could not be saved/)
    expect(alerts(expand(h(Problems, { ...props, saveFailing: true })))).toHaveLength(1)
    expect(text(expand(h(Problems, { ...base, stopped: true, saveFailing: true })))).toMatch(/could not be saved/)
  })
})

describe('diagnostics wording', () => {
  const props = { shown: null, notice: null, noticeSeq: 0, onCopy: () => {} }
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
        diagnostics: { shown: null, notice: null, noticeSeq: 0, onCopy: () => {} },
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
      const v = node as VNode<{ children?: ComponentChildren; settingsTab?: ComponentChildren }>
      if (typeof v.type === 'function') names.push(v.type.name)
      walk(v.props.children)
      // The Settings tab's content is a prop of the shell, not a child of it (Story 10.3).
      walk(v.props.settingsTab)
    }
    walk(vnode)
    expect(names).toContain('BootFailed')
    for (const part of ['Shell', 'Customer', 'OfflineOffers', 'MiniGameHost', 'Problems', 'Provider'])
      expect(names).not.toContain(part)
  })
})

// Story 10.2 (deferred entry, 10.1 review finding 17): after a halt the page must not offer controls that dispatch to a dead
// runtime, and the player needs a way out.
describe('a halted game', () => {
  it('offers a Reload button in the stopped alert when the page can reload', () => {
    const onReload = vi.fn()
    const tree = expand(h(Problems, { ...base, stopped: true, onReload }))
    const buttons = all(tree).filter((t) => t.type === 'button')
    expect(buttons.map((b) => text(b.children))).toEqual(['Reload'])
    ;(buttons[0]!.props.onClick as () => void)()
    expect(onReload).toHaveBeenCalledTimes(1)
  })

  it('keeps the Reload button outside the alert text, so the alert is only the error message', () => {
    const tree = expand(h(Problems, { ...base, stopped: true, onReload: () => {} }))
    const alert = alerts(tree)[0]!
    expect(all(alert.children).filter((t) => t.type === 'button')).toHaveLength(0)
  })

  const namesIn = (props: Parameters<typeof App>[0]) => {
    const names: string[] = []
    const walk = (node: ComponentChildren): void => {
      if (Array.isArray(node)) return node.forEach(walk)
      if (node === null || typeof node !== 'object') return
      const v = node as VNode<{ children?: ComponentChildren; settingsTab?: ComponentChildren }>
      if (typeof v.type === 'function') names.push(v.type.name)
      walk(v.props.children)
      // The Settings tab's content is a prop of the shell, not a child of it (Story 10.3).
      walk(v.props.settingsTab)
    }
    walk(App(props))
    return names
  }

  it('hides the shell, the customer, the offers, the mini-game and the import while it is stopped', () => {
    const never = {} as never
    const names = namesIn({
      game: never,
      customer: never,
      offlineOffers: never,
      miniGame: never,
      transfer: never,
      problems: { ...base, stopped: true },
    })
    expect(names).toContain('Problems')
    for (const part of ['Shell', 'Customer', 'OfflineOffers', 'MiniGameHost', 'ImportSave', 'Provider'])
      expect(names, part).not.toContain(part)
  })

  it('hides the game the same way when another page has taken the save', () => {
    const never = {} as never
    const names = namesIn({
      game: never,
      customer: never,
      offlineOffers: never,
      miniGame: never,
      transfer: never,
      problems: { ...base, stopped: true, superseded: true },
    })
    expect(names).toContain('Problems')
    for (const part of ['Shell', 'Customer', 'OfflineOffers', 'MiniGameHost', 'ImportSave', 'Provider'])
      expect(names, part).not.toContain(part)
  })

  it('still shows the diagnostics and the settings, which the stopped message points at', () => {
    const never = {} as never
    const names = namesIn({ game: never, settings: never, diagnostics: never, problems: { ...base, stopped: true } })
    expect(names).toContain('Diagnostics')
    expect(names).toContain('SettingsPanel')
  })

  it('shows the shell when the game is running, and the customer inside it, not beside it', () => {
    const never = {} as never
    const names = namesIn({
      game: never,
      customer: never,
      play: NO_PLAY,
      onShellError: () => {},
      problems: { ...base },
    })
    expect(names).toContain('Shell')
    expect(names).not.toContain('Customer')
  })

  it('draws the offers, the mini-game and the import while the game is running (the control for the stopped case)', () => {
    const never = {} as never
    const names = namesIn({
      game: never,
      customer: never,
      offlineOffers: never,
      miniGame: never,
      transfer: never,
      play: NO_PLAY,
      onShellError: () => {},
      problems: { ...base },
    })
    for (const part of ['OfflineOffers', 'MiniGameHost', 'ImportSave']) expect(names, part).toContain(part)
  })

  it('refuses a running game without the play screen or the shell error handler', () => {
    const never = {} as never
    expect(() => App({ game: never, onShellError: () => {} })).toThrow('A running game needs the play screen')
    expect(() => App({ game: never, play: NO_PLAY })).toThrow('A running game needs the shell error handler')
  })
})
