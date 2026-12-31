import type { StorageAdapter } from '../../core/ports/index.ts'

export type WebStorageDeps = {
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  persist: (() => Promise<boolean>) | undefined
}

// Reading `localStorage` throws SecurityError when storage is blocked. Construction must not throw,
// so a blocked store becomes one whose every call rejects.
const blockedStorage = (): WebStorageDeps['storage'] => {
  const fail = (): never => {
    throw new Error('localStorage is unavailable')
  }
  return { getItem: fail, setItem: fail, removeItem: fail }
}

export const browserStorage = (): WebStorageDeps['storage'] => {
  try {
    return globalThis.localStorage ?? blockedStorage()
  } catch {
    return blockedStorage()
  }
}

const browserDeps = (): WebStorageDeps => ({
  storage: browserStorage(),
  persist: globalThis.navigator?.storage?.persist?.bind(globalThis.navigator.storage),
})

// Capacitor swaps this for Preferences or SQLite; the promise shape exists for that, not for the web.
export const createWebStorage = (deps: WebStorageDeps = browserDeps()): StorageAdapter => {
  let persistAsked = false
  // A synchronous throw (quota, privacy mode) becomes a rejection, so it cannot escape a `pagehide`
  // handler.
  const attempt = <T>(fn: () => T): Promise<T> => {
    try {
      return Promise.resolve(fn())
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error), { cause: error }))
    }
  }
  return {
    read: (key) => attempt(() => deps.storage.getItem(key)),
    // setItem must have run before this returns: pagehide handlers cannot await (architecture 5.2).
    write: (key, value) =>
      attempt(() => {
        deps.storage.setItem(key, value)
        if (!persistAsked) {
          persistAsked = true
          // A denied or unsupported request changes nothing the player can act on.
          try {
            deps.persist?.()?.catch(() => undefined)
          } catch {
            // ignored for the same reason
          }
        }
      }),
    remove: (key) => attempt(() => deps.storage.removeItem(key)),
  }
}
