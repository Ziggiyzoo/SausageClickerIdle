import type { Derived, GameState } from '../core/index.ts'

export type Snapshot = { readonly state: GameState; readonly derived: Derived }

export type Store = {
  getSnapshot(): Snapshot
  subscribe(listener: () => void): () => void
}

// Listeners read the new snapshot through getSnapshot, as useSyncExternalStore-style hooks do.
export const createSnapshotStore = (initial: Snapshot, reportError: (error: unknown) => void) => {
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
    // A throwing listener is reported, not rethrown: by now the snapshot is already published, so
    // an exception would tell a dispatch caller that an applied action failed.
    publish: (next: Snapshot) => {
      snapshot = next
      for (const listener of [...listeners]) {
        if (!listeners.has(listener)) continue
        try {
          listener()
        } catch (error) {
          reportError(error)
        }
      }
    },
  }
}
