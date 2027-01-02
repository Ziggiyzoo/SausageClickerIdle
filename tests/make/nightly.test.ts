import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain .mjs script with no type declarations
import { CI_SIM, NIGHTLY_SIM, ciPhase2SimArgs, nightlySimArgs } from '../../scripts/ci-sim-args.mjs'

// The nightly runs themselves are exercised by src/sim/offline-profiles.test.ts; this file checks the wiring only, so
// `make unit` does not run all ten of them twice.
describe('the nightly offline tier (Story 6.6, OD2)', () => {
  it('runs mixed and longAbsence over seeds 1 to 5, and the per-PR run keeps its four profiles', () => {
    expect(NIGHTLY_SIM.profiles).toBe('mixed,longAbsence')
    expect(NIGHTLY_SIM.seeds).toBe('1-5')
    expect(CI_SIM.profiles).toBe('idle,active,baseline,activeHeld')
    for (const name of NIGHTLY_SIM.profiles.split(',')) expect(CI_SIM.profiles.split(',')).not.toContain(name)
    expect(nightlySimArgs({ out: 'a.json' }).join(' ')).toBe(
      'src/sim/cli.ts run --phase 1 --profile mixed,longAbsence --seeds 1-5 --out a.json',
    )
  })

  it('keeps both nightly profiles out of the Phase 2 per-PR run', () => {
    const args = ciPhase2SimArgs({ out: 'a.json' }) as string[]
    const profiles = args[args.indexOf('--profile') + 1].split(',')
    for (const name of NIGHTLY_SIM.profiles.split(',')) expect(profiles).not.toContain(name)
  })

  it('is the `sim:nightly` npm script', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }
    expect(pkg.scripts['sim:nightly']).toBe('node scripts/nightly-sim.mjs')
  })

  it('removes the last reports before it runs, so a failed run leaves none to be read as this one', () => {
    // Run from an empty directory: the script's sim entry point is not there, so the run fails at once.
    const dir = mkdtempSync(join(tmpdir(), 'nightly-'))
    try {
      mkdirSync(join(dir, 'reports'))
      writeFileSync(join(dir, 'reports/nightly.json'), '[]')
      writeFileSync(join(dir, 'reports/nightly.md'), 'stale')
      const r = spawnSync(process.execPath, [resolve('scripts/nightly-sim.mjs')], { cwd: dir, encoding: 'utf8' })
      expect(r.status).not.toBe(0)
      expect(existsSync(join(dir, 'reports/nightly.json'))).toBe(false)
      expect(existsSync(join(dir, 'reports/nightly.md'))).toBe(false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
