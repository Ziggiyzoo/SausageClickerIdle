import { describe, expect, it } from 'vitest'
import { createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { UsageError } from './args.ts'
import { compareReports, parseReports } from './compare.ts'
import { PROFILES } from './profiles.ts'
import { buildReport } from './report.ts'
import type { Report } from './report.ts'
import type { OfflineStats } from './types.ts'
import { runOne } from './run.ts'

const core = createCore(config)
const make = (profile: 'idle' | 'active', seed: number, node = 'v26.0.0'): Report =>
  buildReport({
    core,
    profile: PROFILES[profile]!,
    seed,
    phase: 1,
    result: runOne(core, PROFILES[profile]!, seed, { endTime: 200 }),
    gameVersion: '0.0.0',
    nodeVersion: node,
    phaseExit: false,
    maxSimDays: 14,
  })

describe('compareReports', () => {
  it('prints a delta table with the old value, the new value and the change', () => {
    const a = make('idle', 1)
    const b: Report = {
      ...a,
      stats: { ...a.stats, decisions: a.stats.decisions + 10 },
      samples: a.samples.map((s, i) => (i === a.samples.length - 1 ? { ...s, income: '2e4' } : s)),
    }
    const text = compareReports([a], [b])
    expect(text).toContain('| Profile | Seed | Metric | A | B | Change |')
    expect(text).toMatch(
      new RegExp(`\\| idle \\| 1 \\| decisions \\| ${a.stats.decisions} \\| ${a.stats.decisions + 10} \\| \\+10 \\|`),
    )
    const before = Number(a.samples[a.samples.length - 1]!.income)
    const change = Number((20000 - before).toPrecision(6))
    expect(text).toContain(`| idle | 1 | end income (/s) | ${Number(before.toPrecision(6))} | 20000 | +${change} |`)
    expect(text).toMatch(/\| idle \| 1 \| target income-curve \| 0 \| 0 \| 0 \|/)
    expect(text).toMatch(/income-curve/)
  })

  it('shows the end share and its change', () => {
    const a = make('active', 1)
    const last = a.samples.length - 1
    const b: Report = { ...a, samples: a.samples.map((s, i) => (i === last ? { ...s, share: 0.5 } : s)) }
    const before = a.samples[last]!.share
    const change = Number((0.5 - before).toPrecision(6))
    expect(compareReports([a], [b])).toContain(
      `| active | 1 | end share | ${Number(before.toPrecision(6))} | 0.5 | ${change > 0 ? '+' : ''}${change} |`,
    )
  })

  it('shows the end Shares held, the end Shares earned and the Franchise levels bought, and their change', () => {
    const a = make('active', 1)
    const last = a.samples.length - 1
    const b: Report = {
      ...a,
      samples: a.samples.map((s, i) => (i === last ? { ...s, shares: '3e1', sharesEarned: '9e1' } : s)),
      stats: { ...a.stats, franchise: { 'franchise-handbook': 2, 'float-in-the-till': 1 } },
    }
    const text = compareReports([{ ...a, stats: { ...a.stats, franchise: {} } }], [b])
    expect(text).toMatch(/\| active \| 1 \| end Shares held \| [0-9.e+-]+ \| 30 \| [+-][0-9.e+-]+ \|/)
    expect(text).toMatch(/\| active \| 1 \| end Shares earned \| [0-9.e+-]+ \| 90 \| [+-][0-9.e+-]+ \|/)
    expect(text).toContain('| active | 1 | Franchise levels bought | 0 | 3 | +3 |')
  })

  // The total alone showed +0 for a Handbook level swapped for a Float level.
  it('shows the Franchise level of each upgrade, so a swap between two shows', () => {
    const a = make('active', 1)
    const withLevels = (franchise: Record<string, number>): Report => ({ ...a, stats: { ...a.stats, franchise } })
    const text = compareReports([withLevels({ 'franchise-handbook': 1 })], [withLevels({ 'float-in-the-till': 1 })])
    expect(text).toContain('| active | 1 | Franchise levels bought | 1 | 1 | 0 |')
    expect(text).toContain('| active | 1 | Franchise level of franchise-handbook | 1 | 0 | -1 |')
    expect(text).toContain('| active | 1 | Franchise level of float-in-the-till | 0 | 1 | +1 |')
  })

  it('shows n/a, not a phantom 0 -> 1, for the old side of a report from before the field existed', () => {
    const a = make('active', 1)
    const oldStats: Record<string, unknown> = { ...a.stats }
    delete oldStats.franchise
    const old = { ...a, stats: oldStats } as unknown as Report
    const text = compareReports([old], [{ ...a, stats: { ...a.stats, franchise: { 'float-in-the-till': 1 } } }])
    expect(text).toContain('| active | 1 | Franchise level of float-in-the-till | n/a | 1 | n/a |')
    expect(text).toContain('| active | 1 | Franchise levels bought | n/a | 1 | n/a |')
  })

  it('counts only numeric levels: a non-number entry adds nothing and gets no row', () => {
    const a = make('active', 1)
    const odd = { ...a, stats: { ...a.stats, franchise: { a: 'x', b: 2 } } } as unknown as Report
    const text = compareReports([odd], [odd])
    expect(text).toContain('| active | 1 | Franchise levels bought | 2 | 2 | 0 |')
    expect(text).toContain('Franchise level of b |')
    expect(text).not.toContain('Franchise level of a |')
  })

  it('shows the achievements unlocked and their change, and n/a for a report from before the section', () => {
    const a = make('active', 1)
    const withCount = (unlocked: number): Report => ({
      ...a,
      stats: { ...a.stats, achievements: { ...a.stats.achievements, unlocked } },
    })
    expect(compareReports([withCount(2)], [withCount(5)])).toContain(
      '| active | 1 | achievements unlocked | 2 | 5 | +3 |',
    )
    const old = { ...a, stats: { ...a.stats } } as { stats: { achievements?: unknown } }
    delete old.stats.achievements
    expect(compareReports([old as unknown as Report], [withCount(5)])).toContain(
      '| active | 1 | achievements unlocked | n/a | 5 | n/a |',
    )
    expect(() => compareReports([withCount(5)], [old as unknown as Report])).not.toThrow()
  })

  it('shows the family unlocks and their change, and n/a for a report from before they were counted', () => {
    const a = make('active', 1)
    const withFamilies = (total: number): Report => ({
      ...a,
      stats: {
        ...a.stats,
        achievements: { ...a.stats.achievements, families: { total, byFamily: { clicks: total } } },
      },
    })
    expect(compareReports([withFamilies(1)], [withFamilies(4)])).toContain(
      '| active | 1 | family achievements unlocked | 1 | 4 | +3 |',
    )
    const old = { ...a, stats: { ...a.stats, achievements: { ...a.stats.achievements } } } as {
      stats: { achievements: { families?: unknown } }
    }
    delete old.stats.achievements.families
    expect(compareReports([old as unknown as Report], [withFamilies(4)])).toContain(
      '| active | 1 | family achievements unlocked | n/a | 4 | n/a |',
    )
  })

  it('lists the per-upgrade rows in id order', () => {
    const a = make('active', 1)
    const withLevels = (franchise: Record<string, number>): Report => ({ ...a, stats: { ...a.stats, franchise } })
    const text = compareReports([withLevels({ zed: 1, alpha: 1 })], [withLevels({ mid: 1 })])
    const order = ['alpha', 'mid', 'zed'].map((id) => text.indexOf(`Franchise level of ${id} |`))
    expect(order.every((i) => i >= 0)).toBe(true)
    expect(order).toEqual([...order].sort((x, y) => x - y))
  })

  it('lists no per-upgrade Franchise row when neither report bought one', () => {
    const a = make('active', 1)
    expect(compareReports([{ ...a, stats: { ...a.stats, franchise: {} } }], [a])).not.toContain('Franchise level of')
  })

  it('compares a report from before share existed: end share is n/a on that side', () => {
    const a = make('active', 1)
    const old: Report = {
      ...a,
      samples: a.samples.map(
        (s) => ({ t: s.t, cash: s.cash, income: s.income, grillMaster: s.grillMaster }) as (typeof a.samples)[number],
      ),
    }
    const text = compareReports([old], [a])
    expect(text).toMatch(/\| active \| 1 \| end share \| n\/a \| [0-9.]+ \| n\/a \|/)
    expect(() => compareReports([a], [old])).not.toThrow()
  })

  it('shows target status changes and a verdict change', () => {
    const a = make('idle', 1)
    const b: Report = {
      ...a,
      verdict: 'fail',
      targets: a.targets.map((t) => (t.id === 'income-curve' ? { ...t, status: 'fail' as const } : t)),
    }
    const text = compareReports([a], [b])
    expect(text).toContain('pass -> fail')
  })

  it('shows when a run starts or stops stopping early', () => {
    const a = make('idle', 1)
    const b: Report = {
      ...a,
      verdict: 'fail',
      failures: ['stopped early: income is zero'],
      stats: { ...a.stats, stoppedEarly: 'income is zero' },
    }
    expect(compareReports([a], [b])).toContain('| idle | 1 | stopped early | no | income is zero | changed |')
    expect(compareReports([a], [a])).not.toContain('stopped early')
  })

  it('lists milestone-1000-reachable and shows it going live', () => {
    const a = make('idle', 1)
    expect(compareReports([a], [a])).toContain('target milestone-1000-reachable')
    const b: Report = {
      ...a,
      targets: a.targets.map((t) =>
        t.id === 'milestone-1000-reachable' ? { ...t, status: 'pass' as const, actual: 5000 } : t,
      ),
    }
    expect(compareReports([a], [b])).toContain('not-yet-available -> pass')
  })

  it('says why a target status changed', () => {
    const a = make('idle', 1)
    const b: Report = {
      ...a,
      targets: a.targets.map((t) =>
        t.id === 'income-curve' ? { ...t, status: 'fail' as const, detail: 'no purchase was made' } : t,
      ),
    }
    expect(compareReports([a], [b])).toContain('pass -> fail: no purchase was made')
  })

  it('shows a pass becoming a pass (tolerance) as a status change (D35)', () => {
    const a = make('idle', 1)
    const b: Report = {
      ...a,
      targets: a.targets.map((t) => (t.id === 'income-curve' ? { ...t, status: 'pass (tolerance)' as const } : t)),
    }
    expect(compareReports([a], [b])).toContain(
      '| target income-curve status | pass | pass (tolerance) | pass -> pass (tolerance) |',
    )
  })

  it('warns when a file holds the same profile and seed twice', () => {
    const a = make('idle', 1)
    const text = compareReports([a, a], [a])
    expect(text).toMatch(/Warning: A holds idle seed 1 more than once/)
  })

  it('compares the config hash, run window and exit mode per matched pair', () => {
    const a = make('idle', 1)
    const b: Report = { ...a, meta: { ...a.meta, configHash: 'beef', maxSimDays: 3, phaseExit: true } }
    const text = compareReports([a], [b])
    expect(text).toContain(`| idle | 1 | config hash | ${a.meta.configHash} | beef | changed |`)
    expect(text).toContain('| idle | 1 | max sim days | 14 | 3 | -11 |')
    expect(text).toContain('| idle | 1 | phase exit | false | true | changed |')
    expect(compareReports([a], [a])).not.toContain('config hash')
  })

  it('compares whether the auto-counter was unlocked from the start', () => {
    const a = make('idle', 1)
    const b: Report = { ...a, meta: { ...a.meta, autoCounter: true } }
    expect(compareReports([a], [b])).toContain('| idle | 1 | auto-counter | false | true | changed |')
    expect(compareReports([b], [b])).not.toContain('auto-counter')
    expect(compareReports([a], [a])).not.toContain('auto-counter')
  })

  it('lists runs present in only one file and compares by profile and seed', () => {
    const text = compareReports([make('idle', 1), make('idle', 2)], [make('idle', 2), make('active', 1)])
    expect(text).toMatch(/Only in A.*idle seed 1/s)
    expect(text).toMatch(/Only in B.*active seed 1/s)
  })

  it('names config and game version changes, and notes Node without treating it as a delta', () => {
    const a = make('idle', 1)
    const b = { ...a, meta: { ...a.meta, node: 'v26.1.0', configHash: 'ffff', gameVersion: '1.0.0' } }
    const text = compareReports([a], [b])
    expect(text).toContain(`Config: ${a.meta.configHash} -> ffff`)
    expect(text).toContain('Game version: 0.0.0 -> 1.0.0')
    expect(text).toContain('Node: v26.0.0 -> v26.1.0 (not compared)')
    expect(
      text
        .split('\n')
        .filter((l) => l.startsWith('| idle'))
        .join('\n'),
    ).not.toContain('v26')
  })

  it('says so when no run is present in both files', () => {
    const text = compareReports([make('idle', 1)], [make('idle', 2)])
    expect(text).toContain('Warning: no run is present in both files; nothing compared.')
    expect(compareReports([make('idle', 1)], [make('idle', 1)])).not.toContain('nothing compared')
  })

  it('warns when later reports in a file differ from the first in config, game version or node', () => {
    const a = make('idle', 1)
    const other = {
      ...make('idle', 2),
      meta: { ...make('idle', 2).meta, configHash: 'beef', gameVersion: '9', node: 'v1' },
    }
    const text = compareReports([a, other], [a])
    expect(text).toMatch(/Warning: A holds reports with different configHash/)
    expect(text).toMatch(/Warning: A holds reports with different gameVersion/)
    expect(text).toMatch(/Warning: A holds reports with different node/)
    expect(text).not.toMatch(/Warning: B holds reports with different/)
  })

  it('shows a changed count of failure reasons', () => {
    const a = make('idle', 1)
    const b: Report = { ...a, verdict: 'fail', reasons: ['target x failed: y'], failures: ['bot stopped early'] }
    expect(compareReports([a], [b])).toContain('| idle | 1 | failure reasons | 0 | 2 | +2 |')
    expect(compareReports([a], [a])).not.toContain('failure reasons')
  })

  describe('the offline section (nightly profiles)', () => {
    const offline = (over: Partial<OfflineStats> = {}): OfflineStats => ({
      absences: [],
      awaySeconds: 259_200,
      shareLost: 0.1,
      cashEarned: '4e3',
      boostCashEarned: '5e2',
      welcomeBonus: '8e3',
      regionComplete: { wallSeconds: 500, playSeconds: 400 },
      ...over,
    })
    const withOffline = (o: OfflineStats | undefined): Report => ({ ...make('idle', 1), ...(o ? { offline: o } : {}) })

    it('shows the share lost, the away time and both region-complete times with their change', () => {
      const text = compareReports(
        [withOffline(offline())],
        [
          withOffline(
            offline({ shareLost: 0.2, awaySeconds: 259_300, regionComplete: { wallSeconds: 900, playSeconds: 350 } }),
          ),
        ],
      )
      expect(text).toContain('| idle | 1 | offline share lost | 0.1 | 0.2 | +0.1 |')
      expect(text).toContain('| idle | 1 | offline away (s) | 259200 | 259300 | +100 |')
      expect(text).toContain('| idle | 1 | offline region complete, wall (s) | 500 | 900 | +400 |')
      expect(text).toContain('| idle | 1 | offline region complete, game (s) | 400 | 350 | -50 |')
    })

    it('shows the absence count and the Cash totals, read from their Big strings', () => {
      const text = compareReports(
        [withOffline(offline())],
        [withOffline(offline({ cashEarned: '6e3', boostCashEarned: '0e0', welcomeBonus: '1e4' }))],
      )
      expect(text).toContain('| idle | 1 | offline absences | 0 | 0 | 0 |')
      expect(text).toContain('| idle | 1 | offline cash earned away | 4000 | 6000 | +2000 |')
      expect(text).toContain('| idle | 1 | offline boost cash | 500 | 0 | -500 |')
      expect(text).toContain('| idle | 1 | offline welcome bonus (x2) | 8000 | 10000 | +2000 |')
    })

    it('shows the number of absences, which changes with the profile', () => {
      const one = { leftAtSec: 1 } as unknown as OfflineStats['absences'][number]
      const text = compareReports(
        [withOffline(offline({ absences: [one] }))],
        [withOffline(offline({ absences: [one, one, one] }))],
      )
      expect(text).toContain('| idle | 1 | offline absences | 1 | 3 | +2 |')
    })

    it('shows n/a for a region the run did not complete', () => {
      const text = compareReports([withOffline(offline())], [withOffline(offline({ regionComplete: null }))])
      expect(text).toContain('| idle | 1 | offline region complete, wall (s) | 500 | n/a | n/a |')
    })

    it.each([
      ['is not a record', 'x', 'n/a', 'n/a'],
      ['has only wallSeconds', { wallSeconds: 500 }, '500', 'n/a'],
      ['has a string playSeconds', { wallSeconds: 500, playSeconds: '400' }, '500', 'n/a'],
    ])('reads n/a on the broken side only when regionComplete %s', (_name, regionComplete, wall, play) => {
      const broken = { ...make('idle', 1), offline: { ...offline(), regionComplete } } as unknown as Report
      const text = compareReports([withOffline(offline())], [broken])
      expect(text).toMatch(new RegExp(`offline region complete, wall \\(s\\) \\| 500 \\| ${wall} \\|`))
      expect(text).toMatch(new RegExp(`offline region complete, game \\(s\\) \\| 400 \\| ${play} \\|`))
    })

    it('adds no offline row when neither report has the section', () => {
      expect(compareReports([withOffline(undefined)], [withOffline(undefined)])).not.toMatch(/offline/)
    })

    it('shows n/a on the side without the section when only one has it', () => {
      const text = compareReports([withOffline(undefined)], [withOffline(offline())])
      expect(text).toContain('| idle | 1 | offline share lost | n/a | 0.1 | n/a |')
    })

    it('shows n/a for a total past double range, not a crash', () => {
      const text = compareReports([withOffline(offline())], [withOffline(offline({ welcomeBonus: '1e400' }))])
      expect(text).toContain('| idle | 1 | offline welcome bonus (x2) | 8000 | n/a | n/a |')
    })

    it('shows n/a for a section whose fields are the wrong type, not a crash', () => {
      const hollow = { ...make('idle', 1), offline: { absences: 'x', shareLost: 'y' } } as unknown as Report
      const text = compareReports([withOffline(offline())], [hollow])
      expect(text).toContain('| idle | 1 | offline absences | 0 | n/a | n/a |')
      expect(text).toContain('| idle | 1 | offline share lost | 0.1 | n/a | n/a |')
    })
  })

  it('refuses an empty side', () => {
    expect(() => compareReports([], [make('idle', 1)])).toThrow(UsageError)
  })

  it('refuses to mix report versions', () => {
    const a = make('idle', 1)
    expect(() => compareReports([a], [{ ...a, reportVersion: 1 as never }])).toThrow(UsageError)
  })
})

describe('parseReports', () => {
  it('reads an array or a single report', () => {
    const a = make('idle', 1)
    expect(parseReports(JSON.stringify([a]), 'x')).toEqual([a])
    expect(parseReports(JSON.stringify(a), 'x')).toEqual([a])
  })

  it('refuses a version 2 report that lacks stages, a verdict or a config hash', () => {
    const a = make('idle', 1) as unknown as Record<string, unknown>
    for (const field of ['stages', 'verdict', 'stats']) {
      const rest = Object.fromEntries(Object.entries(a).filter(([k]) => k !== field))
      expect(() => parseReports(JSON.stringify([rest]), 'x.json')).toThrow(UsageError)
    }
    const meta = { ...(a.meta as object), configHash: 1 }
    expect(() => parseReports(JSON.stringify([{ ...a, meta }]), 'x.json')).toThrow(UsageError)
  })

  it('refuses hollow stats, stages and targets', () => {
    const a = make('idle', 1) as unknown as Record<string, unknown>
    const bad = [
      { stats: {} },
      { stats: { decisions: 'x', clicks: 1 } },
      { stages: [null] },
      { stages: [1] },
      { targets: [null] },
      { targets: ['x'] },
    ]
    for (const over of bad) {
      const text = JSON.stringify([{ ...a, ...over }])
      expect(() => parseReports(text, 'x.json'), text.slice(0, 80)).toThrow(UsageError)
    }
  })

  it('shows n/a for a non-numeric metric rather than crashing', () => {
    const a = make('idle', 1)
    const b = { ...a, targets: a.targets.map((t) => ({ ...t, actual: 'x' as never })) }
    expect(() => compareReports([a], [b])).not.toThrow()
  })

  it('gives a version 1 file the version message, not the shape one', () => {
    const v1 = JSON.stringify([{ reportVersion: 1, meta: { profile: 'idle', seed: 1 }, runs: [] }])
    expect(() => parseReports(v1, 'old.json')).toThrow(/report version 1 .*cannot be compared/)
  })

  it('refuses a version 2 file, from before the seconds-to-counter figure, with the version message', () => {
    const v2 = JSON.stringify([{ ...make('idle', 1), reportVersion: 2 }])
    expect(() => parseReports(v2, 'before.json')).toThrow(/before\.json: report version 2 .*writes 11/)
    expect(() => compareReports([make('idle', 1)], [{ ...make('idle', 1), reportVersion: 2 as never }])).toThrow(
      /report version 2 .*writes 11/,
    )
  })

  it('refuses a version 9 file, from before the pass (tolerance) status, with the version message (D35)', () => {
    const v9 = JSON.stringify([{ ...make('idle', 1), reportVersion: 9 }])
    expect(() => parseReports(v9, 'golden-v9.json')).toThrow(/golden-v9\.json: report version 9 .*writes 11/)
    expect(() => compareReports([make('idle', 1)], [{ ...make('idle', 1), reportVersion: 9 as never }])).toThrow(
      /report version 9 .*writes 11/,
    )
  })

  it('compares version 11 reports and refuses a version 10 report', () => {
    const current = { ...make('idle', 1), reportVersion: 11 as Report['reportVersion'] }
    const latest = parseReports(JSON.stringify(current), 'current.json')
    expect(compareReports(latest, latest)).toContain('| idle | 1 | decisions |')
    const old = { ...current, reportVersion: 10 as never }
    expect(() => parseReports(JSON.stringify(old), 'v10.json')).toThrow(/v10\.json: report version 10 .*writes 11/)
    expect(() => compareReports(latest, [old])).toThrow(/report version 10 .*writes 11/)
  })

  it('refuses targets without a string id or status, and meta or stage fields that would print undefined', () => {
    const a = make('idle', 1) as unknown as { meta: object; stages: object[]; targets: object[]; samples: unknown[] }
    const bad: Record<string, unknown>[] = [
      { targets: [{}] },
      { targets: [{ id: 'x' }] },
      { targets: [{ id: 1, status: 'pass' }] },
      { targets: [{ id: 'x', status: 2 }] },
      { meta: { ...a.meta, node: 3 } },
      { meta: { ...a.meta, maxSimDays: 'x' } },
      { meta: { ...a.meta, phaseExit: 'yes' } },
      { stages: [{ kind: 5 }] },
      { stages: [{ kind: 'location', reachedAtSec: 'x' }] },
      { samples: [null] },
    ]
    for (const over of bad) {
      const text = JSON.stringify([{ ...a, ...over }])
      expect(() => parseReports(text, 'x.json'), text.slice(0, 120)).toThrow(UsageError)
    }
  })

  it.each(['not json', '{}', '[]', '[1]', '[{"reportVersion":2}]', 'null'])('refuses %s', (text) => {
    expect(() => parseReports(text, 'x.json')).toThrow(UsageError)
  })
})
