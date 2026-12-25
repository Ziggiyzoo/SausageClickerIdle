// Story 6.3: the harness claims the welcome-back x2 with its profile's scripted band. The harness has no absences yet
// (Story 6.6 adds the `mixed` and `longAbsence` profiles), so these runs start from a state that has just returned.
import { describe, expect, it, vi } from 'vitest'
import { toNumber } from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import type { Action, GameState, Rng } from '../core/index.ts'
import { config } from '../data/index.ts'
import { PROFILES, withoutBand } from './profiles.ts'
import { runOne } from './run.ts'

vi.setConfig({ testTimeout: 30_000 })

const core = createCore(config)
const { MINIGAME_REWARD_CAP } = config.balance

const returned = (): GameState => {
  const s = core.apply(core.initialState(1), { type: 'setAttention', on: true })
  const earning = { ...s, owned: { 'bun-tray': 30 }, revision: s.revision + 1 }
  return core.settleOffline(earning, 3600).state
}

describe('the harness claim', () => {
  it('scripts a band for every clicking profile, and for idle and longRun none (OD15)', () => {
    expect(PROFILES.active!.miniGameBand).toBe('good')
    for (const name of ['idle', 'longRun']) expect(PROFILES[name]!.miniGameBand).toBeUndefined()
    expect(core.bands.fractionOf(PROFILES.active!.miniGameBand)).toBeGreaterThan(0)
  })

  it('claims a pending offer once with the profile band, and the run passes', () => {
    const start = returned()
    const offer = start.welcomeBack!
    const run = runOne(core, PROFILES.active!, 1, { start, endTime: 300 })
    expect(run.fault).toBeNull()
    expect(run.finished).toBe(true)
    expect(run.welcomeBackClaims).toBe(1)
    const bonus = toNumber(offer.summary.cashEarned) * MINIGAME_REWARD_CAP * 0.8
    expect(bonus).toBeGreaterThan(1e3)
    const plain = runOne(core, withoutBand(PROFILES.active!), 1, { start, endTime: 300 })
    expect(plain.welcomeBackClaims).toBe(0)
    const spent = (r: typeof run) => Object.values(r.stats.purchases).reduce((a, b) => a + b, 0)
    expect(spent(run)).toBeGreaterThan(spent(plain))
  })

  it("opens a session and claims with the profile band's lowest score, never a band (Story 9.6)", () => {
    const seen: Action[] = []
    const spied = {
      ...core,
      applyResult: (state: GameState, action: Action, rng?: Rng) => {
        if (action.type.endsWith('OfflineGame')) seen.push(action)
        return core.applyResult(state, action, rng)
      },
    } as typeof core
    runOne(spied, PROFILES.active!, 1, { start: returned(), endTime: 120 })
    const good = config.minigames[0]!.bands.find((b) => b.id === 'good')!
    // The run's last act, a before-you-go claim, is refused by the cooldown this one started: a third action, not asserted here.
    expect(seen.slice(0, 2)).toEqual([
      { type: 'startOfflineGame', route: 'welcomeBack', gameId: 'sausage-catch' },
      { type: 'claimOfflineGame', gameId: 'sausage-catch', score: good.minScore },
    ])
    for (const action of seen) expect(Object.keys(action)).not.toContain('band')
  })

  it('claims in the closing loop when the cooldown ends after the decision loop has stopped', () => {
    const base = returned()
    const start = { ...base, minigameReadyAt: base.time + 50 }
    const run = runOne(core, PROFILES.active!, 1, { start, endTime: base.time + 300, policy: () => null })
    expect(run.stats.stoppedEarly).toBe('no eligible purchase')
    expect(run.welcomeBackClaims).toBe(1)
  })

  it('claims nothing when the run has no offer, which is every run today', () => {
    const run = runOne(core, PROFILES.active!, 1, { endTime: 120 })
    expect(run.welcomeBackClaims).toBe(0)
  })

  it('leaves a cooldown refusal pending rather than failing the run', () => {
    const start = { ...returned(), minigameReadyAt: 1e9 }
    const run = runOne(core, PROFILES.active!, 1, { start, endTime: 120 })
    expect(run.fault).toBeNull()
    expect(run.welcomeBackClaims).toBe(0)
  })
})
