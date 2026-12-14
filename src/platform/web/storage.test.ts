import { describe, expect, it, vi } from 'vitest'
import { createWebStorage } from './storage.ts'

const makeBacking = () => {
  const data = new Map<string, string>()
  return {
    data,
    getItem: vi.fn((k: string) => data.get(k) ?? null),
    setItem: vi.fn((k: string, v: string) => void data.set(k, v)),
    removeItem: vi.fn((k: string) => void data.delete(k)),
  }
}

describe('web StorageAdapter', () => {
  it('has run setItem synchronously before write returns its promise', async () => {
    const backing = makeBacking()
    const storage = createWebStorage({ storage: backing, persist: () => Promise.resolve(true) })
    const promise = storage.write('k', 'v')
    expect(backing.setItem).toHaveBeenCalledWith('k', 'v')
    expect(backing.data.get('k')).toBe('v')
    await expect(promise).resolves.toBeUndefined()
  })

  it('calls persist once however many writes happen', async () => {
    const backing = makeBacking()
    const persist = vi.fn(() => Promise.resolve(true))
    const storage = createWebStorage({ storage: backing, persist })
    await storage.write('a', '1')
    await storage.write('b', '2')
    await storage.write('c', '3')
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('ignores a rejecting, throwing or missing persist', async () => {
    for (const persist of [
      () => Promise.reject(new Error('denied')),
      () => {
        throw new Error('boom')
      },
      undefined,
    ]) {
      const storage = createWebStorage({ storage: makeBacking(), persist })
      await expect(storage.write('k', 'v')).resolves.toBeUndefined()
    }
  })

  it('returns a rejected promise, not a sync throw, when setItem fails', async () => {
    const backing = makeBacking()
    const quota = new Error('quota')
    backing.setItem.mockImplementation(() => {
      throw quota
    })
    const storage = createWebStorage({ storage: backing, persist: () => Promise.resolve(true) })
    let promise: Promise<void> | undefined
    expect(() => {
      promise = storage.write('k', 'v')
    }).not.toThrow()
    await expect(promise).rejects.toBe(quota)
  })

  it('reads null for a missing key, the value for a present one, and removes', async () => {
    const storage = createWebStorage({ storage: makeBacking(), persist: undefined })
    await expect(storage.read('nope')).resolves.toBeNull()
    await storage.write('k', 'v')
    await expect(storage.read('k')).resolves.toBe('v')
    await storage.remove('k')
    await expect(storage.read('k')).resolves.toBeNull()
  })

  it('rejects instead of throwing when read or remove fail', async () => {
    const backing = makeBacking()
    backing.getItem.mockImplementation(() => {
      throw new Error('denied')
    })
    backing.removeItem.mockImplementation(() => {
      throw new Error('denied')
    })
    const storage = createWebStorage({ storage: backing, persist: undefined })
    await expect(storage.read('k')).rejects.toThrow('denied')
    await expect(storage.remove('k')).rejects.toThrow('denied')
  })

  it('keeps the thrown value as the cause when it is not an Error', async () => {
    const backing = makeBacking()
    backing.setItem.mockImplementation(() => {
      throw 'quota'
    })
    const storage = createWebStorage({ storage: backing, persist: undefined })
    await expect(storage.write('k', 'v')).rejects.toMatchObject({ cause: 'quota' })
  })

  it('constructs with default deps even when localStorage access throws, and rejects on use', async () => {
    vi.stubGlobal('localStorage', undefined)
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get: () => {
        throw new Error('SecurityError')
      },
    })
    try {
      const storage = createWebStorage()
      await expect(storage.read('k')).rejects.toThrow('unavailable')
      await expect(storage.write('k', 'v')).rejects.toThrow('unavailable')
    } finally {
      Reflect.deleteProperty(globalThis, 'localStorage')
      vi.unstubAllGlobals()
    }
  })
})
