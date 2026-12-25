// Story 6.3: the welcome-back record and the x2 claim through the runtime, and the three runtime behaviors that
// Story 6.2's review left unpinned (deferred-work, owner: story 6.3). Lives in app/ for the same reason as wakeup.test.ts.
import { describe, expect, it, vi } from 'vitest'
import { toNumber } from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import type { GameState, OfflineSummary } from '../core/index.ts'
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
