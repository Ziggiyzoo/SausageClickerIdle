// Story 9.1, AC 6: customers visit the harness's bots (the game is open for the whole run), and the `idle` profile ignores
// them and still passes. The harness never takes a customer in this story (9.2 adds `takesFreeCustomers`).
import { describe, expect, it, vi } from 'vitest'
import { createCore } from '../core/index.ts'
import type { Core } from '../core/index.ts'
import { config } from '../data/index.ts'
import { PROFILES } from './profiles.ts'
import { buildReport } from './report.ts'
import { runOne } from './run.ts'

vi.setConfig({ testTimeout: 30_000 })
const core = createCore(config)

// Counts the arrivals a run raises, as `step` raises them, before the recorder drains the outbox.
const counting = (base: Core) => {
  const seen = { arrivals: 0 }
  const counted: Core = {
    ...base,
    step: (state, dt, rng) => {
      const next = base.step(state, dt, rng)
      seen.arrivals += next.outbox.filter((e) => e.type === 'customerArrived').length
      return next
    },
  }
  return { counted, seen }
}

describe('customers in the harness (Story 9.1)', () => {
  it.each(['idle', 'active', 'baseline', 'activeHeld'])('visit the %s bot, and it serves none', (name) => {
    const { counted, seen } = counting(core)
    const result = runOne(counted, PROFILES[name]!, 1, { endTime: 3000 })
    expect(seen.arrivals, name).toBeGreaterThan(5)
    expect(result.finalState.customersServed, name).toBe(0)
    expect(result.stats.stoppedEarly, name).toBeNull()
  })

  it('is deterministic: the same seed gives the same customers stream', () => {
    const a = runOne(core, PROFILES.active!, 2, { endTime: 3000 }).finalState.rng.customers
    const b = runOne(core, PROFILES.active!, 2, { endTime: 3000 }).finalState.rng.customers
    expect(a).toEqual(b)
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
    expect(result.finalState.customersServed).toBe(0)
  })
})
