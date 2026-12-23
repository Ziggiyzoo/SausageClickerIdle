// Story 8.5 (owner decision OD7): Not Today, Chippy needs 50 countered events, which Phase 1 does not reach at the
// placeholder EVENT_INTERVAL, so the harness unlocks the auto-counter from the start (a sim option, test setup) and the
// `active` and `baseline` profiles must still pass every target. The per-PR golden report does not use the option.
import { describe, expect, it } from 'vitest'
import { createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { PROFILES } from './profiles.ts'
import { buildReport } from './report.ts'
import { runOne } from './run.ts'

const core = createCore(config)
const SEEDS = [1, 2, 3, 4, 5]

describe('the sim option that unlocks the auto-counter from the start', () => {
  it('holds Not Today, Chippy at the start, and not without the option', () => {
    const on = runOne(core, PROFILES.idle!, 1, { endTime: 10, autoCounter: true })
    const off = runOne(core, PROFILES.idle!, 1, { endTime: 10 })
    expect(core.achievements.unlocked(on.finalState, 'auto-counter')).toBe(true)
    expect(core.achievements.unlocked(off.finalState, 'auto-counter')).toBe(false)
  })

  it('counters events with no clicks at all (the idle profile), so the option does something', () => {
    const run = runOne(core, PROFILES.idle!, 1, { endTime: 3000, autoCounter: true })
    expect(run.stats.clicks).toBe(0)
    expect(run.stats.events.started).toBeGreaterThan(0)
    expect(run.stats.events.countered).toBeGreaterThan(0)
  })
})

describe.each(['active', 'baseline'])('the %s profile with the auto-counter unlocked', (name) => {
  it.each(SEEDS)(
    'passes every target on seed %i',
    (seed) => {
      const profile = PROFILES[name]!
      const result = runOne(core, profile, seed, { autoCounter: true })
      const report = buildReport({
        core,
        profile,
        seed,
        phase: 1,
        result,
        gameVersion: '0.0.0',
        nodeVersion: process.version,
        phaseExit: false,
        maxSimDays: 14,
      })
      expect(report.failures).toEqual([])
      expect(report.verdict).toBe('pass')
      expect(core.achievements.unlocked(result.finalState, 'auto-counter')).toBe(true)
    },
    120_000,
  )
})
