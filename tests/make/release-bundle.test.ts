import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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
const check = (dir: string) =>
  spawnSync(process.execPath, ['scripts/check-release-bundle.mjs', dir], { encoding: 'utf8' })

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
