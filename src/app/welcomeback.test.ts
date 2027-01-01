// Story 6.3: the welcome-back record and the x2 claim through the runtime, and the three runtime behaviors that
// Story 6.2's review left unpinned (deferred-work, owner: story 6.3). Lives in app/ for the same reason as wakeup.test.ts.
import { describe, expect, it, vi } from 'vitest'
import { ZERO, gt, toNumber } from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import type { Conquered, GameState, OfflineSummary } from '../core/index.ts'
import { tinyConfig } from '../core/config/fixture.ts'
import { createMemoryPlatform } from '../platform/index.ts'
import { createRuntime } from '../runtime/index.ts'

const config = tinyConfig()
const core = createCore(config)
const { BACKGROUND_MAX_GAP_SECONDS, MINIGAME_COOLDOWN, MINIGAME_REWARD_CAP, TICK_MS } = config.balance
const T0 = 1_765_470_000_000
const SECOND = 1000

const earning = (): GameState => {
  const s = core.initialState(1)
  return { ...s, owned: { 'bun-tray': 5 }, revision: s.revision + 1 }
}

const setup = () => {
  const platform = createMemoryPlatform()
  platform.clock.setWall(T0)
  const runtime = createRuntime({ core, platform, seed: 1, state: earning(), reportError: vi.fn() })
  const offered: OfflineSummary[] = []
  runtime.onWelcomeBack((summary) => offered.push(summary))
  runtime.start()
  const wake = (seconds: number) => {
    platform.clock.advance(seconds * SECOND)
    platform.frames.tick(platform.clock.monotonicNow())
  }
  return { platform, runtime, offered, wake }
}
const state = (runtime: ReturnType<typeof setup>['runtime']) => runtime.getSnapshot().state

describe('the welcome-back record in the runtime snapshot (AC 1)', () => {
  it('is in the published state when the listener is called, with the offered summary', () => {
    const { runtime, wake, offered } = setup()
    let seen: GameState | undefined
    runtime.onWelcomeBack(() => void (seen = state(runtime)))
    wake(BACKGROUND_MAX_GAP_SECONDS + 1)
    expect(offered).toHaveLength(1)
    expect(seen!.welcomeBack).toEqual({ summary: offered[0], claimed: false, bonus: null })
    expect(state(runtime).welcomeBack?.summary).toBe(offered[0])
  })

  it('is absent for an absence credited under the minimum, though the settle ran', () => {
    const strict = createCore({ ...config, balance: { ...config.balance, WELCOME_BACK_MIN_SECONDS: 600 } })
    const platform = createMemoryPlatform()
    platform.clock.setWall(T0)
    const runtime = createRuntime({ core: strict, platform, seed: 1, state: earning(), reportError: vi.fn() })
    runtime.start()
    const before = state(runtime).arrivedAt
    platform.clock.advance(300 * SECOND)
    platform.frames.tick(platform.clock.monotonicNow())
    // The rival's clock moved, so the settle ran; the 300 credited seconds are under the 600 s minimum.
    expect(state(runtime).arrivedAt).toBeLessThan(before)
    expect(state(runtime).welcomeBack).toBeNull()
  })
})

describe('an absence that earned no Cash', () => {
  it('queues no offer and holds no record, though the settle ran', () => {
    const platform = createMemoryPlatform()
    platform.clock.setWall(T0)
    const runtime = createRuntime({ core, platform, seed: 1, reportError: vi.fn() })
    const offered: OfflineSummary[] = []
    runtime.onWelcomeBack((summary) => offered.push(summary))
    runtime.start()
    const before = state(runtime).arrivedAt
    platform.clock.advance((BACKGROUND_MAX_GAP_SECONDS + 1) * SECOND)
    platform.frames.tick(platform.clock.monotonicNow())
    expect(state(runtime).arrivedAt).toBeLessThan(before)
    expect(state(runtime).welcomeBack).toBeNull()
    expect(offered).toEqual([])
  })
})

describe('an older record and an absence that earned no Cash', () => {
  it('queues nothing and keeps the older record, rather than offering it again', () => {
    const older = core.settleOffline(earning(), 3600).state.welcomeBack
    expect(older).not.toBeNull()
    const platform = createMemoryPlatform()
    platform.clock.setWall(T0)
    const idle = core.initialState(1)
    const runtime = createRuntime({
      core,
      platform,
      seed: 1,
      state: { ...idle, welcomeBack: older, revision: idle.revision + 1 },
      reportError: vi.fn(),
    })
    const offered: OfflineSummary[] = []
    runtime.onWelcomeBack((summary) => offered.push(summary))
    runtime.start()
    platform.clock.advance((BACKGROUND_MAX_GAP_SECONDS + 1) * SECOND)
    platform.frames.tick(platform.clock.monotonicNow())
    expect(offered).toEqual([])
    expect(state(runtime).welcomeBack).toBe(older)
  })
})

const conqueredAt = (location: number): Conquered => ({
  region: 0,
  location,
  peakShare: 0.97,
  secondsHeld: 30,
  dominance: 0.4,
  startDividendPct: 0.05,
  dominanceBonus: 0.2,
})
// Issue 152: a player who moved on with an empty cart holds conquered locations and so earns Shares, and no Cash.
const sharesOnly = (): GameState => {
  const s = core.initialState(1)
  return { ...s, conquered: [conqueredAt(1), conqueredAt(2)], revision: s.revision + 1 }
}
const withTray = (): GameState => ({ ...sharesOnly(), owned: { 'bun-tray': 5 } })
const nothing = (): GameState => core.initialState(1)

// The away times of the I/O matrix. Each is an absence, so the away threshold drops under the shortest of them.
const SHORT_RETURN = config.balance.WELCOME_BACK_MIN_SECONDS - 1
const ABSENCES = [SHORT_RETURN, config.balance.WELCOME_BACK_MIN_SECONDS, 2 * 3600, 8 * 3600, 24 * 3600]
const awayCore = createCore({ ...config, balance: { ...config.balance, BACKGROUND_MAX_GAP_SECONDS: 30 } })

const away = (start: GameState, seconds: number) => {
  const platform = createMemoryPlatform()
  platform.clock.setWall(T0)
  const runtime = createRuntime({ core: awayCore, platform, seed: 1, state: start, reportError: vi.fn() })
  const offered: OfflineSummary[] = []
  const notices: OfflineSummary[] = []
  runtime.onWelcomeBack((summary) => offered.push(summary))
  runtime.onAwayNotice((summary) => notices.push(summary))
  runtime.start()
  const before = state(runtime)
  platform.clock.advance(seconds * SECOND)
  platform.frames.tick(platform.clock.monotonicNow())
  return { runtime, offered, notices, before, after: state(runtime) }
}

describe('an absence that earned Shares and no Cash (issue 152, OD6)', () => {
  it('tells the listener about a Shares-only absence and makes no record', () => {
    const { offered, notices, before, after } = away(sharesOnly(), 2 * 3600)
    expect(notices).toHaveLength(1)
    expect(offered).toEqual([])
    expect(after.welcomeBack).toBeNull()
    expect(after.offlineSession).toBeNull()
    expect(toNumber(notices[0]!.sharesEarned)).toBeGreaterThan(0)
    expect(gt(notices[0]!.cashEarned, ZERO)).toBe(false)
    expect(toNumber(after.shares) - toNumber(before.shares)).toBeCloseTo(toNumber(notices[0]!.sharesEarned), 6)
  })

  it('reads the credited state in the listener, as the offer listener does', () => {
    const platform = createMemoryPlatform()
    platform.clock.setWall(T0)
    const runtime = createRuntime({ core: awayCore, platform, seed: 1, state: sharesOnly(), reportError: vi.fn() })
    const before = toNumber(state(runtime).shares)
    let seen = before
    runtime.onAwayNotice(() => void (seen = toNumber(state(runtime).shares)))
    runtime.start()
    platform.clock.advance(2 * 3600 * SECOND)
    platform.frames.tick(platform.clock.monotonicNow())
    expect(seen).toBeGreaterThan(before)
  })

  it('reads the credited Shares even when the wake is inside PUBLISH_MS', () => {
    const platform = createMemoryPlatform()
    platform.clock.setWall(T0)
    const runtime = createRuntime({ core, platform, seed: 1, state: sharesOnly(), reportError: vi.fn() })
    runtime.start()
    const before = toNumber(state(runtime).shares)
    let seen = before
    runtime.onAwayNotice(() => void (seen = toNumber(state(runtime).shares)))
    platform.clock.setWall(T0 + 2 * 3600 * SECOND)
    // A monotonic gap of 50 ms is inside the publish throttle: without a publish first, the listener would read the old state.
    platform.clock.advance(50)
    platform.frames.tick(platform.clock.monotonicNow())
    expect(seen).toBeGreaterThan(before)
  })

  describe.each(ABSENCES)('after %d s away', (seconds) => {
    const qualifies = seconds >= config.balance.WELCOME_BACK_MIN_SECONDS
    const credited = Math.min(seconds, config.balance.OFFLINE_CAP_HOURS * 3600)

    it(`${qualifies ? 'notifies' : 'does not notify'} for an empty cart, with no record`, () => {
      const { offered, notices, after } = away(sharesOnly(), seconds)
      expect(notices).toHaveLength(qualifies ? 1 : 0)
      expect(offered).toEqual([])
      expect(after.welcomeBack).toBeNull()
      if (qualifies) expect(notices[0]!.creditedSeconds).toBe(credited)
    })

    it(`${qualifies ? 'offers' : 'does not offer'} the x2 for a tray, and never notifies`, () => {
      const { offered, notices, after } = away(withTray(), seconds)
      expect(notices).toEqual([])
      expect(offered).toHaveLength(qualifies ? 1 : 0)
      expect(after.welcomeBack === null).toBe(!qualifies)
    })

    it('shows nothing when nothing was earned', () => {
      const { offered, notices, after } = away(nothing(), seconds)
      expect(notices).toEqual([])
      expect(offered).toEqual([])
      expect(after.welcomeBack).toBeNull()
    })
  })

  // The real core never settles Cash and no record for a qualifying absence, so the "earned no Cash" condition of the
  // notice cannot be reached through it. A core that drops the record pins the condition on its own.
  it('never notifies for a summary that earned Cash, even when the settle made no record', () => {
    const settledSummaries: OfflineSummary[] = []
    const recordless = {
      ...awayCore,
      settleOffline: (s: GameState, seconds: number) => {
        const settled = awayCore.settleOffline(s, seconds)
        if (settled.summary !== undefined) settledSummaries.push(settled.summary)
        return { ...settled, state: { ...settled.state, welcomeBack: null } }
      },
    }
    const platform = createMemoryPlatform()
    platform.clock.setWall(T0)
    const runtime = createRuntime({ core: recordless, platform, seed: 1, state: withTray(), reportError: vi.fn() })
    const offered: OfflineSummary[] = []
    const notices: OfflineSummary[] = []
    runtime.onWelcomeBack((summary) => offered.push(summary))
    runtime.onAwayNotice((summary) => notices.push(summary))
    runtime.start()
    platform.clock.advance(2 * 3600 * SECOND)
    platform.frames.tick(platform.clock.monotonicNow())
    // The absence qualified and earned Cash, so the empty lists are the guard's doing and not an absence that never settled.
    expect(settledSummaries).toHaveLength(1)
    expect(gt(settledSummaries[0]!.cashEarned, ZERO)).toBe(true)
    expect(settledSummaries[0]!.creditedSeconds).toBeGreaterThanOrEqual(config.balance.WELCOME_BACK_MIN_SECONDS)
    expect(state(runtime).welcomeBack).toBeNull()
    expect(offered).toEqual([])
    expect(notices).toEqual([])
  })

  it('keeps an older record and its offer, and still tells about the Shares-only absence', () => {
    const older = core.settleOffline(earning(), 3600).state.welcomeBack
    expect(older).not.toBeNull()
    const start = { ...sharesOnly(), welcomeBack: older }
    const { offered, notices, after } = away(start, 2 * 3600)
    expect(notices).toHaveLength(1)
    expect(offered).toEqual([])
    expect(after.welcomeBack).toBe(older)
  })
})

const GAME = 'sausage-catch'

describe('claiming through dispatch (AC 2, 4)', () => {
  it('pays the bonus, marks the offer claimed and starts the cooldown, once', () => {
    const { runtime, wake } = setup()
    wake(600)
    const before = state(runtime)
    runtime.dispatch({ type: 'startOfflineGame', route: 'welcomeBack', gameId: GAME })
    runtime.dispatch({ type: 'claimOfflineGame', gameId: GAME, score: 25 })
    const after = state(runtime)
    const earned = toNumber(before.welcomeBack!.summary.cashEarned)
    expect(toNumber(after.cash) - toNumber(before.cash)).toBeCloseTo(earned * MINIGAME_REWARD_CAP * 0.6, 4)
    expect(after.welcomeBack!.claimed).toBe(true)
    expect(after.minigameReadyAt).toBeCloseTo(after.time + MINIGAME_COOLDOWN, 6)
    const cash = after.cash
    runtime.dispatch({ type: 'startOfflineGame', route: 'welcomeBack', gameId: GAME })
    runtime.dispatch({ type: 'claimOfflineGame', gameId: GAME, score: 75 })
    expect(state(runtime).cash).toBe(cash)
  })
})

describe('runtime behaviors pinned for Story 6.2 (deferred-work)', () => {
  it('drops the carried sub-tick gap when an absence is settled, so it is not stepped afterwards', () => {
    const { runtime, wake } = setup()
    // Under one tick: carried, not stepped.
    wake(TICK_MS / 2 / SECOND)
    expect(state(runtime).time).toBe(0)
    wake(BACKGROUND_MAX_GAP_SECONDS + 1)
    expect(state(runtime).time).toBe(0)
    // Another half tick: with the old carry kept this would reach a whole tick and step it. A stop publishes what
    // the PUBLISH_MS throttle held back, so the read is of the real state.
    wake(TICK_MS / 2 / SECOND)
    runtime.stop()
    expect(state(runtime).time).toBe(0)
  })

  it('an offline debug skip leaves the monotonic clock where it was: the next wake steps its whole gap', () => {
    const { runtime, wake } = setup()
    runtime.debugHooks!.skip(600, 'offline')
    expect(state(runtime).time).toBe(0)
    wake(1)
    expect(state(runtime).time).toBeCloseTo(1, 6)
  })

  it('pagehide steps the carried gap exactly and publishes at once, where a frame would carry it', () => {
    const { runtime, platform } = setup()
    platform.clock.advance(TICK_MS / 2)
    platform.lifecycle.pageHide()
    expect(state(runtime).time).toBeCloseTo(TICK_MS / 2 / SECOND, 9)
  })
})
