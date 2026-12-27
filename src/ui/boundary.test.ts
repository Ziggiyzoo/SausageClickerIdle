// Story 10.2: a selector that throws during a store-driven re-render reaches the shell's error boundary, which tells the
// page, instead of the store swallowing the error as a listener error and leaving a stale screen.
import { h } from 'preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCore } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { config } from '../data/index.ts'
import { createSnapshotStore } from '../runtime/index.ts'
import { installFakeDom } from './fake-dom.testing.ts'
import { App } from './App.tsx'
import { NO_PLAY } from './play.ts'
import { ShellBoundary } from './ShellBoundary.tsx'
import { GameContext, useGame } from './useGame.ts'
import type { GameView } from './useGame.ts'

const core = createCore(config)
let dom: ReturnType<typeof installFakeDom> | undefined
afterEach(() => dom?.dispose())

const setup = () => {
  dom = installFakeDom()
  const state = core.initialState(1)
  const reported = vi.fn()
  const { store, publish } = createSnapshotStore({ state, derived: core.derive(state, core.context()) }, reported)
  const view = { store } as unknown as GameView
  const onError = vi.fn()
  const Fragile = () => {
    const time = useGame((s) => {
      if (s.state.time > 5) throw new Error('selector failed')
      return s.state.time
    })
    return h('p', null, `time ${time}`)
  }
  dom.draw(h(GameContext.Provider, { value: view }, h(ShellBoundary, { onError }, h(Fragile, null))))
  const move = async (next: Partial<GameState>) => {
    const moved = { ...store.getSnapshot().state, ...next }
    publish({ state: moved, derived: core.derive(moved, core.context()) })
    await dom!.flush()
  }
  return { root: dom.root, move, onError, reported }
}

describe('the shell error boundary', () => {
  it('draws its children while they render', async () => {
    const { root, onError } = setup()
    await dom!.flush()
    expect(root.textContent).toBe('time 0')
    expect(onError).not.toHaveBeenCalled()
  })

  it('catches a selector that throws on a store-driven re-render and tells the page once', async () => {
    const { root, move, onError, reported } = setup()
    await dom!.flush()
    await move({ time: 6 })
    expect(onError).toHaveBeenCalledTimes(1)
    expect((onError.mock.calls[0]![0] as Error).message).toBe('selector failed')
    // The error reaches the boundary, not the store's listener-error report.
    expect(reported).not.toHaveBeenCalled()
    expect(root.textContent).toBe('')
  })

  it('catches a component that throws on its first render', async () => {
    dom = installFakeDom()
    const onError = vi.fn()
    const Broken = () => {
      throw new Error('first render failed')
    }
    dom.draw(h(ShellBoundary, { onError }, h(Broken, null)))
    await dom.flush()
    expect(onError).toHaveBeenCalledTimes(1)
    expect(dom.root.textContent).toBe('')
  })
})

describe('the shell error boundary, several failures', () => {
  it('tells the page once, with the first error, when two children throw in one pass', async () => {
    dom = installFakeDom()
    const onError = vi.fn()
    const first = () => {
      throw new Error('first')
    }
    const second = () => {
      throw new Error('second')
    }
    dom.draw(h(ShellBoundary, { onError }, h(first, null), h(second, null)))
    await dom.flush()
    expect(onError).toHaveBeenCalledTimes(1)
    expect((onError.mock.calls[0]![0] as Error).message).toBe('first')
  })
})

describe('the boundary in App', () => {
  it('reaches the page through onShellError when a selector of the shell throws on a redraw', async () => {
    dom = installFakeDom()
    const state = core.initialState(1)
    const { store, publish } = createSnapshotStore({ state, derived: core.derive(state, core.context()) }, vi.fn())
    // The share bar's selector reads the rival's share: make it fail once time has moved.
    const failing = {
      ...core,
      rival: {
        ...core.rival,
        share: (s: GameState, ctx: Parameters<typeof core.rival.share>[1]) => {
          if (s.time > 5) throw new Error('share failed')
          return core.rival.share(s, ctx)
        },
      },
    } as typeof core
    const view = {
      store,
      core: failing,
      config,
      format: () => '',
      keyboardShortcuts: () => true,
    } as unknown as GameView
    const onShellError = vi.fn()
    dom.draw(h(App, { game: view, play: NO_PLAY, onShellError }))
    await dom.flush()
    expect(onShellError).not.toHaveBeenCalled()
    const moved = { ...store.getSnapshot().state, time: 6 }
    publish({ state: moved, derived: core.derive(moved, core.context()) })
    await dom.flush()
    expect(onShellError).toHaveBeenCalledTimes(1)
    expect((onShellError.mock.calls[0]![0] as Error).message).toBe('share failed')
  })
})
