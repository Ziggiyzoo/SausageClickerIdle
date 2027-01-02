import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { fromString } from '../core/big/index.ts'
import { main } from './cli.ts'
import type { CliDeps } from './cli.ts'
import { PROFILES } from './profiles.ts'
import type { Profile } from './profiles.ts'
import type { Report } from './report.ts'
import { runOne } from './run.ts'

// A short horizon keeps CLI tests quick; it is a config override, as a user would pass it.
const SHORT = ['--set', 'INCOME_CURVE_HORIZON_S=300']
// A fixed window for tests that need the CLI's plumbing and not a whole region (about 0.3 s a run).
const WINDOW: CliDeps = {
  runner: (core, profile, seed, options) => runOne(core, profile, seed, { ...options, endTime: 300 }),
}
// A harness run is a whole region of 5 s hops while events are possible: about a second here, several times that on a hosted runner.
vi.setConfig({ testTimeout: 30_000 })

const dir = () => mkdtempSync(join(tmpdir(), 'sim-test-'))

// Story 5.2 (owner decision OD3): the held run is paired with `active` for the move-on ratio.
describe('sim cli move-on pairing', () => {
  const regionOf: Record<string, number> = { active: 4000, activeHeld: 5400 }
  const calls: string[] = []
  const staged: typeof runOne = (core, profile, seed, options) => {
    calls.push(`${profile.name}:${seed}`)
    const r = runOne(core, profile, seed, { ...options, endTime: 300 })
    const at = regionOf[profile.name]
    if (at === undefined) return r
    const region = { kind: 'region' as const, id: '1', reachedAtSec: at, durationSec: at, ratioToPrevious: null }
    return { ...r, stages: [...r.stages.filter((s) => s.kind !== 'region'), region] }
  }
  const reportsOf = (argv: string[]): Report[] => {
    const out = join(dir(), 'r.json')
    calls.length = 0
    main(['run', ...argv, '--out', out, ...SHORT], { runner: staged })
    return JSON.parse(readFileSync(out, 'utf8')) as Report[]
  }

  it('runs the active partner of a held run that was asked for alone, and measures move-on-delay', () => {
    const [held] = reportsOf(['--profile', 'activeHeld', '--seeds', '1'])
    expect(calls).toEqual(['activeHeld:1', 'active:1', 'activeHeld:1'])
    expect(held!.stages.find((s) => s.kind === 'moveOn')).toMatchObject({ value: 1.35, reachedAtSec: 5400 })
    const target = held!.targets.find((t) => t.id === 'move-on-delay')!
    expect(target).toMatchObject({ status: 'pass', actual: 1.35 })
    expect(held!.stageStatus.find((s) => s.kind === 'moveOn')!.status).toBe('reached')
  })

  it('reuses the active run of the same seed when it is in the list, and gives only the held run the stage', () => {
    const reports = reportsOf(['--profile', 'idle,active,baseline,activeHeld', '--seeds', '1'])
    expect(calls.filter((c) => c === 'active:1')).toHaveLength(2)
    expect(reports.map((r) => [r.meta.profile, r.stages.some((s) => s.kind === 'moveOn')])).toEqual([
      ['idle', false],
      ['active', false],
      ['baseline', false],
      ['activeHeld', true],
    ])
  })

  it('has no moveOn stage when the pair cannot be measured', () => {
    // The held run completes its region; the partner has none to compare with.
    const noPartnerRegion: typeof runOne = (core, profile, seed, options) => {
      const r = staged(core, profile, seed, options)
      return profile.name === 'active' ? { ...r, stages: r.stages.filter((s) => s.kind !== 'region') } : r
    }
    const out = join(dir(), 'r.json')
    main(['run', '--profile', 'activeHeld', '--seeds', '1', '--out', out, ...SHORT], { runner: noPartnerRegion })
    const [held] = JSON.parse(readFileSync(out, 'utf8')) as Report[]
    expect(held!.stages.some((s) => s.kind === 'moveOn')).toBe(false)
    expect(held!.targets.find((t) => t.id === 'move-on-delay')!.status).toBe('not-yet-available')
    // Without --phase-exit the move-on stage must still be there for the held run.
    expect(held!.verdict).toBe('fail')
    expect(held!.reasons?.join('\n')).toMatch(
      /move-on-delay cannot be measured: the paired run did not complete region 1/,
    )
  })

  // The partner's run is the evidence for the ratio: one that gave up before completing region 1 has none.
  it('refuses a partner run that stopped before completing region 1, as a harness fault', () => {
    const partnerStops: typeof runOne = (core, profile, seed, options) => {
      const r = staged(core, profile, seed, options)
      return profile.name === 'active'
        ? {
            ...r,
            stages: r.stages.filter((s) => s.kind !== 'region'),
            stats: { ...r.stats, stoppedEarly: 'no eligible purchase' },
          }
        : r
    }
    const r = main(['run', '--profile', 'activeHeld', '--seeds', '1', ...SHORT], { runner: partnerStops })
    expect(r.code).toBe(3)
    expect(r.stderr).toMatch(/active seed 1 stopped early: no eligible purchase/)
    expect(r.stderr).toMatch(/activeHeld/)
  })

  it('pairs with a partner that stopped early after completing region 1', () => {
    const lateStop: typeof runOne = (core, profile, seed, options) => {
      const r = staged(core, profile, seed, options)
      return profile.name === 'active' ? { ...r, stats: { ...r.stats, stoppedEarly: 'no eligible purchase' } } : r
    }
    const out = join(dir(), 'r.json')
    const r = main(['run', '--profile', 'activeHeld', '--seeds', '1', '--out', out, ...SHORT], { runner: lateStop })
    expect(r.code).not.toBe(3)
    const [held] = JSON.parse(readFileSync(out, 'utf8')) as Report[]
    expect(held!.stages.some((s) => s.kind === 'moveOn')).toBe(true)
  })

  it('keeps the failure lines of runs that finished when a later run is refused', () => {
    const runner: typeof runOne = (core, profile, seed, options) => {
      const r = staged(core, profile, seed, options)
      const stats = { ...r.stats, stoppedEarly: 'no eligible purchase' }
      if (profile.name === 'idle') return { ...r, stats }
      return profile.name === 'active' ? { ...r, stats, stages: r.stages.filter((s) => s.kind !== 'region') } : r
    }
    const r = main(['run', '--profile', 'idle,activeHeld', '--seeds', '1', ...SHORT], { runner })
    expect(r.code).toBe(3)
    expect(r.stderr).toMatch(/sim: fail: idle seed 1 stopped early: no eligible purchase/)
    expect(r.stderr).toMatch(/harness fault/)
  })

  // The profile table is static, so the guard is reached by adding a profile for the test.
  it('refuses a profile paired with an unknown profile, as a harness fault', () => {
    const table = PROFILES as Record<string, Profile>
    table.ghost = { name: 'ghost', clicksPerSecond: 0, moveOnDelaySeconds: 0, pairedWith: 'nobody' }
    try {
      const r = main(['run', '--profile', 'ghost', '--seeds', '1', ...SHORT], WINDOW)
      expect(r.code).toBe(3)
      expect(r.stderr).toMatch(/profile ghost is paired with unknown nobody/)
    } finally {
      delete table.ghost
    }
    expect(main(['run', '--profile', 'ghost', '--seeds', '1', ...SHORT]).code).toBe(2)
  })
})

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
    [['run', '--set', 'CLICK_CAP=-1']],
    [['run', '--set', 'NOT_A_KEY=1']],
    [['run', '--config', '/no/such/file.json']],
  ])('rejects %j with 2', (argv) => {
    const r = main(argv)
    expect(r.code).toBe(2)
    expect(r.stderr).not.toBe('')
  })

  it('refuses an unrecognised phase before starting the runner', () => {
    const runner = vi.fn(runOne)
    const r = main(['run', '--phase', '99'], { runner })
    expect(r.code).toBe(2)
    expect(r.stderr).toContain('--phase 99 is not available (phases: 1,2)')
    expect(runner).not.toHaveBeenCalled()
  })

  it('rejects --out and --md naming one file, an unwritable output and a __proto__ key', () => {
    const d = dir()
    expect(main(['run', '--out', join(d, 'x'), '--md', join(d, 'x'), ...SHORT]).code).toBe(2)
    expect(
      main(['run', '--profile', 'idle', '--seeds', '1', '--out', join(d, 'no', 'such', 'dir.json'), ...SHORT]).code,
    ).toBe(2)
    const file = join(d, 'p.json')
    writeFileSync(file, '{"__proto__": {"CLICK_CAP": 1}}')
    expect(main(['run', '--config', file, ...SHORT]).code).toBe(2)
  })

  it('runs each profile and seed once, plus a determinism rerun of the first seed of each profile', () => {
    const calls: string[] = []
    const recording: typeof runOne = (core, profile, seed, options) => {
      calls.push(`${profile.name}:${seed}`)
      return runOne(core, profile, seed, { ...options, endTime: 300 })
    }
    main(['run', '--profile', 'idle,idle,active', '--seeds', '1-3,2', ...SHORT], { runner: recording })
    expect(calls).toEqual(['idle:1', 'idle:1', 'idle:2', 'idle:3', 'active:1', 'active:1', 'active:2', 'active:3'])
  })

  it('exits 0 when the run completes and every target passes', () => {
    const r = main(['run', '--profile', 'idle,active', '--seeds', '1-2', ...SHORT], WINDOW)
    expect(r.code).toBe(0)
    expect(r.stdout).toContain('Overall verdict: pass')
    expect(r.stdout).not.toContain('## Failures')
    expect(r.stderr).toBe('')
  })

  it('exits 1 when a run fails a target, and still writes the reports', () => {
    const out = join(dir(), 'fail.json')
    const r = main(['run', '--profile', 'idle', '--seeds', '1', '--out', out, '--max-sim-days', '1', ...SHORT], {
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

  // A runner that drops a stage kind, as a run whose producer is missing would.
  const without =
    (...kinds: string[]): typeof runOne =>
    (core, profile, seed, options) => {
      const r = runOne(core, profile, seed, { ...options, endTime: 300 })
      return { ...r, stages: r.stages.filter((s) => !kinds.includes(s.kind)) }
    }

  it('fails a Phase 1 exit run while a required stage has no producer (H-1)', () => {
    const r = main(['run', '--profile', 'idle', '--seeds', '1', '--phase-exit', ...SHORT], {
      runner: without('dividend'),
    })
    expect(r.code).toBe(1)
    const failures = r.stdout.split('## Failures')[1] ?? ''
    expect(failures).toContain('stage dividend is required at the Phase 1 exit')
    // moveOn is the held run's only (Story 5.2), so a run of another profile is not asked for it.
    expect(failures).not.toContain('moveOn')
    expect(failures).not.toContain('milestone1000')
    expect(failures).not.toContain('milestone-1000-reachable')
    expect(r.stdout).toMatch(/milestone-1000-reachable \| not-yet-available/)
  })

  // Without --phase-exit, which CI leaves off (owner decision OD4(d)), a producer that stops producing must
  // still fail the run for the profiles that carry the target.
  it('fails a normal run when the dividend stage vanishes, naming the target', () => {
    // A whole region, so the dividend stage is owed; only the stage is taken away.
    const whole: typeof runOne = (core, profile, seed, options) => {
      const r = runOne(core, profile, seed, options)
      return { ...r, stages: r.stages.filter((s) => s.kind !== 'dividend') }
    }
    const r = main(['run', '--profile', 'idle', '--seeds', '1', ...SHORT], { runner: whole })
    expect(r.code).toBe(1)
    expect(r.stdout.split('## Failures')[1] ?? '').toMatch(/dividend-band/)
    expect(main(['run', '--profile', 'idle', '--seeds', '1', ...SHORT]).code).toBe(0)
  })

  it('asks the held run for its move-on stage at exit', () => {
    const r = main(['run', '--profile', 'activeHeld', '--seeds', '1', '--phase-exit', ...SHORT], {
      runner: without('region'),
    })
    expect(r.code).toBe(1)
    expect(r.stdout.split('## Failures')[1] ?? '').toContain('stage moveOn is required at the Phase 1 exit')
  })

  // The exit run is not in CI (owner decision OD4(d)), but it is meant to work: on the shipped config every
  // required stage now has a producer and every target is measured.
  it('passes a Phase 1 exit run on the shipped config for every CI profile', () => {
    const r = main(['run', '--profile', 'idle,active,baseline,activeHeld', '--seeds', '1', '--phase-exit'])
    expect(r.stdout.split('## Failures')[1] ?? '').toBe('')
    expect(r.code).toBe(0)
  }, 60_000)

  it('runs the baseline and longRun profiles', () => {
    const r = main(['run', '--profile', 'baseline,longRun', '--seeds', '1', ...SHORT], WINDOW)
    expect(r.code).toBe(0)
    expect(r.stdout).toContain('baseline')
    expect(r.stdout).toContain('longRun')
  })

  it('passes idle and active on seeds 1 to 5 at the shipped horizon', () => {
    const r = main(['run', '--profile', 'idle,active,baseline', '--seeds', '1-5'])
    expect(r.stdout).toContain('Overall verdict: pass')
    expect(r.code).toBe(0)
  }, 60_000)

  it('reports the Phase 1 win at 1.4 with a later unlock region set by an override', () => {
    const out = join(dir(), 'r.json')
    const r = main([
      'run',
      '--phase',
      '1',
      '--profile',
      'active',
      '--seeds',
      '1',
      '--set',
      'dimensionUnlockRegion=2',
      '--out',
      out,
      ...SHORT,
    ])
    expect(r.code).toBe(0)
    const [report] = JSON.parse(readFileSync(out, 'utf8')) as Report[]
    expect(report!.stages.filter((stage) => stage.kind === 'location').map((stage) => stage.id)).toEqual([
      '1.1',
      '1.2',
      '1.3',
      '1.4',
    ])
    expect(report!.stages.filter((stage) => stage.kind === 'region').map((stage) => stage.id)).toEqual(['1'])
  })

  it('runs Phase 2 through the final location of the unlock region set by --config', ({ onTestFinished }) => {
    const d = dir()
    onTestFinished(() => rmSync(d, { recursive: true }))
    const file = join(d, 'overrides.json')
    const out = join(d, 'r.json')
    writeFileSync(file, JSON.stringify({ dimensionUnlockRegion: 2 }))
    const r = main([
      'run',
      '--phase',
      '2',
      '--profile',
      'active',
      '--seeds',
      '1',
      '--config',
      file,
      '--out',
      out,
      ...SHORT,
    ])
    expect(r.code, r.stderr).toBeLessThan(2)
    const [report] = JSON.parse(readFileSync(out, 'utf8')) as Report[]
    expect(report!.stages.filter((stage) => stage.kind === 'location').at(-1)?.id).toBe('2.4')
    const regions = report!.stages.filter((stage) => stage.kind === 'region')
    expect(regions.map(({ id }) => id)).toEqual(['1', '2'])
    const dimensions = report!.stages.filter(({ kind }) => kind === 'dimension')
    expect(dimensions.map(({ id }) => id)).toEqual(['1'])
    expect(dimensions[0]!.reachedAtSec).toBe(regions[1]!.reachedAtSec)
    for (const stage of [...regions, ...dimensions]) {
      expect(stage).toMatchObject({ reachedAtGameSec: stage.reachedAtSec, sessionIndex: null })
    }
  })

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
    // A stopped run waits out its window in capped hops while events are possible; an hour and a bit keeps that quick.
    '--max-sim-days',
    '0.05',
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
    expect(r.stdout).toContain('## Failures')
    expect(r.stdout).toContain('stopped early: ')
    const reports = JSON.parse(readFileSync(out, 'utf8')) as { verdict: string; failures: string[] }[]
    expect(reports.map((x) => x.verdict)).toEqual(['fail', 'fail'])
    expect(reports[0]!.failures[0]).toContain('income is zero')
    expect(main(['run', '--profile', 'idle', '--seeds', '1', ...SHORT], WINDOW).stderr).toBe('')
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

  const earlyThenFault: typeof runOne = (core, profile, seed, options) => {
    const r = runOne(core, profile, seed, options)
    return seed === 2 ? { ...r, fault: 'cash is not finite' } : r
  }

  it('exits 3, not 1, when one seed stops early and a later one faults; --out keeps the early-stop report', () => {
    const out = join(dir(), 'mixed.json')
    const r = main(['run', '--profile', 'idle', '--seeds', '1-2', '--out', out, ...dearArgs], {
      runner: earlyThenFault,
    })
    expect(r.code).toBe(3)
    const written = JSON.parse(readFileSync(out, 'utf8')) as Report[]
    expect(written.map((x) => x.meta.seed)).toEqual([1])
    expect(written[0]!.verdict).toBe('fail')
    expect(written[0]!.failures[0]).toContain('stopped early')
  })

  it('exits 2 when an early-stopped run cannot write --out', () => {
    const r = main(['run', '--profile', 'idle', '--seeds', '1', '--out', join(dir(), 'no', 'such.json'), ...dearArgs])
    expect(r.code).toBe(2)
  })

  it('keeps a run that stopped early failed (the verdict is derived from the report, with no override)', () => {
    const r = main(['run', '--profile', 'idle', '--seeds', '1', ...dearArgs])
    expect(r.code).toBe(1)
    expect(r.stdout).toContain('Overall verdict: fail')
  })

  it('writes partial Markdown to --md and the summary on a fault, with the early-stop failures', () => {
    const d = dir()
    const md = join(d, 'p.md')
    const summary = join(d, 's.md')
    const r = main(['run', '--profile', 'idle', '--seeds', '1-2', '--md', md, '--summary', ...dearArgs], {
      runner: earlyThenFault,
      env: { GITHUB_STEP_SUMMARY: summary },
    })
    expect(r.code).toBe(3)
    for (const file of [md, summary]) {
      const text = readFileSync(file, 'utf8')
      expect(text).toContain('(partial: the run faulted)')
      expect(text).toContain('## Failures')
      expect(text).toContain('stopped early: ')
    }
  })

  it('adds a note to the fault message when a partial write fails', () => {
    const r = main(['run', '--profile', 'idle', '--seeds', '1-2', '--md', join(dir(), 'no', 'p.md'), ...dearArgs], {
      runner: earlyThenFault,
    })
    expect(r.code).toBe(3)
    expect(r.stderr).toContain('cash is not finite')
    expect(r.stderr).toMatch(/partial .*not written/)
  })

  it('does not leave a stale --out file when the fault comes before any report', () => {
    const out = join(dir(), 'old.json')
    writeFileSync(out, 'OLD')
    const broken: typeof runOne = (...args) => ({ ...runOne(...args), fault: 'cash is not finite' })
    const r = main(['run', '--seeds', '1', '--out', out, ...SHORT], { runner: broken })
    expect(r.code).toBe(3)
    expect(existsSync(out)).toBe(false)
  })

  it('rejects an empty GITHUB_STEP_SUMMARY with --summary before running anything', () => {
    let calls = 0
    const counting: typeof runOne = (...args) => {
      calls++
      return runOne(...args)
    }
    const r = main(['run', '--summary', ...SHORT], { runner: counting, env: { GITHUB_STEP_SUMMARY: '' } })
    expect(r.code).toBe(2)
    expect(calls).toBe(0)
  })

  it.each([
    ['./x', 'x', undefined],
    ['x', undefined, 'x'],
  ])('rejects output paths that resolve to one file: %s %s %s', (out, md, summaryPath) => {
    let calls = 0
    const counting: typeof runOne = (...args) => {
      calls++
      return runOne(...args)
    }
    const argv = ['run', '--out', out, ...(md ? ['--md', md] : []), ...(summaryPath ? ['--summary'] : []), ...SHORT]
    const r = main(argv, { runner: counting, env: { GITHUB_STEP_SUMMARY: summaryPath } })
    expect(r.code).toBe(2)
    expect(r.stderr).toContain('output paths must differ')
    expect(calls).toBe(0)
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
    const r = main(['run', '--profile', 'idle', '--seeds', '1-4', '--out', out, ...SHORT], {
      runner: (core, profile, seed, options) => failsOnThree(core, profile, seed, { ...options, endTime: 300 }),
    })
    expect(r.code).toBe(3)
    const written = JSON.parse(readFileSync(out, 'utf8')) as Report[]
    expect(written.map((x) => x.meta.seed)).toEqual([1, 2])
  })
})

describe('sim cli output', () => {
  it('dispatches phase-specific targets on the same config and applies target overrides', ({ onTestFinished }) => {
    const d = dir()
    onTestFinished(() => rmSync(d, { recursive: true }))
    const read = (phase: string) => {
      const out = join(d, `phase-${phase}.json`)
      const r = main(
        [
          'run',
          '--phase',
          phase,
          '--profile',
          'idle',
          '--seeds',
          '1',
          '--out',
          out,
          '--set',
          'STALL_RATIO=4',
          ...SHORT,
        ],
        WINDOW,
      )
      expect(r.code, r.stderr).toBe(phase === '1' ? 0 : 1)
      if (phase === '2') expect(r.stdout).toContain('stage location 2.1')
      return (JSON.parse(readFileSync(out, 'utf8')) as Report[])[0]!
    }
    const phase1 = read('1')
    const phase2 = read('2')
    expect(phase2.meta.phase).toBe(2)
    expect(phase2.meta.configHash).toBe(phase1.meta.configHash)
    expect(phase1.targets.map((t) => t.id)).toContain('first-location-win')
    expect(phase2.targets.map((t) => t.id)).toEqual(['stall-ratio', 'location-attainable', 'dividend-band', 'no-stall'])
    expect(phase2.targets.find((t) => t.id === 'stall-ratio')).toMatchObject({
      nominal: { max: 4 },
      effective: { max: 4.4 },
    })
  })

  it('writes JSON and Markdown reports and appends the summary', () => {
    const d = dir()
    const summary = join(d, 'summary.md')
    writeFileSync(summary, 'existing\n')
    const out = join(d, 'r.json')
    const md = join(d, 'r.md')
    const r = main(
      ['run', '--profile', 'idle,active', '--seeds', '1', '--out', out, '--md', md, '--summary', ...SHORT],
      { ...WINDOW, env: { GITHUB_STEP_SUMMARY: summary } },
    )
    expect(r.code).toBe(0)
    const reports = JSON.parse(readFileSync(out, 'utf8')) as Report[]
    expect(reports.map((x) => x.meta.profile)).toEqual(['idle', 'active'])
    expect(reports[0]!.reportVersion).toBe(11)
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
      expect(main(['run', '--profile', 'idle', '--seeds', '1', '--out', out, ...extra], WINDOW).code).toBe(0)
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
    // Whole regions in a child process: two seconds locally, several times that on a hosted runner.
  }, 60_000)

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
  }, 60_000)

  it('exits 2 for a bad flag', () => {
    const r = spawnSync(process.execPath, ['src/sim/cli.ts', 'run', '--nope'], { encoding: 'utf8' })
    expect(r.status).toBe(2)
  })
})

describe('sim cli compare', () => {
  const written = (extra: string[] = []) => {
    const out = join(dir(), 'r.json')
    expect(main(['run', '--profile', 'idle', '--seeds', '1', '--out', out, ...SHORT, ...extra], WINDOW).code).toBe(0)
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

describe('--auto-counter (Story 8.5)', () => {
  it('is in the usage text', () => {
    expect(main(['nonsense']).stderr).toContain('[--auto-counter]')
  })

  const optionsSeen = (argv: string[]): (boolean | undefined)[] => {
    const seen: (boolean | undefined)[] = []
    const runner: typeof runOne = (core, profile, seed, options) => {
      seen.push(options?.autoCounter)
      return runOne(core, profile, seed, { ...options, endTime: 60 })
    }
    main(['run', '--profile', 'idle', '--seeds', '1', ...argv, ...SHORT], { runner })
    return seen
  }

  it('starts the run with the auto-counter unlocked only when asked', () => {
    expect(new Set(optionsSeen([]))).toEqual(new Set([undefined]))
    expect(new Set(optionsSeen(['--auto-counter']))).toEqual(new Set([true]))
  })

  it('marks the report meta, and leaves it unmarked otherwise so the golden bytes do not change', () => {
    const metaOf = (argv: string[]) => {
      const out = join(dir(), 'r.json')
      main(['run', '--profile', 'idle', '--seeds', '1', ...argv, '--out', out, ...SHORT], WINDOW)
      return (JSON.parse(readFileSync(out, 'utf8')) as Report[]).map((r) => r.meta)
    }
    const marked = metaOf(['--auto-counter'])
    expect(marked.length).toBeGreaterThan(0)
    expect(marked.every((m) => (m as { autoCounter?: boolean }).autoCounter === true)).toBe(true)
    expect(metaOf([]).some((m) => 'autoCounter' in m)).toBe(false)
  })
})
