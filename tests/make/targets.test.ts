import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

// Runs the real scripts with shim `npm` and `node` first on PATH. The shims log each call and
// fail on request, so these tests prove how `make integration` reacts to a failing step
// without a slow build or a browser.
//
// Portable: the integration sequencing lives in scripts/integration.mjs, run with Node, so
// it needs neither `make` nor `sh`. Only the migrate/seed test needs `make`. The shims are
// `.cmd` files on Windows and shell scripts elsewhere, both delegating to one Node file.
// The PATH variable is `Path` on Windows, hence the case-insensitive lookup.

const dirs: string[] = []
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })))

const win = process.platform === 'win32'

function shimDir(failStep: string) {
  const dir = mkdtempSync(join(tmpdir(), 'make-shim-'))
  dirs.push(dir)
  const log = join(dir, 'calls.log')
  const impl = join(dir, 'shim.cjs')
  writeFileSync(
    impl,
    `const [name, ...args] = process.argv.slice(2)
const a = args.join(' ')
const step = name === 'npm' && a === 'run build' ? 'build'
  : name === 'npm' && a === 'run test:e2e' ? 'e2e'
  : name === 'node' && a === 'scripts/smoke.mjs' ? 'smoke' : 'other'
require('node:fs').appendFileSync(${JSON.stringify(log)}, step + '\\n')
process.exit(step === ${JSON.stringify(failStep)} ? 1 : 0)
`,
  )
  for (const name of ['npm', 'node']) {
    const node = process.execPath
    if (win) {
      writeFileSync(join(dir, `${name}.cmd`), `@"${node}" "${impl}" ${name} %*\r\n`)
    } else {
      const file = join(dir, name)
      writeFileSync(file, `#!/bin/sh\nexec "${node}" "${impl}" ${name} "$@"\n`)
      chmodSync(file, 0o755)
    }
  }
  return { dir, log }
}

function withShims(failStep: string) {
  const { dir, log } = shimDir(failStep)
  const env: NodeJS.ProcessEnv = { ...process.env }
  const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH'
  env[pathKey] = `${dir}${delimiter}${env[pathKey] ?? ''}`
  return { env, log }
}

function readCalls(log: string) {
  return existsSync(log) ? readFileSync(log, 'utf8').split(/\r?\n/).filter(Boolean) : []
}

function integration(failStep = '') {
  const { env, log } = withShims(failStep)
  // process.execPath, not `node`: the shim named `node` is first on PATH.
  const result = spawnSync(process.execPath, ['scripts/integration.mjs'], {
    cwd: process.cwd(),
    env,
    encoding: 'utf8',
  })
  if (result.error) throw result.error
  return { status: result.status, calls: readCalls(log) }
}

function make(targets: string[]) {
  const result = spawnSync('make', targets, { cwd: process.cwd(), encoding: 'utf8' })
  if (result.error) throw new Error(`could not run make (is it on PATH?): ${result.error.message}`)
  return { status: result.status, stdout: result.stdout }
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
    const r = integration()
    expect(r.calls).toEqual(['build', 'smoke', 'e2e'])
    expect(r.status).toBe(0)
  })

  it('exits non-zero when the build fails, and runs nothing after it', () => {
    const r = integration('build')
    expect(r.calls).toEqual(['build'])
    expect(r.status).not.toBe(0)
  })

  it('exits non-zero when smoke fails, and still runs e2e', () => {
    const r = integration('smoke')
    expect(r.calls).toEqual(['build', 'smoke', 'e2e'])
    expect(r.status).not.toBe(0)
  })

  it('exits non-zero when e2e fails', () => {
    const r = integration('e2e')
    expect(r.calls).toEqual(['build', 'smoke', 'e2e'])
    expect(r.status).not.toBe(0)
  })
})
