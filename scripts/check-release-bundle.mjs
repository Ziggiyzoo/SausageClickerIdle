// Fails if a production build contains a debug marker (architecture 10, ASVS 13.4.2): one lives in
// the panel module, one in the runtime's debug hooks and one in the mini-game test game, so each is proven tree-shaken.
// With a folder argument it only scans that folder (the fixture tests use this); without one it
// builds with `--mode production` into a temporary folder first, so dist/ is untouched.
// It also gates the size (Story 10.8, architecture 7.4 and A-8): the gzip total of every script and stylesheet in the folder
// must not exceed `gzipLimitBytes` in scripts/bundle-budget.json (150 kB read as 150,000 bytes, the stricter reading of the unit).
// `--budget <file>` names another budget, for the fixture tests.
// A Node script so `make lint` needs no `sh` on Windows.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join, relative } from 'node:path'
import { gzipSync } from 'node:zlib'

const MARKERS = ['__SC_DEBUG_PANEL__', '__SC_DEBUG_HOOKS__', '__SC_TEST_GAME__']
const fail = (message) => {
  console.error(message)
  process.exit(1)
}

// Every file under dir, following symlinks (like find -L); a visited set stops a symlink loop.
const files = (dir, seen = new Set()) => {
  const real = realpathSync(dir)
  if (seen.has(real)) return []
  seen.add(real)
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    // A dangling symlink has nothing to scan.
    let info
    try {
      info = statSync(path)
    } catch {
      return []
    }
    return info.isDirectory() ? files(path, seen) : info.isFile() ? [path] : []
  })
}

const args = process.argv.slice(2)
let budgetFile = new URL('./bundle-budget.json', import.meta.url)
const budgetAt = args.indexOf('--budget')
if (budgetAt !== -1) {
  const given = args[budgetAt + 1]
  if (given === undefined) fail('check-release-bundle: --budget needs a file name')
  budgetFile = given
  args.splice(budgetAt, 2)
}
// A mistyped flag would otherwise be taken for the folder and fail as "no built scripts", hiding the typo.
const unknown = args.find((a) => a.startsWith('--'))
if (unknown !== undefined) fail(`check-release-bundle: unknown option ${unknown}`)
const readLimit = () => {
  let limit
  try {
    limit = JSON.parse(readFileSync(budgetFile, 'utf8')).gzipLimitBytes
  } catch (error) {
    return fail(`check-release-bundle: cannot read the budget ${String(budgetFile)}: ${error.message}`)
  }
  // A budget that is absent, zero or not a number would let any bundle through, so it fails instead.
  if (typeof limit !== 'number' || !Number.isFinite(limit) || limit <= 0)
    return fail(`check-release-bundle: the budget ${String(budgetFile)} needs a positive number gzipLimitBytes`)
  return limit
}
const limit = readLimit()

let dir = args[0]
let temp
if (dir === undefined) {
  temp = mkdtempSync(join(tmpdir(), 'release-bundle-'))
  dir = temp
  // Best-effort cleanup on exit. spawnSync blocks the event loop, so a signal handler cannot run
  // until the build returns: an interrupted run may leave the temporary folder behind.
  const cleanup = () => temp && rmSync(temp, { recursive: true, force: true })
  process.on('exit', cleanup)
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(1))
  // --no-install: a missing vite must fail, not download an unpinned one. Shell on Windows for npx.cmd.
  const build = spawnSync(
    'npx',
    ['--no-install', 'vite', 'build', '--mode', 'production', '--outDir', temp, '--emptyOutDir', '--logLevel', 'warn'],
    { stdio: 'inherit', shell: process.platform === 'win32' },
  )
  if (build.status !== 0) fail(`check-release-bundle: build failed${build.error ? `: ${build.error.message}` : ''}`)
}

// An absent folder or one with no script would otherwise pass with nothing scanned.
let all = []
try {
  all = files(dir)
} catch {
  // Falls through to the no-scripts failure.
}
const SCRIPTS = ['.js', '.mjs', '.cjs']
if (!all.some((f) => SCRIPTS.includes(extname(f).toLowerCase())))
  fail(`check-release-bundle: no built scripts in ${dir}`)

let found = false
for (const marker of MARKERS) {
  const hits = all.filter((f) => {
    try {
      return readFileSync(f).includes(marker)
    } catch (error) {
      return fail(`check-release-bundle: cannot read ${f}: ${error.message}`)
    }
  })
  if (hits.length > 0) {
    found = true
    console.error(`check-release-bundle: ${marker} found in the production build:\n${hits.join('\n')}`)
  }
}

// A page's inline script or style would escape the size below (only files are counted), and Vite emits none, so one fails here.
// A script tag without src is inline; so is any style block.
const inline = all.filter(
  (f) => extname(f).toLowerCase() === '.html' && /<style\b|<script\b(?![^>]*\bsrc\s*=)/i.test(readFileSync(f, 'utf8')),
)
for (const f of inline)
  console.error(
    `check-release-bundle: ${relative(dir, f).split('\\').join('/')} holds an inline script or style, which the size does not count`,
  )

// Gzipped one file at a time, as a host compresses each response. The page, images and source maps are not counted: the budget
// is for what a first load runs.
const SIZED = ['.js', '.mjs', '.cjs', '.css']
const sized = all
  .filter((f) => SIZED.includes(extname(f).toLowerCase()))
  .map((f) => ({ name: relative(dir, f).split('\\').join('/'), bytes: gzipSync(readFileSync(f), { level: 9 }).length }))
const total = sized.reduce((sum, f) => sum + f.bytes, 0)
const over = total > limit
if (over) {
  console.error(
    `check-release-bundle: gzip total ${total} bytes is over the ${limit} limit:\n` +
      sized.map((f) => `  ${f.name} ${f.bytes} bytes`).join('\n'),
  )
}
if (found || over || inline.length > 0) process.exit(1)
console.log(`check-release-bundle: gzip total ${total} bytes of the ${limit} limit`)
console.log('check-release-bundle: ok')
