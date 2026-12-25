// Story 9.2: the shipped config's free rewards, and the harness bots that take them (`takesFreeCustomers`, OD3). Core tests
// may not import src/data, so the shipped-config checks live here.
import { describe, expect, it, vi } from 'vitest'
import { toNumber } from '../core/big/index.ts'
import { createCore, restoreRng } from '../core/index.ts'
import type { Action, Core, GameState } from '../core/index.ts'
import { deepFreeze } from '../core/state/freeze.ts'
import { config } from '../data/index.ts'
import { PROFILES } from './profiles.ts'
import { buildReport } from './report.ts'
import { runOne } from './run.ts'

vi.setConfig({ testTimeout: 60_000 })
const core = createCore(config)

describe('the shipped values (Story 9.2, OD1)', () => {
  it("are the GDD's: critic x2 for 30 s, Bulk order 60 s of income", () => {
    const b = config.balance
    expect([b.CUSTOMER_CRITIC_FREE_MULTIPLIER, b.CUSTOMER_CRITIC_FREE_SECONDS, b.CUSTOMER_BULK_FREE_SECONDS]).toEqual([
      2, 30, 60,
    ])
  })
})

describe('Regular Custom through real serves (Story 9.2, deferred 8.1)', () => {
  // Serves one customer at a time through the action, stepping to the next arrival between serves.
  const serveOne = (c: Core, s: GameState, rng: ReturnType<typeof restoreRng>): GameState => {
    let state = s
    for (let i = 0; i < 5000 && state.customer === null; i++) state = c.step(state, 1, rng)
    expect(state.customer).not.toBeNull()
    const served = c.applyResult(state, { type: 'serveCustomer' })
    expect(served.result).toBe('ok')
    return served.state
  }

  it('unlocks on the serve that makes it 25, in the same action, and not on the 24th', () => {
    const open = core.apply(core.initialState(3), { type: 'setAttention', on: true })
    let s = deepFreeze({ ...open, customersServed: 22, revision: open.revision + 1 })
    const rng = restoreRng(s.rng)
    s = serveOne(core, s, rng)
    s = serveOne(core, s, rng)
    expect(s.customersServed).toBe(24)
    expect(s.achievements).not.toContain('regular-custom')
    s = serveOne(core, s, rng)
    expect(s.customersServed).toBe(25)
    expect(s.achievements).toContain('regular-custom')
  })
})

type Seen = { serves: number; dismisses: number }
const counting = (base: Core) => {
  const seen: Seen = { serves: 0, dismisses: 0 }
  const note = (action: Action) => {
    if (action.type === 'serveCustomer') seen.serves++
    if (action.type === 'dismissCustomer') seen.dismisses++
  }
  const counted: Core = {
    ...base,
    apply: (state, action) => (note(action), base.apply(state, action)),
    applyResult: (state, action) => (note(action), base.applyResult(state, action)),
  }
  return { counted, seen }
}

describe('takesFreeCustomers in the harness (Story 9.2, AC 5, OD3)', () => {
  it('is set on every clicking profile and not on idle or longRun', () => {
    for (const name of ['active', 'activeHeld', 'baseline', 'mixed', 'longAbsence'])
      expect(PROFILES[name]!.takesFreeCustomers, name).toBe(true)
    for (const name of ['idle', 'longRun']) expect(PROFILES[name]!.takesFreeCustomers ?? false, name).toBe(false)
  })

  it.each(['active', 'baseline', 'activeHeld'])('the %s bot serves every customer it meets, and none is dismissed', (name) => {
    const { counted, seen } = counting(core)
    const result = runOne(counted, PROFILES[name]!, 1, { endTime: 3000 })
    expect(seen.serves, name).toBeGreaterThan(5)
    expect(seen.dismisses, name).toBe(0)
    expect(result.stats.achievements.counters.customersServed, name).toBe(seen.serves)
    expect(result.stats.stoppedEarly, name).toBeNull()
  })

  it('the idle bot ignores customers, serves none, and still passes', () => {
    const { counted, seen } = counting(core)
    const result = runOne(counted, PROFILES.idle!, 1, { endTime: 3000 })
    expect(seen.serves).toBe(0)
    expect(result.stats.achievements.counters.customersServed).toBe(0)
  })

  it('serves at the arrival, so it never lets a customer expire (the stay is longer than a hop)', () => {
    const { counted, seen } = counting(core)
    let arrivals = 0
    const watched: Core = {
      ...counted,
      step: (state, dt, rng) => {
        const next = counted.step(state, dt, rng)
        for (const e of next.outbox) if (e.type === 'customerArrived') arrivals++
        return next
      },
    }
    runOne(watched, PROFILES.active!, 2, { endTime: 3000 })
    expect(arrivals).toBeGreaterThan(5)
    expect(seen.serves).toBe(arrivals)
  })

  it('is deterministic: the same seed serves the same customers and ends on the same Cash earned', () => {
    const once = (seed: number) => {
      const { counted, seen } = counting(core)
      const r = runOne(counted, PROFILES.active!, seed, { endTime: 2500 })
      return { serves: seen.serves, earned: r.stats.achievements.counters.cashEarned }
    }
    expect(once(4)).toEqual(once(4))
  })

  it('earns more with customers served than with them ignored, so the reward is not dead', () => {
    const served = runOne(core, PROFILES.active!, 1, { endTime: 2500 })
    const ignored = runOne(core, { ...PROFILES.active!, takesFreeCustomers: false }, 1, { endTime: 2500 })
    expect(served.finalState.cashEarned).not.toEqual(ignored.finalState.cashEarned)
    expect(toNumber(served.finalState.cashEarned)).toBeGreaterThan(toNumber(ignored.finalState.cashEarned))
  })

  it('the active profile passes every target with free rewards taken (AC 5)', () => {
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
    expect(result.stats.achievements.counters.customersServed).toBeGreaterThan(10)
  })
})
