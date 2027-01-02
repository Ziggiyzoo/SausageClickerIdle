import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

// Runs the real scripts with shim `npm` and `node` first on PATH. The shims log each call and
// fail on request, so these tests prove how `make integration` reacts to a failing step
// without a slow build or a browser.
//
// Portable: the integration sequencing lives in scripts/integration.mjs, run with Node, so
// it needs neither `make` nor `sh`. Only the migrate/seed test needs `make`. The shims are
// `.cmd` files on Windows and shell scripts elsewhere, both delegating to one Node file.
// The PATH variable is `Path` on Windows, hence the case-insensitive lookup.

const dirs: string[] = []
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })))

const win = process.platform === 'win32'

function tempDir(prefix: string) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

function shimDir(failStep: string) {
  const dir = tempDir('make-shim-')
  const log = join(dir, 'calls.log')
  const impl = join(dir, 'shim.cjs')
  writeFileSync(
    impl,
    `const [name, ...args] = process.argv.slice(2)
const a = args.join(' ')
// The repo's own entry scripts run for real, so the tests cover them and not just the shims.
if (name === 'node' && /^scripts\\/(integration|lint)\\.mjs$/.test(args[0] ?? '')) {
  const script = require('node:path').resolve(args[0])
  const r = require('node:child_process').spawnSync(${JSON.stringify(process.execPath)}, [script], {
    stdio: 'inherit', cwd: process.env.MAKE_TEST_SCRIPT_CWD,
  })
  process.exit(r.status ?? 1)
}
const step = name === 'npm' && a === 'run build' ? 'build'
  : name === 'npm' && a === 'run test:e2e' ? 'e2e'
  : name === 'npm' && a === 'run check:release-bundle' ? 'bundle'
  : name === 'node' && a === 'scripts/smoke.mjs' ? 'smoke'
  : name === 'node' && a === 'scripts/check-release-bundle.mjs dist' ? 'distBundle'
  : name === 'node' && a.startsWith('src/sim/cli.ts run --phase 2 ') ? 'phase2'
  : name === 'node' && a.startsWith('src/sim/cli.ts run ') ? 'sim'
  : name === 'node' && a.startsWith('src/sim/cli.ts compare ') ? 'compare'
  : name === 'npx' ? args[0] : 'other'
require('node:fs').appendFileSync(${JSON.stringify(log)}, step + '\\n')
if (['sim', 'phase2', 'compare'].includes(step)) require('node:fs').appendFileSync(${JSON.stringify(log + '.args')}, a + '\\n')
if (step === 'compare') process.stdout.write('| stage | change |\\n| --- | --- |\\n')
// failStep is 'step' or 'step:code'; the code lets a test mimic the harness's exit 2 and 3.
const [failName, failCode] = ${JSON.stringify(failStep)}.split(':')
const code = failCode === undefined ? 1 : parseInt(failCode, 10)
if (Number.isNaN(code)) throw new Error('malformed failStep: ' + ${JSON.stringify(failStep)})
if (step === 'phase2' && failName !== step) {
  const rows = [
    { meta: { profile: 'idle', seed: 1 }, targets: [{ id: 'no-stall', status: 'pass' }] },
    { meta: { profile: 'baseline', seed: 5 }, targets: [
      { id: 'dividend-band', status: failName === 'phase2Tolerance' ? 'pass (tolerance)' : 'pass' },
    ] },
  ]
  require('node:fs').writeFileSync(args[args.indexOf('--out') + 1], JSON.stringify(rows))
}
process.exit(step === failName ? code : 0)
`,
  )
  for (const name of ['npm', 'npx', 'node']) {
    const node = process.execPath
    if (win) {
      writeFileSync(join(dir, `${name}.cmd`), `@"${node}" "${impl}" ${name} %*\r\n`)
    } else {
      const file = join(dir, name)
      writeFileSync(file, `#!/bin/sh\nexec "${node}" "${impl}" ${name} "$@"\n`)
      chmodSync(file, 0o755)
    }
  }
  return { dir, log }
}

function withShims(failStep: string) {
  const { dir, log } = shimDir(failStep)
  const env: NodeJS.ProcessEnv = { ...process.env }
  // Set by Actions; only the test that wants --summary sets it.
  delete env.GITHUB_STEP_SUMMARY
  const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH'
  env[pathKey] = `${dir}${delimiter}${env[pathKey] ?? ''}`
  return { env, log }
}

function readArgs(log: string) {
  return existsSync(`${log}.args`) ? readFileSync(`${log}.args`, 'utf8').split(/\r?\n/).filter(Boolean) : []
}

function readCalls(log: string) {
  return existsSync(log) ? readFileSync(log, 'utf8').split(/\r?\n/).filter(Boolean) : []
}

// Runs a repo script directly, or through make when `via` is 'make'.
function run(
  script: 'integration' | 'lint',
  failStep = '',
  via: 'node' | 'make' = 'node',
  prepare?: (cwd: string) => void,
) {
  const { env, log } = withShims(failStep)
  // process.execPath, not `node`: the shim named `node` is first on PATH.
  const cwd = tempDir('make-cwd-')
  if (via === 'make') env.MAKE_TEST_SCRIPT_CWD = cwd
  prepare?.(cwd)
  const [cmd, args] =
    via === 'make' ? ['make', [script]] : [process.execPath, [join(process.cwd(), 'scripts', `${script}.mjs`)]]
  const result = spawnSync(cmd, args, {
    cwd: via === 'make' ? process.cwd() : cwd,
    env,
    encoding: 'utf8',
  })
  if (result.error) throw result.error
  return {
    status: result.status,
    calls: readCalls(log),
    args: readArgs(log),
    stdout: result.stdout,
    stderr: result.stderr,
    cwd,
  }
}

const integration = (failStep = '') => run('integration', failStep)

function make(targets: string[]) {
  const result = spawnSync('make', targets, { cwd: process.cwd(), encoding: 'utf8' })
  if (result.error) throw new Error(`could not run make (is it on PATH?): ${result.error.message}`)
  return { status: result.status, stdout: result.stdout }
}

describe('make migrate seed', () => {
  it('both print the no-database line and exit 0', () => {
    const r = make(['migrate', 'seed'])
    expect(r.status).toBe(0)
    expect(r.stdout.match(/no database in this product/g)).toHaveLength(2)
  })
})

const ALL = ['build', 'distBundle', 'smoke', 'e2e', 'sim', 'compare', 'phase2']
const SIM_ARGS =
  'src/sim/cli.ts run --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5 --out reports/report.json --md reports/report.md'
const COMPARE_ARGS = 'src/sim/cli.ts compare tests/fixtures/reports/phase1.json reports/report.json'
const PHASE_2_ARGS =
  'src/sim/cli.ts run --phase 2 --profile idle,active,baseline --seeds 1-5 --out reports/phase2.json --md reports/phase2.md'

describe('make integration', () => {
  it('runs build, the dist bundle scan, smoke, e2e, the harness and the compare, and exits 0 when all pass', () => {
    const r = integration()
    expect(r.calls).toEqual(ALL)
    expect(r.status).toBe(0)
  })

  it('runs both phases over their CI profiles and five seeds with separate reports and a Phase 1 compare', () => {
    const r = integration()
    expect(r.args).toEqual([SIM_ARGS, COMPARE_ARGS, PHASE_2_ARGS])
  })

  it('passes --summary only where GITHUB_STEP_SUMMARY is set', () => {
    const base = withShims('')
    const script = join(process.cwd(), 'scripts', 'integration.mjs')
    spawnSync(process.execPath, [script], { env: base.env, cwd: tempDir('make-cwd-') })
    expect(readArgs(base.log)).toEqual([SIM_ARGS, COMPARE_ARGS, PHASE_2_ARGS])
    const withSummary = withShims('')
    spawnSync(process.execPath, [script], {
      env: { ...withSummary.env, GITHUB_STEP_SUMMARY: join(tempDir('summary-'), 'summary.md') },
      cwd: tempDir('make-cwd-'),
    })
    expect(readArgs(withSummary.log)).toEqual([`${SIM_ARGS} --summary`, COMPARE_ARGS, `${PHASE_2_ARGS} --summary`])
  })

  it('exits non-zero when the harness fails, and still compares and runs the other checks', () => {
    const r = integration('sim')
    expect(r.calls).toEqual(ALL)
    expect(r.status).not.toBe(0)
  })

  it.each(['sim:2', 'sim:3'])('does not compare when the harness exits %s, which wrote no report', (fail) => {
    const r = integration(fail)
    expect(r.calls).toEqual(['build', 'distBundle', 'smoke', 'e2e', 'sim', 'phase2'])
    expect(r.status).not.toBe(0)
  })

  it('still compares when the harness exits 1, which wrote a report', () => {
    const r = integration('sim:1')
    expect(r.calls).toEqual(ALL)
    expect(r.status).not.toBe(0)
  })

  it('fails when a Phase 2 target fails even though Phase 1 and its comparison succeeded', () => {
    const r = integration('phase2')
    expect(r.status).toBe(1)
    expect(r.calls).toEqual(ALL)
  })

  it('fails on a Phase 2 tolerance-only result even when the simulator exits 0', () => {
    const r = integration('phase2Tolerance')
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('baseline seed 5: dividend-band passed only on tolerance')
  })

  it('removes both stale Phase 2 reports before a faulted run', () => {
    const r = run('integration', 'phase2:3', 'node', (cwd) => {
      mkdirSync(join(cwd, 'reports'))
      writeFileSync(join(cwd, 'reports', 'phase2.json'), '[]')
      writeFileSync(join(cwd, 'reports', 'phase2.md'), 'stale')
    })
    expect(existsSync(join(r.cwd, 'reports', 'phase2.json'))).toBe(false)
    expect(existsSync(join(r.cwd, 'reports', 'phase2.md'))).toBe(false)
    expect(r.status).toBe(1)
  })

  it('never fails on the compare: it is information only', () => {
    const r = integration('compare')
    expect(r.calls).toEqual(ALL)
    expect(r.status).toBe(0)
  })

  it('warns visibly when the compare exits non-zero, without changing the exit status', () => {
    const r = integration('compare:2')
    expect(r.status).toBe(0)
    expect(r.stderr).toContain('compare exited 2; the golden report may be missing or invalid')
  })

  it('prints the compare table to the log and appends it to the job summary when one is set', () => {
    const dir = tempDir('summary-')
    const summary = join(dir, 'summary.md')
    writeFileSync(summary, 'earlier step\n')
    const shims = withShims('')
    const r = spawnSync(process.execPath, [join(process.cwd(), 'scripts', 'integration.mjs')], {
      env: { ...shims.env, GITHUB_STEP_SUMMARY: summary },
      cwd: tempDir('make-cwd-'),
      encoding: 'utf8',
    })
    expect(r.stdout).toContain('| stage | change |')
    const text = readFileSync(summary, 'utf8')
    expect(text.startsWith('earlier step\n')).toBe(true)
    expect(text).toContain('Comparison with the golden report')
    expect(text).toContain('| stage | change |')
  })

  it('writes no summary file and still prints the compare table when GITHUB_STEP_SUMMARY is unset', () => {
    expect(integration().stdout).toContain('| stage | change |')
  })

  it('leaves the job summary alone when the compare fails', () => {
    const dir = tempDir('summary-')
    const summary = join(dir, 'summary.md')
    const shims = withShims('compare:2')
    spawnSync(process.execPath, [join(process.cwd(), 'scripts', 'integration.mjs')], {
      env: { ...shims.env, GITHUB_STEP_SUMMARY: summary },
      cwd: tempDir('make-cwd-'),
    })
    expect(existsSync(summary)).toBe(false)
  })

  it('does not warn when the compare succeeds', () => {
    expect(integration().stderr).not.toContain('compare exited')
  })

  it.each(['sim:2', 'sim:3'])('removes a stale reports/report.json before the harness runs (%s)', (fail) => {
    const r = run('integration', fail, 'node', (cwd) => {
      mkdirSync(join(cwd, 'reports'))
      writeFileSync(join(cwd, 'reports', 'report.json'), '{"stale":true}')
    })
    expect(r.calls).not.toContain('compare')
    expect(existsSync(join(r.cwd, 'reports', 'report.json'))).toBe(false)
  })

  it('removes a stale reports/report.md before the harness runs, so a faulted run cannot leave it to be uploaded', () => {
    const r = run('integration', 'sim:3', 'node', (cwd) => {
      mkdirSync(join(cwd, 'reports'))
      writeFileSync(join(cwd, 'reports', 'report.md'), 'stale')
    })
    expect(existsSync(join(r.cwd, 'reports', 'report.md'))).toBe(false)
  })

  it('scans the built dist/ for debug markers straight after the build', () => {
    expect(integration().calls.slice(0, 2)).toEqual(['build', 'distBundle'])
  })

  it('exits non-zero when the dist/ scan fails, and still runs the other checks', () => {
    const bad = integration('distBundle')
    expect(bad.calls).toEqual(ALL)
    expect(bad.status).not.toBe(0)
  })

  it('rejects a malformed shim failStep, so a typo cannot pass vacuously', () => {
    const r = integration('sim:x')
    expect(r.status).not.toBe(0)
    expect(r.calls).toEqual(['build'])
  })

  it('exits non-zero when the build fails, and runs nothing after it', () => {
    const r = integration('build')
    expect(r.calls).toEqual(['build'])
    expect(r.status).not.toBe(0)
  })

  it('exits non-zero when smoke fails, and still runs e2e', () => {
    const r = integration('smoke')
    expect(r.calls).toEqual(ALL)
    expect(r.status).not.toBe(0)
  })

  it('exits non-zero when e2e fails', () => {
    const r = integration('e2e')
    expect(r.calls).toEqual(ALL)
    expect(r.status).not.toBe(0)
  })
})

describe('make integration, through make', () => {
  it('runs every step, and exits 0 when all pass', () => {
    const r = run('integration', '', 'make')
    expect(r.calls).toEqual(ALL)
    expect(r.status).toBe(0)
  })

  it.each(['build', 'distBundle', 'smoke', 'e2e', 'sim', 'phase2'])('exits non-zero when %s fails', (step) => {
    const r = run('integration', step, 'make')
    expect(r.calls).toEqual(step === 'build' ? ['build'] : ALL)
    expect(r.status).not.toBe(0)
  })
})

const CHECKS = ['tsc', 'eslint', 'depcruise', 'prettier', 'bundle']

describe('make lint', () => {
  it('runs every check and exits 0 when all pass', () => {
    const r = run('lint', '', 'make')
    expect(r.calls).toEqual(CHECKS)
    expect(r.status).toBe(0)
  })

  it.each(CHECKS)('exits non-zero when %s fails, and still runs the other checks', (check) => {
    const r = run('lint', check, 'make')
    expect(r.calls).toEqual(CHECKS)
    expect(r.status).not.toBe(0)
  })
})

describe('scripts/lint.mjs', () => {
  it('runs every check without make, and fails when one fails', () => {
    expect(run('lint').calls).toEqual(CHECKS)
    expect(run('lint').status).toBe(0)
    expect(run('lint', 'eslint').status).not.toBe(0)
  })
})

// Fixture dist/ in a temp directory: smoke serves process.cwd()/dist.
describe('scripts/smoke.mjs', () => {
  const smoke = (files: Record<string, string>) => {
    const dir = mkdtempSync(join(tmpdir(), 'smoke-fixture-'))
    dirs.push(dir)
    mkdirSync(join(dir, 'dist', 'assets'), { recursive: true })
    for (const [name, body] of Object.entries(files)) {
      if (name.endsWith('/')) mkdirSync(join(dir, 'dist', name), { recursive: true })
      else {
        mkdirSync(dirname(join(dir, 'dist', name)), { recursive: true })
        writeFileSync(join(dir, 'dist', name), body)
      }
    }
    const r = spawnSync(process.execPath, [join(process.cwd(), 'scripts', 'smoke.mjs')], {
      cwd: dir,
      encoding: 'utf8',
    })
    return { status: r.status, out: `${r.stdout}${r.stderr}` }
  }
  const page = '<!doctype html><script type="module" src="/assets/app.js"></script>'

  it('passes for a page with a non-empty module entry script', () => {
    const r = smoke({ 'index.html': page, 'assets/app.js': 'console.log(1)' })
    expect(r.status).toBe(0)
    expect(r.out).toContain('smoke: ok')
  })

  it('fails when the entry script is missing', () => {
    const r = smoke({ 'index.html': page })
    expect(r.status).not.toBe(0)
    expect(r.out).toContain('404')
  })

  it('fails when the entry script is empty', () => {
    const r = smoke({ 'index.html': page, 'assets/app.js': '  ' })
    expect(r.status).not.toBe(0)
    expect(r.out).toContain('empty')
  })

  it('fails when any shipped script contains the e2e-only runtime probe', () => {
    const r = smoke({
      'index.html': page,
      'assets/app.js': 'console.log(1)',
      'assets/chunk.js': 'window.__sausageProbe=1',
    })
    expect(r.status).not.toBe(0)
    expect(r.out).toContain('__sausageProbe')
  })

  it.each(['assets/deep/nested/chunk.js', 'assets/worker.mjs', 'assets/page.html', 'other.html'])(
    'finds the probe in %s',
    (name) => {
      const r = smoke({ 'index.html': page, 'assets/app.js': 'console.log(1)', [name]: 'x.__sausageProbe' })
      expect(r.status).not.toBe(0)
      expect(r.out).toContain('__sausageProbe')
    },
  )

  it('skips a directory whose name ends in .js', () => {
    const r = smoke({ 'index.html': page, 'assets/app.js': 'console.log(1)', 'assets/vendor.js/': '' })
    expect(r.status).toBe(0)
    expect(r.out).toContain('smoke: ok')
  })

  it('fails when the page has no module script', () => {
    const r = smoke({ 'index.html': '<!doctype html><p>hi</p>' })
    expect(r.status).not.toBe(0)
    expect(r.out).toContain('no module entry script')
  })

  it('fails when index.html is missing', () => {
    const r = smoke({})
    expect(r.status).not.toBe(0)
  })
})
