// Issue 152: the hand-over of a Shares-only notice from the runtime to the offers controller, which is built after the runtime
// has settled a loaded game's absence.
import { describe, expect, it, vi } from 'vitest'
import { fromNumber } from '../core/big/index.ts'
import type { OfflineSummary } from '../core/index.ts'
import { createAwayNoticeRelay } from './away-notice-relay.ts'

const summary = (shares: number) => ({ sharesEarned: fromNumber(shares) }) as unknown as OfflineSummary

describe('the away-notice relay', () => {
  it('shows a notice at once when the controller is already attached', () => {
    const relay = createAwayNoticeRelay()
    const showNotice = vi.fn()
    relay.attach({ showNotice })
    const mid = summary(1)
    relay.receive(mid)
    expect(showNotice).toHaveBeenCalledTimes(1)
    expect(showNotice).toHaveBeenCalledWith(mid)
  })

  it('holds a notice that arrives first and hands it over once, on attach', () => {
    const relay = createAwayNoticeRelay()
    const boot = summary(2)
    relay.receive(boot)
    const showNotice = vi.fn()
    relay.attach({ showNotice })
    expect(showNotice).toHaveBeenCalledTimes(1)
    expect(showNotice).toHaveBeenCalledWith(boot)
    relay.attach({ showNotice })
    expect(showNotice).toHaveBeenCalledTimes(1)
  })

  it('keeps only the latest of two held notices', () => {
    const relay = createAwayNoticeRelay()
    relay.receive(summary(3))
    const latest = summary(4)
    relay.receive(latest)
    const showNotice = vi.fn()
    relay.attach({ showNotice })
    expect(showNotice.mock.calls).toEqual([[latest]])
  })

  it('attaches nothing to show when no notice was given', () => {
    const relay = createAwayNoticeRelay()
    const showNotice = vi.fn()
    relay.attach({ showNotice })
    expect(showNotice).not.toHaveBeenCalled()
  })

  it('forgets the controller and any held notice on reset, so a new boot never reaches a stale controller', () => {
    const relay = createAwayNoticeRelay()
    const stale = vi.fn()
    relay.attach({ showNotice: stale })
    relay.reset()
    relay.receive(summary(5))
    expect(stale).not.toHaveBeenCalled()
    relay.reset()
    const fresh = vi.fn()
    relay.attach({ showNotice: fresh })
    expect(fresh).not.toHaveBeenCalled()
  })
})
