// Story 6.5: the harness buys Night Shift levels by payback, as `baseline` does.
import { describe, expect, it, vi } from 'vitest'
import { fromNumber, toNumber } from '../core/big/index.ts'
import { applyOverrides, createCore } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { config } from '../data/index.ts'
import { createPaybackPolicy } from './policy.ts'
import { PROFILES } from './profiles.ts'
import { buildReport } from './report.ts'
import { runOne } from './run.ts'

vi.setConfig({ testTimeout: 60_000 })

const core = createCore(config)
const { NIGHT_SHIFT_MAX_LEVEL } = config.balance

// Every item at a level where its next copy pays back slower than a Night Shift level does, with Cash to spare.
const lateGame = (patch: Partial<GameState> = {}): GameState => {
  const base = core.initialState(1)
  return {
    ...base,
    owned: Object.fromEntries(config.items.map((item) => [item.id, 400])),
    grillMaster: 400,
    cash: fromNumber(1e300),
    revision: base.revision + 1,
    ...patch,
  }
}

describe('which profiles buy Night Shift', () => {
  it('gives it to baseline and to no other profile', () => {
    expect(PROFILES.baseline!.nightShift).toEqual({ sessionHours: 1, awayHours: 12 })
    for (const [name, profile] of Object.entries(PROFILES))
      if (name !== 'baseline') expect(profile.nightShift, name).toBeUndefined()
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
    // Night Shift levels are not items.
    expect(run.stats.formulas.items.count).toBe(
      Object.entries(run.stats.purchases)
        .filter(([id]) => !['grill-master', 'dividend', 'franchise', 'night-shift'].includes(id))
        .reduce((n, [, c]) => n + c, 0),
    )
    const d = core.derive(run.finalState, core.context())
    expect(d.offlineRate).toBeGreaterThan(config.balance.OFFLINE_RATE)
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
    // At 2 hours of income a level repays in about 85,000 s of the baseline's pattern, and a region 1 item repays in
    // under 40,000 s, so by payback the bot spends on items. Pinned so a retune that changes this is noticed.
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
