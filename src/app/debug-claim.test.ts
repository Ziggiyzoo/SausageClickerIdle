// Story 6.3: the debug build's way to supply a band (the real mini-game is Epic 9) and the offline skip's summary.
import { describe, expect, it, vi } from 'vitest'
import { toNumber } from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import { tinyConfig } from '../core/config/fixture.ts'
import { createMemoryPlatform } from '../platform/index.ts'
import { createRuntime } from '../runtime/index.ts'

const config = tinyConfig()
const core = createCore(config)
const { BEFORE_YOU_GO_RATE, MINIGAME_REWARD_CAP, OFFLINE_CAP_HOURS, OFFLINE_RATE, WELCOME_BACK_MIN_SECONDS } =
  config.balance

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

// No other hook has run, so debugUsed starts false and the claim hook alone decides it.
const untouched = (offer: boolean) => {
  const earning = { ...core.initialState(1), owned: { 'bun-tray': 20 } }
  const state = offer ? core.settleOffline(earning, 3600).state : earning
  const runtime = createRuntime({ core, platform: createMemoryPlatform(), seed: 1, state, reportError: vi.fn() })
  runtime.start()
  return runtime
}

describe('debug claimWelcomeBack marks the run only when it pays', () => {
  it('sets debugUsed on a successful claim', () => {
    const runtime = untouched(true)
    expect(runtime.getSnapshot().state.debugUsed).toBe(false)
    runtime.debugHooks!.claimWelcomeBack('good')
    expect(runtime.getSnapshot().state.debugUsed).toBe(true)
  })

  it('leaves debugUsed false when the claim is refused', () => {
    const runtime = untouched(false)
    expect(() => runtime.debugHooks!.claimWelcomeBack('good')).toThrow(/no welcome-back offer/)
    expect(runtime.getSnapshot().state.debugUsed).toBe(false)
  })
})

describe('debug claimWelcomeBack(band)', () => {
  it('claims the pending offer with the band, marks the run debug-used and pays the bonus', () => {
    const { runtime, hooks } = setup()
    hooks.skip(3600, 'offline')
    const before = runtime.getSnapshot().state
    hooks.claimWelcomeBack('perfect')
    const after = runtime.getSnapshot().state
    expect(after.welcomeBack?.claimed).toBe(true)
    expect(toNumber(after.cash) - toNumber(before.cash)).toBeCloseTo(
      toNumber(before.welcomeBack!.summary.cashEarned) * MINIGAME_REWARD_CAP,
      4,
    )
  })

  it('refuses with the reason and leaves the run unmarked when nothing is claimable', () => {
    const { runtime, hooks } = setup()
    const marked = runtime.getSnapshot().state.debugUsed
    expect(() => hooks.claimWelcomeBack('good')).toThrow(/no welcome-back offer/)
    expect(runtime.getSnapshot().state.welcomeBack).toBeNull()
    expect(runtime.getSnapshot().state.debugUsed).toBe(marked)
  })

  it('refuses a second claim and a band that does not exist', () => {
    const { hooks } = setup()
    hooks.skip(3600, 'offline')
    expect(() => hooks.claimWelcomeBack('great')).toThrow(/band/)
    hooks.claimWelcomeBack('ok')
    expect(() => hooks.claimWelcomeBack('ok')).toThrow(/already claimed/)
  })

  it('refuses during the cooldown, and a stopped runtime', () => {
    const { runtime, hooks } = setup()
    hooks.skip(3600, 'offline')
    hooks.claimWelcomeBack('ok')
    hooks.skip(WELCOME_BACK_MIN_SECONDS, 'offline')
    expect(() => hooks.claimWelcomeBack('ok')).toThrow(/cooldown/)
    runtime.stop()
    expect(() => hooks.claimWelcomeBack('ok')).toThrow(/running runtime/)
  })
})

// Story 6.4: the same band input for the before-you-go boost.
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

describe('debug claimBeforeYouGo(band)', () => {
  it('stores the boost, marks the run debug-used, and the next offline skip uses it once', () => {
    const runtime = claimable()
    const hooks = runtime.debugHooks!
    expect(runtime.getSnapshot().state.debugUsed).toBe(false)
    hooks.claimBeforeYouGo('perfect')
    const claimed = runtime.getSnapshot().state
    expect(claimed.beforeYouGo).toEqual({ band: 'perfect', fraction: 1 })
    expect(claimed.debugUsed).toBe(true)
    const summary = hooks.skip(3600, 'offline')!
    expect(summary.rate).toBeCloseTo(OFFLINE_RATE + BEFORE_YOU_GO_RATE * MINIGAME_REWARD_CAP, 12)
    expect(toNumber(summary.boostCashEarned)).toBeGreaterThan(0)
    expect(runtime.getSnapshot().state.beforeYouGo).toBeNull()
  })

  it('refuses a second claim, a bad band and a cooldown with the reason, leaving the run unmarked', () => {
    const runtime = claimable()
    const hooks = runtime.debugHooks!
    expect(() => hooks.claimBeforeYouGo('great')).toThrow(/band/)
    expect(runtime.getSnapshot().state.debugUsed).toBe(false)
    hooks.claimBeforeYouGo('ok')
    expect(() => hooks.claimBeforeYouGo('ok')).toThrow(/already waiting/)
    expect(runtime.getSnapshot().state.beforeYouGo!.band).toBe('ok')
  })

  it('shares the cooldown with the welcome-back x2, both ways', () => {
    const runtime = claimable()
    const hooks = runtime.debugHooks!
    hooks.skip(3600, 'offline')
    hooks.claimWelcomeBack('good')
    expect(() => hooks.claimBeforeYouGo('good')).toThrow(/cooldown/)
    const other = claimable()
    other.debugHooks!.skip(3600, 'offline')
    other.debugHooks!.claimBeforeYouGo('good')
    expect(() => other.debugHooks!.claimWelcomeBack('good')).toThrow(/cooldown/)
    expect(other.getSnapshot().state.welcomeBack!.claimed).toBe(false)
  })

  it('refuses on a stopped runtime', () => {
    const runtime = claimable()
    runtime.stop()
    expect(() => runtime.debugHooks!.claimBeforeYouGo('ok')).toThrow(/running runtime/)
  })
})
