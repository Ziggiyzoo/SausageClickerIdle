// Story 8.2: the condition kinds the hand-made achievements need on top of the 8.1 framework, on a test config (core tests
// may not import src/data). Each reads saved state where state exists, so it also holds on a load (deferred-work, Story
// 8.1 review finding 6); `absence` is the one exception, because an absence is not stored.
import { describe, expect, it } from 'vitest'
import { fromNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { ConfigError, validateConfig } from '../config/index.ts'
import type { GameConfig } from '../config/index.ts'
import { createCore, restoreRng } from '../index.ts'
import type { Core, GameState } from '../index.ts'
import { deepFreeze } from '../state/freeze.ts'

type Achievement = GameConfig['achievements'][number]
const ach = (id: string, condition: unknown, extra: Partial<Achievement> = {}): Achievement =>
  ({ id, name: id, condition, ...extra }) as Achievement
const build = (achievements: Achievement[]): Core => createCore({ ...tinyConfig(), achievements })
const owning = (core: Core, owned: Record<string, number>, patch: Partial<GameState> = {}) => {
  const s = core.initialState(7)
  return deepFreeze({ ...s, time: 400, owned, revision: s.revision + 1, ...patch })
}
const refusal = (achievements: unknown[]): string => {
  try {
    validateConfig({ ...tinyConfig(), achievements })
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigError)
    return (error as Error).message
  }
  throw new Error('expected a ConfigError')
}

describe('AC1: new condition kinds are config, with thresholds that can be met', () => {
  it('takes an item level, the end of the slice, an absence and a Grill Master level', () => {
    const list = [
      ach('first-tray', { kind: 'itemLevel', item: 'bun-tray', threshold: 1 }),
      ach('fete', { kind: 'endOfSlice' }, { unlock: 'bulk-buy' }),
      ach('back', { kind: 'absence', seconds: 14400 }),
      ach('keen', { kind: 'counter', counter: 'grillMasterLevel', threshold: 25 }),
    ]
    expect(validateConfig({ ...tinyConfig(), achievements: list }).achievements).toEqual(list)
  })

  const THRESHOLD = 'achievements.0.condition.threshold'
  const WHOLE = 'counts whole things'
  const counter = (name: string, threshold: number) => [ach('a', { kind: 'counter', counter: name, threshold })]
  it.each([
    ['a zero threshold on a counter', counter('cashEarned', 0), THRESHOLD, 'Expected >='],
    ['a zero threshold on an integer counter', counter('clicks', 0), THRESHOLD, 'Expected >='],
    ['a fractional clicks threshold', counter('clicks', 2.5), THRESHOLD, WHOLE],
    ['a fractional eventsCountered threshold', counter('eventsCountered', 0.5), THRESHOLD, WHOLE],
    ['a fractional customersServed threshold', counter('customersServed', 1.5), THRESHOLD, WHOLE],
    ['a fractional grillMasterLevel threshold', counter('grillMasterLevel', 1.5), THRESHOLD, WHOLE],
    // 0.5 is below the one location the config has, so only the whole-number rule can refuse it.
    ['a fractional locationsConquered threshold', counter('locationsConquered', 0.5), THRESHOLD, WHOLE],
    [
      'more locations conquered than the config has (one)',
      counter('locationsConquered', 2),
      THRESHOLD,
      'only 1 locations',
    ],
    [
      'an item level on an item the config lacks',
      [ach('a', { kind: 'itemLevel', item: 'nope', threshold: 1 })],
      'achievements.0.condition.item',
      'unknown item "nope"',
    ],
    [
      'an item level of 0',
      [ach('a', { kind: 'itemLevel', item: 'bun-tray', threshold: 0 })],
      THRESHOLD,
      'Expected >=1',
    ],
    [
      'a fractional item level',
      [ach('a', { kind: 'itemLevel', item: 'bun-tray', threshold: 1.5 })],
      THRESHOLD,
      'Invalid integer',
    ],
    [
      'an absence of 0 seconds',
      [ach('a', { kind: 'absence', seconds: 0 })],
      'achievements.0.condition.seconds',
      'Expected >=',
    ],
    [
      'a negative absence',
      [ach('a', { kind: 'absence', seconds: -1 })],
      'achievements.0.condition.seconds',
      'Expected >=',
    ],
    [
      'an absence that is not finite',
      [ach('a', { kind: 'absence', seconds: Infinity })],
      'achievements.0.condition.seconds',
      'Invalid finite',
    ],
    [
      'an unknown key on endOfSlice',
      [ach('a', { kind: 'endOfSlice', region: 0 })],
      'achievements.0.condition.region',
      'Invalid key',
    ],
  ])('refuses %s', (_name, list, path, fragment) => {
    const message = refusal(list)
    expect(message).toContain(`at ${path}:`)
    expect(message).toContain(fragment)
  })

  it('accepts a locations threshold equal to the locations the config has', () => {
    const list = [ach('a', { kind: 'counter', counter: 'locationsConquered', threshold: 1 })]
    expect(validateConfig({ ...tinyConfig(), achievements: list }).achievements).toEqual(list)
  })

  it('counts the locations of every region, accepting the total and refusing one more', () => {
    const base = tinyConfig()
    const region = base.regions[0]!
    const place = (id: string) => ({ ...region.locations[0]!, id, name: id })
    const regions = [region, { ...region, id: 'second', locations: [place('x'), place('y')] }]
    const conquer = (threshold: number) => ({
      ...base,
      regions,
      achievements: [counter('locationsConquered', threshold)[0]!],
    })
    expect(validateConfig(conquer(3)).achievements).toHaveLength(1)
    expect(() => validateConfig(conquer(4))).toThrow(/only 3 locations/)
  })

  it.each([
    ['cashEarned', 0.5],
    ['sharesEarned', 2.5],
    ['highestIncomePerSecond', 1e-3],
  ])('accepts a fractional threshold on the Big-valued counter %s', (name, threshold) => {
    const list = counter(name, threshold)
    expect(validateConfig({ ...tinyConfig(), achievements: list }).achievements).toEqual(list)
  })
})

describe('itemLevel and grillMasterLevel read saved state, so they hold on a load', () => {
  const core = build([
    ach('tray', { kind: 'itemLevel', item: 'bun-tray', threshold: 3 }),
    ach('keen', { kind: 'counter', counter: 'grillMasterLevel', threshold: 4 }),
  ])

  it('unlocks an item level at the threshold and not one below', () => {
    expect(core.checkWin(owning(core, { 'bun-tray': 2 })).achievements).toEqual([])
    expect(core.checkWin(owning(core, { 'bun-tray': 3 })).achievements).toEqual(['tray'])
    expect(core.checkWin(owning(core, { 'condiment-station': 3 })).achievements).toEqual([])
  })

  it('unlocks a Grill Master level at the threshold and not one below', () => {
    expect(core.checkWin(owning(core, {}, { grillMaster: 3 })).achievements).toEqual([])
    expect(core.checkWin(owning(core, {}, { grillMaster: 4 })).achievements).toEqual(['keen'])
  })

  it('unlocks from a saved state that already had the level, the first time a config lists it', () => {
    const old = build([])
    const saved = old.save.encode(owning(old, { 'bun-tray': 9 }, { grillMaster: 9 }), {
      gameVersion: '0.0.0',
      savedAt: 1,
      highWater: 1,
    })
    expect(core.save.decode(saved).state.achievements).toEqual(['tray', 'keen'])
  })
})

describe('an unlock on a load is retroactive: it raises one event per achievement and bumps the revision', () => {
  it('puts achievementUnlocked events at the loaded time in the outbox and bumps the revision once', () => {
    const old = build([])
    const core = build([
      ach('tray', { kind: 'itemLevel', item: 'bun-tray', threshold: 3 }),
      ach('keen', { kind: 'counter', counter: 'grillMasterLevel', threshold: 4 }),
    ])
    const before = owning(old, { 'bun-tray': 9 }, { grillMaster: 9 })
    const text = old.save.encode(before, { gameVersion: '0.0.0', savedAt: 1, highWater: 1 })
    const loaded = core.save.decode(text).state
    expect(loaded.outbox).toEqual([
      { type: 'achievementUnlocked', at: before.time, id: 'tray' },
      { type: 'achievementUnlocked', at: before.time, id: 'keen' },
    ])
    // A revision is not saved: a load starts one past what a load with nothing to unlock does, so derive is recomputed.
    expect(loaded.revision).toBe(old.save.decode(text).state.revision + 1)
  })
})

describe('endOfSlice reads the saved flag, so a region won before the achievement existed still unlocks', () => {
  const core = build([ach('fete', { kind: 'endOfSlice' }, { unlock: 'bulk-buy' })])

  it('is not met before the slice ends and is met once it has', () => {
    expect(core.checkWin(owning(core, {})).achievements).toEqual([])
    expect(core.checkWin(owning(core, {}, { endOfSlice: true })).achievements).toEqual(['fete'])
  })

  it('unlocks on a load of a save whose slice had already ended', () => {
    const old = build([])
    const ended = owning(
      old,
      {},
      {
        endOfSlice: true,
        win: { heldSince: 300, peakShare: 0.97 },
        conquered: [
          {
            region: 0,
            location: 0,
            peakShare: 0.97,
            secondsHeld: 0,
            dominance: 0,
            startDividendPct: 0.02,
            dominanceBonus: 0,
          },
        ],
      },
    )
    const saved = old.save.encode(ended, { gameVersion: '0.0.0', savedAt: 1, highWater: 1 })
    expect(core.save.decode(saved).state.achievements).toEqual(['fete'])
  })

  it('unlocks in the action that wins the last location', () => {
    const c = createCore({
      ...tinyConfig(),
      balance: { ...tinyConfig().balance, RIVAL_REGION_BASE: 0.1, RIVAL_LIMIT_RATIO: 100, RIVAL_GROWTH: 0.01 },
      achievements: [ach('fete', { kind: 'endOfSlice' })],
    })
    const s = c.apply(owning(c, { 'bun-tray': 50 }, { cash: fromNumber(1e9), arrivedAt: 400 }), {
      type: 'buy',
      item: 'bun-tray',
    })
    expect(s.endOfSlice).toBe(true)
    expect(s.achievements).toEqual(['fete'])
  })
})

it("unlocks regionComplete only for the selected region's final record", () => {
  const base = tinyConfig()
  const region = base.regions[0]!
  const locations = [...region.locations, { ...region.locations[0]!, id: 'final-stop' }]
  const core = createCore({
    ...base,
    dimensionUnlockRegion: 3,
    regions: [
      { ...region, locations },
      { ...region, id: 'high-street', locations },
      { ...region, id: 'seaside-promenade' },
    ],
    achievements: [ach('regional-win', { kind: 'regionComplete', region: 2 })],
  })
  const afterConquest = (region: number, location: number) => {
    const won = owning(core, {}, { region, location, win: { heldSince: 300, peakShare: 0.97 } })
    return owning(core, {}, { region: 2, conquered: [core.dominance.conquer(won)], endOfSlice: false })
  }
  const last = locations.length - 1
  expect(core.checkWin(afterConquest(0, last)).achievements).toEqual([])
  expect(core.checkWin(afterConquest(1, 0)).achievements).toEqual([])
  expect(core.checkWin(afterConquest(1, last)).achievements).toEqual(['regional-win'])
})

describe('absence: a settle that returns after at least the configured seconds unlocks it', () => {
  const core = build([ach('back', { kind: 'absence', seconds: 3600 }), ach('away', { kind: 'absence', seconds: 60 })])
  const state = owning(core, { 'bun-tray': 10 })

  it('unlocks at the threshold and not one second below', () => {
    expect(core.settleOffline(state, 3599).state.achievements).toEqual(['away'])
    expect(core.settleOffline(state, 3600).state.achievements).toEqual(['back', 'away'])
  })

  it('unlocks on a long absence the offline cap trimmed', () => {
    const { state: after, summary } = core.settleOffline(state, 3600 * 40)
    expect(summary.creditedSeconds).toBeLessThan(summary.awaySeconds)
    expect(after.achievements).toEqual(['back', 'away'])
  })

  // The two readings differ only when the cap is below the threshold, so this one sets it there.
  it('reads the absence the settle reports, not the credited seconds, when the cap is below the threshold', () => {
    const base = tinyConfig()
    const capped = createCore({
      ...base,
      balance: { ...base.balance, OFFLINE_CAP_HOURS: 0.5 },
      achievements: [ach('back', { kind: 'absence', seconds: 3600 })],
    })
    const { state: after, summary } = capped.settleOffline(owning(capped, { 'bun-tray': 10 }), 7200)
    expect(summary.creditedSeconds).toBe(1800)
    expect(summary.creditedSeconds).toBeLessThan(3600)
    expect(after.achievements).toEqual(['back'])
    expect(capped.settleOffline(owning(capped, { 'bun-tray': 10 }), 3599).state.achievements).toEqual([])
  })

  it('raises achievementUnlocked once and never again on a later settle', () => {
    const first = core.settleOffline(state, 7200).state
    const again = core.settleOffline(first, 7200).state
    expect(again.achievements).toEqual(['back', 'away'])
    expect(again.outbox.filter((e) => e.type === 'achievementUnlocked')).toHaveLength(2)
  })

  it('does not unlock on an action, a step or a load, which have no absence (the documented non-retroactive limit)', () => {
    expect(core.checkWin(state).achievements).toEqual([])
    expect(core.apply(state, { type: 'click' }).achievements).toEqual([])
    expect(core.step(state, 60, restoreRng(state.rng)).achievements).toEqual([])
    const saved = core.save.encode(state, { gameVersion: '0.0.0', savedAt: 1, highWater: 1 })
    expect(core.save.decode(saved).state.achievements).toEqual([])
  })

  it('is not met by a zero-second return', () => {
    expect(core.settleOffline(state, 0).state.achievements).toEqual([])
  })
})
