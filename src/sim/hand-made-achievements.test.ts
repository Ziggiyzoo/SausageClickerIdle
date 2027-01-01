// Story 8.2: the hand-made achievements of the shipped config (eleven entries: the GDD's eight, Thousand Island once per item) (core tests may not import src/data, so these live in
// sim/). Thresholds are config keys (OD1); each row sets the state just below and at the threshold.
import { describe, expect, it } from 'vitest'
import { createCore } from '../core/index.ts'
import type { Core, GameState } from '../core/index.ts'
import { deepFreeze } from '../core/state/freeze.ts'
import { config } from '../data/index.ts'
import { HAND_MADE_THRESHOLDS as T } from '../data/achievements.ts'
import { PROFILES } from './profiles.ts'
import { buildReport } from './report.ts'
import { runOne } from './run.ts'

const core = createCore(config)
const ids = () => config.achievements.filter((a) => a.hidden !== true).map((a) => a.id)
// The hidden jokes (Story 8.3) are in `hidden-achievements.test.ts`; the harness runs below unlock some of them too.
const handMade = (list: readonly string[]) => list.filter((id) => ids().includes(id))
const base = (patch: Partial<GameState> = {}): GameState => {
  const s = core.initialState(7)
  return deepFreeze({ ...s, time: 400, revision: s.revision + 1, ...patch })
}
// The hidden jokes also fire on a state with a win and no clicks; they have their own test file.
const held = (c: Core, s: GameState) => handMade(c.checkWin(s).achievements)
const record = (location: number) => ({
  region: 0,
  location,
  peakShare: 0.97,
  secondsHeld: 30,
  dominance: 0.4,
  startDividendPct: 0.05,
  dominanceBonus: 0,
})
const feteLocation = config.regions[0]!.locations.length - 1

describe('AC1: the shipped config holds the eleven hand-made entries (the GDD eight, Thousand Island once per item), thresholds as keys', () => {
  it('lists them in the GDD order, Thousand Island once per item of region 1', () => {
    expect(ids()).toEqual([
      'hot-off-the-grill',
      'mustard-keen',
      'fete-worse-than-death',
      'not-today-chippy',
      'dividend-day',
      'back-in-business',
      'regular-custom',
      'thousand-island-bun-tray',
      'thousand-island-condiment-station',
      'thousand-island-second-griddle',
      'thousand-island-tea-urn',
    ])
  })

  // Saves store these ids, and a save naming an id the config lacks is refused (architecture 9.1). Removing or renaming
  // one needs a migration that rewrites the saved lists, so this list may grow but never shrinks.
  it('keeps every shipped achievement id, which saves hold', () => {
    expect(ids()).toEqual(
      expect.arrayContaining([
        'hot-off-the-grill',
        'mustard-keen',
        'fete-worse-than-death',
        'not-today-chippy',
        'dividend-day',
        'back-in-business',
        'regular-custom',
        'thousand-island-bun-tray',
        'thousand-island-condiment-station',
        'thousand-island-second-griddle',
        'thousand-island-tea-urn',
      ]),
    )
  })

  it('takes the GDD values from the keys (owner decision OD1)', () => {
    expect(T).toEqual({
      hotOffTheGrillLevel: 1,
      mustardKeenLevel: 25,
      notTodayChippyEvents: 50,
      dividendDayLocations: 3,
      backInBusinessSeconds: 14400,
      regularCustomCustomers: 25,
      thousandIslandLevel: 1000,
    })
  })

  it('puts Thousand Island at the Huge milestone, and the four items are the first region of the GDD', () => {
    expect(T.thousandIslandLevel).toBe(config.milestoneTiers.find((t) => t.id === 'huge')!.every)
    const items = config.achievements
      .filter((a) => a.id.startsWith('thousand-island-'))
      .map((a) => (a.condition.kind === 'itemLevel' ? a.condition.item : ''))
    expect(items).toEqual(config.regions[0]!.itemIds)
  })

  it('carries the bulk-buy unlock on Fete Worse Than Death and the auto-counter on Not Today, Chippy, and no other', () => {
    const unlocks = config.achievements.filter((a) => a.unlock !== undefined).map((a) => [a.id, a.unlock])
    expect(unlocks).toEqual([
      ['fete-worse-than-death', 'bulk-buy'],
      ['not-today-chippy', 'auto-counter'],
    ])
  })
})

describe('AC2: each condition unlocks exactly at its threshold (table test)', () => {
  const rows: [string, string, (below: boolean) => Partial<GameState>][] = [
    ['hot-off-the-grill', 'the first Bun Tray', (b) => ({ owned: { 'bun-tray': b ? 0 : 1 } })],
    ['mustard-keen', 'Grill Master level', (b) => ({ grillMaster: T.mustardKeenLevel - (b ? 1 : 0) })],
    [
      'fete-worse-than-death',
      'the region 1 final record',
      (b) => ({ conquered: [record(feteLocation - (b ? 1 : 0))] }),
    ],
    ['not-today-chippy', 'events countered', (b) => ({ eventsCountered: T.notTodayChippyEvents - (b ? 1 : 0) })],
    [
      'dividend-day',
      'locations conquered',
      (b) => ({
        conquered: Array.from({ length: T.dividendDayLocations - (b ? 1 : 0) }, (_, i) => record(i)),
      }),
    ],
    ['regular-custom', 'customers served', (b) => ({ customersServed: T.regularCustomCustomers - (b ? 1 : 0) })],
    ...config.regions[0]!.itemIds.map((item): [string, string, (below: boolean) => Partial<GameState>] => [
      `thousand-island-${item}`,
      `${item} level`,
      (b) => ({ owned: { [item]: T.thousandIslandLevel - (b ? 1 : 0) } }),
    ]),
  ]

  it.each(rows)('%s (%s): not one below, and at the threshold', (id, _what, patch) => {
    expect(held(core, base(patch(true)))).not.toContain(id)
    expect(held(core, base(patch(false)))).toContain(id)
  })

  it('back-in-business: a settle of one second under the threshold does not unlock it, at the threshold it does', () => {
    const s = base({ owned: { 'bun-tray': 5 } })
    expect(core.settleOffline(s, T.backInBusinessSeconds - 1).state.achievements).not.toContain('back-in-business')
    expect(core.settleOffline(s, T.backInBusinessSeconds).state.achievements).toContain('back-in-business')
  })

  it('each state at its threshold unlocks exactly its own achievement, not a neighbor', () => {
    for (const [id, , patch] of rows) {
      // Level 1000 of the Bun Tray is also a first Bun Tray.
      const expected = id === 'thousand-island-bun-tray' ? ['hot-off-the-grill', id] : [id]
      expect(held(core, base(patch(false))), id).toEqual(expected)
    }
  })
})

describe('AC3: Thousand Island awards one bonus per item, once', () => {
  it('unlocks each item on its own and never twice', () => {
    const items = config.regions[0]!.itemIds
    const islands = (s: GameState) => s.achievements.filter((id) => id.startsWith('thousand-island-'))
    let s = base()
    items.forEach((item, i) => {
      s = core.checkWin(
        deepFreeze({ ...s, owned: { ...s.owned, [item]: T.thousandIslandLevel }, revision: s.revision + 1 }),
      )
      expect(islands(s)).toEqual(items.slice(0, i + 1).map((it) => `thousand-island-${it}`))
    })
    s = core.checkWin(deepFreeze({ ...s, owned: { ...s.owned, 'bun-tray': 1500 }, revision: s.revision + 1 }))
    expect(islands(s)).toHaveLength(items.length)
    const raised = s.outbox.flatMap((e) => (e.type === 'achievementUnlocked' ? [e.id] : []))
    expect(raised.filter((id) => id.startsWith('thousand-island-'))).toHaveLength(items.length)
  })

  it('pays the bonus per achievement: four items at 1000 add four times ACHIEVEMENT_BONUS', () => {
    const owned = Object.fromEntries(config.regions[0]!.itemIds.map((i) => [i, T.thousandIslandLevel]))
    const s = core.checkWin(base({ owned }))
    expect(s.achievements.filter((id) => id.startsWith('thousand-island-'))).toHaveLength(4)
    expect(core.derive(s, { entitlements: new Set<string>() }).achievementMultiplier).toBeCloseTo(
      1 +
        (s.achievements.length + Object.values(s.familyCounts).reduce((n, c) => n + c, 0)) *
          config.balance.ACHIEVEMENT_BONUS,
      12,
    )
  })
})

describe('AC4 and AC5: Back in Business and Regular Custom', () => {
  it('Back in Business unlocks on a three day absence, which the offline cap trims', () => {
    const s = base({ owned: { 'bun-tray': 5 } })
    const { state, summary } = core.settleOffline(s, 3 * 86400)
    expect(summary.awaySeconds).toBe(3 * 86400)
    expect(summary.creditedSeconds).toBeLessThan(summary.awaySeconds)
    expect(state.achievements).toContain('back-in-business')
  })

  // The shipped cap (8 h) is above the threshold, so only a cap below it tells awaySeconds from creditedSeconds.
  it('Back in Business reads the away time, not the credited seconds, when the cap is below four hours', () => {
    const capped = createCore({ ...config, balance: { ...config.balance, OFFLINE_CAP_HOURS: 1 } })
    const { state, summary } = capped.settleOffline(base({ owned: { 'bun-tray': 5 } }), T.backInBusinessSeconds)
    expect(summary.creditedSeconds).toBeLessThan(T.backInBusinessSeconds)
    expect(state.achievements).toContain('back-in-business')
  })

  it('Regular Custom works from the saved counter, which Epic 9 raises; the test sets it', () => {
    expect(held(core, base({ customersServed: 24 }))).not.toContain('regular-custom')
    expect(held(core, base({ customersServed: 25 }))).toContain('regular-custom')
  })
})

describe('Fête Worse Than Death uses the saved region 1 final record', () => {
  it('unlocks from saved completion and retains the award without another unlock on reload', () => {
    const empty = createCore({ ...config, achievements: [] })
    const places = config.regions[0]!.locations.map((_, location) => record(location))
    const meta = { gameVersion: '0.0.0', savedAt: 1, highWater: 1 }
    const saved = empty.save.encode(
      base({
        location: feteLocation,
        conquered: places,
        win: { heldSince: 300, peakShare: 0.97 },
      }),
      meta,
    )
    const loaded = core.save.decode(saved).state
    expect(handMade(loaded.achievements).sort()).toEqual(['dividend-day', 'fete-worse-than-death'])
    expect(core.achievements.unlocked(loaded, 'bulk-buy')).toBe(true)

    const reloaded = core.save.decode(core.save.encode(loaded, meta)).state
    expect(reloaded.achievements).toEqual(loaded.achievements)
    expect(reloaded.outbox.filter((e) => e.type === 'achievementUnlocked' && e.id === 'fete-worse-than-death')).toEqual(
      [],
    )
  })

  it('does not award Fête for a later region final win alone', () => {
    const region = config.dimensionUnlockRegion - 1
    const location = config.regions[region]!.locations.length - 1
    const state = base({
      region,
      location,
      conquered: [{ ...record(location), region }],
      endOfSlice: true,
      win: { heldSince: 300, peakShare: 0.97 },
    })
    expect(held(core, state)).not.toContain('fete-worse-than-death')
  })
})

describe('AC6: the harness, with the whole hand-made list enabled', () => {
  it('an idle run unlocks the ones its play reaches and reports them', () => {
    const run = runOne(core, PROFILES.idle!, 1, {})
    const unlocked = run.stats.achievements
    // The list size is pinned at 14 in hidden-achievements.test.ts.
    expect(unlocked.total).toBe(config.achievements.length)
    expect(handMade(unlocked.ids).sort()).toEqual(['dividend-day', 'fete-worse-than-death', 'hot-off-the-grill'])
    expect(unlocked.unlocked).toBe(unlocked.ids.length)
  })

  // The four CI profiles pass every target over seeds 1 to 5 in `make integration` and the golden test; this pins the
  // active bot, whose region 1 time the bonus pushed below its bound before the item cost growth was retuned (OD3b).
  it('an active run passes every target and unlocks the four its play reaches', () => {
    const result = runOne(core, PROFILES.active!, 1, {})
    const report = buildReport({
      core,
      profile: PROFILES.active!,
      seed: 1,
      phase: 1,
      result,
      gameVersion: '0.0.0',
      nodeVersion: process.version,
      phaseExit: false,
      maxSimDays: 14,
    })
    expect(report.failures).toEqual([])
    expect(report.verdict).toBe('pass')
    expect(handMade(result.stats.achievements.ids)).toEqual([
      'mustard-keen',
      'hot-off-the-grill',
      'dividend-day',
      'fete-worse-than-death',
    ])
  })
})
