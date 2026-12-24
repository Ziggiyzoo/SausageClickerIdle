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
})

describe('the auto-counter counters events in a harness run', () => {
  // A mutant that stops the auto-counter running leaves the targets passing (its only other effect, the 1% bonus, is
  // small), so the events countered are compared: the same player clicks, and the option adds countered events on top.
  // Both runs stop at the same time: region 1 now completes after 3,600 s, so a run that stops at completion would end
  // at a different time with the option (the unlock's bonus) and the click counts would differ by a few seconds' worth.
  it('counters more events with the option than without, on the same clicks', () => {
    let on = 0
    let off = 0
    for (const seed of SEEDS) {
      const a = runOne(core, PROFILES.active!, seed, { autoCounter: true, endTime: 3600 })
      const b = runOne(core, PROFILES.active!, seed, { endTime: 3600 })
      on += a.finalState.eventsCountered
      off += b.finalState.eventsCountered
      // The unlock's bonus shifts timings, so a click or so may land on either side of the run's end.
      expect(Math.abs(a.finalState.clicks - b.finalState.clicks)).toBeLessThanOrEqual(2)
    }
    expect(on).toBeGreaterThan(off)
  }, 120_000)
})

describe('the option needs a config that has an auto-counter achievement', () => {
  it('stops with an error when none unlocks it, instead of marking the report', () => {
    const bare = createCore({ ...config, achievements: config.achievements.filter((a) => a.unlock !== 'auto-counter') })
    expect(() => runOne(bare, PROFILES.idle!, 1, { endTime: 10, autoCounter: true })).toThrow(/auto-counter/)
  })

  it('freezes the state it starts from, even when the start is already attentive', () => {
    const open = core.apply(core.initialState(1), { type: 'setAttention', on: true })
    const out = runOne(core, PROFILES.idle!, 1, { endTime: 0, autoCounter: true, start: open })
    expect(Object.isFrozen(out.finalState)).toBe(true)
    expect(Object.isFrozen(out.finalState.achievements)).toBe(true)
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
