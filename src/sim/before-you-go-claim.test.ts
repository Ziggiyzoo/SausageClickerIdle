// Story 6.4: the harness claims the before-you-go boost when its profile leaves, which is the end of its window. The
// harness has no absences yet (Story 6.6 adds `mixed` and `longAbsence`), so the test settles the absence itself.
import { describe, expect, it, vi } from 'vitest'
import { toNumber } from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { config } from '../data/index.ts'
import { PROFILES, withoutBand } from './profiles.ts'
import type { Profile } from './profiles.ts'
import { runOne } from './run.ts'

vi.setConfig({ testTimeout: 30_000 })

const core = createCore(config)
const { BEFORE_YOU_GO_RATE, MINIGAME_COOLDOWN, MINIGAME_REWARD_CAP, OFFLINE_RATE } = config.balance
// Free rewards only: a customer's bigger reward (Story 9.5) would start the cooldown the end-of-run claim needs.
const leaving: Profile = { ...withoutBand(PROFILES.active!), name: 'leaving', beforeYouGoBand: 'perfect' }

describe('the harness boost', () => {
  it('scripts a band for active and the two offline profiles that play as it does, and for no other', () => {
    expect(PROFILES.active!.beforeYouGoBand).toBe('good')
    for (const [name, profile] of Object.entries(PROFILES))
      if (name !== 'active' && name !== 'mixed' && name !== 'longAbsence')
        expect(profile.beforeYouGoBand).toBeUndefined()
    expect(core.bands.fractionOf(PROFILES.active!.beforeYouGoBand)).toBeGreaterThan(0)
  })

  it('claims through the shipped active profile in a short run, before any bigger reward has started the cooldown', () => {
    const run = runOne(core, PROFILES.active!, 1, { endTime: 120 })
    expect(run.fault).toBeNull()
    expect(run.beforeYouGoClaims).toBe(1)
    expect(run.finalState.beforeYouGo!.band).toBe('good')
  })

  // Disclosed in Story 9.5 (review finding 3): the shared cooldown is still running when the shipped active run ends, so its
  // end-of-run claim is refused. Story 9.6 decides how a customer's game and an offline claim share the cooldown. When it
  // does, this test is the one to change.
  it('makes no end-of-run claim through the shipped active profile over a full run (cooldown still running)', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const run = runOne(core, PROFILES.active!, seed)
      expect(run.fault, `seed ${seed}`).toBeNull()
      expect(run.beforeYouGoClaims, `seed ${seed}`).toBe(0)
      expect(run.finalState.minigameReadyAt, `seed ${seed}`).toBeGreaterThan(run.finalState.time)
    }
  }, 60_000)

  it('claims once when the run ends, and the next absence earns more for it', () => {
    const run = runOne(core, leaving, 1, { endTime: 300 })
    expect(run.fault).toBeNull()
    expect(run.finished).toBe(true)
    expect(run.beforeYouGoClaims).toBe(1)
    expect(run.finalState.beforeYouGo).toEqual({ band: 'perfect', fraction: 1 })
    // The claim comes after the run's last step: the cooldown starts at the time the run ended.
    expect(run.finalState.minigameReadyAt).toBe(run.finalState.time + MINIGAME_COOLDOWN)
    expect(run.stats.endTime).toBe(run.finalState.time)
    const plain = runOne(core, { ...leaving, beforeYouGoBand: undefined } as Profile, 1, { endTime: 300 })
    expect(plain.beforeYouGoClaims).toBe(0)
    expect(plain.finalState.beforeYouGo).toBeNull()

    const away = core.settleOffline(run.finalState, 6 * 3600)
    const base = core.settleOffline(plain.finalState, 6 * 3600)
    expect(away.state.beforeYouGo).toBeNull()
    expect(toNumber(away.summary.boostCashEarned)).toBeGreaterThan(0)
    expect(toNumber(away.summary.cashEarned) / toNumber(base.summary.cashEarned)).toBeCloseTo(
      (OFFLINE_RATE + BEFORE_YOU_GO_RATE * MINIGAME_REWARD_CAP) / OFFLINE_RATE,
      9,
    )
  })

  it('claims with the profile band, not any other', () => {
    const applied: unknown[] = []
    const spied = {
      ...core,
      applyResult: (state: GameState, action: Parameters<typeof core.applyResult>[1]) => {
        if (action.type === 'claimBeforeYouGo') applied.push(action.band)
        return core.applyResult(state, action)
      },
    } as typeof core
    runOne(spied, leaving, 1, { endTime: 120 })
    expect(applied).toEqual(['perfect'])
  })

  it('does not claim a boost that is already waiting', () => {
    const start = core.apply(core.initialState(1), { type: 'claimBeforeYouGo', band: 'ok' })
    const run = runOne(core, leaving, 1, { start, endTime: 300 })
    expect(run.beforeYouGoClaims).toBe(0)
    expect(run.finalState.beforeYouGo!.band).toBe('ok')
  })

  it('leaves a cooldown refusal as no claim rather than failing the run', () => {
    const start = { ...core.initialState(1), minigameReadyAt: 1e9 }
    const run = runOne(core, leaving, 1, { start, endTime: 120 })
    expect(run.fault).toBeNull()
    expect(run.beforeYouGoClaims).toBe(0)
  })

  it('claims nothing for a profile with no band, which leaves a run as it was', () => {
    const run = runOne(core, PROFILES.idle!, 1, { endTime: 120 })
    expect(run.beforeYouGoClaims).toBe(0)
  })

  it('does not claim after a fault, and a claim that throws is a fault, not a crash', () => {
    const faulted = runOne(core, leaving, 1, { endTime: 300, maxDecisions: 1 })
    expect(faulted.fault).not.toBeNull()
    expect(faulted.beforeYouGoClaims).toBe(0)
    expect(faulted.finalState.beforeYouGo).toBeNull()

    const throwing = {
      ...core,
      applyResult: (state: GameState, action: Parameters<typeof core.applyResult>[1]) => {
        if (action.type === 'claimBeforeYouGo') throw new Error('claim blew up')
        return core.applyResult(state, action)
      },
    } as typeof core
    const run = runOne(throwing, leaving, 1, { endTime: 120 })
    expect(run.fault).toMatch(/claim blew up/)
    expect(run.beforeYouGoClaims).toBe(0)
  })

  it('does not claim when the run stopped early', () => {
    const run = runOne(core, leaving, 1, { endTime: 300, policy: () => null })
    expect(run.stats.stoppedEarly).not.toBeNull()
    expect(run.beforeYouGoClaims).toBe(0)
    expect(run.finalState.beforeYouGo).toBeNull()
  })
})
