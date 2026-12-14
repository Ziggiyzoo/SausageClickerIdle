import type { StorageAdapter } from '../../core/ports/index.ts'

export type MemoryStorage = StorageAdapter & {
  /** A copy of everything stored, for assertions. */
  dump(): Record<string, string>
  failWrites(error: Error | undefined): void
}

export const createMemoryStorage = (): MemoryStorage => {
  // A Map, not an object, so keys such as `__proto__` and `constructor` are ordinary keys.
  const data = new Map<string, string>()
  let writeError: Error | undefined
  return {
    read: (key) => Promise.resolve(data.get(key) ?? null),
    // Stores before returning, like the web adapter, so tests catch code that relies on either.
    write: (key, value) => {
      if (writeError !== undefined) return Promise.reject(writeError)
      data.set(key, value)
      return Promise.resolve()
    },
    remove: (key) => {
      data.delete(key)
      return Promise.resolve()
    },
    dump: () => Object.fromEntries(data),
    failWrites: (error) => {
      writeError = error
    },
  }
}
