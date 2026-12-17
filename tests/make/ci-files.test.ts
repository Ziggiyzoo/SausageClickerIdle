import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createCore } from '../../src/core/index.ts'
import { config } from '../../src/data/index.ts'
import { compareReports, parseReports } from '../../src/sim/compare.ts'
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

  it('has the fields and target rows of a fresh report, so it is regenerated when the report changes', () => {
    const core = createCore(config)
    const fresh = buildReport({
      core,
      profile: PROFILES.idle!,
      seed: 1,
      phase: 1,
      result: runOne(core, PROFILES.idle!, 1),
      gameVersion: '0.0.0',
      nodeVersion: 'v0',
      phaseExit: false,
      maxSimDays: 14,
    })
    const golden = parseReports(readFileSync(GOLDEN, 'utf8'), GOLDEN).find(
      (r) => r.meta.profile === 'idle' && r.meta.seed === 1,
    )!
    expect(Object.keys(golden).sort()).toEqual(Object.keys(fresh).sort())
    expect(golden.reportVersion).toBe(fresh.reportVersion)
    expect(golden.targets.map((t) => t.id)).toEqual(fresh.targets.map((t) => t.id))
    expect(golden.failures).toEqual([])
  })

  it('compares with itself as no change: every row shows 0 or n/a, nothing one-sided', () => {
    const text = readFileSync(GOLDEN, 'utf8')
    const out = compareReports(parseReports(text, GOLDEN), parseReports(text, GOLDEN))
    expect(out).toContain('Balance harness comparison')
    const rows = out
      .split('\n')
      .filter((l) => l.startsWith('|'))
      .slice(2)
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.filter((l) => !/\| (0|n\/a) \|$/.test(l))).toEqual([])
    expect(out).not.toContain('Only in')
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
