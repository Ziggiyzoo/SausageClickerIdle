// Backs `npm run perf` (Story 10.8, OD5): the 10 minute throttled session. Not part of `make integration` or the per-PR checks.
// PERF_SESSION_SECONDS shortens the session for a smoke run. Exit code: the run's, non-zero if a target is missed.
import { spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'

// A run that fails before it writes a report (a build error, a browser that will not start) must not leave the last run's
// report behind to be read as this one's, as scripts/nightly-sim.mjs does.
rmSync('reports/perf.json', { force: true })
rmSync('reports/perf.md', { force: true })
// --no-install: a missing Playwright must fail, not download one. Shell on Windows for npx.cmd.
const run = spawnSync(
  'npx',
  ['--no-install', 'playwright', 'test', '-c', 'playwright.perf.config.ts', ...process.argv.slice(2)],
  { stdio: 'inherit', shell: process.platform === 'win32' },
)
if (run.error) console.error(`perf: could not run playwright: ${run.error.message}`)
process.exit(run.status ?? 1)
