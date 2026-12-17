import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createCore } from '../../src/core/index.ts'
import { config } from '../../src/data/index.ts'
import { parseReports } from '../../src/sim/compare.ts'
import { PROFILES } from '../../src/sim/profiles.ts'
import { buildReport } from '../../src/sim/report.ts'
import { runOne } from '../../src/sim/run.ts'

const GOLDEN = 'tests/fixtures/reports/phase1.json'
const HEADERS = 'docs/proposed-ci/public/_headers'

describe('golden report', () => {
  it('exists and parses as a harness report', () => {
    expect(existsSync(GOLDEN)).toBe(true)
    expect(parseReports(readFileSync(GOLDEN, 'utf8'), GOLDEN)).toBeDefined()
  })

  it('covers idle, active and baseline over seeds 1 to 5, the set CI runs', () => {
    const reports = parseReports(readFileSync(GOLDEN, 'utf8'), GOLDEN)
    const keys = reports.map((r) => `${r.meta.profile}:${r.meta.seed}`).sort()
    const want = ['idle', 'active', 'baseline'].flatMap((p) => [1, 2, 3, 4, 5].map((s) => `${p}:${s}`)).sort()
    expect(keys).toEqual(want)
  })

  it('was made in Phase 1', () => {
    const reports = parseReports(readFileSync(GOLDEN, 'utf8'), GOLDEN)
    expect(reports.every((r) => r.meta.phase === 1)).toBe(true)
  })

  it('matches a fresh report in fields, target rows and config hash, so it is regenerated when balance changes', () => {
    const core = createCore(config)
    const goldens = parseReports(readFileSync(GOLDEN, 'utf8'), GOLDEN)
    const fresh = new Map<string, ReturnType<typeof buildReport>>()
    for (const name of new Set(goldens.map((g) => g.meta.profile))) {
      const profile = PROFILES[name]
      if (profile === undefined) throw new Error(`golden holds profile ${name}, which the harness does not define`)
      fresh.set(
        name,
        buildReport({
          core,
          profile,
          seed: 1,
          phase: 1,
          result: runOne(core, profile, 1),
          gameVersion: '0.0.0',
          nodeVersion: 'v0',
          phaseExit: false,
          maxSimDays: 14,
        }),
      )
    }
    // The config hash differs whenever any balance value, item or location changes, which is the
    // point: a deliberate change fails here until the golden is regenerated.
    const regenerate = `regenerate with: node src/sim/cli.ts run --phase 1 --profile idle,active,baseline --seeds 1-5 --out ${GOLDEN}`
    for (const golden of goldens) {
      const now = fresh.get(golden.meta.profile)!
      const row = `${golden.meta.profile}:${golden.meta.seed}`
      expect(Object.keys(golden).sort(), row).toEqual(Object.keys(now).sort())
      expect(golden.reportVersion, row).toBe(now.reportVersion)
      expect(
        golden.targets.map((t) => t.id),
        row,
      ).toEqual(now.targets.map((t) => t.id))
      expect(golden.failures, row).toEqual([])
      expect(golden.meta.configHash, `${row}: the config changed; ${regenerate}`).toBe(now.meta.configHash)
    }
  })

  it('compares with itself as no change: exit 0, no changed row, one row per golden metric', () => {
    const goldens = parseReports(readFileSync(GOLDEN, 'utf8'), GOLDEN)
    const r = spawnSync(process.execPath, ['src/sim/cli.ts', 'compare', GOLDEN, GOLDEN], { encoding: 'utf8' })
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('Balance harness comparison')
    expect(r.stdout).not.toContain('Only in')
    const rows = r.stdout
      .split('\n')
      .filter((l) => l.startsWith('|'))
      .slice(2)
      .map((l) => l.split('|').map((c) => c.trim()))
    // Four fixed metrics (first purchase, end income, decisions, clicks) plus one row per target.
    expect(rows).toHaveLength(goldens.reduce((n, g) => n + 4 + g.targets.length, 0))
    expect(rows.filter((c) => c[6] !== '0' && c[6] !== 'n/a')).toEqual([])
  })
})

describe('proposed public/_headers', () => {
  const read = () => (existsSync(HEADERS) ? readFileSync(HEADERS, 'utf8') : '')

  it('mirrors its target path under docs/proposed-ci/', () => {
    expect(existsSync(HEADERS)).toBe(true)
  })

  it.each([
    ['CSP default-src', /Content-Security-Policy:.*default-src 'self'/],
    ['CSP script-src without unsafe', /Content-Security-Policy:(?!.*unsafe-)(?=.*script-src 'self')/],
    ['CSP object-src none', /Content-Security-Policy:.*object-src 'none'/],
    ['CSP base-uri', /Content-Security-Policy:.*base-uri 'self'/],
    ['CSP frame-ancestors', /Content-Security-Policy:.*frame-ancestors 'none'/],
    ['nosniff', /X-Content-Type-Options: nosniff/],
    ['Referrer-Policy', /Referrer-Policy: (no-referrer|strict-origin-when-cross-origin|same-origin)/],
    ['HSTS', /Strict-Transport-Security: max-age=\d{7,}/],
  ])('has %s', (_name, re) => {
    expect(read()).toMatch(re)
  })

  it('applies to every path', () => {
    expect(read()).toMatch(/^\/\*$/m)
  })
})
