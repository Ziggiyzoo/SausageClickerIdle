import type { Lifecycle } from '../../core/ports/index.ts'

export type FakeLifecycle = Lifecycle & { hide(): void; show(): void; pageHide(): void }

export const createFakeLifecycle = (): FakeLifecycle => {
  const sets = { hidden: new Set<() => void>(), visible: new Set<() => void>(), pageHide: new Set<() => void>() }
  const subscribe = (set: Set<() => void>, cb: () => void) => {
    // Wrapped so subscribing one function twice gives two independent subscriptions.
    const entry = () => cb()
    set.add(entry)
    return () => void set.delete(entry)
  }
  // Skips a subscriber removed by an earlier callback in the same pass, as removeEventListener does.
  const fire = (set: Set<() => void>) => [...set].forEach((cb) => set.has(cb) && cb())
  return {
    onHidden: (cb) => subscribe(sets.hidden, cb),
    onVisible: (cb) => subscribe(sets.visible, cb),
    onPageHide: (cb) => subscribe(sets.pageHide, cb),
    hide: () => fire(sets.hidden),
    show: () => fire(sets.visible),
    pageHide: () => fire(sets.pageHide),
  }
}
