// Backs `make lint`. A Node script, not a shell recipe, for the same reason as integration.mjs:
// identical sequencing on Windows and Linux, testable without `make` or `sh`.
// Every check runs even if one fails, so one run shows every failure; the exit code is the
// last failing check's, as the old recipe's was.
import { spawnSync } from 'node:child_process'

// shell on Windows because npx is npx.cmd there; arguments are fixed literals.
const run = (args) => {
  const r = spawnSync('npx', args, { stdio: 'inherit', shell: process.platform === 'win32' })
  // A failed spawn (ENOENT) has no status and would otherwise fail without a word.
  if (r.error) console.error(`lint: could not run npx ${args[0]}: ${r.error.message}`)
  return r.status ?? 1
}

const checks = [
  ['tsc', '--noEmit'],
  ['eslint', '.'],
  ['depcruise', 'src', '--config', '.dependency-cruiser.cjs'],
  ['prettier', '--check', '.'],
]

let rc = 0
for (const args of checks) rc = run(args) || rc
process.exit(rc)
