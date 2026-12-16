import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { main } from './cli.ts'
import type { Report } from './report.ts'
import { runOne } from './run.ts'

// A short horizon keeps CLI tests quick; it is a config override, as a user would pass it.
const SHORT = ['--set', 'INCOME_CURVE_HORIZON_S=120']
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

  it('runs repeated profiles and seeds once', () => {
    let calls = 0
    const counting: typeof runOne = (...args) => {
      calls++
      return runOne(...args)
    }
    main(['run', '--profile', 'idle,idle', '--seeds', '1-3,2', ...SHORT], { runner: counting })
    expect(calls).toBe(4)
  })

  it('exits 0 when the run completes and every target passes', () => {
    const r = main(['run', '--profile', 'idle,active', '--seeds', '1-2', ...SHORT])
    expect(r.code).toBe(0)
    expect(r.stdout).toContain('pass')
  })

  it('exits 1 when a report fails its targets', () => {
    const failing = (...args: Parameters<typeof runOne>) => runOne(...args)
    const r = main(['run', '--seeds', '1', ...SHORT], {
      runner: failing,
      verdictOf: () => 'fail',
    })
    expect(r.code).toBe(1)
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

  it('runs the first seed twice and every other seed once', () => {
    let calls = 0
    const counting: typeof runOne = (...args) => {
      calls++
      return runOne(...args)
    }
    main(['run', '--profile', 'idle', '--seeds', '1-3', ...SHORT], { runner: counting })
    expect(calls).toBe(4)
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
    expect(reports[0]!.reportVersion).toBe(1)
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

  it('exits 2 for a bad flag', () => {
    const r = spawnSync(process.execPath, ['src/sim/cli.ts', 'run', '--nope'], { encoding: 'utf8' })
    expect(r.status).toBe(2)
  })
})
