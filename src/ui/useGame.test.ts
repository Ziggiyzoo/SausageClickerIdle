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
    dom = installFakeDom()
    const { store, publish } = createSnapshotStore(snap(1, 1), () => undefined)
    const Reader = () => h('p', null, String(useGame((s) => slice(s, 'a'))))
    const view = { store } as unknown as GameView
    // Drawn without `act`: the render is done and the effect that subscribes has not run yet.
    dom.drawQueued(h(GameContext.Provider, { value: view }, h(Reader, null)))
    expect(dom.root.textContent).toBe('1')
    publish(snap(5, 1))
    // Outside `act`, Preact runs the queued effect from a timer (about 35 ms when there is no requestAnimationFrame).
    await new Promise<void>((resolve) => setTimeout(resolve, 100))
    await dom.flush()
    expect(dom.root.textContent).toBe('5')
  })

  it('reads through the selector of its latest render, not its first', async () => {
    const { publish, text, store } = setup()
    await dom!.flush()
    const Reader = ({ which }: { which: keyof Fake }) => h('p', null, String(useGame((s) => slice(s, which))))
    const view = { store } as unknown as GameView
    dom!.draw(h(GameContext.Provider, { value: view }, h(Reader, { which: 'a' })))
    await dom!.flush()
    dom!.draw(h(GameContext.Provider, { value: view }, h(Reader, { which: 'b' })))
    await dom!.flush()
    expect(text()).toBe('1')
    // Only b changes: a selector kept from the first render would see nothing.
    publish(snap(1, 7))
    await dom!.flush()
    expect(text()).toBe('7')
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
  // The selected tab is UI-only state, and the hook itself is how every component reads the game.
  const ALLOWED = new Set(['ui/TabBar.tsx', 'ui/useGame.ts'])
  // Click Grill Master keeps the type of its latest press (issue #131), input handling and never game state. Only those two
  // lines are allowed, so any other state in that file still fails.
  const ALLOWED_LINES: Readonly<Record<string, readonly RegExp[]>> = {
    'ui/ClickArea.tsx': [/^import \{ useRef \} from 'preact\/hooks'$/m, /^ {2}const pressedBy = useRef\(''\)$/m],
  }
  // A heuristic: it catches the ways a component usually keeps state, not every way (a closure or a class would pass).
  const KEEPS_STATE = /\b(useState|useReducer|useRef|useMemo|useSignal)\b|^(let|var)\s/m
  const sources = (dir: URL): URL[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory()
        ? sources(new URL(`${entry.name}/`, dir))
        : /\.(ts|tsx)$/.test(entry.name) && !/\.test\.ts$|\.testing\.ts$/.test(entry.name)
          ? [new URL(entry.name, dir)]
          : [],
    )
  it('no source under src/ui keeps state of its own except the allowed UI-only ones', () => {
    const name = (file: URL) => file.pathname.split('/').slice(-2).join('/')
    const offenders = sources(new URL('.', import.meta.url))
      .filter((file) => !ALLOWED.has(name(file)))
      .filter((file) =>
        KEEPS_STATE.test(
          (ALLOWED_LINES[name(file)] ?? []).reduce((text, line) => text.replace(line, ''), readFileSync(file, 'utf8')),
        ),
      )
      .map((file) => file.pathname)
    expect(offenders).toEqual([])
  })
})
