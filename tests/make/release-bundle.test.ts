import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { afterAll, describe, expect, it } from 'vitest'
import { tapGame, TEST_GAME_MARKER } from '../../src/minigames/fixture.testing.ts'

// The script takes an existing build folder as its argument, so the fixtures need no Vite build.
const dirs: string[] = []
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })))

const bundle = (files: Record<string, string>) => {
  const dir = mkdtempSync(join(tmpdir(), 'bundle-'))
  dirs.push(dir)
  mkdirSync(join(dir, 'assets'))
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text)
  return dir
}
const check = (dir: string, ...extra: string[]) =>
  spawnSync(process.execPath, ['scripts/check-release-bundle.mjs', dir, ...extra], { encoding: 'utf8' })

describe('scripts/check-release-bundle.mjs', () => {
  it('passes a bundle without the sentinel', () => {
    const r = check(bundle({ 'index.html': '<html></html>', 'assets/app.js': 'console.log(1)' }))
    expect(r.status).toBe(0)
  })

  it.each(['__SC_DEBUG_PANEL__', '__SC_DEBUG_HOOKS__', '__SC_TEST_GAME__'])(
    'fails when %s is in a script, naming the file',
    (marker) => {
      const r = check(bundle({ 'index.html': '<html></html>', 'assets/app.js': `x="${marker}"` }))
      expect(r.status).toBe(1)
      expect(r.stderr).toContain('app.js')
      expect(r.stderr).toContain(marker)
    },
  )

  it.each(['__SC_DEBUG_PANEL__', '__SC_DEBUG_HOOKS__', '__SC_TEST_GAME__'])(
    'fails when %s is in the html',
    (marker) => {
      expect(check(bundle({ 'index.html': `<p>${marker}</p>`, 'assets/app.js': '1' })).status).toBe(1)
    },
  )

  it('scans .mjs scripts too, and counts one as a built script', () => {
    expect(check(bundle({ 'assets/app.mjs': 'x="__SC_DEBUG_HOOKS__"' })).status).toBe(1)
    expect(check(bundle({ 'assets/app.mjs': '1' })).status).toBe(0)
  })

  it('follows symlinked folders', () => {
    const dir = bundle({ 'assets/app.js': '1' })
    const target = mkdtempSync(join(tmpdir(), 'bundle-target-'))
    dirs.push(target)
    writeFileSync(join(target, 'app.js'), 'x="__SC_DEBUG_HOOKS__"')
    symlinkSync(target, join(dir, 'linked'), 'dir')
    expect(check(dir).status).toBe(1)
  })

  it('counts a script reached only through a symlink as a built script', () => {
    const dir = bundle({})
    const target = mkdtempSync(join(tmpdir(), 'bundle-target-'))
    dirs.push(target)
    writeFileSync(join(target, 'app.js'), '1')
    symlinkSync(target, join(dir, 'linked'), 'dir')
    expect(check(dir).status).toBe(0)
  })

  it('fails on a folder that does not exist or is empty, so a missing build cannot pass', () => {
    expect(check(join(tmpdir(), 'no-such-bundle-dir')).status).toBe(1)
    expect(check(bundle({})).status).toBe(1)
    expect(check(bundle({ 'index.html': '<html></html>' })).status).toBe(1)
  })

  // Proves the scan can see the markers in a real build: a check that passes on production is
  // meaningless if a debug build does not contain them either. The panel marker may sit in a
  // separate chunk, which the folder scan covers.
  it('finds both markers in a real debug build', { timeout: 120_000 }, () => {
    const out = mkdtempSync(join(tmpdir(), 'bundle-debug-'))
    dirs.push(out)
    const build = spawnSync(
      'npx',
      ['--no-install', 'vite', 'build', '--mode', 'e2e', '--outDir', out, '--emptyOutDir', '--logLevel', 'warn'],
      { encoding: 'utf8', shell: process.platform === 'win32' },
    )
    expect(build.status, build.stderr).toBe(0)
    const r = check(out)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('__SC_DEBUG_PANEL__')
    expect(r.stderr).toContain('__SC_DEBUG_HOOKS__')
  })

  // Release builds use `production`; any mode outside the debug allow-list must also be debug-free.
  it('an unlisted build mode is free of both markers', { timeout: 120_000 }, () => {
    const out = mkdtempSync(join(tmpdir(), 'bundle-staging-'))
    dirs.push(out)
    const build = spawnSync(
      'npx',
      ['--no-install', 'vite', 'build', '--mode', 'staging', '--outDir', out, '--emptyOutDir', '--logLevel', 'warn'],
      { encoding: 'utf8', shell: process.platform === 'win32' },
    )
    expect(build.status, build.stderr).toBe(0)
    expect(check(out).status).toBe(0)
  })

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'names a file it cannot read instead of crashing',
    () => {
      const dir = bundle({ 'assets/app.js': '1', 'assets/locked.js': '2' })
      chmodSync(join(dir, 'assets/locked.js'), 0)
      const r = check(dir)
      expect(r.status).toBe(1)
      expect(r.stderr).toContain('cannot read')
      expect(r.stderr).toContain('locked.js')
    },
  )
})

describe('the test game marker', () => {
  it('is one the release-bundle script looks for, and the test game carries it', () => {
    const script = readFileSync('scripts/check-release-bundle.mjs', 'utf8')
    const list = /const MARKERS = \[([^\]]*)\]/.exec(script)?.[1] ?? ''
    expect(list).toContain(`'${TEST_GAME_MARKER}'`)
    expect(JSON.stringify(tapGame.init(1, { timeScale: 1 }))).toContain(TEST_GAME_MARKER)
  })
})

// Story 10.8: the web bundle limit (architecture 7.4, A-8) is a gzip total over every script and stylesheet the build emits.
// The fixtures use random text so it does not compress to nothing, and a budget file so a tiny limit needs no big build.
const noise = (bytes: number) => randomBytes(Math.ceil((bytes * 3) / 4)).toString('base64')
const gzipBytes = (text: string) => gzipSync(text, { level: 9 }).length
const budget = (value: unknown) => {
  const dir = mkdtempSync(join(tmpdir(), 'budget-'))
  dirs.push(dir)
  const file = join(dir, 'budget.json')
  writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value))
  return file
}
const sizeOf = (r: { stdout: string }) => Number(/gzip total (\d+) bytes/.exec(r.stdout)?.[1])

describe('the gzip size gate (Story 10.8)', () => {
  it('ships a limit of 150,000 bytes, the 150 kB of architecture 7.4 and A-8', () => {
    expect(JSON.parse(readFileSync('scripts/bundle-budget.json', 'utf8'))).toEqual({ gzipLimitBytes: 150_000 })
  })

  it('passes a bundle under the shipped limit and says its size and the limit', () => {
    const r = check(bundle({ 'index.html': '<html></html>', 'assets/app.js': noise(20_000) }))
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/gzip total \d+ bytes of the 150000 limit/)
  })

  it('fails a bundle over the shipped limit, naming the limit and the file', () => {
    const r = check(bundle({ 'index.html': '<html></html>', 'assets/big.js': noise(260_000) }))
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/over the 150000 limit/)
    expect(r.stderr).toContain('assets/big.js')
  })

  it('takes the limit from a budget file: the same bundle passes a large one and fails a tiny one', () => {
    const dir = bundle({ 'assets/app.js': noise(5000) })
    expect(check(dir, '--budget', budget({ gzipLimitBytes: 1_000_000 })).status).toBe(0)
    const small = check(dir, '--budget', budget({ gzipLimitBytes: 100 }))
    expect(small.status).toBe(1)
    expect(small.stderr).toMatch(/over the 100 limit/)
  })

  it('allows a total exactly at the limit and fails one byte over', () => {
    const text = noise(3000)
    const size = gzipBytes(text)
    const dir = bundle({ 'assets/app.js': text })
    expect(check(dir, '--budget', budget({ gzipLimitBytes: size })).status).toBe(0)
    expect(check(dir, '--budget', budget({ gzipLimitBytes: size - 1 })).status).toBe(1)
  })

  it('adds every script and stylesheet up, each gzipped on its own', () => {
    const files = { 'assets/a.js': noise(4000), 'assets/b.mjs': noise(4000), 'assets/c.css': noise(4000) }
    const total = Object.values(files).reduce((sum, text) => sum + gzipBytes(text), 0)
    const dir = bundle(files)
    expect(sizeOf(check(dir))).toBe(total)
    const limit = total - 1
    expect(Object.values(files).every((text) => gzipBytes(text) < limit)).toBe(true)
    expect(check(dir, '--budget', budget({ gzipLimitBytes: limit })).status).toBe(1)
  })

  it('does not count the page, images or source maps', () => {
    const dir = bundle({
      'index.html': noise(50_000),
      'assets/app.js': noise(3000),
      'assets/logo.png': noise(50_000),
      'assets/app.js.map': noise(50_000),
    })
    expect(sizeOf(check(dir))).toBe(gzipBytes(readFileSync(join(dir, 'assets/app.js'), 'utf8')))
  })

  it('counts a script reached through a subfolder', () => {
    const dir = bundle({ 'assets/app.js': '1' })
    mkdirSync(join(dir, 'assets', 'chunks'))
    writeFileSync(join(dir, 'assets', 'chunks', 'lazy.js'), noise(260_000))
    expect(check(dir).status).toBe(1)
  })

  it('still reports a debug marker when the bundle is also over the limit', () => {
    const r = check(bundle({ 'assets/app.js': `x="__SC_DEBUG_HOOKS__"${noise(260_000)}` }))
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('__SC_DEBUG_HOOKS__')
    expect(r.stderr).toMatch(/over the 150000 limit/)
  })

  it.each([
    ['a missing file', join(tmpdir(), 'no-such-budget.json')],
    ['text that is not JSON', budget('not json')],
    ['no limit', budget({})],
    ['a limit that is a string', budget({ gzipLimitBytes: '150000' })],
    ['a limit of zero', budget({ gzipLimitBytes: 0 })],
    ['a negative limit', budget({ gzipLimitBytes: -1 })],
    ['a limit that is not finite', budget('{"gzipLimitBytes":1e999}')],
  ])('fails on a budget file with %s, so a broken config cannot pass', (_name, file) => {
    const r = check(bundle({ 'assets/app.js': '1' }), '--budget', file)
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/budget/)
  })

  it('fails on an option it does not know, so a mistyped --budget cannot pass as a folder', () => {
    const r = check(bundle({ 'assets/app.js': '1' }), '--budgt', 'x.json')
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/unknown option --budgt/)
  })

  // Each fixture has a small .js beside it: with no .js the script stops at "no built scripts" and never reaches the size gate.
  it.each([
    ['a .cjs file', 'assets/a.cjs'],
    ['an upper-case .JS file', 'assets/A.JS'],
  ])('counts %s in the size, naming it', (_name, path) => {
    const r = check(bundle({ 'assets/ok.js': '1', [path]: noise(260_000) }))
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/over the 150000 limit/)
    expect(r.stderr).toContain(path)
  })

  it('counts a build made only of .cjs scripts as a built bundle, not as no scripts', () => {
    const r = check(bundle({ 'assets/a.cjs': '1' }))
    expect(r.status).toBe(0)
  })

  // The page's CSP forbids inline script and style, and Vite emits none, so the gate counts only files. An inline one would
  // escape the count, so it fails instead.
  it.each([
    ['an inline script', '<script>run()</script>'],
    ['an inline module script', '<script type="module">run()</script>'],
    ['an upper-case inline script', '<SCRIPT>run()</SCRIPT>'],
    ['an inline style block', '<style>body{margin:0}</style>'],
  ])('fails when the page holds %s, which the size would not count', (_name, html) => {
    const r = check(bundle({ 'index.html': `<html>${html}</html>`, 'assets/app.js': '1' }))
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/inline/)
    expect(r.stderr).toContain('index.html')
  })

  it('passes a page whose scripts and styles are files', () => {
    const html =
      '<html><script type="module" crossorigin src="/assets/app.js"></script><link rel="stylesheet" href="/assets/a.css"></html>'
    expect(check(bundle({ 'index.html': html, 'assets/app.js': '1', 'assets/a.css': 'a{}' })).status).toBe(0)
  })

  it('fails on --budget with no file name', () => {
    expect(check(bundle({ 'assets/app.js': '1' }), '--budget').status).toBe(1)
  })

  // The real build is the one `make lint` checks. This proves the shipped bundle is inside the limit in the budget file; the
  // limit itself is pinned by "ships a limit of 150,000 bytes" above.
  it('passes the real production build under the shipped limit', { timeout: 120_000 }, () => {
    const out = mkdtempSync(join(tmpdir(), 'bundle-production-'))
    dirs.push(out)
    const build = spawnSync(
      'npx',
      ['--no-install', 'vite', 'build', '--mode', 'production', '--outDir', out, '--emptyOutDir', '--logLevel', 'warn'],
      { encoding: 'utf8', shell: process.platform === 'win32' },
    )
    expect(build.status, build.stderr).toBe(0)
    const r = check(out)
    expect(r.status, r.stderr).toBe(0)
    // A floor, so a gate that counted nothing (a changed output folder or extension) cannot pass as a small bundle.
    expect(sizeOf(r)).toBeGreaterThan(10_000)
    expect(sizeOf(r)).toBeLessThanOrEqual(JSON.parse(readFileSync('scripts/bundle-budget.json', 'utf8')).gzipLimitBytes)
  })
})
