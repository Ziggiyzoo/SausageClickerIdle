// Story 6.5: the harness buys Night Shift levels by payback, as `baseline` does.
import { describe, expect, it, vi } from 'vitest'
import { div, fromNumber, gt, mul, toNumber } from '../core/big/index.ts'
import { applyOverrides, createCore } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { config } from '../data/index.ts'
import { createPaybackPolicy, nightShiftPayback } from './policy.ts'
import { holdingEverything } from './held.testing.ts'
import { PHASES } from './phases.ts'
import { PROFILES, nightShiftPattern } from './profiles.ts'
import { createRecorder, NIGHT_SHIFT_PURCHASE } from './recorder.ts'
import { buildReport } from './report.ts'
import { runOne } from './run.ts'

vi.setConfig({ testTimeout: 60_000 })

const core = createCore(config)
const { NIGHT_SHIFT_MAX_LEVEL } = config.balance

// Every item at a level where its next copy pays back slower than a Night Shift level does, with Cash to spare.
const lateGame = (patch: Partial<GameState> = {}): GameState => {
  const base = core.initialState(1)
  return holdingEverything(core, {
    ...base,
    owned: Object.fromEntries(config.items.map((item) => [item.id, 400])),
    grillMaster: 400,
    cash: fromNumber(1e300),
    ...patch,
  })
}

describe('which profiles buy Night Shift', () => {
  it('gives it to baseline by an explicit pattern, to mixed by the lengths of its own absence, and to no other', () => {
    expect(PROFILES.baseline!.nightShift).toEqual({ sessionHours: 1, awayHours: 12 })
    expect(nightShiftPattern(PROFILES.baseline!)).toEqual({ sessionHours: 1, awayHours: 12 })
    expect(nightShiftPattern(PROFILES.mixed!)).toEqual({ sessionHours: 20 / 60, awayHours: 8 })
    for (const [name, profile] of Object.entries(PROFILES)) {
      expect(profile.nightShift === undefined || name === 'baseline', name).toBe(true)
      if (name !== 'baseline' && name !== 'mixed') expect(nightShiftPattern(profile), name).toBeUndefined()
    }
  })

  // No shipped profile has both, so the shipped-profile test above cannot tell which one wins.
  it('prefers an explicit pattern to the lengths of a repeating absence', () => {
    const both = { ...PROFILES.mixed!, nightShift: { sessionHours: 2, awayHours: 3 } }
    expect(nightShiftPattern(both)).toEqual({ sessionHours: 2, awayHours: 3 })
  })

  it('ignores an absence that does not repeat', () => {
    const once = { ...PROFILES.mixed!, absence: { ...PROFILES.mixed!.absence!, repeat: false } }
    expect(nightShiftPattern(once)).toBeUndefined()
  })

  it('does not value a level over a single absence: longAbsence never buys one', () => {
    expect(createPaybackPolicy(core, PROFILES.longAbsence!)(lateGame())?.nightShift).toBeUndefined()
  })

  it('leaves a profile without it alone, whatever the state', () => {
    expect(createPaybackPolicy(core, PROFILES.active!)(lateGame())?.nightShift).toBeUndefined()
  })
})

describe('the payback policy with a Night Shift pattern (AC 4)', () => {
  const policy = createPaybackPolicy(core, PROFILES.baseline!)

  it('chooses a Night Shift level once every other purchase pays back more slowly', () => {
    const choice = policy(lateGame())
    expect(choice?.nightShift).toBe(true)
    const price = core.derive(lateGame(), core.context()).nightShift.cost
    expect(toNumber(choice!.cost)).toBe(toNumber(price))
  })

  it('prefers a purchase that pays back faster: early on it never picks one', () => {
    const early = { ...core.initialState(1), cash: fromNumber(1000) }
    expect(policy(early)?.nightShift).toBeUndefined()
  })

  it('has no payback for a pattern of no time at all (a pin: Big divides by zero to zero, so the gain is not positive)', () => {
    const empty = { ...PROFILES.baseline!, nightShift: { sessionHours: 0, awayHours: 0 } }
    expect(nightShiftPayback(core, empty, lateGame())).toBeNull()
  })

  it('stops at the maximum level', () => {
    const maxed = lateGame({ dimensionScope: { nightShift: NIGHT_SHIFT_MAX_LEVEL } })
    expect(policy(maxed)?.nightShift).toBeUndefined()
  })

  it('values a level by the Cash it adds to the profile’s absence: a longer cycle makes it pay back later', () => {
    const at = (level: number) =>
      lateGame({ owned: Object.fromEntries(config.items.map((item) => [item.id, level])), grillMaster: level })
    // The lowest level at which every item's next copy pays back more slowly than a Night Shift level.
    const firstLevel = (profile: typeof PROFILES.baseline) => {
      const pick = createPaybackPolicy(core, profile!)
      for (let level = 100; level <= 500; level += 5) if (pick(at(level))?.nightShift === true) return level
      return Infinity
    }
    const daily = firstLevel({ ...PROFILES.baseline!, nightShift: { sessionHours: 1, awayHours: 24 } })
    expect(daily).toBeGreaterThan(firstLevel(PROFILES.baseline))
    // The cycle is play plus away, so a longer session spreads the same credit over more seconds.
    const longSession = firstLevel({ ...PROFILES.baseline!, nightShift: { sessionHours: 12, awayHours: 12 } })
    expect(longSession).toBeGreaterThan(firstLevel(PROFILES.baseline))
  })

  // Issue #143: after a Move on the items are gone, so the price is the best income's, and the bot pays what `apply` charges.
  it('prices a level on the best income after a move', () => {
    const state = lateGame()
    const now = core.derive(state, core.context()).incomeBeforeEvents
    const moved = { ...state, highestIncome: mul(now, fromNumber(100)), revision: state.revision + 1 }
    const { cost, payback } = nightShiftPayback(core, PROFILES.baseline!, moved)!
    const line = core.derive(moved, core.context()).nightShift
    expect(toNumber(cost)).toBe(toNumber(line.cost))
    const hours = config.balance.NIGHT_SHIFT_BASE_HOURS * 3600
    expect(toNumber(div(cost, mul(moved.highestIncome, fromNumber(hours))))).toBeCloseTo(1, 9)
    // The gain follows the income now and the price the best, so a move makes a level repay later, not sooner.
    expect(gt(payback, nightShiftPayback(core, PROFILES.baseline!, state)!.payback)).toBe(true)
  })

  it('never prices a level at 0: with no income there is nothing to buy', () => {
    expect(policy({ ...core.initialState(1), cash: fromNumber(1e9) })?.nightShift).toBeUndefined()
  })
})

describe('a run that buys it', () => {
  it('buys through the real core, counts it apart from items and raises the offline figures', () => {
    const start = core.apply(lateGame(), { type: 'setAttention', on: true })
    const run = runOne(core, PROFILES.baseline!, 1, { start, endTime: start.time + 60 })
    expect(run.fault).toBeNull()
    expect(run.stats.stoppedEarly).toBeNull()
    expect(run.stats.purchases['night-shift']).toBeGreaterThan(0)
    expect(run.finalState.dimensionScope.nightShift).toBe(run.stats.purchases['night-shift'])
    expect(run.stats.formulas.items.count).toBe(
      Object.entries(run.stats.purchases)
        .filter(([id]) => !['grill-master', 'dividend', 'franchise', 'night-shift'].includes(id))
        .reduce((n, [, c]) => n + c, 0),
    )
    const d = core.derive(run.finalState, core.context())
    expect(d.offlineRate).toBeGreaterThan(config.balance.OFFLINE_RATE)
  })
})

describe('Phase 2 first Night Shift purchase', () => {
  const phase = PHASES.get(2)!
  const profile = PROFILES.baseline!
  const report = (result: ReturnType<typeof runOne>, buyer = profile) =>
    buildReport({
      core,
      profile: buyer,
      seed: 1,
      phase: 2,
      result,
      gameVersion: '0.0.0',
      nodeVersion: process.version,
      phaseExit: false,
      maxSimDays: 14,
    })

  it('records a successful purchase through the driver', () => {
    const start = lateGame()
    const result = runOne(core, profile, 1, { start, endTime: start.time + 1, phase })

    expect(result.stats.purchases[NIGHT_SHIFT_PURCHASE]).toBeGreaterThan(0)
    expect(report(result).firstNightShiftPurchase).toEqual({ wallSeconds: 0, gameSeconds: 0 })
  })

  it('leaves the reading empty when the core refuses the purchase', () => {
    const refusing = {
      ...core,
      apply: ((state, action) =>
        action.type === 'buyNightShift' ? state : core.apply(state, action)) satisfies typeof core.apply,
    }
    const start = lateGame()
    const result = runOne(refusing, profile, 1, { start, endTime: start.time + 1, phase })

    expect(result.fault).toContain('night-shift')
    expect(result.stats.purchases[NIGHT_SHIFT_PURCHASE]).toBeUndefined()
    expect(report(result).firstNightShiftPurchase).toBeNull()
  })

  it('keeps the first Night Shift success, dated from launch on both clocks', () => {
    const mixed = PROFILES.mixed!
    const result = runOne(core, mixed, 1, { endTime: 30, phase })
    const live = { state: { ...core.initialState(1), time: 25 } }
    const recorder = createRecorder(core, live, live.state.time)
    recorder.notePurchase(config.items[0]!.id)
    recorder.noteAway(300)
    live.state = { ...live.state, time: 40 }
    recorder.notePurchase(NIGHT_SHIFT_PURCHASE)
    live.state = { ...live.state, time: 50 }
    recorder.notePurchase(NIGHT_SHIFT_PURCHASE)

    const reading = report({ ...result, stages: recorder.stages }, mixed)
    expect(reading.firstNightShiftPurchase).toEqual({ wallSeconds: 315, gameSeconds: 15 })
    expect(reading.stages.filter(({ kind }) => kind === 'firstPurchase')).toHaveLength(1)
  })
})

describe('the shipped baseline run passes with Night Shift in its policy (AC 4)', () => {
  const profile = PROFILES.baseline!
  const result = runOne(core, profile, 1)
  const report = buildReport({
    core,
    profile,
    seed: 1,
    phase: 1,
    result,
    gameVersion: '0.0.0',
    nodeVersion: process.version,
    phaseExit: false,
    maxSimDays: 14,
  })

  it('passes every target', () => {
    expect(report.reasons).toEqual([])
    expect(report.verdict).toBe('pass')
  })

  it('does not buy one in region 1 at the GDD price: a level costs hours of income and pays back in days', () => {
    // At 2 hours of the best income a level repays in at least 98,526 s of the baseline pattern (more once the income now is
    // below the best) and a region 1 item in under 40,000 s (the first figure is pinned below). This test pins only the
    // outcome, so a retune that changes it shows.
    expect(result.stats.purchases['night-shift'] ?? 0).toBe(0)
  })

  it('buys one in region 1 when the price is cut far enough, and still passes', () => {
    const cheap = createCore(applyOverrides(config, { NIGHT_SHIFT_BASE_HOURS: 0.02 }))
    const run = runOne(cheap, profile, 1)
    expect(run.stats.purchases['night-shift']).toBeGreaterThan(0)
    const cheapReport = buildReport({
      core: cheap,
      profile,
      seed: 1,
      phase: 1,
      result: run,
      gameVersion: '0.0.0',
      nodeVersion: process.version,
      phaseExit: false,
      maxSimDays: 14,
    })
    expect(cheapReport.verdict).toBe('pass')
  })
})

describe('the shipped offline-rate ceiling', () => {
  it('accepts the shipped values, which top out at 0.95, and no state derives a rate above 1', () => {
    const b = config.balance
    expect(
      b.OFFLINE_RATE + b.BEFORE_YOU_GO_RATE * b.MINIGAME_REWARD_CAP + b.NIGHT_SHIFT_RATE_STEP * NIGHT_SHIFT_MAX_LEVEL,
    ).toBeCloseTo(0.95, 12)
    const best: GameState = {
      ...core.initialState(1),
      beforeYouGo: { band: 'perfect', fraction: 1 },
      dimensionScope: { nightShift: NIGHT_SHIFT_MAX_LEVEL },
    }
    expect(core.derive(best, core.context()).offlineRate).toBeLessThanOrEqual(1)
  })
})

// The figure the deferred-work entry said was "measured at build, not pinned by a test". It does not depend on income: the
// price and the gain both scale with it, so it is a function of the config and the pattern alone.
describe('the payback of the first Night Shift level at the shipped price (Story 6.6)', () => {
  const states = [lateGame(), { ...core.initialState(1), owned: { 'bun-tray': 30 }, revision: 5 }]

  it('is 98,526 s of a baseline cycle and 150,000 s of a mixed one, whatever the income', () => {
    for (const state of states) {
      expect(toNumber(nightShiftPayback(core, PROFILES.baseline!, state)!.payback)).toBeCloseTo(98_526.3158, 3)
      expect(toNumber(nightShiftPayback(core, PROFILES.mixed!, state)!.payback)).toBeCloseTo(150_000, 6)
    }
  })

  it('has none for a profile with no cycle', () => {
    expect(nightShiftPayback(core, PROFILES.longAbsence!, states[0]!)).toBeNull()
    expect(nightShiftPayback(core, PROFILES.active!, states[0]!)).toBeNull()
  })
})
