// Backs `make integration`. A Node script, not a shell recipe, so the sequencing is the same
// on Windows and Linux and can be tested without `make` or `sh`.
// Build gates the rest; smoke, e2e and the harness all run so one run shows every failure.
import { spawnSync } from 'node:child_process'
import { appendFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { ciPhase2SimArgs, ciSimArgs } from './ci-sim-args.mjs'

// shell on Windows because npm is npm.cmd there; arguments are fixed literals.
const run = (cmd, args) => spawnSync(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' }).status ?? 1

const runSim = (buildArgs, paths) => {
  // A stale local report must never be read or uploaded after a run fails before writing one.
  rmSync(paths.out, { force: true })
  rmSync(paths.md, { force: true })
  const args = buildArgs(paths)
  if (process.env.GITHUB_STEP_SUMMARY) args.push('--summary')
  return run('node', args)
}

let rc = run('npm', ['run', 'build'])
if (rc === 0) {
  // `make lint` scans a fresh production rebuild; this scans the dist/ that was just built.
  rc = run('node', ['scripts/check-release-bundle.mjs', 'dist']) || rc
  rc = run('node', ['scripts/smoke.mjs']) || rc
  rc = run('npm', ['run', 'test:e2e']) || rc

  // The harness gates (Story 3.4). `--out` does not create the folder.
  mkdirSync('reports', { recursive: true })
  const simRc = runSim(ciSimArgs, { out: 'reports/report.json', md: 'reports/report.md' })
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

  const phase2Paths = { out: 'reports/phase2.json', md: 'reports/phase2.md' }
  const phase2Rc = runSim(ciPhase2SimArgs, phase2Paths)
  rc = phase2Rc || rc

  // The CLI reports tolerance passes with a successful exit. AC5 requires nominal Phase 2 results.
  if (phase2Rc === 0) {
    try {
      const reports = JSON.parse(readFileSync(phase2Paths.out, 'utf8'))
      for (const { meta, targets } of reports) {
        for (const { id, status } of targets) {
          if (status === 'pass (tolerance)') {
            console.error(`Phase 2 ${meta.profile} seed ${meta.seed}: ${id} passed only on tolerance`)
            rc = 1
          }
        }
      }
    } catch (error) {
      console.error(`Could not check Phase 2 results in ${phase2Paths.out}: ${error.message}`)
      rc = 1
    }
  }
}
process.exit(rc === 0 ? 0 : 1)
