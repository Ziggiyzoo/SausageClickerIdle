import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain .mjs script with no type declarations
import { ciPhase2SimArgs, ciSimArgs, CI_SIM } from '../../scripts/ci-sim-args.mjs'
import { createCore } from '../../src/core/index.ts'
import { config } from '../../src/data/index.ts'
import { parseReports } from '../../src/sim/compare.ts'
import { PROFILES } from '../../src/sim/profiles.ts'
import { withMoveOn } from '../../src/sim/pair.ts'
import { buildReport } from '../../src/sim/report.ts'
import { runOne } from '../../src/sim/run.ts'

const GOLDEN = 'tests/fixtures/reports/phase1.json'
const TESTING_DOC = 'docs/standards/testing.md'
const HEADERS = 'public/_headers'

it('documents the Phase 2 CI command with its three profiles and five seeds', () => {
  const args = ciPhase2SimArgs({ out: 'reports/phase2.json', md: 'reports/phase2.md' }).join(' ')
  expect(args).toBe(
    'src/sim/cli.ts run --phase 2 --profile idle,active,baseline --seeds 1-5 --out reports/phase2.json --md reports/phase2.md',
  )
  expect(readFileSync(TESTING_DOC, 'utf8')).toContain(`node ${args}`)
})

describe('golden report', () => {
  it('exists and parses as a harness report', () => {
    expect(existsSync(GOLDEN)).toBe(true)
    expect(parseReports(readFileSync(GOLDEN, 'utf8'), GOLDEN)).toBeDefined()
  })

  it('carries version 11 progression clocks and phase exit flags in every row', () => {
    const reports = parseReports(readFileSync(GOLDEN, 'utf8'), GOLDEN)
    for (const r of reports) {
      expect(r.reportVersion).toBe(11)
      for (const status of r.stageStatus) {
        expect(status).toHaveProperty('requiredAtPhaseExit', expect.any(Boolean))
        expect(status).not.toHaveProperty('requiredAtPhase1Exit')
      }
      for (const stage of r.stages.filter(({ kind }) => kind === 'location' || kind === 'region')) {
        expect(stage).toMatchObject({ reachedAtGameSec: stage.reachedAtSec, sessionIndex: null })
      }
    }
  })

  it('covers idle, active, baseline and activeHeld over seeds 1 to 5, the set CI runs', () => {
    const reports = parseReports(readFileSync(GOLDEN, 'utf8'), GOLDEN)
    const keys = reports.map((r) => `${r.meta.profile}:${r.meta.seed}`).sort()
    const want = ['idle', 'active', 'baseline', 'activeHeld']
      .flatMap((p) => [1, 2, 3, 4, 5].map((s) => `${p}:${s}`))
      .sort()
    expect(keys).toEqual(want)
  })

  it('was made in Phase 1', () => {
    const reports = parseReports(readFileSync(GOLDEN, 'utf8'), GOLDEN)
    expect(reports.every((r) => r.meta.phase === 1)).toBe(true)
  })

  it('matches a fresh report of every seed in fields, target rows and config hash, so it is regenerated when balance changes', () => {
    const core = createCore(config)
    const goldens = parseReports(readFileSync(GOLDEN, 'utf8'), GOLDEN)
    const fresh = new Map<string, ReturnType<typeof buildReport>>()
    for (const golden of goldens) {
      const name = golden.meta.profile
      const profile = PROFILES[name]
      if (profile === undefined) throw new Error(`golden holds profile ${name}, which the harness does not define`)
      const seed = golden.meta.seed
      // A held run carries the move-on stage of its pair, as the CLI adds it (Story 5.2).
      const own = runOne(core, profile, seed)
      const partnerProfile = profile.pairedWith === undefined ? null : PROFILES[profile.pairedWith]
      if (profile.pairedWith !== undefined && partnerProfile === undefined)
        throw new Error(
          `golden profile ${name} is paired with ${profile.pairedWith}, which the harness does not define`,
        )
      const result = withMoveOn(own, partnerProfile == null ? null : runOne(core, partnerProfile, seed))
      fresh.set(
        `${name}:${seed}`,
        buildReport({
          core,
          profile,
          seed,
          phase: 1,
          result,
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
      achievements: r.stats.achievements,
      events: r.stats.events,
      lastSample: r.samples[r.samples.length - 1],
      firstPurchase: r.stages.find((s) => s.kind === 'firstPurchase')?.reachedAtSec ?? null,
      targets: r.targets.map((t) => ({ id: t.id, status: t.status, actual: t.actual })),
      verdict: r.verdict,
    })
    const round = (r: unknown) => JSON.parse(JSON.stringify(r)) as ReturnType<typeof buildReport>
    for (const golden of goldens) {
      const now = round(fresh.get(`${golden.meta.profile}:${golden.meta.seed}`)!)
      const row = `${golden.meta.profile}:${golden.meta.seed}`
      expect(Object.keys(golden).sort(), row).toEqual(Object.keys(now).sort())
      expect(golden.reportVersion, row).toBe(now.reportVersion)
      expect(golden.stages, row).toEqual(now.stages)
      expect(golden.stageStatus, row).toEqual(now.stageStatus)
      expect(
        golden.targets.map((t) => t.id),
        row,
      ).toEqual(now.targets.map((t) => t.id))
      expect(golden.failures, row).toEqual([])
      expect(golden.meta.configHash, `${row}: the config changed; ${regenerate}`).toBe(now.meta.configHash)
      expect(pacing(golden), `${row}: pacing drifted with the same config; ${regenerate}`).toEqual(pacing(now))
    }
  }, 120_000)

  it('gives every seed of a profile its own rival events, and each seed one run of its own', () => {
    // Seeds drive the events stream, so rows differ by seed: the pacing test above re-runs all five.
    // A profile whose seeds all agreed would mean events no longer consume the RNG.
    const goldens = parseReports(readFileSync(GOLDEN, 'utf8'), GOLDEN)
    for (const name of new Set(goldens.map((g) => g.meta.profile))) {
      const rows = goldens.filter((g) => g.meta.profile === name)
      expect(rows.map((r) => r.meta.seed).sort(), name).toEqual([1, 2, 3, 4, 5])
      for (const r of rows) expect(r.stats.events.started, `${name}:${r.meta.seed}`).toBeGreaterThan(0)
      const sequences = new Set(rows.map((r) => JSON.stringify([r.stats.events, r.samples.at(-1)])))
      expect(sequences.size, `${name}: seeds give different event sequences`).toBe(5)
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
    // Ten fixed metrics (first purchase, end income, end share, end Shares held and earned, Franchise levels,
    // achievements unlocked, family achievements unlocked, decisions, clicks), one row per Franchise upgrade the run bought, and one row per target.
    const bought = (g: (typeof goldens)[number]) => Object.keys(g.stats.franchise).length
    expect(rows).toHaveLength(goldens.reduce((n, g) => n + 10 + bought(g) + g.targets.length, 0))
    expect(rows.filter((c) => c[6] !== '0' && c[6] !== 'n/a')).toEqual([])
  })
})

describe('public/_headers', () => {
  const read = () => (existsSync(HEADERS) ? readFileSync(HEADERS, 'utf8') : '')

  it('is in public/, which Vite copies into the build', () => {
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
    ['HSTS for subdomains', /Strict-Transport-Security:.*; includeSubDomains/],
  ])('has %s', (_name, re) => {
    expect(read()).toMatch(re)
  })

  it('applies to every path', () => {
    expect(read()).toMatch(/^\/\*$/m)
  })
})
