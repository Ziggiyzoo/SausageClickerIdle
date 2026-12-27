// Backs `npm run sim:nightly`: the offline profiles over seeds 1 to 5 (D22). Exit codes are the harness's:
// 0 every run finished inside its regression bands (P5), 1 a run failed, stopped early or left a band, 3 a fault (a non-finite state, a location won while away).
import { spawnSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { nightlySimArgs } from './ci-sim-args.mjs'

mkdirSync('reports', { recursive: true })
const OUT = 'reports/nightly.json'
const MD = 'reports/nightly.md'
// A failed run must not leave the last good report behind to be read as this one's (as scripts/integration.mjs does).
rmSync(OUT, { force: true })
rmSync(MD, { force: true })
const args = nightlySimArgs({ out: OUT, md: MD })
// --summary needs GITHUB_STEP_SUMMARY, which only Actions sets.
if (process.env.GITHUB_STEP_SUMMARY) args.push('--summary')
process.exit(spawnSync(process.execPath, args, { stdio: 'inherit' }).status ?? 1)
