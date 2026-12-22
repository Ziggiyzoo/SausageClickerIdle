import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain .mjs script with no type declarations
import { CI_SIM, NIGHTLY_SIM, nightlySimArgs } from '../../scripts/ci-sim-args.mjs'
import { parseReports } from '../../src/sim/compare.ts'

const OUT = 'reports/nightly.json'

describe('the nightly offline tier (Story 6.6, OD2)', () => {
  it('runs mixed and longAbsence over seeds 1 to 5, and the per-PR run keeps its four profiles', () => {
    expect(NIGHTLY_SIM.profiles).toBe('mixed,longAbsence')
    expect(NIGHTLY_SIM.seeds).toBe('1-5')
    expect(CI_SIM.profiles).toBe('idle,active,baseline,activeHeld')
    for (const name of NIGHTLY_SIM.profiles.split(',')) expect(CI_SIM.profiles.split(',')).not.toContain(name)
    expect(nightlySimArgs({ out: 'a.json' }).join(' ')).toContain('--profile mixed,longAbsence --seeds 1-5')
  })

  it('is the `sim:nightly` npm script, and the testing standard names it', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }
    expect(pkg.scripts['sim:nightly']).toBe('node scripts/nightly-sim.mjs')
    expect(readFileSync('docs/standards/testing.md', 'utf8')).toContain('npm run sim:nightly')
  })

  it('writes a report of every nightly run and exits 0 when they all finish', () => {
    rmSync(OUT, { force: true })
    const r = spawnSync(process.execPath, ['scripts/nightly-sim.mjs'], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_STEP_SUMMARY: '' },
    })
    expect(r.status, r.stderr).toBe(0)
    expect(existsSync('reports/nightly.md')).toBe(true)
    const reports = parseReports(readFileSync(OUT, 'utf8'), OUT)
    expect(reports.map((x) => `${x.meta.profile}:${x.meta.seed}`).sort()).toEqual(
      ['mixed', 'longAbsence'].flatMap((p) => [1, 2, 3, 4, 5].map((s) => `${p}:${s}`)).sort(),
    )
    expect(reports.every((x) => x.verdict === 'pass')).toBe(true)
  }, 120_000)
})
