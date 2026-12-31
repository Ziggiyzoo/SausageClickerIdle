// Fix one-tab-saves: the claim one page of the game holds on the save, against a fake localStorage and storage events.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SAVE_OWNER_KEY, createWebPlatform, createWebSaveClaim } from './index.ts'

type StorageListener = (event: { readonly key: string | null }) => void

const makeStorage = () => {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  }
}
const makeWindow = () => {
  const listeners = new Set<StorageListener>()
  return {
    addEventListener: (_type: 'storage', fn: StorageListener) => void listeners.add(fn),
    removeEventListener: (_type: 'storage', fn: StorageListener) => void listeners.delete(fn),
    // What another page's write looks like here: the browser never sends a page its own writes.
    fire: (key: string | null) => listeners.forEach((fn) => fn({ key })),
    count: () => listeners.size,
  }
}
const setup = () => {
  const storage = makeStorage()
  const window = makeWindow()
  let next = 0
  const claim = createWebSaveClaim({ storage, window, id: () => `page-${++next}` })
  return { storage, window, claim }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('take and held', () => {
  it('stores a new id for this page, and holds while the key still names it', () => {
    const { storage, claim } = setup()
    claim.take()
    expect(storage.data.get(SAVE_OWNER_KEY)).toBe('page-1')
    expect(claim.held()).toBe(true)
  })

  it('no longer holds once another page has written its own id', () => {
    const { storage, claim } = setup()
    claim.take()
    storage.data.set(SAVE_OWNER_KEY, 'another-page')
    expect(claim.held()).toBe(false)
  })

  it('holds again after a reload takes it afresh', () => {
    const { storage, claim } = setup()
    claim.take()
    storage.data.set(SAVE_OWNER_KEY, 'another-page')
    claim.take()
    expect(storage.data.get(SAVE_OWNER_KEY)).toBe('page-2')
    expect(claim.held()).toBe(true)
  })

  describe('fails open: a page saves as every page did before, rather than not at all', () => {
    it('before it is taken, whatever the key says', () => {
      const { storage, claim } = setup()
      storage.data.set(SAVE_OWNER_KEY, 'another-page')
      expect(claim.held()).toBe(true)
    })

    it('when storage refused the claim', () => {
      const { storage, claim } = setup()
      storage.setItem = () => {
        throw new Error('quota')
      }
      claim.take()
      storage.data.set(SAVE_OWNER_KEY, 'another-page')
      expect(claim.held()).toBe(true)
    })

    it('when a later take is refused, and the earlier claim is not kept', () => {
      const { storage, claim } = setup()
      claim.take()
      storage.setItem = () => {
        throw new Error('quota')
      }
      claim.take()
      storage.data.set(SAVE_OWNER_KEY, 'another-page')
      expect(claim.held()).toBe(true)
    })

    it('when the key cannot be read', () => {
      const { storage, claim } = setup()
      claim.take()
      storage.data.set(SAVE_OWNER_KEY, 'another-page')
      storage.getItem = () => {
        throw new Error('blocked')
      }
      expect(claim.held()).toBe(true)
    })

    it('when the key was removed with the rest of the site data', () => {
      const { storage, claim } = setup()
      claim.take()
      storage.data.delete(SAVE_OWNER_KEY)
      expect(claim.held()).toBe(true)
    })
  })
})

describe('onLost', () => {
  it('is told when another page writes its id to the key', () => {
    const { storage, window, claim } = setup()
    claim.take()
    const lost = vi.fn()
    claim.onLost(lost)
    storage.data.set(SAVE_OWNER_KEY, 'another-page')
    window.fire(SAVE_OWNER_KEY)
    expect(lost).toHaveBeenCalledTimes(1)
  })

  it('is not told for another key, for a cleared store, or for a key that still names this page', () => {
    const { storage, window, claim } = setup()
    claim.take()
    const lost = vi.fn()
    claim.onLost(lost)
    storage.data.set('sc:save:current', '{}')
    window.fire('sc:save:current')
    window.fire(SAVE_OWNER_KEY)
    storage.data.clear()
    window.fire(null)
    window.fire(SAVE_OWNER_KEY)
    expect(lost).not.toHaveBeenCalled()
  })

  it("reads nothing for another key's write: other pages write the save keys every 30 s", () => {
    const { storage, window, claim } = setup()
    claim.take()
    const lost = vi.fn()
    claim.onLost(lost)
    storage.data.set(SAVE_OWNER_KEY, 'another-page')
    const getItem = vi.spyOn(storage, 'getItem')
    window.fire('sc:save:current')
    expect(getItem).not.toHaveBeenCalled()
    expect(lost).not.toHaveBeenCalled()
  })

  it('is not told once unsubscribed', () => {
    const { storage, window, claim } = setup()
    claim.take()
    const lost = vi.fn()
    claim.onLost(lost)()
    expect(window.count()).toBe(0)
    storage.data.set(SAVE_OWNER_KEY, 'another-page')
    window.fire(SAVE_OWNER_KEY)
    expect(lost).not.toHaveBeenCalled()
  })

  it('needs a window to subscribe, but not to be built or asked', () => {
    const claim = createWebSaveClaim({ storage: makeStorage(), window: undefined, id: () => 'page' })
    claim.take()
    expect(claim.held()).toBe(true)
    expect(() => claim.onLost(() => {})).toThrow('web save claim needs window')
  })
})

describe('page ids', () => {
  const ids = () => {
    const storage = makeStorage()
    const read = () => {
      const claim = createWebSaveClaim({ storage, window: makeWindow() })
      claim.take()
      return storage.data.get(SAVE_OWNER_KEY)!
    }
    return [read(), read()]
  }

  it('are 128 random bits, different for each page', () => {
    const [first, second] = ids()
    expect(first).toMatch(/^[0-9a-f]{32}$/)
    expect(second).toMatch(/^[0-9a-f]{32}$/)
    expect(first).not.toBe(second)
  })

  it('fall back to Math.random where there is no crypto', () => {
    vi.stubGlobal('crypto', undefined)
    const [first, second] = ids()
    expect(first).toMatch(/^[0-9a-f]{32}$/)
    expect(first).not.toBe(second)
  })
})

describe('web platform', () => {
  it('keeps the claim in the injected store, beside the saves', () => {
    const storage = makeStorage()
    const platform = createWebPlatform({ storage })
    platform.saveClaim.take()
    expect(storage.data.get(SAVE_OWNER_KEY)).toMatch(/^[0-9a-f]{32}$/)
    expect(platform.saveClaim.held()).toBe(true)
  })
})
