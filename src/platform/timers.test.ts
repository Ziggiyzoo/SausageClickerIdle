import { describe, expect, it, vi } from 'vitest'
import { createManualTimers } from './memory/index.ts'
import { createWebTimers } from './web/index.ts'

describe('timers', () => {
  it('web timers delegate to the injected setTimeout and clearTimeout', () => {
    const setTimeout = vi.fn(() => 7)
    const clearTimeout = vi.fn()
    const timers = createWebTimers({ setTimeout, clearTimeout })
    const cb = () => {}
    expect(timers.after(1000, cb)).toBe(7)
    expect(setTimeout).toHaveBeenCalledWith(cb, 1000)
    timers.cancel(7)
    expect(clearTimeout).toHaveBeenCalledWith(7)
  })

  it('manual timers run only on fire, skip cancelled ones and defer timers set while firing', () => {
    const timers = createManualTimers()
    const ran: string[] = []
    timers.after(10, () => {
      ran.push('a')
      timers.after(20, () => ran.push('c'))
    })
    const b = timers.after(10, () => ran.push('b'))
    timers.cancel(b)
    expect(ran).toEqual([])
    timers.fire()
    expect(ran).toEqual(['a'])
    expect(timers.pending()).toBe(1)
    timers.fire()
    expect(ran).toEqual(['a', 'c'])
    expect(timers.delays()).toEqual([10, 10, 20])
  })
})
