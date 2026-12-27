// Story 10.6 (deferred entry from Story 8.5): the redraw that shows the Buy amount control the moment bulk-buy unlocks had no
// test, because every test started from a game that already held the unlock.
import { describe, expect, it, vi } from 'vitest'
import { watchBulkBuy } from './bulk-buy-watcher.ts'

const fake = () => {
  const listeners = new Set<() => void>()
  return {
    store: {
      subscribe: (l: () => void) => {
        listeners.add(l)
        return () => void listeners.delete(l)
      },
    },
    publish: () => listeners.forEach((l) => l()),
    count: () => listeners.size,
  }
}

describe('watching the bulk-buy unlock (Story 10.6)', () => {
  it('redraws when the unlock arrives, once, and not for a publish that changes nothing', () => {
    const { store, publish } = fake()
    let unlocked = false
    const redraw = vi.fn()
    watchBulkBuy({ store, unlocked: () => unlocked, redraw })
    publish()
    expect(redraw).not.toHaveBeenCalled()
    unlocked = true
    publish()
    publish()
    expect(redraw).toHaveBeenCalledTimes(1)
  })

  it('redraws again if the unlock goes away (a new game or an import replaced the state)', () => {
    const { store, publish } = fake()
    let unlocked = true
    const redraw = vi.fn()
    watchBulkBuy({ store, unlocked: () => unlocked, redraw })
    unlocked = false
    publish()
    expect(redraw).toHaveBeenCalledTimes(1)
  })

  it('stops listening when told to', () => {
    const { store, publish, count } = fake()
    let unlocked = false
    const redraw = vi.fn()
    const stop = watchBulkBuy({ store, unlocked: () => unlocked, redraw })
    stop()
    expect(count()).toBe(0)
    unlocked = true
    publish()
    expect(redraw).not.toHaveBeenCalled()
  })
})
