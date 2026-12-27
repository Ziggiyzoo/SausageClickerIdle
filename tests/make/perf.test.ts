import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import e2e from '../../playwright.config.ts'
import perf from '../../playwright.perf.config.ts'

// The run itself is `npm run perf` and takes 10 minutes, so it is not in `make unit` or `make integration` (OD5). These cases
// check its wiring only, without a browser.
describe('the perf run (Story 10.8, OD5)', () => {
  it('is the `perf` npm script, and not part of the e2e suite', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }
    expect(pkg.scripts['perf']).toBe('node scripts/perf.mjs')
    expect(pkg.scripts['test:e2e']).toBe('playwright test')
    // The two suites read different folders and neither config names the other's, so the perf spec cannot join `npm run test:e2e`.
    expect(e2e.testDir).toBe('tests/e2e')
    expect(perf.testDir).toBe('tests/perf')
    expect(e2e.projects?.some((p) => p.testDir !== undefined && p.testDir !== 'tests/e2e')).toBeFalsy()
  })

  it('removes the last report before it runs, so a run that fails early leaves none to be read as this one', () => {
    // Run from an empty directory: Playwright is not there, so the run fails at once.
    const dir = mkdtempSync(join(tmpdir(), 'perf-'))
    try {
      mkdirSync(join(dir, 'reports'))
      writeFileSync(join(dir, 'reports/perf.json'), '{}')
      writeFileSync(join(dir, 'reports/perf.md'), 'stale')
      writeFileSync(join(dir, 'reports/nightly.json'), '[]')
      const r = spawnSync(process.execPath, [resolve('scripts/perf.mjs')], { cwd: dir, encoding: 'utf8' })
      expect(r.status).not.toBe(0)
      // It failed because Playwright is not there, not for some other reason after it had run.
      expect(r.stderr).toMatch(/playwright/i)
      expect(existsSync(join(dir, 'reports/perf.json'))).toBe(false)
      expect(existsSync(join(dir, 'reports/perf.md'))).toBe(false)
      // Only its own reports.
      expect(existsSync(join(dir, 'reports/nightly.json'))).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
