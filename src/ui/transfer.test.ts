// Story 7.4, AC 1, 3, 4, 5, 6 and WCAG 3.3.1, 3.3.3, 3.3.6: the export and import controls as plain components (no hooks;
// the caller owns the state). Playwright (tests/e2e/transfer.spec.ts) checks them in a real browser.
import { h } from 'preact'
import type { ComponentChildren, VNode } from 'preact'
import { describe, expect, it, vi } from 'vitest'
import { App } from './App.tsx'
import { ExportSave } from './ExportSave.tsx'
import { ImportSave } from './ImportSave.tsx'
import type { ImportSaveProps } from './ImportSave.tsx'
import { LoadFailed } from './LoadFailed.tsx'

type Tree = { type: string; props: Record<string, unknown>; children: Tree[] } | string
type El = Exclude<Tree, string>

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
const all = (trees: Tree[]): El[] => trees.flatMap((t) => (typeof t === 'string' ? [] : [t, ...all(t.children)]))
const byType = (trees: Tree[], type: string) => all(trees).filter((t) => t.type === type)
const buttons = (trees: Tree[]) => byType(trees, 'button')
const named = (trees: Tree[], pattern: RegExp) => buttons(trees).find((b) => pattern.test(text(b.children)))
const press = (el: El | undefined) => (el!.props.onClick as () => void)()

const preview = {
  dimension: 1,
  region: 'Village Fete',
  location: 'Parish Green',
  savedAt: Date.UTC(2026, 11, 19, 8, 5),
  gameVersion: '0.1.0',
}
const handlers = () => ({ onCheck: vi.fn(), onFile: vi.fn(), onConfirm: vi.fn(), onCancel: vi.fn(), onReload: vi.fn() })
const importing = (view: ImportSaveProps['view'], on = handlers()) => expand(h(ImportSave, { view, ...on }))

describe('ExportSave (AC 1)', () => {
  const exportHandlers = () => ({ onShow: vi.fn(), onCopy: vi.fn(), onDownload: vi.fn() })

  it('offers the text and the file as buttons with names that say what they do', () => {
    const on = exportHandlers()
    const tree = expand(h(ExportSave, { exported: null, notice: null, noticeSeq: 0, ...on }))
    press(named(tree, /show.*text/i))
    press(named(tree, /download.*file/i))
    expect(on.onShow).toHaveBeenCalledTimes(1)
    expect(on.onDownload).toHaveBeenCalledTimes(1)
    expect(byType(tree, 'textarea')).toHaveLength(0)
  })

  it('shows the text in a labeled read-only box once asked, with a copy button, and says it holds the whole save', () => {
    const on = exportHandlers()
    const tree = expand(h(ExportSave, { exported: 'SC1:abc', notice: null, noticeSeq: 0, ...on }))
    const [box] = byType(tree, 'textarea')
    expect(box!.props.readOnly).toBe(true)
    expect(box!.props.value).toBe('SC1:abc')
    const label = byType(tree, 'label').find((l) => l.props.htmlFor === box!.props.id)
    expect(label).toBeDefined()
    press(named(tree, /copy/i))
    expect(on.onCopy).toHaveBeenCalledTimes(1)
  })

  it('announces the result of copying as a status message', () => {
    const tree = expand(h(ExportSave, { exported: 'SC1:abc', notice: 'Copied.', noticeSeq: 1, ...exportHandlers() }))
    expect(all(tree).some((t) => t.props.role === 'status' && text(t.children) === 'Copied.')).toBe(true)
  })
})

describe('ImportSave, the form (AC 2, AC 4, WCAG 3.3.1, 3.3.3)', () => {
  it('has a labeled text box and a labeled file input, and a button to check', () => {
    const tree = importing({ stage: 'form', error: null })
    const [box] = byType(tree, 'textarea')
    const [file] = byType(tree, 'input')
    expect(file!.props.type).toBe('file')
    for (const control of [box!, file!]) {
      expect(byType(tree, 'label').some((l) => l.props.htmlFor === control.props.id)).toBe(true)
    }
    expect(buttons(tree).some((b) => /check/i.test(text(b.children)))).toBe(true)
    expect(all(tree).some((t) => t.props.role === 'alert')).toBe(false)
  })

  it('submitting hands the typed text to the checker and does not submit the page', () => {
    const on = handlers()
    const tree = importing({ stage: 'form', error: null }, on)
    const [form] = byType(tree, 'form')
    const preventDefault = vi.fn()
    ;(form!.props.onSubmit as (e: unknown) => void)({
      preventDefault,
      currentTarget: { elements: { namedItem: () => ({ value: 'SC1:abc' }) } },
    })
    expect(preventDefault).toHaveBeenCalled()
    expect(on.onCheck).toHaveBeenCalledWith('SC1:abc')
  })

  it('choosing a file hands the file to the caller', () => {
    const on = handlers()
    const tree = importing({ stage: 'form', error: null }, on)
    const [file] = byType(tree, 'input')
    const picked = { name: 'save.json' }
    const input = { files: [picked], value: 'C:\\fakepath\\save.json' }
    ;(file!.props.onChange as (e: unknown) => void)({ currentTarget: input })
    expect(on.onFile).toHaveBeenCalledWith(picked)
    // Cleared, so choosing the same file again fires another change.
    expect(input.value).toBe('')
    ;(file!.props.onChange as (e: unknown) => void)({ currentTarget: { files: [] } })
    expect(on.onFile).toHaveBeenCalledTimes(1)
  })

  it('names the error as an alert tied to the box that caused it', () => {
    const message = 'This is not a Sausage Clicker save. Copy the whole code again.'
    const tree = importing({ stage: 'form', error: message })
    const alert = all(tree).find((t) => t.props.role === 'alert')
    expect(text(alert!.children)).toContain(message)
    const [box] = byType(tree, 'textarea')
    expect(box!.props['aria-invalid']).toBe('true')
    expect(String(box!.props['aria-describedby'])).toContain(String(alert!.props.id))
  })
})

describe('ImportSave, the preview and the confirm step (AC 3, WCAG 3.3.6)', () => {
  it('shows dimension, location and when it was saved, and nothing is replaced by merely looking', () => {
    const on = handlers()
    const tree = importing({ stage: 'preview', preview, replaces: 'game' }, on)
    const words = text(tree)
    expect(words).toContain('Dimension')
    expect(words).toContain('Village Fete')
    expect(words).toContain('Parish Green')
    expect(words).toContain(new Date(preview.savedAt).toLocaleString())
    expect(words).toMatch(/copy of your current game is kept in your backups first/i)
    expect(words).not.toMatch(/as backup 1/i)
    expect(on.onConfirm).not.toHaveBeenCalled()
    expect(byType(tree, 'textarea')).toHaveLength(0)
  })

  it('only the replace button commits; the other button cancels', () => {
    const on = handlers()
    const tree = importing({ stage: 'preview', preview, replaces: 'game' }, on)
    expect(buttons(tree)).toHaveLength(2)
    press(named(tree, /no|keep|cancel/i))
    expect(on.onCancel).toHaveBeenCalledTimes(1)
    expect(on.onConfirm).not.toHaveBeenCalled()
    press(named(tree, /replace/i))
    expect(on.onConfirm).toHaveBeenCalledTimes(1)
  })

  it('on the failed screen it says the damaged saves are replaced and the current save text is copied to backup 1 first if it can be read', () => {
    const words = text(importing({ stage: 'preview', preview, replaces: 'saves' }))
    expect(words).toMatch(/replaces the saves listed above/i)
    expect(words).toMatch(/text of the current save is copied into backup 1 first, if it can be read,/i)
    expect(words).not.toMatch(/copy of your current game is kept/i)
  })

  // That it takes focus is checked in a browser (tests/e2e/transfer.spec.ts): a ref is not part of the tree read here.
  it('makes the question focusable by script, as the heading its section is named by', () => {
    const tree = importing({ stage: 'preview', preview, replaces: 'game' })
    const heading = all(tree).find((t) => t.type === 'h2')
    expect(heading!.props.tabIndex).toBe(-1)
    const section = all(tree).find((t) => t.type === 'section')
    expect(section!.props['aria-labelledby']).toBe(heading!.props.id)
  })

  it('shows a saved time that a Date cannot hold as words, not "Invalid Date"', () => {
    const words = text(importing({ stage: 'preview', preview: { ...preview, savedAt: 9e15 }, replaces: 'game' }))
    expect(words).toContain('an unknown time')
    expect(words).not.toContain('Invalid Date')
  })
})

describe('imported strings are text only (AC 5, ASVS 1.5.2, 3.2.2)', () => {
  const hostile = '<img src=x onerror=alert(1)>'

  it('puts an imported string in a text node, never in an attribute that parses markup', () => {
    const tree = importing({
      stage: 'preview',
      preview: { ...preview, region: hostile, location: hostile, gameVersion: hostile },
      replaces: 'game',
    })
    expect(text(tree)).toContain(hostile)
    expect(all(tree).filter((t) => t.type === 'img')).toHaveLength(0)
    for (const el of all(tree)) {
      expect(el.props).not.toHaveProperty('dangerouslySetInnerHTML')
      expect(el.props).not.toHaveProperty('innerHTML')
    }
  })

  it('shows an error message as text', () => {
    const tree = importing({ stage: 'form', error: hostile })
    expect(all(tree).filter((t) => t.type === 'img')).toHaveLength(0)
    expect(text(tree)).toContain(hostile)
  })
})

describe('ImportSave, working and stopped', () => {
  it('says it is working as a status, with no buttons to press twice', () => {
    const tree = importing({ stage: 'working' })
    expect(all(tree).some((t) => t.props.role === 'status')).toBe(true)
    expect(buttons(tree)).toHaveLength(0)
  })

  it('after a failed write says what happened and offers the reload', () => {
    const on = handlers()
    const tree = importing({ stage: 'stopped', message: 'The save could not be stored. Reload the page.' }, on)
    expect(all(tree).some((t) => t.props.role === 'alert')).toBe(true)
    press(named(tree, /reload/i))
    expect(on.onReload).toHaveBeenCalledTimes(1)
  })
})

describe('where the controls live (AC 6)', () => {
  const failure = { failures: [], confirming: false, onAskNewGame: vi.fn(), onCancel: vi.fn(), onNewGame: vi.fn() }

  it('the all-keys-failed screen carries the import control in its import slot', () => {
    const slot = h(ImportSave, { view: { stage: 'form', error: null }, ...handlers() })
    const tree = expand(h(LoadFailed, { ...failure, importSlot: slot }))
    expect(byType(tree, 'textarea')).toHaveLength(1)
    expect(text(tree)).toContain('could not be loaded')
  })

  it('the shell shows export and import next to the game', () => {
    const transfer = {
      exported: null,
      notice: null,
      noticeSeq: 0,
      onShow: vi.fn(),
      onCopy: vi.fn(),
      onDownload: vi.fn(),
      importView: { stage: 'form', error: null } as const,
      ...handlers(),
    }
    const tree = expand(h(App, { transfer }))
    expect(text(tree)).toContain('The shop is being built.')
    expect(named(tree, /download/i)).toBeDefined()
    expect(byType(tree, 'textarea')).toHaveLength(1)
  })
})
