import { describe, expect, it, vi } from 'vitest'
import { createWebClock } from './clock.ts'
import { createWebEntitlements } from './entitlements.ts'
import { createWebFrameScheduler } from './frames.ts'
import { createWebLifecycle } from './lifecycle.ts'
import { createWebPlatform } from './index.ts'
import { createWebRngFactory } from './rng.ts'

type Listener = () => void
const makeTarget = () => {
  const listeners = new Map<string, Set<Listener>>()
  return {
    visibilityState: 'visible' as 'visible' | 'hidden',
    addEventListener: (type: string, fn: Listener) => {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type)!.add(fn)
    },
    removeEventListener: (type: string, fn: Listener) => void listeners.get(type)?.delete(fn),
    fire: (type: string) => listeners.get(type)?.forEach((fn) => fn()),
    count: (type: string) => listeners.get(type)?.size ?? 0,
  }
}

describe('web platform bundle', () => {
  it('registers no ad provider and owns no SKU', async () => {
    const platform = createWebPlatform({
      storage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
    })
    expect(platform.ads).toBeUndefined()
    expect(Object.hasOwn(platform, 'ads')).toBe(false)
    for (const sku of ['no-ads', 'starter-pack', '', 'constructor', '__proto__']) {
      expect(platform.entitlements.owned(sku)).toBe(false)
    }
    await expect(platform.entitlements.restore()).resolves.toBeUndefined()
  })
})

describe('web platform storage override', () => {
  it('writes and reads through the injected store', async () => {
    const data = new Map<string, string>()
    const platform = createWebPlatform({
      storage: {
        getItem: (key) => data.get(key) ?? null,
        setItem: (key, value) => void data.set(key, value),
        removeItem: (key) => void data.delete(key),
      },
    })
    await platform.storage.write('k', 'v')
    expect(data.get('k')).toBe('v')
    await expect(platform.storage.read('k')).resolves.toBe('v')
    await platform.storage.remove('k')
    expect(data.has('k')).toBe(false)
  })
})

describe('web entitlements', () => {
  it('owns nothing', () => {
    expect(createWebEntitlements().owned('anything')).toBe(false)
  })
})

describe('web clock', () => {
  it('reads wall and monotonic time from the injected sources', () => {
    const clock = createWebClock({ wallNow: () => 1_700_000_000_000, monotonicNow: () => 42.5 })
    expect(clock.wallNow()).toBe(1_700_000_000_000)
    expect(clock.monotonicNow()).toBe(42.5)
  })
})

describe('web RngFactory', () => {
  it('seeds the same streams for the same seed', () => {
    const factory = createWebRngFactory()
    expect(factory.fromSeed(7).snapshot()).toEqual(factory.fromSeed(7).snapshot())
    expect(factory.fromSeed(7).snapshot()).not.toEqual(factory.fromSeed(8).snapshot())
  })
})

describe('web lifecycle', () => {
  it('maps visibility changes and pagehide to the callbacks', () => {
    const doc = makeTarget()
    const win = makeTarget()
    const lifecycle = createWebLifecycle({ document: doc, window: win })
    const hidden = vi.fn()
    const visible = vi.fn()
    const pageHide = vi.fn()
    lifecycle.onHidden(hidden)
    lifecycle.onVisible(visible)
    lifecycle.onPageHide(pageHide)

    doc.visibilityState = 'hidden'
    doc.fire('visibilitychange')
    expect([hidden.mock.calls.length, visible.mock.calls.length]).toEqual([1, 0])

    doc.visibilityState = 'visible'
    doc.fire('visibilitychange')
    expect([hidden.mock.calls.length, visible.mock.calls.length]).toEqual([1, 1])

    win.fire('pagehide')
    expect(pageHide).toHaveBeenCalledTimes(1)
  })

  it('reads the current visibility from the document, for a game that starts in a background tab', () => {
    const doc = makeTarget()
    const lifecycle = createWebLifecycle({ document: doc, window: makeTarget() })
    doc.visibilityState = 'hidden'
    expect(lifecycle.isHidden()).toBe(true)
    doc.visibilityState = 'visible'
    expect(lifecycle.isHidden()).toBe(false)
  })

  it('stops calling after unsubscribe and removes its listener', () => {
    const doc = makeTarget()
    const win = makeTarget()
    const lifecycle = createWebLifecycle({ document: doc, window: win })
    const hidden = vi.fn()
    const off = lifecycle.onHidden(hidden)
    const offPage = lifecycle.onPageHide(() => undefined)
    off()
    offPage()
    doc.visibilityState = 'hidden'
    doc.fire('visibilitychange')
    expect(hidden).not.toHaveBeenCalled()
    expect(doc.count('visibilitychange')).toBe(0)
    expect(win.count('pagehide')).toBe(0)
  })
})

describe('web FrameScheduler', () => {
  it('uses requestAnimationFrame and passes the timestamp', () => {
    const raf = vi.fn<(cb: (t: number) => void) => number>(() => 11)
    const caf = vi.fn()
    const frames = createWebFrameScheduler({ requestAnimationFrame: raf, cancelAnimationFrame: caf })
    const cb = vi.fn()
    const handle = frames.request(cb)
    raf.mock.calls[0]![0](16.7)
    expect(cb).toHaveBeenCalledWith(16.7)
    frames.cancel(handle)
    expect(caf).toHaveBeenCalledWith(11)
  })

  it('falls back to an interval when requestAnimationFrame is absent, and runs each request once', () => {
    vi.useFakeTimers()
    try {
      let now = 0
      const frames = createWebFrameScheduler({
        now: () => now,
        setInterval: (fn, ms) => setInterval(fn, ms) as unknown as number,
        clearInterval: (id) => clearInterval(id),
      })
      const cb = vi.fn()
      frames.request(cb)
      now = 16
      vi.advanceTimersByTime(16)
      expect(cb).toHaveBeenCalledTimes(1)
      expect(cb).toHaveBeenCalledWith(16)
      vi.advanceTimersByTime(100)
      expect(cb).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('releases the interval timer when the last pending request is cancelled', () => {
    vi.useFakeTimers()
    try {
      const frames = createWebFrameScheduler({
        now: () => 0,
        setInterval: (fn, ms) => setInterval(fn, ms) as unknown as number,
        clearInterval: (id) => clearInterval(id),
      })
      const a = frames.request(() => undefined)
      const b = frames.request(() => undefined)
      expect(vi.getTimerCount()).toBe(1)
      frames.cancel(a)
      expect(vi.getTimerCount()).toBe(1)
      frames.cancel(b)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('never runs a cancelled fallback request', () => {
    vi.useFakeTimers()
    try {
      const frames = createWebFrameScheduler({
        now: () => 0,
        setInterval: (fn, ms) => setInterval(fn, ms) as unknown as number,
        clearInterval: (id) => clearInterval(id),
      })
      const cb = vi.fn()
      frames.cancel(frames.request(cb))
      vi.advanceTimersByTime(1000)
      expect(cb).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('lets a callback request the next frame without losing it', () => {
    vi.useFakeTimers()
    try {
      const frames = createWebFrameScheduler({
        now: () => 0,
        setInterval: (fn, ms) => setInterval(fn, ms) as unknown as number,
        clearInterval: (id) => clearInterval(id),
      })
      const second = vi.fn()
      frames.request(() => void frames.request(second))
      vi.advanceTimersByTime(100)
      expect(second).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('web adapter construction guards', () => {
  it('rejects requestAnimationFrame without cancelAnimationFrame', () => {
    expect(() => createWebFrameScheduler({ requestAnimationFrame: () => 1 })).toThrow(/cancelAnimationFrame/)
  })

  it('names the missing global when document or window is absent', () => {
    const lifecycle = createWebLifecycle({ document: undefined, window: undefined } as never)
    expect(() => lifecycle.onHidden(() => undefined)).toThrow(/document and window/)
    expect(() => lifecycle.onPageHide(() => undefined)).toThrow(/document and window/)
    expect(() => lifecycle.isHidden()).toThrow(/document and window/)
  })
})

describe('web FrameScheduler fallback, failure paths', () => {
  it('stops the timer and rethrows when now() throws', () => {
    vi.useFakeTimers()
    try {
      const frames = createWebFrameScheduler({
        now: () => {
          throw new Error('no clock')
        },
        setInterval: (fn, ms) => setInterval(fn, ms) as unknown as number,
        clearInterval: (id) => clearInterval(id),
      })
      frames.request(() => undefined)
      expect(() => vi.advanceTimersByTime(16)).toThrow('no clock')
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('drops the request when starting the timer throws', () => {
    const frames = createWebFrameScheduler({
      now: () => 0,
      setInterval: () => {
        throw new Error('no timers')
      },
      clearInterval: () => undefined,
    })
    expect(() => frames.request(() => undefined)).toThrow('no timers')
  })
})

describe('web FrameScheduler fallback, batch behavior', () => {
  const make = () =>
    createWebFrameScheduler({
      now: () => 0,
      setInterval: (fn, ms) => setInterval(fn, ms) as unknown as number,
      clearInterval: (id) => clearInterval(id),
    })

  it('does not run a request cancelled by an earlier callback in the same batch', () => {
    vi.useFakeTimers()
    try {
      const frames = make()
      const later = vi.fn()
      let laterHandle = 0
      frames.request(() => frames.cancel(laterHandle))
      laterHandle = frames.request(later)
      vi.advanceTimersByTime(100)
      expect(later).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('runs the rest of the batch and stops the timer when a callback throws', () => {
    vi.useFakeTimers()
    try {
      const frames = make()
      const after = vi.fn()
      frames.request(() => {
        throw new Error('boom')
      })
      frames.request(after)
      expect(() => vi.advanceTimersByTime(16)).toThrow('boom')
      expect(after).toHaveBeenCalledTimes(1)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})
