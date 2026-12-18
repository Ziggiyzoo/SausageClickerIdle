import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain .mjs script with no type declarations
import { ciSimArgs, CI_SIM } from '../../scripts/ci-sim-args.mjs'
import { createCore } from '../../src/core/index.ts'
import { config } from '../../src/data/index.ts'
import { parseReports } from '../../src/sim/compare.ts'
import { PROFILES } from '../../src/sim/profiles.ts'
import { buildReport } from '../../src/sim/report.ts'
import { runOne } from '../../src/sim/run.ts'

const GOLDEN = 'tests/fixtures/reports/phase1.json'
const TESTING_DOC = 'docs/standards/testing.md'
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
    const regenerate = `regenerate with: node ${ciSimArgs({ out: GOLDEN }).join(' ')}`
    // What a run produced that pacing changes move without moving the config hash (policy.ts,
    // run.ts, a core formula). Same fields `compare` reads, plus the conquered locations: `compare` does not show
    // dominance, so a drift in it fails here only.
    const pacing = (r: ReturnType<typeof buildReport>) => ({
      decisions: r.stats.decisions,
      clicks: r.stats.clicks,
      stoppedEarly: r.stats.stoppedEarly,
      conquered: r.stats.conquered,
      lastSample: r.samples[r.samples.length - 1],
      firstPurchase: r.stages.find((s) => s.kind === 'firstPurchase')?.reachedAtSec ?? null,
      targets: r.targets.map((t) => ({ id: t.id, status: t.status, actual: t.actual })),
      verdict: r.verdict,
    })
    const round = (r: unknown) => JSON.parse(JSON.stringify(r)) as ReturnType<typeof buildReport>
    for (const golden of goldens) {
      const now = round(fresh.get(golden.meta.profile)!)
      const row = `${golden.meta.profile}:${golden.meta.seed}`
      expect(Object.keys(golden).sort(), row).toEqual(Object.keys(now).sort())
      expect(golden.reportVersion, row).toBe(now.reportVersion)
      expect(
        golden.targets.map((t) => t.id),
        row,
      ).toEqual(now.targets.map((t) => t.id))
      expect(golden.failures, row).toEqual([])
      expect(golden.meta.configHash, `${row}: the config changed; ${regenerate}`).toBe(now.meta.configHash)
      expect(pacing(golden), `${row}: pacing drifted with the same config; ${regenerate}`).toEqual(pacing(now))
    }
  })

  it('holds identical rows for every seed of a profile, which is why only seed 1 is re-run', () => {
    // Seeds change nothing until customers or events consume the RNG. When one does, this fails:
    // re-run every seed in the test above instead of seed 1 only.
    const goldens = parseReports(readFileSync(GOLDEN, 'utf8'), GOLDEN)
    const withoutSeed = (r: (typeof goldens)[number]) => ({ ...r, meta: { ...r.meta, seed: 0 } })
    for (const name of new Set(goldens.map((g) => g.meta.profile))) {
      const rows = goldens.filter((g) => g.meta.profile === name).map(withoutSeed)
      for (const r of rows) expect(r, `${name}: seeds now differ`).toEqual(rows[0])
    }
  })

  it('builds the regenerate command and the docs from the CI argument list', () => {
    const doc = readFileSync(TESTING_DOC, 'utf8')
    const args = ciSimArgs({ out: GOLDEN }).join(' ')
    expect(args).toContain(`--profile ${CI_SIM.profiles} --seeds ${CI_SIM.seeds}`)
    expect(doc).toContain(`node ${args}`)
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
    // Five fixed metrics (first purchase, end income, end share, decisions, clicks) plus one row per target.
    expect(rows).toHaveLength(goldens.reduce((n, g) => n + 5 + g.targets.length, 0))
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
