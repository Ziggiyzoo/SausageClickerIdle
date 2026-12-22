// Backs `npm run sim:nightly`: the offline profiles over seeds 1 to 5, report-only (D22). Exit codes are the harness's:
// 0 every run finished, 1 a run failed or stopped early, 3 a fault (a non-finite state, a location won while away).
import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { nightlySimArgs } from './ci-sim-args.mjs'

mkdirSync('reports', { recursive: true })
const args = nightlySimArgs({ out: 'reports/nightly.json', md: 'reports/nightly.md' })
// --summary needs GITHUB_STEP_SUMMARY, which only Actions sets.
if (process.env.GITHUB_STEP_SUMMARY) args.push('--summary')
process.exit(spawnSync(process.execPath, args, { stdio: 'inherit' }).status ?? 1)
