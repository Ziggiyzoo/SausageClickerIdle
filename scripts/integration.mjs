// Backs `make integration`. A Node script, not a shell recipe, so the sequencing is the same
// on Windows and Linux and can be tested without `make` or `sh`.
// Build gates the rest; smoke and e2e both run so one run shows every failure.
import { spawnSync } from 'node:child_process'

// shell on Windows because npm is npm.cmd there; arguments are fixed literals.
const run = (cmd, args) => spawnSync(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' }).status ?? 1

let rc = run('npm', ['run', 'build'])
if (rc === 0) {
  rc = run('node', ['scripts/smoke.mjs']) || rc
  rc = run('npm', ['run', 'test:e2e']) || rc
}
process.exit(rc === 0 ? 0 : 1)
