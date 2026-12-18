// Backs `make integration`. A Node script, not a shell recipe, so the sequencing is the same
// on Windows and Linux and can be tested without `make` or `sh`.
// Build gates the rest; smoke, e2e and the harness all run so one run shows every failure.
import { spawnSync } from 'node:child_process'
import { appendFileSync, mkdirSync, rmSync } from 'node:fs'
import { ciSimArgs } from './ci-sim-args.mjs'

// shell on Windows because npm is npm.cmd there; arguments are fixed literals.
const run = (cmd, args) => spawnSync(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' }).status ?? 1

let rc = run('npm', ['run', 'build'])
if (rc === 0) {
  // `make lint` scans a fresh production rebuild; this scans the dist/ that was just built.
  rc = run('node', ['scripts/check-release-bundle.mjs', 'dist']) || rc
  rc = run('node', ['scripts/smoke.mjs']) || rc
  rc = run('npm', ['run', 'test:e2e']) || rc

  // The harness gates (Story 3.4). `--out` does not create the folder.
  mkdirSync('reports', { recursive: true })
  // A stale local report must never be compared or uploaded when the harness fails before writing one.
  rmSync('reports/report.json', { force: true })
  rmSync('reports/report.md', { force: true })
  const sim = ciSimArgs({ out: 'reports/report.json', md: 'reports/report.md' })
  // --summary needs GITHUB_STEP_SUMMARY, which only Actions sets; locally the Markdown report is enough.
  if (process.env.GITHUB_STEP_SUMMARY) sim.push('--summary')
  const simRc = run('node', sim)
  rc = simRc || rc

  // Information only, never gates: exit 1 still wrote a report worth comparing; 2 and 3 did not.
  if (simRc <= 1) {
    // Captured so the table can go to the job summary as well as the log; stderr stays live.
    const compare = spawnSync(
      'node',
      ['src/sim/cli.ts', 'compare', 'tests/fixtures/reports/phase1.json', 'reports/report.json'],
      { stdio: ['inherit', 'pipe', 'inherit'], encoding: 'utf8', shell: process.platform === 'win32' },
    )
    const compareRc = compare.status ?? 1
    const table = compare.stdout ?? ''
    process.stdout.write(table)
    if (compareRc === 0 && table !== '' && process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n## Comparison with the golden report\n\n${table}\n`)
    if (compareRc !== 0) console.warn(`compare exited ${compareRc}; the golden report may be missing or invalid`)
  }
}
process.exit(rc === 0 ? 0 : 1)
