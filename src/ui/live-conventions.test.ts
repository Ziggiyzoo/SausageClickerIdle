// Story 10.6, AC 3 (WCAG 4.1.3): the live-region conventions hold across the screens, not just in the one component. Every
// live region is a LiveRegion (`role="status"`), no screen writes `aria-live` itself, and `role="alert"` wraps error text
// only: never a heading, a list or a control.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { h } from 'preact'
import type { ComponentChildren, VNode } from 'preact'
import { describe, expect, it, vi } from 'vitest'
import { BootFailed } from './BootFailed.tsx'
import { ImportSave } from './ImportSave.tsx'
import type { ImportView } from './ImportSave.tsx'
import { LoadFailed } from './LoadFailed.tsx'
import { Problems } from './Problems.tsx'

type Tree = { type: string; props: Record<string, unknown>; children: Tree[] } | string
type El = Exclude<Tree, string>
const expand = (node: ComponentChildren): Tree[] => {
  if (node === null || node === undefined || typeof node === 'boolean') return []
  if (Array.isArray(node)) return node.flatMap(expand)
  if (typeof node === 'string' || typeof node === 'number') return [String(node)]
  const vnode = node as VNode<Record<string, unknown>>
  if (typeof vnode.type === 'function')
    return expand((vnode.type as (props: Record<string, unknown>) => ComponentChildren)(vnode.props))
  const { children, ...props } = vnode.props
  return [{ type: String(vnode.type), props, children: expand(children as ComponentChildren) }]
}
const all = (trees: Tree[]): El[] => trees.flatMap((t) => (typeof t === 'string' ? [] : [t, ...all(t.children)]))

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sources(join(dir, entry.name))
      : /\.tsx$/.test(entry.name) && !entry.name.endsWith('.test.tsx')
        ? [join(dir, entry.name)]
        : [],
  )

describe('the live-region conventions (Story 10.6, AC 3)', () => {
  it('writes no aria-live attribute in the screens or the debug panel: a live region is role="status"', () => {
    for (const file of [...sources('src/ui'), ...sources('src/debug')])
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/aria-live\s*=/)
  })

  it('writes role="status" only in LiveRegion (and in the debug panel, which owns its own status)', () => {
    for (const file of sources('src/ui')) {
      if (file.endsWith('LiveRegion.tsx')) continue
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/role\s*=\s*"status"/)
    }
  })

  const stages: ImportView[] = [
    { stage: 'form', error: null },
    { stage: 'form', error: 'That save is damaged.' },
    { stage: 'working' },
    { stage: 'stopped', message: 'The import stopped.' },
  ]
  const screens: [string, ComponentChildren][] = [
    [
      'Problems, everything wrong at once',
      h(Problems, { unexpected: true, saveFailing: true, stopped: true, onDismiss: vi.fn(), onReload: vi.fn() }),
    ],
    ['Problems, an unexpected error', h(Problems, { unexpected: true, saveFailing: false, onDismiss: vi.fn() })],
    ['BootFailed', h(BootFailed, { onReload: vi.fn() })],
    [
      'LoadFailed asking',
      h(LoadFailed, {
        failures: [{ slot: 'current', message: 'It could not be read.' }],
        confirming: false,
        onAskNewGame: vi.fn(),
        onCancel: vi.fn(),
        onNewGame: vi.fn(),
      }),
    ],
    [
      'LoadFailed confirming',
      h(LoadFailed, { failures: [], confirming: true, onAskNewGame: vi.fn(), onCancel: vi.fn(), onNewGame: vi.fn() }),
    ],
    ...stages.map((view): [string, ComponentChildren] => [
      `ImportSave ${view.stage}`,
      h(ImportSave, {
        view,
        onCheck: vi.fn(),
        onFile: vi.fn(),
        onConfirm: vi.fn(),
        onCancel: vi.fn(),
        onReload: vi.fn(),
      }),
    ]),
  ]

  it.each(screens)(
    '%s: every role="alert" wraps text only, never a heading, list, button or section',
    (_name, node) => {
      for (const alert of all(expand(node)).filter((e) => e.props.role === 'alert'))
        expect(
          alert.children.every((child) => typeof child === 'string'),
          JSON.stringify(alert.props),
        ).toBe(true)
    },
  )

  it('keeps the error text of LoadFailed in an alert, so it is announced when the screen appears', () => {
    const tree = expand(
      h(LoadFailed, { failures: [], confirming: false, onAskNewGame: vi.fn(), onCancel: vi.fn(), onNewGame: vi.fn() }),
    )
    const alerts = all(tree).filter((e) => e.props.role === 'alert')
    expect(alerts.length).toBe(1)
    expect(alerts[0]!.type).toBe('p')
  })

  it('has an alert on every screen that shows an error, so the wraps-text-only check above has something to check', () => {
    const counts = Object.fromEntries(
      screens.map(([name, node]) => [name, all(expand(node)).filter((e) => e.props.role === 'alert').length]),
    )
    for (const name of ['BootFailed', 'LoadFailed asking', 'LoadFailed confirming', 'Problems, an unexpected error'])
      expect(counts[name], name).toBeGreaterThanOrEqual(1)
  })

  it('puts the first failure into the alert, so its slot and message are announced and not only the generic words', () => {
    const tree = expand(
      h(LoadFailed, {
        failures: [
          { slot: 'current', message: 'It was written by a newer version.' },
          { slot: 1, message: 'It is damaged.' },
        ],
        confirming: false,
        onAskNewGame: vi.fn(),
        onCancel: vi.fn(),
        onNewGame: vi.fn(),
      }),
    )
    const alert = all(tree).find((e) => e.props.role === 'alert')!
    const words = (el: El): string => el.children.map((c) => (typeof c === 'string' ? c : words(c))).join('')
    expect(words(alert)).toContain('Current save: It was written by a newer version.')
    expect(words(alert)).not.toContain('It is damaged.')
  })

  it('says "Importing" in the status region while the import is written, and nothing in the other stages', () => {
    const textOf = (view: ImportView) =>
      all(
        expand(
          h(ImportSave, {
            view,
            onCheck: vi.fn(),
            onFile: vi.fn(),
            onConfirm: vi.fn(),
            onCancel: vi.fn(),
            onReload: vi.fn(),
          }),
        ),
      ).find((e) => e.props.role === 'status')!
    const words = (el: El): string => el.children.map((c) => (typeof c === 'string' ? c : words(c))).join('')
    expect(words(textOf({ stage: 'working' }))).toBe('Importing your save. Please wait.')
    expect(words(textOf({ stage: 'form', error: null }))).toBe('')
  })

  it('has exactly one alert where an error is shown, and none where none is', () => {
    const alertsIn = (node: ComponentChildren) => all(expand(node)).filter((e) => e.props.role === 'alert').length
    const noop = { onCheck: vi.fn(), onFile: vi.fn(), onConfirm: vi.fn(), onCancel: vi.fn(), onReload: vi.fn() }
    expect(alertsIn(h(ImportSave, { view: { stage: 'form', error: 'Bad.' }, ...noop }))).toBe(1)
    expect(alertsIn(h(ImportSave, { view: { stage: 'form', error: null }, ...noop }))).toBe(0)
    expect(alertsIn(h(ImportSave, { view: { stage: 'stopped', message: 'Stopped.' }, ...noop }))).toBe(1)
    expect(alertsIn(h(BootFailed, { onReload: vi.fn() }))).toBe(1)
    expect(alertsIn(h(Problems, { unexpected: false, saveFailing: false, onDismiss: vi.fn() }))).toBe(0)
  })

  it('draws the import progress status through a role="status" region that exists in every stage but "working" holds the words', () => {
    for (const view of stages) {
      const tree = expand(
        h(ImportSave, {
          view,
          onCheck: vi.fn(),
          onFile: vi.fn(),
          onConfirm: vi.fn(),
          onCancel: vi.fn(),
          onReload: vi.fn(),
        }),
      )
      expect(all(tree).filter((e) => e.props.role === 'status').length, view.stage).toBe(1)
    }
  })
})
