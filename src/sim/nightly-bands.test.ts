import { describe, expect, it, vi } from 'vitest'
import { toNumber, decodeBig } from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import { balance } from '../data/balance.ts'
import { config } from '../data/index.ts'
import { targetsFor } from '../data/targets/phase1.ts'
import { main } from './cli.ts'
import { PROFILES } from './profiles.ts'
import { buildReport } from './report.ts'
import { runOne } from './run.ts'

// Sprint change proposal 2026-12-26 P5 (B3): `mixed` and `longAbsence` get regression bands, owner placeholders. They catch
// movement and are not design targets; a moved band follows D35.
vi.setConfig({ testTimeout: 120_000 })

const core = createCore(config)
const targets = targetsFor(balance)
const band = (id: string, profile: string) => targets.find((t) => t.id === id)!.profiles[profile]!

// The range over seeds 1 to 5 on the shipped constants, last measured for issue #133 (dividends priced on the best income), with
// `npm run sim -- --phase 1 --profile mixed,longAbsence --seeds 1-5`. Region time is the game clock: play seconds, the
// "Region complete, game" column, because the wall clock is mostly the time away.
const RANGE = {
  mixed: { region: [2400, 2400], income: [698_618.33, 2_100_928.87] },
  longAbsence: { region: [3042.04, 3113.46], income: [172_890.42, 449_392.84] },
} as const

describe('the nightly regression bands', () => {
  for (const profile of ['mixed', 'longAbsence'] as const) {
    for (const [id, key] of [
      ['regression-region-complete', 'region'],
      ['regression-end-income', 'income'],
    ] as const) {
      it(`${profile} ${id} is the seeds 1 to 5 range widened by 25% each side, rounded outward to 3 figures`, () => {
        const [lo, hi] = RANGE[profile][key]
        const b = band(id, profile)
        expect(b.min).toBeLessThanOrEqual(lo * 0.75)
        expect(b.min).toBeGreaterThanOrEqual(lo * 0.75 * 0.99)
        expect(b.max).toBeGreaterThanOrEqual(hi * 1.25)
        expect(b.max).toBeLessThanOrEqual(hi * 1.25 * 1.01)
      })
    }
  }

  it('holds on every shipped run of seeds 1 to 5, so the nightly job passes on main', () => {
    for (const profile of ['mixed', 'longAbsence']) {
      for (const seed of [1, 2, 3, 4, 5]) {
        const result = runOne(core, PROFILES[profile]!, seed)
        const report = buildReport({
          core,
          profile: PROFILES[profile]!,
          seed,
          phase: 1,
          result,
          gameVersion: '0.0.0',
          nodeVersion: 'v26',
          phaseExit: false,
          maxSimDays: 14,
        })
        const ids = report.targets.map((t) => t.id)
        expect(ids, `${profile} ${seed}`).toEqual(
          expect.arrayContaining(['regression-region-complete', 'regression-end-income']),
        )
        expect(
          report.targets.filter((t) => t.status !== 'pass').map((t) => `${t.id} ${t.status}`),
          `${profile} ${seed}`,
        ).toEqual([])
        expect(report.verdict).toBe('pass')
        // The bands read the same numbers the report prints.
        const end = toNumber(decodeBig(result.samples.at(-1)!.income))
        const incomeBand = band('regression-end-income', profile)
        expect(end).toBeGreaterThanOrEqual(incomeBand.min!)
        expect(end).toBeLessThanOrEqual(incomeBand.max!)
      }
    }
  })

  // The Story 9.5 constants (before this fix) moved longAbsence end income about 3 times on seed 2 (621,659 against 195,026 a
  // second). That is the movement B3 said nothing caught.
  it('exits non-zero when a constant moves a profile out of its band', () => {
    const out = main([
      'run',
      '--phase',
      '1',
      '--profile',
      'longAbsence',
      '--seeds',
      '2',
      '--set',
      'CUSTOMER_BULK_BIG_SECONDS=900',
      '--set',
      'CUSTOMER_CRITIC_BIG_MULTIPLIER=5',
      '--set',
      'RIVAL_REGION_BASE=50',
    ])
    expect(out.code).toBe(1)
    expect(out.stdout).toMatch(/regression-end-income \| fail/)
  })
})
