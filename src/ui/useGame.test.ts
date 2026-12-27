// Story 10.1, AC 2: `useGame(selector)` re-renders a component only when its selected slice changes, and no component
// holds game state. The fake DOM stands in for a browser (src/ui/fake-dom.testing.ts).
import { readFileSync, readdirSync } from 'node:fs'
import { h } from 'preact'
import { afterEach, describe, expect, it } from 'vitest'
import type { Snapshot } from '../runtime/index.ts'
import { createSnapshotStore } from '../runtime/index.ts'
import { installFakeDom } from './fake-dom.testing.ts'
import { GameContext, useGame } from './useGame.ts'
import type { GameView } from './useGame.ts'

type Fake = { readonly a: number; readonly b: number }
const snap = (a: number, b: number): Snapshot => ({ state: { a, b }, derived: {} }) as unknown as Snapshot
const slice = (s: Snapshot, key: keyof Fake) => (s.state as unknown as Fake)[key]

let dom: ReturnType<typeof installFakeDom> | undefined
afterEach(() => dom?.dispose())

const setup = () => {
  dom = installFakeDom()
  const { store, publish } = createSnapshotStore(snap(1, 1), () => undefined)
  const renders = { a: 0, b: 0 }
  const Reader = ({ which }: { which: keyof Fake }) => {
    const value = useGame((s) => slice(s, which))
    renders[which]++
    return h('p', { id: which }, String(value))
  }
  const view = { store } as unknown as GameView
  dom.draw(h(GameContext.Provider, { value: view }, h(Reader, { which: 'a' }), h(Reader, { which: 'b' })))
  return { publish, renders, text: () => dom!.root.textContent, store }
}

describe('useGame', () => {
  it('re-renders only the components whose selected slice changed', async () => {
    const { publish, renders, text } = setup()
    await dom!.flush()
    expect(text()).toBe('11')
    const before = { ...renders }
    publish(snap(2, 1))
    await dom!.flush()
    expect(text()).toBe('21')
    expect(renders.a).toBe(before.a + 1)
    expect(renders.b).toBe(before.b)
  })

  it('does not re-render when a publish leaves every selected slice as it was', async () => {
    const { publish, renders } = setup()
    await dom!.flush()
    const before = { ...renders }
    publish(snap(1, 1))
    publish(snap(1, 1))
    await dom!.flush()
    expect(renders).toEqual(before)
  })

  it('reads a change published between its render and its subscription', async () => {
    const { publish, text } = setup()
    publish(snap(5, 1))
    await dom!.flush()
    expect(text()).toBe('51')
  })

  it('removes its subscription when the component unmounts', async () => {
    const { store } = setup()
    await dom!.flush()
    let listeners = 0
    const subscribe = store.subscribe.bind(store)
    store.subscribe = (listener) => {
      const off = subscribe(listener)
      listeners++
      return () => {
        listeners--
        off()
      }
    }
    // A fresh mount through the same store, so the wrapped subscribe is the one used.
    dom!.draw(null)
    const view = { store } as unknown as GameView
    const Reader = () => (useGame((s) => slice(s, 'a')), h('p', null))
    dom!.draw(h(GameContext.Provider, { value: view }, h(Reader, null)))
    await dom!.flush()
    expect(listeners).toBe(1)
    dom!.draw(null)
    await dom!.flush()
    expect(listeners).toBe(0)
  })
})

describe('no component holds game state', () => {
  // The selected tab is the one piece of UI state, and the hook itself is how every component reads the game.
  const ALLOWED = new Set(['TabBar.tsx', 'useGame.ts'])
  const sources = (dir: URL): URL[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory()
        ? sources(new URL(`${entry.name}/`, dir))
        : /\.(ts|tsx)$/.test(entry.name) && !/\.test\.ts$|\.testing\.ts$/.test(entry.name)
          ? [new URL(entry.name, dir)]
          : [],
    )
  it('no source under src/ui keeps state of its own except the allowed UI-only ones', () => {
    const offenders = sources(new URL('.', import.meta.url))
      .filter((file) => !ALLOWED.has(file.pathname.split('/').at(-1)!))
      .filter((file) => /\b(useState|useReducer)\b/.test(readFileSync(file, 'utf8')))
      .map((file) => file.pathname)
    expect(offenders).toEqual([])
  })
})
