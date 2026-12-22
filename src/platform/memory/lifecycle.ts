import type { Lifecycle } from '../../core/ports/index.ts'

export type FakeLifecycle = Lifecycle & { hide(): void; show(): void; pageHide(): void }

export const createFakeLifecycle = ({ hidden = false }: { hidden?: boolean } = {}): FakeLifecycle => {
  let isHidden = hidden
  const sets = { hidden: new Set<() => void>(), visible: new Set<() => void>(), pageHide: new Set<() => void>() }
  const subscribe = (set: Set<() => void>, cb: () => void) => {
    // Wrapped so subscribing one function twice gives two independent subscriptions.
    const entry = () => cb()
    set.add(entry)
    return () => void set.delete(entry)
  }
  // Skips a subscriber removed by an earlier callback in the same pass, as removeEventListener does.
  // Runs every subscriber and rethrows the first error, like the frame fakes.
  const fire = (set: Set<() => void>) => {
    let failure: { error: unknown } | undefined
    for (const cb of [...set]) {
      if (!set.has(cb)) continue
      try {
        cb()
      } catch (error) {
        failure ??= { error }
      }
    }
    if (failure !== undefined) throw failure.error
  }
  return {
    onHidden: (cb) => subscribe(sets.hidden, cb),
    onVisible: (cb) => subscribe(sets.visible, cb),
    onPageHide: (cb) => subscribe(sets.pageHide, cb),
    isHidden: () => isHidden,
    hide: () => {
      isHidden = true
      fire(sets.hidden)
    },
    show: () => {
      isHidden = false
      fire(sets.visible)
    },
    pageHide: () => fire(sets.pageHide),
  }
}
