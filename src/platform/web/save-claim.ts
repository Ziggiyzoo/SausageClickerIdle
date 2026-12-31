import type { SaveClaim } from '../../core/ports/index.ts'
import { browserStorage } from './storage.ts'
import type { WebStorageDeps } from './storage.ts'

// Beside the save keys, not inside the envelope: an export carries no claim, and no save schema changes.
export const SAVE_OWNER_KEY = 'sc:save:owner'

type StorageEventTarget = {
  addEventListener(type: 'storage', fn: (event: { readonly key: string | null }) => void): void
  removeEventListener(type: 'storage', fn: (event: { readonly key: string | null }) => void): void
}
export type WebSaveClaimDeps = {
  storage: Pick<WebStorageDeps['storage'], 'getItem' | 'setItem'>
  window: StorageEventTarget | undefined
  id: () => string
}

// Unique per page, not secret: any script of this origin can write the save keys anyway.
const randomId = (): string => {
  const words = new Uint32Array(4)
  if (typeof globalThis.crypto?.getRandomValues === 'function') globalThis.crypto.getRandomValues(words)
  else for (let i = 0; i < words.length; i++) words[i] = Math.floor(Math.random() * 2 ** 32)
  return Array.from(words, (word) => word.toString(16).padStart(8, '0')).join('')
}

// Other pages of this origin get a `storage` event for each write; the writing page does not. A frozen or cached page
// hears nothing, so `held` reads the key itself, and synchronously, since a `pagehide` save cannot wait.
export const createWebSaveClaim = ({
  storage = browserStorage(),
  window: target = globalThis.window,
  id = randomId,
}: Partial<WebSaveClaimDeps> = {}): SaveClaim => {
  // Null until a claim has been stored: a page whose claim storage refused keeps saving, as every page did before.
  let mine: string | null = null
  const held = (): boolean => {
    if (mine === null) return true
    let owner: string | null
    try {
      owner = storage.getItem(SAVE_OWNER_KEY)
    } catch {
      return true
    }
    // An absent key was removed with the rest of the site's data, not taken by a page.
    return owner === null || owner === mine
  }
  return {
    take: () => {
      const next = id()
      try {
        storage.setItem(SAVE_OWNER_KEY, next)
      } catch {
        mine = null
        return
      }
      mine = next
    },
    held,
    onLost: (cb) => {
      // Checked on subscribe, not construction: createWebPlatform builds this eagerly, also under node tests.
      if (target === undefined) throw new Error('web save claim needs window')
      const fn = (event: { readonly key: string | null }) => {
        if (event.key === SAVE_OWNER_KEY && !held()) cb()
      }
      target.addEventListener('storage', fn)
      return () => target.removeEventListener('storage', fn)
    },
  }
}
