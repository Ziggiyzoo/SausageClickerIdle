import { describe, expect, it } from 'vitest'
import { createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { PROFILES } from './profiles.ts'
import { buildReport, toMarkdown } from './report.ts'
import { runOne } from './run.ts'

const core = createCore(config)
const report = () =>
  buildReport({
    core,
    profile: PROFILES.active!,
    seed: 2,
    phase: 1,
    result: runOne(core, PROFILES.active!, 2, { endTime: 300 }),
    gameVersion: '0.0.0',
    nodeVersion: 'v26.0.0',
  })

describe('report', () => {
  it('carries version, meta, stages, samples and verdict', () => {
    const r = report()
    expect(r.reportVersion).toBe(1)
    expect(r.meta).toEqual({
      gameVersion: '0.0.0',
      configHash: core.configHash,
      node: 'v26.0.0',
      seed: 2,
      profile: 'active',
      phase: 1,
    })
    expect(r.stages.length).toBeGreaterThan(0)
    expect(r.samples.length).toBeGreaterThan(1)
    expect(r.verdict).toBe('pass')
    expect(JSON.parse(JSON.stringify(r))).toEqual(r)
  })

  it('renders Markdown with the profile, seed, config hash and verdict', () => {
    const md = toMarkdown([report()])
    expect(md).toContain('# Balance harness report')
    expect(md).toContain('active')
    expect(md).toContain(core.configHash)
    expect(md).toMatch(/verdict.*pass/i)
  })
})
