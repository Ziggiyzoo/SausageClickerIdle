import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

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
const check = (dir: string) => spawnSync('sh', ['scripts/check-release-bundle.sh', dir], { encoding: 'utf8' })

describe('scripts/check-release-bundle.sh', () => {
  it('passes a bundle without the sentinel', () => {
    const r = check(bundle({ 'index.html': '<html></html>', 'assets/app.js': 'console.log(1)' }))
    expect(r.status).toBe(0)
  })

  it('fails when the sentinel is in a script, naming the file', () => {
    const r = check(bundle({ 'index.html': '<html></html>', 'assets/app.js': 'x="__SC_DEBUG_PANEL__"' }))
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('app.js')
  })

  it('fails when the sentinel is in the html', () => {
    expect(check(bundle({ 'index.html': '<p>__SC_DEBUG_PANEL__</p>', 'assets/app.js': '1' })).status).toBe(1)
  })

  it('fails on a folder that does not exist or is empty, so a missing build cannot pass', () => {
    expect(check(join(tmpdir(), 'no-such-bundle-dir')).status).toBe(1)
    expect(check(bundle({})).status).toBe(1)
    expect(check(bundle({ 'index.html': '<html></html>' })).status).toBe(1)
  })
})
