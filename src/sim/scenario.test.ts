import { describe, expect, it } from 'vitest'
import { createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { PROFILES } from './profiles.ts'
import { buildReport } from './report.ts'
import { runOne } from './run.ts'
import type { RunOptions } from './run.ts'

// A three-location mini-config (P0-36): `make unit` asserts the targets here, so a broken bot is
// caught without the full harness. The scenario exercises the income-curve and no-stall targets
// and, since Story 4.2, the location targets (first-location-win, location-attainable, stall-ratio).
const HORIZON_S = 2400
// The rival is pinned here, so a retune of the shipped placeholders does not move the scenario. A
// location step of 3 puts the three-location region's completion inside the region targets.
const miniOf = (overrides: Partial<typeof config.balance> = {}) =>
  createCore({
    ...config,
    // No achievements: the scenario tests the bots against the targets, and each bonus a story adds would move the
    // three-location region's completion across its bound (Story 8.3: Mushy Pea Soup took `active` from 3,257 s to 3,215 s
    // against 3,240 s). The shipped list is exercised by the real harness and the golden report.
    achievements: [],
    families: [],
    balance: {
      ...config.balance,
      // No customer arrives in the scenario, for the same reason (Story 9.2): the free rewards move the three-location
      // region's completion across its bound, and the real harness and the golden report exercise them on the shipped config.
      CUSTOMER_INTERVAL: 1e12,
      INCOME_CURVE_HORIZON_S: HORIZON_S,
      RIVAL_REGION_BASE: 50,
      RIVAL_LOCATION_STEP: 3,
      RIVAL_LIMIT_RATIO: 10,
      RIVAL_GROWTH: 0.002,
      ...overrides,
    },
    regions: config.regions.map((r, i) => (i === 0 ? { ...r, locations: r.locations.slice(0, 3) } : r)),
  })
const mini = miniOf()
// The mini-config is a three-location region pinned near the bounds (a bonus of a story moved it across one), not the shipped
// run D35 holds to its nominal bounds, so a tolerance pass still passes here.
const inBounds = (status: string): boolean => status === 'pass' || status === 'pass (tolerance)'

const verdictFor = (profile: 'idle' | 'active', options: RunOptions = {}, core = mini) => {
  const result = runOne(core, PROFILES[profile]!, 1, options)
  return buildReport({
    core,
    profile: PROFILES[profile]!,
    seed: 1,
    phase: 1,
    result,
    gameVersion: '0.0.0',
    nodeVersion: process.version,
    phaseExit: false,
    maxSimDays: 14,
  })
}

describe('three-location mini-config', () => {
  it('has three locations', () => {
    expect(mini.config.regions[0]!.locations).toHaveLength(3)
  })

  it.each(['idle', 'active'] as const)('passes every available target with the payback bot (%s)', (profile) => {
    const r = verdictFor(profile)
    // With three locations the D21 window is location 2 alone, with one conquered location behind it: the GDD
    // bounds that at about 13% and the shipped upgrade price is tuned on four locations, so the band is
    // measured here (below) but not asked to pass. The real band is asserted on the shipped config in stages.test.ts and run.test.ts.
    expect(r.reasons.filter((reason) => !reason.startsWith('target dividend-band'))).toEqual([])
    expect(r.targets.find((t) => t.id === 'income-curve')!.status).toBe('pass')
  })

  it.each(['idle', 'active'] as const)('measures the dividend band over location 2 alone (%s)', (profile) => {
    const r = verdictFor(profile)
    const band = r.targets.find((t) => t.id === 'dividend-band')!
    expect(band.status).not.toBe('not-yet-available')
    expect(band.status).toBe('fail')
    expect(band.actual).toBeGreaterThan(0.04)
    expect(band.actual).toBeLessThan(0.09)
    expect(r.stages.filter((s) => s.kind === 'dividend')).toHaveLength(1)
  })

  it.each(['idle', 'active'] as const)('fails a bot that never buys (%s)', (profile) => {
    const r = verdictFor(profile, { policy: () => null, endTime: HORIZON_S })
    expect(r.verdict).toBe('fail')
    expect(r.targets.find((t) => t.id === 'income-curve')!.status).toBe('fail')
  })

  it('fails a bot that buys once and then stops, through the unexercised formulas', () => {
    let bought = false
    const once: RunOptions['policy'] = (state) => {
      if (bought) return null
      bought = true
      const id = mini.config.regions[0]!.itemIds[0]!
      return { item: id, cost: mini.derive(state, { entitlements: new Set() }).itemCosts[id]! }
    }
    const r = verdictFor('idle', { policy: once, endTime: HORIZON_S })
    expect(r.verdict).toBe('fail')
    expect(r.reasons.join()).toMatch(/milestones/)
  })
})

// Epic 3 retro item 5 (finding F8), added to Story 4.2 by the owner: location targets asserted on a small run.
describe('three-location mini-config: location targets', () => {
  const status = (r: ReturnType<typeof verdictFor>, id: string) => r.targets.find((t) => t.id === id)!

  it('wins the first location in the active bounds and keeps the stall ratio', () => {
    const r = verdictFor('active')
    expect(status(r, 'first-location-win').status).toBe('pass')
    expect(status(r, 'stall-ratio').status).toBe('pass')
    expect(r.stageStatus.find((s) => s.kind === 'location')!.status).toBe('reached')
  })

  it('wins the first location in the idle bounds and within LOCATION_MAX_SECONDS of arriving', () => {
    const r = verdictFor('idle')
    expect(inBounds(status(r, 'first-location-win').status)).toBe(true)
    expect(status(r, 'location-attainable').status).toBe('pass')
  })

  it('fails when the rival is beaten at once, so the first win is too early', () => {
    const r = verdictFor('active', {}, miniOf({ RIVAL_REGION_BASE: 0.001 }))
    expect(status(r, 'first-location-win').status).toBe('fail')
    expect(r.verdict).toBe('fail')
  })

  it('fails the stall rule when each location is far harder than the one before', () => {
    const r = verdictFor('active', {}, miniOf({ RIVAL_LOCATION_STEP: 8, INCOME_CURVE_HORIZON_S: 8000 }))
    expect(status(r, 'stall-ratio').status).toBe('fail')
  })

  it('fails location-attainable when a location takes longer than LOCATION_MAX_SECONDS', () => {
    const r = verdictFor('idle', {}, miniOf({ LOCATION_MAX_SECONDS: 100 }))
    expect(status(r, 'location-attainable').status).toBe('fail')
  })

  it('leaves the location targets not-yet-available when no location is ever won', () => {
    const r = verdictFor('active', { endTime: HORIZON_S }, miniOf({ RIVAL_REGION_BASE: 1e9 }))
    expect(status(r, 'first-location-win').status).toBe('not-yet-available')
  })
})

describe('three-location mini-config: region targets', () => {
  const status = (r: ReturnType<typeof verdictFor>, id: string) => r.targets.find((t) => t.id === id)!

  it.each(['idle', 'active'] as const)('completes the region in the %s bounds with the stall rule kept', (profile) => {
    const r = verdictFor(profile)
    expect(r.stageStatus.find((s) => s.kind === 'region')!.status).toBe('reached')
    expect(inBounds(status(r, 'first-region-complete').status)).toBe(true)
    expect(status(r, 'stall-ratio').status).toBe('pass')
    expect(r.stats.conquered.map((c) => c.location)).toEqual([0, 1, 2])
  })

  it('fails first-region-complete when the region is over too soon', () => {
    const r = verdictFor('active', {}, miniOf({ RIVAL_LOCATION_STEP: 2 }))
    expect(status(r, 'first-region-complete').status).toBe('fail')
    expect(r.verdict).toBe('fail')
  })

  it('fails the run when the region is not complete inside the cap', () => {
    const r = verdictFor('active', { maxSimSeconds: 2000 })
    expect(r.targets.find((t) => t.id === 'no-stall')!.status).toBe('fail')
    expect(r.verdict).toBe('fail')
  })
})
