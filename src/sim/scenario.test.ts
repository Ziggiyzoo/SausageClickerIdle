import { describe, expect, it } from 'vitest'
import { createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { PROFILES } from './profiles.ts'
import { buildReport } from './report.ts'
import { runOne } from './run.ts'
import type { RunOptions } from './run.ts'

// A three-location mini-config (P0-36): `make unit` asserts the targets here, so a broken bot is
// caught without the full harness. Locations carry no mechanics yet, so for now the scenario
// exercises the income-curve and no-stall targets; location targets join as their stages land.
const mini = createCore({
  ...config,
  balance: { ...config.balance, INCOME_CURVE_HORIZON_S: 600 },
  regions: config.regions.map((r, i) => (i === 0 ? { ...r, locations: r.locations.slice(0, 3) } : r)),
})

const verdictFor = (profile: 'idle' | 'active', options: RunOptions = {}) => {
  const result = runOne(mini, PROFILES[profile]!, 1, options)
  return buildReport({
    core: mini,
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
