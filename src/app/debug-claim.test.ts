// The offline skip's summary, and (Story 9.6) the claims the debug build no longer makes: it supplies no band.
import { describe, expect, it, vi } from 'vitest'
import { toNumber } from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import { tinyConfig } from '../core/config/fixture.ts'
import { createMemoryPlatform } from '../platform/index.ts'
import { createRuntime } from '../runtime/index.ts'

const config = tinyConfig()
const core = createCore(config)
const { BEFORE_YOU_GO_RATE, MINIGAME_REWARD_CAP, OFFLINE_CAP_HOURS, OFFLINE_RATE } = config.balance

const setup = () => {
  const platform = createMemoryPlatform()
  const runtime = createRuntime({ core, platform, seed: 1, reportError: vi.fn() })
  runtime.start()
  runtime.debugHooks!.setLevel('bun-tray', 20)
  return { runtime, hooks: runtime.debugHooks! }
}

describe('debug skip returns what the settle credited', () => {
  it('gives the summary of an offline skip, with the cap showing', () => {
    const { hooks } = setup()
    const capped = hooks.skip((OFFLINE_CAP_HOURS + 1) * 3600, 'offline')
    expect(capped).toMatchObject({ awaySeconds: (OFFLINE_CAP_HOURS + 1) * 3600, capped: true })
    expect(capped!.creditedSeconds).toBe(OFFLINE_CAP_HOURS * 3600)
    expect(hooks.skip(60, 'offline')).toMatchObject({ creditedSeconds: 60, capped: false })
  })

  it('gives nothing for a full-rate skip', () => {
    const { hooks } = setup()
    expect(hooks.skip(60)).toBeUndefined()
  })
})

const GAME = 'sausage-catch'
const claimable = () => {
  const runtime = createRuntime({
    core,
    platform: createMemoryPlatform(),
    seed: 1,
    state: { ...core.initialState(1), owned: { 'bun-tray': 20 } },
    reportError: vi.fn(),
  })
  runtime.start()
  return runtime
}

describe('the debug build supplies no band (Story 9.6, AC 4)', () => {
  it('has no claim hook: the offers are claimed through the real game', () => {
    const hooks = claimable().debugHooks as unknown as Record<string, unknown>
    expect(hooks.claimWelcomeBack).toBeUndefined()
    expect(hooks.claimBeforeYouGo).toBeUndefined()
  })

  it('still makes an offer to claim: an offline skip leaves a welcome-back offer, and the real actions take it', () => {
    const runtime = claimable()
    runtime.debugHooks!.skip(3600, 'offline')
    expect(runtime.getSnapshot().state.welcomeBack).not.toBeNull()
    runtime.dispatch({ type: 'startOfflineGame', route: 'welcomeBack', gameId: GAME })
    const session = runtime.getSnapshot().state.offlineSession!
    expect(session.route).toBe('welcomeBack')
    runtime.dispatch({ type: 'claimOfflineGame', gameId: GAME, score: 0 })
    expect(runtime.getSnapshot().state.welcomeBack!.claimed).toBe(true)
  })

  it('lets a boost claimed through a session lift the next offline skip once', () => {
    const runtime = claimable()
    runtime.dispatch({ type: 'startOfflineGame', route: 'beforeYouGo', gameId: GAME })
    runtime.dispatch({ type: 'claimOfflineGame', gameId: GAME, score: 75 })
    expect(runtime.getSnapshot().state.beforeYouGo).toEqual({ band: 'perfect', fraction: 1 })
    const summary = runtime.debugHooks!.skip(3600, 'offline')!
    expect(summary.rate).toBeCloseTo(OFFLINE_RATE + BEFORE_YOU_GO_RATE * MINIGAME_REWARD_CAP, 12)
    expect(toNumber(summary.boostCashEarned)).toBeGreaterThan(0)
    expect(runtime.getSnapshot().state.beforeYouGo).toBeNull()
  })
})
