// Story 9.1, AC 6: customers visit the harness's bots (the game is open for the whole run), and the `idle` profile ignores
// them and still passes. Story 9.2 gives the clicking profiles `takesFreeCustomers` (`free-customers.test.ts`).
import { describe, expect, it, vi } from 'vitest'
import { createCore } from '../core/index.ts'
import type { Action, Core } from '../core/index.ts'
import { config } from '../data/index.ts'
import { PROFILES } from './profiles.ts'
import { buildReport } from './report.ts'
import { runOne } from './run.ts'

vi.setConfig({ testTimeout: 30_000 })
const core = createCore(config)

// Records the arrivals a run raises, as `step` raises them before the recorder drains the outbox, and every dismissal the
// bot sends.
const counting = (base: Core) => {
  const seen = { arrivals: [] as { type: string; at: number }[], customerActions: 0 }
  const note = (action: Action) => {
    if (action.type === 'dismissCustomer') seen.customerActions++
  }
  const counted: Core = {
    ...base,
    step: (state, dt, rng) => {
      const next = base.step(state, dt, rng)
      for (const e of next.outbox) if (e.type === 'customerArrived') seen.arrivals.push({ type: e.id, at: e.at })
      return next
    },
    apply: (state, action, rng) => {
      note(action)
      return base.apply(state, action, rng)
    },
    applyResult: (state, action, rng) => {
      note(action)
      return base.applyResult(state, action, rng)
    },
  }
  return { counted, seen }
}

describe('customers in the harness (Story 9.1)', () => {
  it.each(['idle', 'active', 'baseline', 'activeHeld'])('visit the %s bot', (name) => {
    const { counted, seen } = counting(core)
    const result = runOne(counted, PROFILES[name]!, 1, { endTime: 3000 })
    expect(seen.arrivals.length, name).toBeGreaterThan(5)
    // The bot never dismisses one: it serves it (`takesFreeCustomers`) or ignores it.
    expect(seen.customerActions, name).toBe(0)
    expect(result.stats.stoppedEarly, name).toBeNull()
  })

  it('is deterministic: the same seed gives the same arrivals, by type and time', () => {
    const arrivals = (seed: number) => {
      const { counted, seen } = counting(core)
      runOne(counted, PROFILES.active!, seed, { endTime: 3000 })
      return seen.arrivals
    }
    const a = arrivals(2)
    expect(a.length).toBeGreaterThan(5)
    expect(arrivals(2)).toEqual(a)
    expect(arrivals(3)).not.toEqual(a)
  })

  it('passes every target for the idle profile with customers ignored', () => {
    const result = runOne(core, PROFILES.idle!, 1)
    const report = buildReport({
      core,
      profile: PROFILES.idle!,
      seed: 1,
      phase: 1,
      result,
      gameVersion: '0.0.0',
      nodeVersion: process.version,
      phaseExit: false,
      maxSimDays: 14,
    })
    expect(report.verdict).toBe('pass')
    expect(report.failures).toEqual([])
  })
})
