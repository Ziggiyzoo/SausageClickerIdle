import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fromString } from '../core/big/index.ts'
import { main } from './cli.ts'
import type { Report } from './report.ts'
import { runOne } from './run.ts'

// A short horizon keeps CLI tests quick; it is a config override, as a user would pass it.
const SHORT = ['--set', 'INCOME_CURVE_HORIZON_S=300']
const dir = () => mkdtempSync(join(tmpdir(), 'sim-test-'))

describe('sim cli exit codes', () => {
  it('rejects a missing or unknown command with 2', () => {
    expect(main([]).code).toBe(2)
    expect(main(['bogus']).code).toBe(2)
  })

  it.each([
    [['run', '--nope']],
    [['run', '--profile', 'nobody']],
    [['run', '--seeds', 'x']],
    [['run', '--seeds', '5-1']],
    [['run', '--phase', '2']],
    [['run', '--set', 'CLICK_CAP=-1']],
    [['run', '--set', 'NOT_A_KEY=1']],
    [['run', '--config', '/no/such/file.json']],
  ])('rejects %j with 2', (argv) => {
    const r = main(argv)
    expect(r.code).toBe(2)
    expect(r.stderr).not.toBe('')
  })

  it('rejects --out and --md naming one file, an unwritable output and a __proto__ key', () => {
    const d = dir()
    expect(main(['run', '--out', join(d, 'x'), '--md', join(d, 'x'), ...SHORT]).code).toBe(2)
    expect(main(['run', '--out', join(d, 'no', 'such', 'dir.json'), ...SHORT]).code).toBe(2)
    const file = join(d, 'p.json')
    writeFileSync(file, '{"__proto__": {"CLICK_CAP": 1}}')
    expect(main(['run', '--config', file, ...SHORT]).code).toBe(2)
  })

  it('runs each profile and seed once, plus a determinism rerun of the first seed of each profile', () => {
    const calls: string[] = []
    const recording: typeof runOne = (core, profile, seed, options) => {
      calls.push(`${profile.name}:${seed}`)
      return runOne(core, profile, seed, options)
    }
    main(['run', '--profile', 'idle,idle,active', '--seeds', '1-3,2', ...SHORT], { runner: recording })
    expect(calls).toEqual(['idle:1', 'idle:1', 'idle:2', 'idle:3', 'active:1', 'active:1', 'active:2', 'active:3'])
  })

  it('exits 0 when the run completes and every target passes', () => {
    const r = main(['run', '--profile', 'idle,active', '--seeds', '1-2', ...SHORT])
    expect(r.code).toBe(0)
    expect(r.stdout).toContain('pass')
  })

  it('exits 1 when a run fails a target, and still writes the reports', () => {
    const out = join(dir(), 'fail.json')
    const r = main(['run', '--profile', 'idle', '--seeds', '1', '--out', out, ...SHORT], {
      runner: (core, profile, seed, options) => runOne(core, profile, seed, { ...options, policy: () => null }),
    })
    expect(r.code).toBe(1)
    expect(r.stdout).toContain('income-curve')
    const written = JSON.parse(readFileSync(out, 'utf8')) as Report[]
    expect(written[0]!.verdict).toBe('fail')
  })

  it('exits 1 on the stall rule when a stage takes more than 3.3 times the one before', () => {
    const stalled: typeof runOne = (...args) => {
      const r = runOne(...args)
      const loc = (id: string, at: number, d: number) => ({
        kind: 'location' as const,
        id,
        reachedAtSec: at,
        durationSec: d,
        ratioToPrevious: null,
      })
      return { ...r, stages: [...r.stages, loc('l1', 100, 100), loc('l2', 500, 400)] }
    }
    const r = main(['run', '--profile', 'idle', '--seeds', '1', ...SHORT], { runner: stalled })
    expect(r.code).toBe(1)
    expect(r.stdout).toMatch(/stall-ratio.*fail/)
  })

  it('exits 1 when a run is not finished by --max-sim-days', () => {
    const r = main(['run', '--profile', 'idle', '--seeds', '1', '--max-sim-days', '0.001', ...SHORT])
    expect(r.code).toBe(1)
    expect(r.stdout).toMatch(/no-stall.*fail/)
  })

  it('accepts a --max-sim-days that is long enough, and rejects a bad one with 2', () => {
    expect(main(['run', '--profile', 'idle', '--seeds', '1', '--max-sim-days', '1', ...SHORT]).code).toBe(0)
    expect(main(['run', '--max-sim-days', '0', ...SHORT]).code).toBe(2)
  })

  it('fails a Phase 1 exit run while a required stage has no producer (H-1)', () => {
    const r = main(['run', '--profile', 'idle', '--seeds', '1', '--phase-exit', ...SHORT])
    expect(r.code).toBe(1)
    expect(r.stdout).toMatch(/not-yet-available/)
    const failures = r.stdout.split('## Failures')[1] ?? ''
    for (const kind of ['location', 'region', 'dividend', 'moveOn'])
      expect(failures).toContain(`stage ${kind} is required at the Phase 1 exit`)
    expect(failures).not.toContain('milestone1000')
    expect(failures).not.toContain('milestone-1000-reachable')
    expect(r.stdout).toMatch(/milestone-1000-reachable \| not-yet-available/)
  })

  it('runs the baseline and longRun profiles', () => {
    const r = main(['run', '--profile', 'baseline,longRun', '--seeds', '1', ...SHORT])
    expect(r.code).toBe(0)
    expect(r.stdout).toContain('baseline')
    expect(r.stdout).toContain('longRun')
  })

  it('passes idle and active on seeds 1 to 5 at the shipped horizon', () => {
    const r = main(['run', '--profile', 'idle,active,baseline', '--seeds', '1-5'])
    expect(r.stdout).toContain('Overall verdict: pass')
    expect(r.code).toBe(0)
  }, 60_000)

  it('exits 3 when the first seed does not reproduce', () => {
    let n = 0
    const flaky: typeof runOne = (...args) => {
      const r = runOne(...args)
      n++
      return { ...r, stats: { ...r.stats, clicks: r.stats.clicks + n } }
    }
    const r = main(['run', '--profile', 'active', '--seeds', '1', ...SHORT], { runner: flaky })
    expect(r.code).toBe(3)
    expect(r.stderr).toMatch(/determinis/i)
  })

  it('exits 3 on a fault in the run', () => {
    const broken: typeof runOne = (...args) => ({ ...runOne(...args), fault: 'cash is not finite' })
    const r = main(['run', '--seeds', '1', ...SHORT], { runner: broken })
    expect(r.code).toBe(3)
    expect(r.stderr).toContain('cash is not finite')
  })
})

describe('sim cli faults and early stops', () => {
  const dearArgs = [
    '--set',
    'START_CASH=0',
    '--set',
    'GRILL_MASTER_BASE_COST=1e300',
    ...[0, 1, 2, 3].flatMap((i) => ['--set', `items.${i}.baseCost=1e300`]),
    '--set',
    'INCOME_CURVE_HORIZON_S=100',
  ]

  it('fails every run that stopped early: exit 1, reason in stdout, stderr and the JSON report; with no first purchase the income-curve target also fails it', () => {
    const out = join(dir(), 'early.json')
    const r = main(['run', '--profile', 'idle', '--seeds', '1-2', '--out', out, ...dearArgs])
    expect(r.code).toBe(1)
    expect(r.stdout).toMatch(/no purchase was made/)
    expect(r.stderr.match(/stopped early/g)).toHaveLength(2)
    expect(r.stderr).toContain('income is zero')
    expect(r.stdout).toContain('income is zero')
    expect(r.stdout).toContain('Overall verdict: fail')
    const reports = JSON.parse(readFileSync(out, 'utf8')) as { verdict: string; failures: string[] }[]
    expect(reports.map((x) => x.verdict)).toEqual(['fail', 'fail'])
    expect(reports[0]!.failures[0]).toContain('income is zero')
    expect(main(['run', '--profile', 'idle', '--seeds', '1', ...SHORT]).stderr).toBe('')
  })

  it('fails a run that stopped early after its first purchase: exit 1, reason shown, nothing else wrong', () => {
    const stops: typeof runOne = (...args) => {
      const r = runOne(...args)
      return { ...r, stats: { ...r.stats, stoppedEarly: 'jump below clock resolution' } }
    }
    const r = main(['run', '--profile', 'active', '--seeds', '1', ...SHORT], { runner: stops })
    expect(r.code).toBe(1)
    expect(r.stderr).toContain('stopped early: jump below clock resolution')
    const failures = r.stdout.split('## Failures')[1] ?? ''
    expect(failures).toContain('stopped early: jump below clock resolution')
    expect(failures).not.toContain('target ')
    expect(r.stdout).toContain('Overall verdict: fail')
  })

  it('exits 2 when a config the schema cannot read throws something other than a ConfigError', () => {
    const file = join(dir(), 'bad.json')
    writeFileSync(file, '{"balance":[]}')
    const r = main(['run', '--config', file, ...SHORT])
    expect(r.code).toBe(2)
    expect(r.stderr).toContain('sim:')
  })

  it.each(['__proto__.x=1', 'constructor.prototype.x=1', 'balance.__proto__.x=1'])(
    'rejects --set %s with 2',
    (pair) => {
      expect(main(['run', '--set', pair, ...SHORT]).code).toBe(2)
    },
  )

  it('rejects --out and --md naming one file before running anything', () => {
    let calls = 0
    const counting: typeof runOne = (...args) => {
      calls++
      return runOne(...args)
    }
    const same = join(dir(), 'same.out')
    const r = main(['run', '--out', same, '--md', same, ...SHORT], { runner: counting })
    expect(r.code).toBe(2)
    expect(calls).toBe(0)
  })

  it('exits 3 on a poisoned click value and on a non-finite purchase gain', () => {
    const nan = fromString('NaN')
    const clickPoisoned: typeof runOne = (core, ...rest) =>
      runOne({ ...core, derive: (s, c) => ({ ...core.derive(s, c), clickValue: nan }) }, ...rest)
    const gainPoisoned: typeof runOne = (core, ...rest) =>
      runOne(
        {
          ...core,
          derive: (s, c) => {
            const d = core.derive(s, c)
            return s.owned['bun-tray'] === 1 ? { ...d, incomePerSecond: nan } : d
          },
        },
        ...rest,
      )
    expect(main(['run', '--profile', 'active', '--seeds', '1', ...SHORT], { runner: clickPoisoned }).code).toBe(3)
    expect(main(['run', '--profile', 'idle', '--seeds', '1', ...SHORT], { runner: gainPoisoned }).code).toBe(3)
  })

  it('writes the completed reports to --out before exiting 3 on a later seed', () => {
    const out = join(dir(), 'partial.json')
    const failsOnThree: typeof runOne = (core, profile, seed, options) => {
      const r = runOne(core, profile, seed, options)
      return seed === 3 ? { ...r, fault: 'cash is not finite' } : r
    }
    const r = main(['run', '--profile', 'idle', '--seeds', '1-4', '--out', out, ...SHORT], { runner: failsOnThree })
    expect(r.code).toBe(3)
    const written = JSON.parse(readFileSync(out, 'utf8')) as Report[]
    expect(written.map((x) => x.meta.seed)).toEqual([1, 2])
  })
})

describe('sim cli output', () => {
  it('writes JSON and Markdown reports and appends the summary', () => {
    const d = dir()
    const summary = join(d, 'summary.md')
    writeFileSync(summary, 'existing\n')
    const out = join(d, 'r.json')
    const md = join(d, 'r.md')
    const r = main(
      ['run', '--profile', 'idle,active', '--seeds', '1', '--out', out, '--md', md, '--summary', ...SHORT],
      {
        env: { GITHUB_STEP_SUMMARY: summary },
      },
    )
    expect(r.code).toBe(0)
    const reports = JSON.parse(readFileSync(out, 'utf8')) as Report[]
    expect(reports.map((x) => x.meta.profile)).toEqual(['idle', 'active'])
    expect(reports[0]!.reportVersion).toBe(2)
    expect(readFileSync(md, 'utf8')).toContain('# Balance harness report')
    const appended = readFileSync(summary, 'utf8')
    expect(appended.startsWith('existing\n')).toBe(true)
    expect(appended).toContain('# Balance harness report')
  })

  it('exits 2 when --summary is given without GITHUB_STEP_SUMMARY', () => {
    expect(main(['run', '--summary', ...SHORT], { env: {} }).code).toBe(2)
  })

  it('merges --set and --config onto the shipped config and revalidates', () => {
    const d = dir()
    const file = join(d, 'o.json')
    writeFileSync(file, JSON.stringify({ START_CASH: 500 }))
    const hashOf = (extra: string[]) => {
      const out = join(dir(), 'r.json')
      expect(main(['run', '--profile', 'idle', '--seeds', '1', '--out', out, ...extra]).code).toBe(0)
      return (JSON.parse(readFileSync(out, 'utf8')) as Report[])[0]!.meta.configHash
    }
    const base = hashOf(SHORT)
    expect(hashOf([...SHORT, '--set', 'START_CASH=500'])).not.toBe(base)
    expect(hashOf([...SHORT, '--config', file])).toBe(hashOf([...SHORT, '--set', 'START_CASH=500']))
  })

  it('rejects the same key given by --set and --config', () => {
    const file = join(dir(), 'o.json')
    writeFileSync(file, JSON.stringify({ START_CASH: 500 }))
    expect(main(['run', '--set', 'START_CASH=1', '--config', file, ...SHORT]).code).toBe(2)
  })
})

describe('sim cli under Node type stripping', () => {
  it('runs `node src/sim/cli.ts run` directly and exits 0', () => {
    const r = spawnSync(
      process.execPath,
      ['src/sim/cli.ts', 'run', '--profile', 'idle,active', '--seeds', '1-2', '--phase', '1', ...SHORT],
      { encoding: 'utf8' },
    )
    expect(r.status, r.stderr).toBe(0)
  })

  it('appends the Markdown to $GITHUB_STEP_SUMMARY for --summary', () => {
    const summary = join(dir(), 'summary.md')
    writeFileSync(summary, 'before\n')
    const r = spawnSync(
      process.execPath,
      ['src/sim/cli.ts', 'run', '--profile', 'idle', '--seeds', '1', '--summary', ...SHORT],
      { encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: summary } },
    )
    expect(r.status, r.stderr).toBe(0)
    const text = readFileSync(summary, 'utf8')
    expect(text.startsWith('before\n')).toBe(true)
    expect(text).toContain('# Balance harness report')
  })

  it('exits 2 for a bad flag', () => {
    const r = spawnSync(process.execPath, ['src/sim/cli.ts', 'run', '--nope'], { encoding: 'utf8' })
    expect(r.status).toBe(2)
  })
})

describe('sim cli compare', () => {
  const written = (extra: string[] = []) => {
    const out = join(dir(), 'r.json')
    expect(main(['run', '--profile', 'idle', '--seeds', '1', '--out', out, ...SHORT, ...extra]).code).toBe(0)
    return out
  }
  it('prints a delta table for two report files and exits 0', () => {
    const a = written()
    const b = written(['--set', 'START_CASH=500'])
    const r = main(['compare', a, b])
    expect(r.code).toBe(0)
    expect(r.stdout).toContain('| Profile | Seed | Metric | A | B | Change |')
    expect(r.stdout).toContain('Config:')
  })
  it('exits 2 for the wrong number of files, a missing file, or an invalid report', () => {
    const a = written()
    expect(main(['compare', a]).code).toBe(2)
    expect(main(['compare', a, '/no/such/file.json']).code).toBe(2)
    const bad = join(dir(), 'bad.json')
    writeFileSync(bad, '{"nope":1}')
    expect(main(['compare', a, bad]).code).toBe(2)
  })
  it('runs through node', () => {
    const a = written()
    const r = spawnSync(process.execPath, ['src/sim/cli.ts', 'compare', a, a], { encoding: 'utf8' })
    expect(r.status, r.stderr).toBe(0)
  })
})
