// Backs `npm run perf` (Story 10.8, OD5): the 10 minute throttled session. Not part of `make integration` or the per-PR checks.
// PERF_SESSION_SECONDS shortens the session for a smoke run. Exit code: the run's, non-zero if a target is missed.
import { spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { createRequire } from 'node:module'

// A run that fails before it writes a report (a build error, a browser that will not start) must not leave the last run's
// report behind to be read as this one's, as scripts/nightly-sim.mjs does.
rmSync('reports/perf.json', { force: true })
rmSync('reports/perf.md', { force: true })

// Playwright's own CLI, found from the working folder and run with this Node: no `npx`, which on Windows costs seconds per call
// and would download a package that is missing instead of failing.
let cli
try {
  cli = createRequire(`${process.cwd()}/`).resolve('@playwright/test/cli')
} catch {
  console.error('perf: Playwright is not installed here; run npm ci')
  process.exit(1)
}
const run = spawnSync(process.execPath, [cli, 'test', '-c', 'playwright.perf.config.ts', ...process.argv.slice(2)], {
  stdio: 'inherit',
})
if (run.error) console.error(`perf: could not run playwright: ${run.error.message}`)
process.exit(run.status ?? 1)
