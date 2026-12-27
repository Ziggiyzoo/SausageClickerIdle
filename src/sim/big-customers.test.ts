// Story 9.5: the shipped values of the bigger rewards, and the harness bots that take them (`miniGameBand`, OD3). Core tests
// may not import src/data, so the shipped-config checks live here. The harness never plays the mini-game: it opens a
// session and claims with the scripted band's `minScore` as the score, when the cooldown allows.
import { describe, expect, it, vi } from 'vitest'
import { createCore, restoreRng } from '../core/index.ts'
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
  // Post-Epic-9 balance fix (D31, owner to confirm): the Story 9.5 values were x5 for 60 s and 900 s of income.
  it("are the GDD's: critic x3.5 for 60 s, Bulk order 300 s of income", () => {
    const b = config.balance
    expect([b.CUSTOMER_CRITIC_BIG_MULTIPLIER, b.CUSTOMER_CRITIC_BIG_SECONDS, b.CUSTOMER_BULK_BIG_SECONDS]).toEqual([
      3.5, 60, 300,
    ])
  })
})

describe("the Food critic's bigger reward against the free one, on the shipped config (post-Epic-9 balance fix)", () => {
  const { CUSTOMER_CRITIC_FREE_MULTIPLIER: freeX, CUSTOMER_CRITIC_FREE_SECONDS: freeSeconds } = config.balance
  const critic = createCore({
    ...config,
    balance: { ...config.balance, CUSTOMER_WEIGHT_CRITIC: 1, CUSTOMER_WEIGHT_BULK: 0 },
  })
  const game = config.minigames[0]!

  const claimed = (score: number) => {
    let s = critic.apply(critic.initialState(1), { type: 'setAttention', on: true })
    const rng = restoreRng(s.rng)
    for (let i = 0; i < 100_000 && s.customer === null; i++) s = critic.step(s, 1, rng)
    expect(s.customer?.type).toBe('food-critic')
    const started = critic.applyResult(s, { type: 'startCustomerGame', gameId: game.id })
    expect(started.result).toBe('ok')
    const out = critic.applyResult(started.state, { type: 'claimCustomerGame', gameId: game.id, score })
    expect(out.result).toBe('ok')
    return { boost: out.state.customerBoost!, time: started.state.time }
  }

  it.each(game.bands.map((band) => [band.id, band.minScore] as const))(
    'pays more multiplier-seconds than the free reward in the %s band, for longer',
    (_id, score) => {
      const { boost, time } = claimed(score)
      const seconds = boost.endsAt - time
      expect(seconds).toBeGreaterThan(freeSeconds)
      expect(boost.multiplier).toBeGreaterThanOrEqual(freeX)
      expect(boost.multiplier * seconds).toBeGreaterThan(freeX * freeSeconds)
    },
  )

  it('pays a higher multiplier than the free x2 in the good and perfect bands', () => {
    for (const id of ['good', 'perfect']) {
      const band = game.bands.find((b) => b.id === id)!
      expect(claimed(band.minScore).boost.multiplier, id).toBeGreaterThan(freeX)
    }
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
  it('the active bot opens and claims with its scripted band, honors the cooldown, and takes the free reward between', () => {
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

// Story 9.6 (owner to confirm): the customer route and the offline claims share one cooldown. A bot that is about to leave
// takes a customer's free reward when the bigger one's cooldown would still be running as it goes, so its before-you-go claim
// is not refused; once it is back, or when the departure is far off, it takes the bigger reward as `active` does.
describe('the profiles with an absence (Story 9.6)', () => {
  const { MINIGAME_COOLDOWN } = config.balance
  const SESSION = PROFILES.mixed!.absence!.sessionSeconds

  it('mixed takes the bigger reward only when its cooldown is over before the next absence, and the free one otherwise', () => {
    // Seeds 1 to 5 since the post-Epic-9 balance fix: on seed 1 alone no customer is served free inside 1,900 s any more
    // (it took four free rewards before), so the free reward is asked of the five together and the cooldown rule of each.
    let frees = 0
    for (const seed of [1, 2, 3, 4, 5]) {
      const { counted, seen } = counting(core)
      runOne(counted, PROFILES.mixed!, seed, { endTime: 1900 })
      const first = seen.claims.filter(({ at }) => at <= SESSION)
      expect(first.length, `seed ${seed}`).toBeGreaterThan(2)
      for (const { at } of first) expect(at + MINIGAME_COOLDOWN, `seed ${seed}`).toBeLessThanOrEqual(SESSION + 1e-6)
      frees += seen.frees
    }
    expect(frees).toBeGreaterThan(0)
  })

  it('mixed makes every before-you-go claim and every welcome-back claim while taking bigger customer rewards', () => {
    const { counted, seen } = counting(core)
    const result = runOne(counted, PROFILES.mixed!, 1)
    expect(seen.claims.length).toBeGreaterThan(5)
    const absences = result.offline!.absences.length
    expect(absences).toBeGreaterThanOrEqual(2)
    expect(result.welcomeBackClaims).toBe(absences)
    expect(result.beforeYouGoClaims).toBeGreaterThanOrEqual(absences)
    expect(result.offline!.absences.every((a) => a.boostBand === 'good')).toBe(true)
  })

  it('longAbsence leaves at a win it cannot foresee, so it takes free rewards until it has left, and bigger ones after', () => {
    const { counted, seen } = counting(core)
    const result = runOne(counted, PROFILES.longAbsence!, 1)
    expect(result.offline!.absences).toHaveLength(1)
    // One before the absence; the end-of-run claim is the cooldown's to refuse or allow.
    expect(result.offline!.absences[0]!.boostBand).toBe('good')
    expect(result.welcomeBackClaims).toBe(1)
    const left = result.offline!.absences[0]!.leftAtSec
    expect(seen.frees).toBeGreaterThan(0)
    expect(seen.claims.length).toBeGreaterThan(0)
    // The wall clock includes the time away, so a bigger reward before the departure would be dated before `left`.
    for (const { at } of seen.claims) expect(at).toBeGreaterThan(left - 1e-6)
  })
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
