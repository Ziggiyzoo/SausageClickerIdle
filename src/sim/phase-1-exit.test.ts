import { describe, expect, it, vi } from 'vitest'
import { profileGroups, stageDefs } from '../data/targets/phase1.ts'
import { withMoveOn } from './pair.ts'
import { PROFILES } from './profiles.ts'
import { core, outsideNominal, reportOf, runOf } from './region-1.testing.ts'
import type { Report } from './report.ts'

vi.setConfig({ testTimeout: 60_000 })

// Story 10.9, the Phase 1 exit (H-1, D35): the run CI makes (`idle,active,baseline,activeHeld`, seeds 1 to 5) read as a
// `--phase-exit` run, on the shipped config. CI leaves `--phase-exit` off, so no other test asks a shipped run for its
// required stages, and the 20-seed nominal tests (`region-1-*.test.ts`) read their reports with it off too.
const SEEDS = [1, 2, 3, 4, 5]
const PROFILE_NAMES = ['idle', 'active', 'baseline', 'activeHeld']

const exitReport = (profile: string, seed: number): Report => {
  const result = runOf(core, profile, seed)
  // A faulted or early-stopped run would still yield a report, so the run itself is asserted clean.
  expect(result.fault, `${profile} seed ${seed} fault`).toBeNull()
  const partner = PROFILES[profile]!.pairedWith
  if (partner !== undefined) expect(runOf(core, partner, seed).fault, `${partner} seed ${seed} fault`).toBeNull()
  const run = partner === undefined ? result : withMoveOn(result, runOf(core, partner, seed))
  return reportOf(profile, seed, run, true)
}

let built: { readonly profile: string; readonly seed: number; readonly report: Report }[] | undefined
const reports = (): { readonly profile: string; readonly seed: number; readonly report: Report }[] =>
  (built ??= PROFILE_NAMES.flatMap((profile) =>
    SEEDS.map((seed) => ({ profile, seed, report: exitReport(profile, seed) })),
  ))

describe('the Phase 1 exit run on the shipped config (seeds 1 to 5, as CI runs them)', () => {
  it('is an exit run that passes for every profile and seed', () => {
    for (const { profile, seed, report } of reports()) {
      expect(report.meta.phaseExit, `${profile} seed ${seed}`).toBe(true)
      expect({ profile, seed, reasons: report.reasons, failures: report.failures }).toEqual({
        profile,
        seed,
        reasons: [],
        failures: [],
      })
      expect(report.verdict, `${profile} seed ${seed}`).toBe('pass')
    }
  })

  it('has produced every stage marked requiredAtPhase1Exit that the profile is asked for (H-1)', () => {
    const required = stageDefs.filter((d) => d.requiredAtPhase1Exit)
    expect(required.map((d) => d.kind).sort()).toEqual([
      'dividend',
      'firstPurchase',
      'incomeCurve',
      'location',
      'moveOn',
      'region',
    ])
    for (const { profile, seed, report } of reports()) {
      const group = profileGroups[profile]
      expect(group, `${profile} has a target group`).toBeDefined()
      const asked = required.filter((d) => d.groups === undefined || d.groups.includes(group!))
      for (const d of asked)
        expect(
          report.stageStatus.find((s) => s.kind === d.kind)?.status,
          `${profile} seed ${seed} stage ${d.kind}`,
        ).toBe('reached')
    }
    expect(
      stageDefs.filter((d) => d.requiredAtPhase1Exit && d.groups?.includes('held')).map((d) => d.kind),
      'only the held group is asked for moveOn',
    ).toEqual(['moveOn'])
  })

  it('passes every target on its nominal bound, with no pass (tolerance), and only milestone-1000 unmeasured (D35)', () => {
    const bad: string[] = []
    for (const { profile, seed, report } of reports())
      for (const t of report.targets) {
        if (t.status === 'not-yet-available' && t.id === 'milestone-1000-reachable') continue
        if (t.status !== 'pass' || outsideNominal(t))
          bad.push(`${profile} seed ${seed} ${t.id}: ${t.status} (${t.actual}, nominal ${JSON.stringify(t.nominal)})`)
      }
    expect(bad).toEqual([])
  })

  it('measures the targets the exit names, so the checks above are not vacuous', () => {
    const idsOf = (profile: string): string[] => exitReport(profile, 1).targets.map((t) => t.id)
    for (const profile of ['idle', 'active', 'baseline'])
      expect(idsOf(profile), profile).toEqual(
        expect.arrayContaining(['first-location-win', 'first-region-complete', 'stall-ratio', 'dividend-band']),
      )
    expect(idsOf('idle')).toContain('location-attainable')
    expect(idsOf('activeHeld')).toEqual(expect.arrayContaining(['stall-ratio', 'move-on-delay']))
  })

  it('passes move-on-delay on its nominal bound for the held profile', () => {
    for (const seed of SEEDS) {
      const t = exitReport('activeHeld', seed).targets.find((x) => x.id === 'move-on-delay')!
      expect(t.status, `seed ${seed}`).toBe('pass')
      expect(t.actual, `seed ${seed}`).not.toBeNull()
      expect(outsideNominal(t), `seed ${seed}`).toBe(false)
    }
  })
})
