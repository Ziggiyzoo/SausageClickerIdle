import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { main } from './cli.ts'

describe('sim cli exit codes', () => {
  it('rejects a missing or unknown command with 2', () => {
    expect(main([]).code).toBe(2)
    expect(main(['bogus']).code).toBe(2)
  })

  it('rejects an unknown flag with 2', () => {
    expect(main(['run', '--nope']).code).toBe(2)
  })

  it('never reports success while the harness is missing', () => {
    expect(main(['run', '--profile', 'active']).code).toBe(3)
  })

  it('runs under Node type stripping and exits non-zero', () => {
    const r = spawnSync(process.execPath, ['src/sim/cli.ts', 'run', '--profile', 'active'], { encoding: 'utf8' })
    expect(r.status).toBe(3)
    expect(r.stderr).toContain('harness not built')
  })
})
