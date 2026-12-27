import { createContext } from 'preact'
import { useContext, useEffect, useReducer, useRef } from 'preact/hooks'
import type { Big } from '../core/big/index.ts'
import type { Core } from '../core/index.ts'
import type { GameConfig } from '../core/config/index.ts'
import type { Snapshot, Store } from '../runtime/index.ts'

// What the shell gives every component under it. The store is the only source of game state; `format` already holds the
// player's number format.
export type GameView = {
  readonly store: Store
  readonly core: Core
  readonly config: GameConfig
  readonly format: (value: Big) => string
}

export const GameContext = createContext<GameView | null>(null)

export const useGameView = (): GameView => {
  const view = useContext(GameContext)
  if (view === null) throw new Error('useGame needs a GameContext.Provider above it')
  return view
}

// Subscribes with useSyncExternalStore semantics (architecture 7.3; a hook on Preact's own hooks, no `compat`). The component
// re-renders only when what the selector returns changes under `Object.is`, so a selector returns a primitive or a value
// that keeps its identity until it really changes. No component keeps game state of its own.
export function useGame<T>(selector: (snapshot: Snapshot) => T): T {
  const { store } = useGameView()
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  const selected = selector(store.getSnapshot())
  // The listener compares against what this component last drew, and calls the latest selector, not the first.
  const latest = useRef({ selector, selected })
  latest.current = { selector, selected }
  useEffect(() => {
    const check = () => {
      if (!Object.is(latest.current.selector(store.getSnapshot()), latest.current.selected)) rerender(0)
    }
    // A publish between the render and this subscription would otherwise be missed.
    check()
    return store.subscribe(check)
  }, [store])
  return selected
}
