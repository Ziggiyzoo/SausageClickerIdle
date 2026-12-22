import type { StorageAdapter } from '../../core/ports/index.ts'

export type MemoryStorage = StorageAdapter & {
  /** A copy of everything stored, for assertions. */
  dump(): Record<string, string>
  failWrites(error: Error | undefined): void
  /** The next `n` writes store; every write after them rejects and stores nothing, as a process that died leaves it. */
  failAfter(n: number | undefined): void
  failReads(error: Error | undefined): void
  failRemoves(error: Error | undefined): void
  /** The keys of the writes that stored, in order. */
  writeKeys(): readonly string[]
}

export const createMemoryStorage = (): MemoryStorage => {
  // A Map, not an object, so keys such as `__proto__` and `constructor` are ordinary keys.
  const data = new Map<string, string>()
  const stored: string[] = []
  let writeError: Error | undefined
  let readError: Error | undefined
  let removeError: Error | undefined
  let writesLeft: number | undefined
  return {
    read: (key) => (readError === undefined ? Promise.resolve(data.get(key) ?? null) : Promise.reject(readError)),
    // Stores before returning, like the web adapter, so tests catch code that relies on either.
    write: (key, value) => {
      if (writeError !== undefined) return Promise.reject(writeError)
      if (writesLeft !== undefined) {
        if (writesLeft <= 0) return Promise.reject(new Error('storage failed after the allowed writes'))
        writesLeft--
      }
      data.set(key, value)
      stored.push(key)
      return Promise.resolve()
    },
    remove: (key) => {
      if (removeError !== undefined) return Promise.reject(removeError)
      data.delete(key)
      return Promise.resolve()
    },
    dump: () => Object.fromEntries(data),
    failWrites: (error) => {
      writeError = error
    },
    failAfter: (n) => {
      writesLeft = n
    },
    failReads: (error) => {
      readError = error
    },
    failRemoves: (error) => {
      removeError = error
    },
    writeKeys: () => [...stored],
  }
}
