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

  it('escapes pipes and newlines in table cells', () => {
    const r = { ...report(), meta: { ...report().meta, profile: 'a|b\nc' } }
    const line = toMarkdown([r])
      .split('\n')
      .find((l) => l.startsWith('| a'))!
    expect(line).toContain('a\\|b c')
    expect(line.split(/(?<!\\)\|/).length).toBe(11)
  })

  it('shows a fail verdict as the overall verdict', () => {
    expect(toMarkdown([{ ...report(), verdict: 'fail' }])).toContain('Overall verdict: fail')
  })

  it('fails a run that stopped early and states the reason as a failure', () => {
    const base = runOne(core, PROFILES.active!, 2, { endTime: 300 })
    const input = { core, profile: PROFILES.active!, seed: 2, phase: 1, gameVersion: '0.0.0', nodeVersion: 'v26.0.0' }
    const stopped = buildReport({
      ...input,
      result: { ...base, stats: { ...base.stats, stoppedEarly: 'no eligible purchase' } },
    })
    expect(stopped.verdict).toBe('fail')
    expect(stopped.failures).toEqual(['stopped early: no eligible purchase'])
    const md = toMarkdown([stopped])
    expect(md).toContain('no eligible purchase')
    expect(md).toContain('## Failures')
    expect(md).toContain('Overall verdict: fail')
    const clean = buildReport({ ...input, result: base })
    expect(clean.verdict).toBe('pass')
    expect(clean.failures).toEqual([])
    expect(toMarkdown([clean])).not.toContain('## Failures')
  })

  it('shows refused clicks', () => {
    const r = report()
    expect(toMarkdown([{ ...r, stats: { ...r.stats, refusedClicks: 7 } }])).toMatch(/Refused clicks/)
    expect(toMarkdown([{ ...r, stats: { ...r.stats, refusedClicks: 7 } }])).toContain('| 7 |')
  })

  it('renders a Failures section with the failure lines escaped', () => {
    const base = report()
    const md = toMarkdown([{ ...base, verdict: 'fail', failures: ['stopped early: a|b\nc'] }])
    expect(md).toContain('## Failures')
    expect(md).toContain('- active seed 2: stopped early: a\\|b c')
    expect(toMarkdown([base])).not.toContain('## Failures')
  })
})
