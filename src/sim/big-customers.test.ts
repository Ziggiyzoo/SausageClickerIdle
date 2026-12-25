// Story 9.5: the shipped values of the bigger rewards, and the harness bots that take them (`miniGameBand`, OD3). Core tests
// may not import src/data, so the shipped-config checks live here. The harness never plays the mini-game: it opens a
// session and claims with the scripted band's `minScore` as the score, when the cooldown allows.
import { describe, expect, it, vi } from 'vitest'
import { createCore } from '../core/index.ts'
import type { Action, Core } from '../core/index.ts'
import { config } from '../data/index.ts'
import { PROFILES } from './profiles.ts'
import { buildReport } from './report.ts'
import { runOne } from './run.ts'

vi.setConfig({ testTimeout: 60_000 })
const core = createCore(config)

type Seen = { starts: number; frees: number; dismisses: number; claims: { at: number; action: Action }[] }
const counting = (base: Core) => {
  const seen: Seen = { starts: 0, frees: 0, dismisses: 0, claims: [] }
  const note = (time: number, action: Action) => {
    if (action.type === 'startCustomerGame') seen.starts++
    if (action.type === 'serveCustomer') seen.frees++
    if (action.type === 'dismissCustomer') seen.dismisses++
    if (action.type === 'claimCustomerGame') seen.claims.push({ at: time, action })
  }
  const counted: Core = {
    ...base,
    apply: (state, action, rng) => (note(state.time, action), base.apply(state, action, rng)),
    applyResult: (state, action, rng) => (note(state.time, action), base.applyResult(state, action, rng)),
  }
  return { counted, seen }
}

describe('the shipped values (Story 9.5, OD1)', () => {
  it("are the GDD's: critic x5 for 60 s, Bulk order 900 s of income", () => {
    const b = config.balance
    expect([b.CUSTOMER_CRITIC_BIG_MULTIPLIER, b.CUSTOMER_CRITIC_BIG_SECONDS, b.CUSTOMER_BULK_BIG_SECONDS]).toEqual([
      5, 60, 900,
    ])
  })
})

describe('miniGameBand on the profiles (Story 9.5, AC 7, OD3)', () => {
  it("is 'good' on every clicking profile, and absent on idle and longRun (OD3, OD15)", () => {
    for (const name of ['active', 'activeHeld', 'baseline', 'mixed', 'longAbsence'])
      expect(PROFILES[name]!.miniGameBand, name).toBe('good')
    for (const name of ['idle', 'longRun']) expect(PROFILES[name]!.miniGameBand, name).toBeUndefined()
  })

  it("gives activeHeld active's band (OD15)", () => {
    expect(PROFILES.activeHeld!.miniGameBand).toBe(PROFILES.active!.miniGameBand)
  })
})

describe('the harness takes the bigger reward (Story 9.5, AC 7)', () => {
  it('the active bot opens and claims with its scripted band, honours the cooldown, and takes the free reward between', () => {
    const { counted, seen } = counting(core)
    const result = runOne(counted, PROFILES.active!, 1, { endTime: 3000 })
    expect(seen.claims.length).toBeGreaterThan(3)
    expect(seen.starts).toBe(seen.claims.length)
    expect(seen.frees).toBeGreaterThan(0)
    expect(seen.dismisses).toBe(0)
    const good = config.minigames[0]!.bands.find((b) => b.id === 'good')!
    for (const { action } of seen.claims) {
      expect(action).toEqual({ type: 'claimCustomerGame', gameId: 'sausage-catch', score: good.minScore })
      expect(Object.keys(action)).not.toContain('band')
    }
    for (let i = 1; i < seen.claims.length; i++)
      expect(seen.claims[i]!.at - seen.claims[i - 1]!.at).toBeGreaterThanOrEqual(
        config.balance.MINIGAME_COOLDOWN - 1e-6,
      )
    expect(result.stats.achievements.counters.customersServed).toBe(seen.claims.length + seen.frees)
    expect(result.stats.stoppedEarly).toBeNull()
  })

  it('the idle bot never takes it', () => {
    const { counted, seen } = counting(core)
    runOne(counted, PROFILES.idle!, 1, { endTime: 2500 })
    expect(seen.starts).toBe(0)
    expect(seen.claims).toHaveLength(0)
  })

  it.each(['baseline', 'activeHeld'])("the %s bot takes it with active's band (OD15)", (name) => {
    const { counted, seen } = counting(core)
    runOne(counted, PROFILES[name]!, 1, { endTime: 3000 })
    const good = config.minigames[0]!.bands.find((b) => b.id === 'good')!
    expect(seen.claims.length, name).toBeGreaterThan(3)
    for (const { action } of seen.claims)
      expect(action).toEqual({ type: 'claimCustomerGame', gameId: 'sausage-catch', score: good.minScore })
  })

  it('is deterministic: the same seed claims at the same moments', () => {
    const once = () => {
      const { counted, seen } = counting(core)
      runOne(counted, PROFILES.active!, 3, { endTime: 2500 })
      return seen.claims.map((c) => c.at)
    }
    expect(once()).toEqual(once())
  })

  it('the active profile passes every target with bigger rewards taken (AC 7)', () => {
    const result = runOne(core, PROFILES.active!, 1)
    const report = buildReport({
      core,
      profile: PROFILES.active!,
      seed: 1,
      phase: 1,
      result,
      gameVersion: '0.0.0',
      nodeVersion: process.version,
      phaseExit: false,
      maxSimDays: 14,
    })
    expect(report.failures).toEqual([])
    expect(report.verdict).toBe('pass')
  })
})

describe('the profiles with an absence (Story 9.5, owner to confirm)', () => {
  it.each(['mixed', 'longAbsence'])(
    '%s takes free rewards only, so the shared cooldown stays for its offline claims',
    (name) => {
      const { counted, seen } = counting(core)
      runOne(counted, PROFILES[name]!, 1, { endTime: 2500 })
      expect(seen.starts, name).toBe(0)
      expect(seen.claims, name).toHaveLength(0)
      expect(seen.frees, name).toBeGreaterThan(0)
    },
  )
})

describe('a claim the core refuses (review finding B11)', () => {
  it('ends the session and takes the free reward, so the bot never keeps a held customer', () => {
    const actions: string[] = []
    const refusing: Core = {
      ...core,
      apply: (state, action, rng) => {
        actions.push(action.type)
        const out = action.type === 'claimCustomerGame' ? state : core.apply(state, action, rng)
        return out
      },
    }
    const result = runOne(refusing, PROFILES.active!, 1, { endTime: 1500 })
    expect(result.fault).toBeNull()
    expect(actions).toContain('endCustomerGame')
    expect(result.stats.achievements.counters.customersServed).toBeGreaterThan(0)
  })
})
