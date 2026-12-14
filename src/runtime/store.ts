import type { Derived, GameState } from '../core/index.ts'

export type Snapshot = { readonly state: GameState; readonly derived: Derived }

export type Store = {
  getSnapshot(): Snapshot
  subscribe(listener: () => void): () => void
}

// Listeners read the new snapshot through getSnapshot, as useSyncExternalStore-style hooks do.
export const createSnapshotStore = (initial: Snapshot) => {
  let snapshot = initial
  const listeners = new Set<() => void>()
  const store: Store = {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      // Wrapped so subscribing one function twice gives two independent subscriptions.
      const entry = () => listener()
      listeners.add(entry)
      return () => void listeners.delete(entry)
    },
  }
  return {
    store,
    // A throwing listener must not starve the others; the first error is rethrown afterwards.
    publish: (next: Snapshot) => {
      snapshot = next
      let failure: { error: unknown } | undefined
      for (const listener of [...listeners]) {
        if (!listeners.has(listener)) continue
        try {
          listener()
        } catch (error) {
          failure ??= { error }
        }
      }
      if (failure !== undefined) throw failure.error
    },
  }
}
