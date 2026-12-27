import { createContext } from 'preact'
import { useContext, useEffect, useReducer, useRef } from 'preact/hooks'
import type { Big } from '../core/big/index.ts'
import type { BuyAmount, Core } from '../core/index.ts'
import type { GameConfig } from '../core/config/index.ts'
import type { Snapshot, Store } from '../runtime/index.ts'

// `format` already holds the player's number format, so no component reads the setting.
export type GameView = {
  readonly store: Store
  readonly core: Core
  readonly config: GameConfig
  readonly format: (value: Big) => string
  // The same figure as words a screen reader can read (`formatSpoken`). Absent means the written form is read as it is.
  readonly say?: (value: Big) => string
  // What a press of Buy buys: the stored amount once bulk-buy is unlocked, else 1 (`effectiveBuyAmount`). Absent means 1.
  readonly buyAmount?: () => BuyAmount
  // Required, so a view cannot leave the shortcuts on by accident: the default lives in the settings, not here.
  readonly keyboardShortcuts: () => boolean
}

export const GameContext = createContext<GameView | null>(null)

export const useGameView = (): GameView => {
  const view = useContext(GameContext)
  if (view === null) throw new Error('useGame needs a GameContext.Provider above it')
  return view
}

// What a figure reads as: its words when the view has them (Story 10.6).
export const useSay = (): ((value: Big) => string) => {
  const view = useGameView()
  return view.say ?? view.format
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
      let next: T
      try {
        next = latest.current.selector(store.getSnapshot())
      } catch {
        // A selector that throws here would only be reported as a listener error and leave this component stale. Drawing
        // again makes it throw inside Preact's render, where the shell's error boundary catches it (Story 10.2).
        rerender(0)
        return
      }
      if (!Object.is(next, latest.current.selected)) rerender(0)
    }
    // A publish between the render and this subscription would otherwise be missed.
    check()
    return store.subscribe(check)
  }, [store])
  return selected
}
