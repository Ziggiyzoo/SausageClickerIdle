import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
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

  it("runs Playwright's CLI from this repo against the perf config, and exits with its status", () => {
    // The real CLI and config are where the script looks for them.
    expect(existsSync(createRequire(resolve('.') + '/').resolve('@playwright/test/cli'))).toBe(true)
    expect(existsSync(resolve('playwright.perf.config.ts'))).toBe(true)
    // A stand-in CLI that records its arguments and exits 3: the script must hand over the arguments and pass the 3 on.
    const dir = mkdtempSync(join(tmpdir(), 'perf-fake-'))
    try {
      const pkg = join(dir, 'node_modules/@playwright/test')
      mkdirSync(pkg, { recursive: true })
      writeFileSync(
        join(pkg, 'package.json'),
        JSON.stringify({ name: '@playwright/test', exports: { './cli': './cli.js' } }),
      )
      writeFileSync(
        join(pkg, 'cli.js'),
        "require('node:fs').writeFileSync('argv.json', JSON.stringify(process.argv.slice(2)));process.exit(3)",
      )
      const r = spawnSync(process.execPath, [resolve('scripts/perf.mjs'), '--extra'], { cwd: dir, encoding: 'utf8' })
      expect(r.status).toBe(3)
      expect(JSON.parse(readFileSync(join(dir, 'argv.json'), 'utf8'))).toEqual([
        'test',
        '-c',
        'playwright.perf.config.ts',
        '--extra',
      ])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('stops the perf config on a session shorter than 10 s or not a number, and builds with the installed Vite only', () => {
    for (const value of ['5', 'abc']) {
      const r = spawnSync(
        process.execPath,
        ['--input-type=module', '-e', "await import('./playwright.perf.config.ts')"],
        { encoding: 'utf8', env: { ...process.env, PERF_SESSION_SECONDS: value } },
      )
      expect(r.status, value).not.toBe(0)
      expect(r.stderr).toMatch(/PERF_SESSION_SECONDS/)
    }
    // A missing Vite must fail, not download an unpinned one.
    expect(JSON.stringify(perf.webServer)).toContain('npx --no-install vite build')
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
      expect(existsSync(join(dir, 'reports/nightly.json'))).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
