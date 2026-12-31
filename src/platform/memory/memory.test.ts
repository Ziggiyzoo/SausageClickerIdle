import { describe, expect, it, vi } from 'vitest'
import { createFakeClock } from './clock.ts'
import { createMemoryEntitlements } from './entitlements.ts'
import { createManualFrameScheduler } from './frames.ts'
import { createFakeLifecycle } from './lifecycle.ts'
import { createFakeSaveClaim } from './save-claim.ts'
import { createMemoryPlatform } from './index.ts'
import { createMemoryStorage } from './storage.ts'

describe('fake clock', () => {
  it('moves only when the test advances it', async () => {
    const clock = createFakeClock({ wall: 1_000, monotonic: 5 })
    await Promise.resolve()
    expect([clock.wallNow(), clock.monotonicNow()]).toEqual([1_000, 5])
    clock.advance(250)
    expect([clock.wallNow(), clock.monotonicNow()]).toEqual([1_250, 255])
  })

  it('moves the wall clock alone on setWall, as a system clock edit does', () => {
    const clock = createFakeClock({ wall: 1_000, monotonic: 5 })
    clock.setWall(10)
    expect([clock.wallNow(), clock.monotonicNow()]).toEqual([10, 5])
  })

  it('rejects advancing by a negative or non-finite amount', () => {
    const clock = createFakeClock()
    for (const bad of [-1, NaN, Infinity]) expect(() => clock.advance(bad)).toThrow(RangeError)
  })
})

describe('memory storage', () => {
  it('round-trips, reports missing keys as null and removes', async () => {
    const storage = createMemoryStorage()
    await expect(storage.read('k')).resolves.toBeNull()
    await storage.write('k', 'v')
    await expect(storage.read('k')).resolves.toBe('v')
    await storage.remove('k')
    await expect(storage.read('k')).resolves.toBeNull()
  })

  it('has stored the value synchronously, like the web adapter', () => {
    const storage = createMemoryStorage()
    void storage.write('k', 'v')
    expect(storage.dump()).toEqual({ k: 'v' })
  })

  it('does not treat prototype names as stored keys', async () => {
    const storage = createMemoryStorage()
    await expect(storage.read('constructor')).resolves.toBeNull()
    await expect(storage.read('__proto__')).resolves.toBeNull()
  })

  it('can be made to fail writes', async () => {
    const storage = createMemoryStorage()
    storage.failWrites(new Error('quota'))
    await expect(storage.write('k', 'v')).rejects.toThrow('quota')
    expect(storage.dump()).toEqual({})
  })

  // Story 7.2: the crash test needs a store that stops working part-way through a save.
  it('failAfter(n) stores the next n writes and rejects every later one without storing it', async () => {
    const storage = createMemoryStorage()
    storage.failAfter(2)
    await storage.write('a', '1')
    await storage.write('b', '2')
    await expect(storage.write('c', '3')).rejects.toThrow('storage failed')
    await expect(storage.write('a', 'changed')).rejects.toThrow('storage failed')
    expect(storage.dump()).toEqual({ a: '1', b: '2' })
    expect(storage.writeKeys()).toEqual(['a', 'b'])
  })

  it('failAfter(0) rejects the first write, and failAfter(undefined) restores normal writes', async () => {
    const storage = createMemoryStorage()
    storage.failAfter(0)
    await expect(storage.write('a', '1')).rejects.toThrow()
    storage.failAfter(undefined)
    await storage.write('a', '1')
    expect(storage.dump()).toEqual({ a: '1' })
  })

  it('failAfter counts from the call, not from the start of the store', async () => {
    const storage = createMemoryStorage()
    await storage.write('a', '1')
    storage.failAfter(1)
    await storage.write('b', '2')
    await expect(storage.write('c', '3')).rejects.toThrow()
    expect(storage.writeKeys()).toEqual(['a', 'b'])
  })

  it('can fail reads and removes, and stores nothing for a failed remove', async () => {
    const storage = createMemoryStorage()
    await storage.write('k', 'v')
    storage.failReads(new Error('unreadable'))
    await expect(storage.read('k')).rejects.toThrow('unreadable')
    storage.failReads(undefined)
    storage.failRemoves(new Error('locked'))
    await expect(storage.remove('k')).rejects.toThrow('locked')
    expect(storage.dump()).toEqual({ k: 'v' })
    storage.failRemoves(undefined)
    await storage.remove('k')
    expect(storage.dump()).toEqual({})
  })

  it('failWrites still applies after failAfter has not run out', async () => {
    const storage = createMemoryStorage()
    storage.failAfter(5)
    storage.failWrites(new Error('quota'))
    await expect(storage.write('k', 'v')).rejects.toThrow('quota')
  })
})

describe('fake lifecycle', () => {
  it('fires hidden, visible and pagehide callbacks and honors unsubscribe', () => {
    const lifecycle = createFakeLifecycle()
    const hidden = vi.fn()
    const visible = vi.fn()
    const pageHide = vi.fn()
    const off = lifecycle.onHidden(hidden)
    lifecycle.onVisible(visible)
    lifecycle.onPageHide(pageHide)
    lifecycle.hide()
    lifecycle.show()
    lifecycle.pageHide()
    expect([hidden, visible, pageHide].map((f) => f.mock.calls.length)).toEqual([1, 1, 1])
    off()
    lifecycle.hide()
    expect(hidden).toHaveBeenCalledTimes(1)
  })

  it('reports whether the page is hidden: visible at first, then as hide and show last left it', () => {
    const lifecycle = createFakeLifecycle()
    expect(lifecycle.isHidden()).toBe(false)
    lifecycle.hide()
    expect(lifecycle.isHidden()).toBe(true)
    lifecycle.show()
    expect(lifecycle.isHidden()).toBe(false)
  })

  it('can start hidden, as a tab opened in the background does', () => {
    expect(createFakeLifecycle({ hidden: true }).isHidden()).toBe(true)
  })
})

describe('fake save claim', () => {
  it('starts held, counts takes, and a take holds it again', () => {
    const claim = createFakeSaveClaim()
    expect(claim.held()).toBe(true)
    claim.takeElsewhereQuietly()
    expect(claim.held()).toBe(false)
    claim.take()
    expect(claim.held()).toBe(true)
    expect(claim.takes()).toBe(1)
  })

  it('tells subscribers of a takeover, already not held, and tells nobody of a quiet one', () => {
    const claim = createFakeSaveClaim()
    const heldWhenTold: boolean[] = []
    claim.onLost(() => heldWhenTold.push(claim.held()))
    claim.takeElsewhereQuietly()
    expect(heldWhenTold).toEqual([])
    claim.takeElsewhere()
    expect(heldWhenTold).toEqual([false])
  })

  it('skips a subscriber removed earlier in the same pass, and gives one function subscribed twice two subscriptions', () => {
    const claim = createFakeSaveClaim()
    const cb = vi.fn()
    let off = () => {}
    claim.onLost(() => off())
    off = claim.onLost(cb)
    claim.onLost(cb)
    claim.takeElsewhere()
    expect(cb).toHaveBeenCalledTimes(1)
  })

  it('runs every subscriber and rethrows the first error', () => {
    const claim = createFakeSaveClaim()
    const after = vi.fn()
    claim.onLost(() => {
      throw new Error('first')
    })
    claim.onLost(() => {
      throw new Error('second')
    })
    claim.onLost(after)
    expect(() => claim.takeElsewhere()).toThrow('first')
    expect(after).toHaveBeenCalledTimes(1)
  })
})

describe('manual frame scheduler', () => {
  it('runs requests only on tick, once each, with the given time', () => {
    const frames = createManualFrameScheduler()
    const cb = vi.fn()
    frames.request(cb)
    expect(cb).not.toHaveBeenCalled()
    frames.tick(16)
    frames.tick(32)
    expect(cb).toHaveBeenCalledTimes(1)
    expect(cb).toHaveBeenCalledWith(16)
  })

  it('skips cancelled requests and defers requests made during a tick', () => {
    const frames = createManualFrameScheduler()
    const cancelled = vi.fn()
    frames.cancel(frames.request(cancelled))
    const inner = vi.fn()
    frames.request(() => void frames.request(inner))
    frames.tick(1)
    expect(cancelled).not.toHaveBeenCalled()
    expect(inner).not.toHaveBeenCalled()
    expect(frames.pending()).toBe(1)
    frames.tick(2)
    expect(inner).toHaveBeenCalledWith(2)
  })
})

describe('manual frame scheduler, batch behavior', () => {
  it('does not run a request cancelled by an earlier callback in the same tick', () => {
    const frames = createManualFrameScheduler()
    const later = vi.fn()
    let laterHandle = 0
    frames.request(() => frames.cancel(laterHandle))
    laterHandle = frames.request(later)
    frames.tick(1)
    expect(later).not.toHaveBeenCalled()
  })

  it('runs the rest of the batch when a callback throws, then rethrows', () => {
    const frames = createManualFrameScheduler()
    const after = vi.fn()
    frames.request(() => {
      throw new Error('boom')
    })
    frames.request(after)
    expect(() => frames.tick(1)).toThrow('boom')
    expect(after).toHaveBeenCalledTimes(1)
  })
})

describe('fake clock and lifecycle validation', () => {
  it('rejects non-finite initial and setWall values', () => {
    expect(() => createFakeClock({ wall: NaN })).toThrow(RangeError)
    expect(() => createFakeClock({ monotonic: Infinity })).toThrow(RangeError)
    expect(() => createFakeClock().setWall(NaN)).toThrow(RangeError)
  })

  it('skips a subscriber removed by an earlier callback in the same pass', () => {
    const lifecycle = createFakeLifecycle()
    const second = vi.fn()
    let off = () => {}
    lifecycle.onHidden(() => off())
    off = lifecycle.onHidden(second)
    lifecycle.hide()
    expect(second).not.toHaveBeenCalled()
  })

  it('runs every subscriber and rethrows the first error when one throws', () => {
    const lifecycle = createFakeLifecycle()
    const after = vi.fn()
    lifecycle.onHidden(() => {
      throw new Error('boom')
    })
    lifecycle.onHidden(after)
    expect(() => lifecycle.hide()).toThrow('boom')
    expect(after).toHaveBeenCalledTimes(1)
  })

  it('ignores later changes to the restorable list', async () => {
    const list = ['a']
    const entitlements = createMemoryEntitlements({ restorable: list })
    list.push('b')
    await entitlements.restore()
    expect([entitlements.owned('a'), entitlements.owned('b')]).toEqual([true, false])
  })
})

describe('memory entitlements and platform', () => {
  it('owns only what the test grants, and restore grants what it was told to', async () => {
    const entitlements = createMemoryEntitlements({ restorable: ['no-ads'] })
    expect(entitlements.owned('no-ads')).toBe(false)
    expect(entitlements.owned('constructor')).toBe(false)
    await entitlements.restore()
    expect(entitlements.owned('no-ads')).toBe(true)
    entitlements.grant('starter')
    expect(entitlements.owned('starter')).toBe(true)
  })

  it('bundles the fakes with no ad provider and a working RngFactory', () => {
    const platform = createMemoryPlatform()
    expect(platform.ads).toBeUndefined()
    expect(platform.rng.fromSeed(1).snapshot()).toEqual(platform.rng.fromSeed(1).snapshot())
    expect(platform.rng.fromSeed(1).snapshot()).not.toEqual(platform.rng.fromSeed(2).snapshot())
  })
})
