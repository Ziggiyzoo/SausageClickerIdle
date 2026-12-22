import type { Lifecycle } from '../../core/ports/index.ts'

type Target = {
  addEventListener(type: string, fn: () => void): void
  removeEventListener(type: string, fn: () => void): void
}
export type WebLifecycleDeps = {
  document: Target & { readonly visibilityState: string }
  window: Target
}

export const createWebLifecycle = (
  deps: WebLifecycleDeps = { document: globalThis.document, window: globalThis.window },
): Lifecycle => {
  // Checked on subscribe, not construction: createWebPlatform builds this eagerly, also under node tests.
  const listen = (target: Target | undefined, type: string, fn: () => void) => {
    if (target === undefined) throw new Error('web lifecycle needs document and window')
    target.addEventListener(type, fn)
    return () => target.removeEventListener(type, fn)
  }
  const onVisibility = (state: 'hidden' | 'visible', cb: () => void) =>
    listen(deps.document, 'visibilitychange', () => {
      if ((deps.document.visibilityState === 'hidden') === (state === 'hidden')) cb()
    })
  return {
    onHidden: (cb) => onVisibility('hidden', cb),
    onVisible: (cb) => onVisibility('visible', cb),
    onPageHide: (cb) => listen(deps.window, 'pagehide', cb),
    isHidden: () => {
      if (deps.document === undefined) throw new Error('web lifecycle needs document and window')
      return deps.document.visibilityState === 'hidden'
    },
  }
}
