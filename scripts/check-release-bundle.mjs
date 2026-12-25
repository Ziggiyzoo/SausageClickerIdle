// Fails if a production build contains a debug marker (architecture 10, ASVS 13.4.2): one lives in
// the panel module, one in the runtime's debug hooks and one in the mini-game test game, so each is proven tree-shaken.
// With a folder argument it only scans that folder (the fixture tests use this); without one it
// builds with `--mode production` into a temporary folder first, so dist/ is untouched.
// A Node script so `make lint` needs no `sh` on Windows.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'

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

let dir = process.argv[2]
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
if (!all.some((f) => ['.js', '.mjs'].includes(extname(f)))) fail(`check-release-bundle: no built scripts in ${dir}`)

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
if (found) process.exit(1)
console.log('check-release-bundle: ok')
