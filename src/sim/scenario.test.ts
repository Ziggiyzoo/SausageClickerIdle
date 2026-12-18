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
const miniOf = (overrides: Partial<typeof config.balance> = {}) =>
  createCore({
    ...config,
    balance: { ...config.balance, INCOME_CURVE_HORIZON_S: HORIZON_S, ...overrides },
    regions: config.regions.map((r, i) => (i === 0 ? { ...r, locations: r.locations.slice(0, 3) } : r)),
  })
const mini = miniOf()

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
    expect(r.reasons).toEqual([])
    expect(r.verdict).toBe('pass')
    expect(r.targets.find((t) => t.id === 'income-curve')!.status).toBe('pass')
  })

  it.each(['idle', 'active'] as const)('fails a bot that never buys (%s)', (profile) => {
    const r = verdictFor(profile, { policy: () => null })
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
    const r = verdictFor('idle', { policy: once })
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
    expect(status(r, 'first-location-win').status).toBe('pass')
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
    const r = verdictFor('active', {}, miniOf({ RIVAL_REGION_BASE: 1e9 }))
    expect(status(r, 'first-location-win').status).toBe('not-yet-available')
  })
})
