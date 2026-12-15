import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

// Runs the real Makefile with shim `npm` and `node` first on PATH. The shims log each call
// and fail on request, so these tests prove how `make integration` reacts to a failing step
// without a slow build or a browser.
//
// Runs on Linux and on Windows. On Windows it needs `make` and `sh` on PATH (Git for Windows
// provides sh). Traps handled below: the PATH variable is `Path` there, the PATH delimiter is
// `;`, and the shim log path must use forward slashes to survive sh quoting. Node reads the log
// because Windows has no `cat`.

const dirs: string[] = []
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })))

function make(targets: string[], failStep?: 'build' | 'smoke' | 'e2e') {
  const dir = mkdtempSync(join(tmpdir(), 'make-shim-'))
  dirs.push(dir)
  const log = join(dir, 'calls.log').replaceAll('\\', '/')
  const shim = (name: string, step: (args: string) => string) => {
    const file = join(dir, name)
    writeFileSync(
      file,
      `#!/bin/sh\nstep=$(case "$*" in ${step('$*')} esac)\necho "$step" >> "${log}"\n[ "$step" = "$FAIL_STEP" ] && exit 1\nexit 0\n`,
    )
    chmodSync(file, 0o755)
  }
  shim('npm', () => `"run build") echo build;; "run test:e2e") echo e2e;; *) echo other;;`)
  shim('node', () => `"scripts/smoke.mjs") echo smoke;; *) echo other;;`)
  const env: NodeJS.ProcessEnv = { ...process.env, FAIL_STEP: failStep ?? '' }
  const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH'
  env[pathKey] = `${dir}${delimiter}${env[pathKey] ?? ''}`
  const result = spawnSync('make', targets, { cwd: process.cwd(), env, encoding: 'utf8' })
  if (result.error) throw new Error(`could not run make (is it on PATH?): ${result.error.message}`)
  const calls = existsSync(log) ? readFileSync(log, 'utf8').split(/\r?\n/).filter(Boolean) : []
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, calls }
}

describe('make migrate seed', () => {
  it('both print the no-database line and exit 0', () => {
    const r = make(['migrate', 'seed'])
    expect(r.status).toBe(0)
    expect(r.stdout.match(/no database in this product/g)).toHaveLength(2)
  })
})

describe('make integration', () => {
  it('runs build, smoke and e2e, and exits 0 when all pass', () => {
    const r = make(['integration'])
    expect(r.calls).toEqual(['build', 'smoke', 'e2e'])
    expect(r.status).toBe(0)
  })

  it('exits non-zero when the build fails, and runs nothing after it', () => {
    const r = make(['integration'], 'build')
    expect(r.calls).toEqual(['build'])
    expect(r.status).not.toBe(0)
  })

  it('exits non-zero when smoke fails, and still runs e2e', () => {
    const r = make(['integration'], 'smoke')
    expect(r.calls).toEqual(['build', 'smoke', 'e2e'])
    expect(r.status).not.toBe(0)
  })

  it('exits non-zero when e2e fails', () => {
    const r = make(['integration'], 'e2e')
    expect(r.calls).toEqual(['build', 'smoke', 'e2e'])
    expect(r.status).not.toBe(0)
  })
})
