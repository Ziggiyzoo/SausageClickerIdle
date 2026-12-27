// Story 8.3: the three hidden joke achievements and the `hidden` flag, on a test config (core tests may not import src/data).
// Cod Almighty reads a saved per-location click count, Mushy Pea Soup the `eventExpired` core event, and Wrong Sauce two levels
// of the same location run, so the first and the last also hold on a load.
import { describe, expect, it } from 'vitest'
import { ZERO, fromNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { ACHIEVEMENT_EVENT_TYPES, ConfigError, GRILL_MASTER_ID, validateConfig } from '../config/index.ts'
import type { GameConfig } from '../config/index.ts'
import { createCore, restoreRng } from '../index.ts'
import type { Core, GameState } from '../index.ts'
import { deepFreeze } from '../state/freeze.ts'

type Achievement = GameConfig['achievements'][number]
const ach = (id: string, condition: unknown, extra: Record<string, unknown> = {}): Achievement =>
  ({ id, name: id, condition, ...extra }) as Achievement

const COD = ach('cod', { kind: 'winWithoutClicks' }, { hidden: true })
const MUSHY = ach('mushy', { kind: 'event', event: 'eventExpired', id: 'free-mushy-peas' }, { hidden: true })
const SAUCE = ach(
  'sauce',
  { kind: 'counterWithoutItem', counter: 'grillMasterLevel', threshold: 5, item: 'condiment-station' },
  { hidden: true },
)

// One location, with a rival that a single buy overtakes (as the Story 8.2 tests do), so a buy wins it.
const winnable = (achievements: Achievement[]): Core => {
  const base = tinyConfig()
  return createCore({
    ...base,
    balance: { ...base.balance, RIVAL_REGION_BASE: 0.1, RIVAL_LIMIT_RATIO: 100, RIVAL_GROWTH: 0.01 },
    achievements,
  })
}
const plain = (achievements: Achievement[], extra: Partial<GameConfig> = {}): Core =>
  createCore({ ...tinyConfig(), achievements, ...extra })
// Two locations in the region, so Move on has somewhere to go.
const twoPlaces = (achievements: Achievement[]): Core => {
  const base = tinyConfig()
  const region = base.regions[0]!
  const second = { ...region.locations[0]!, id: 'second', name: 'Second' }
  return createCore({ ...base, achievements, regions: [{ ...region, locations: [region.locations[0]!, second] }] })
}
const owning = (core: Core, owned: Record<string, number>, patch: Partial<GameState> = {}) => {
  const s = core.initialState(7)
  return deepFreeze({ ...s, time: 400, owned, revision: s.revision + 1, ...patch })
}
const tap = (core: Core, s: GameState): GameState =>
  core.apply(deepFreeze({ ...s, clickTokens: 2, clickTokenAt: s.time }), { type: 'click' })
const refusal = (achievements: unknown[]): string => {
  try {
    validateConfig({ ...tinyConfig(), achievements })
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigError)
    return (error as Error).message
  }
  throw new Error('expected a ConfigError')
}
const WON = { heldSince: 400, peakShare: 0.96 }
const advance = (core: Core, from: GameState, dt: number): GameState => core.step(from, dt, restoreRng(from.rng))

describe('AC4: the hidden flag is config, and the derived list carries it', () => {
  it('takes a boolean `hidden` on an achievement and refuses anything else', () => {
    const list = [
      ach('a', { kind: 'endOfSlice' }, { hidden: true }),
      ach('b', { kind: 'endOfSlice' }, { hidden: false }),
    ]
    expect(validateConfig({ ...tinyConfig(), achievements: list }).achievements).toEqual(list)
    const message = refusal([ach('a', { kind: 'endOfSlice' }, { hidden: 'yes' })])
    expect(message).toContain('at achievements.0.hidden:')
  })

  it('lists every achievement in config order with `hidden` and `unlocked`, and a visible one is not hidden', () => {
    const core = plain([
      ach('shown', { kind: 'counter', counter: 'clicks', threshold: 1 }),
      { ...COD, name: 'Cod Almighty' },
    ])
    const fresh = core.initialState(1)
    expect(core.achievements.list(fresh)).toEqual([
      { id: 'shown', name: 'shown', hidden: false, unlocked: false },
      { id: 'cod', name: 'Hidden achievement', hidden: true, unlocked: false },
    ])
    const after = deepFreeze({ ...fresh, achievements: ['cod'] })
    expect(core.achievements.list(after).map((a) => [a.id, a.unlocked])).toEqual([
      ['shown', false],
      ['cod', true],
    ])
  })

  // Story 10.3: the list is what the Achievements tab draws, so the core is where the name is withheld.
  it('withholds the name of a locked hidden achievement, whatever the state, and gives it once unlocked', () => {
    const core = plain([
      ach('shown', { kind: 'counter', counter: 'clicks', threshold: 1 }, { name: 'Shown One' }),
      { ...COD, name: 'Cod Almighty' },
      { ...MUSHY, name: 'Mushy Pea Soup' },
    ])
    const fresh = core.initialState(1)
    const locked = core.achievements.list(fresh)
    const text = JSON.stringify(locked)
    expect(text).not.toContain('Cod Almighty')
    expect(text).not.toContain('Mushy Pea Soup')
    expect(locked.filter((a) => a.hidden).map((a) => a.name)).toEqual(['Hidden achievement', 'Hidden achievement'])
    // A visible locked entry keeps its name: only a hidden one is withheld.
    expect(locked[0]!.name).toBe('Shown One')
    const one = deepFreeze({ ...fresh, achievements: ['cod'] })
    expect(core.achievements.list(one).map((a) => a.name)).toEqual(['Shown One', 'Cod Almighty', 'Hidden achievement'])
    const both = deepFreeze({ ...fresh, achievements: ['cod', 'mushy', 'shown'] })
    expect(core.achievements.list(both).map((a) => a.name)).toEqual(['Shown One', 'Cod Almighty', 'Mushy Pea Soup'])
  })

  it('does not change what is saved or counted: the withheld name is a view of the list only', () => {
    const core = plain([{ ...COD, name: 'Cod Almighty' }])
    const s = core.initialState(1)
    core.achievements.list(s)
    expect(s.achievements).toEqual([])
    expect(core.config.achievements[0]!.name).toBe('Cod Almighty')
  })

  it('does not mutate the state, and gives the same list for the same state', () => {
    const core = plain([COD])
    const s = core.initialState(1)
    expect(core.achievements.list(s)).toEqual(core.achievements.list(s))
    expect(s.achievements).toEqual([])
  })
})

describe('config: the new condition shapes are refused with the path when they cannot work', () => {
  const sauce = (patch: Record<string, unknown>) => [
    ach('a', {
      kind: 'counterWithoutItem',
      counter: 'grillMasterLevel',
      threshold: 5,
      item: 'condiment-station',
      ...patch,
    }),
  ]
  it('takes winWithoutClicks, counterWithoutItem and an eventExpired event of a known rival event', () => {
    const list = [COD, SAUCE, MUSHY]
    expect(validateConfig({ ...tinyConfig(), achievements: list }).achievements).toEqual(list)
    expect(ACHIEVEMENT_EVENT_TYPES).toContain('eventExpired')
  })

  it.each([
    [
      'a stray key on winWithoutClicks',
      [ach('a', { kind: 'winWithoutClicks', clicks: 1 })],
      'condition.clicks',
      'Invalid key',
    ],
    ['an unknown item', sauce({ item: 'nope' }), 'condition.item', 'unknown item "nope"'],
    ['a missing item', sauce({ item: undefined }), 'condition.item', 'Expected string'],
    ['a zero threshold', sauce({ threshold: 0 }), 'condition.threshold', 'Expected >='],
    [
      'a fractional threshold on a whole counter',
      sauce({ threshold: 2.5 }),
      'condition.threshold',
      'counts whole things',
    ],
    ['an unknown counter', sauce({ counter: 'shares' }), 'condition.counter', 'Invalid type'],
    // Move on does not reset these, so they cannot be read beside an item level of the location run.
    ['a whole-game counter', sauce({ counter: 'clicks' }), 'condition.counter', 'Invalid type'],
    [
      'an eventExpired of an unknown rival event',
      [ach('a', { kind: 'event', event: 'eventExpired', id: 'nope' })],
      'condition.id',
      'unknown rival event "nope"',
    ],
  ])('refuses %s', (_name, list, path, fragment) => {
    const message = refusal(list)
    expect(message).toContain(`at achievements.0.${path}:`)
    expect(message).toContain(fragment)
  })
})

describe('AC1: Cod Almighty unlocks on a win with no counted click in the location, and one click prevents it', () => {
  const core = winnable([COD])
  const buyWin = (patch: Partial<GameState>) =>
    core.apply(owning(core, { 'bun-tray': 50 }, { cash: fromNumber(1e9), arrivedAt: 400, ...patch }), {
      type: 'buy',
      item: 'bun-tray',
    })

  it('unlocks in the action that wins with zero counted clicks', () => {
    const s = buyWin({})
    expect(s.win).not.toBeNull()
    expect(s.locationClicks).toBe(0)
    expect(s.achievements).toEqual(['cod'])
    expect(s.outbox.filter((e) => e.type === 'achievementUnlocked')).toEqual([
      { type: 'achievementUnlocked', at: 400, id: 'cod' },
    ])
  })

  it('does not unlock when the location holds a single counted click', () => {
    const s = buyWin({ locationClicks: 1 })
    expect(s.win).not.toBeNull()
    expect(s.achievements).toEqual([])
  })

  it('counts a click that paid, through the action, and not one the bucket refused', () => {
    const start = owning(core, { 'bun-tray': 1 })
    const clicked = tap(core, start)
    expect(clicked.clicks).toBe(1)
    expect(clicked.locationClicks).toBe(1)
    const refused = core.applyResult(deepFreeze({ ...start, clickTokens: 0, clickTokenAt: start.time }), {
      type: 'click',
    })
    expect(refused.result).toBe('capped')
    expect(refused.state.locationClicks).toBe(0)
    const batch = core.apply(deepFreeze({ ...start, clickTokens: 2, clickTokenAt: start.time }), {
      type: 'clickBatch',
      count: 2,
      window: 0,
    })
    expect(batch.locationClicks).toBe(batch.clicks)
    expect(batch.locationClicks).toBeGreaterThan(0)
  })

  it('counts only the clicks of a batch that paid, so a later capped click in the same batch is not a click', () => {
    const start = owning(core, { 'bun-tray': 1 })
    const batch = core.apply(deepFreeze({ ...start, clickTokens: 1, clickTokenAt: start.time }), {
      type: 'clickBatch',
      count: 3,
      window: 0,
    })
    expect([batch.clicks, batch.locationClicks]).toEqual([1, 1])
  })

  it('does not unlock when a click came first and the win after', () => {
    const clicked = tap(core, owning(core, { 'bun-tray': 50 }, { cash: fromNumber(1e9), arrivedAt: 400 }))
    const s = core.apply(clicked, { type: 'buy', item: 'bun-tray' })
    expect(s.win).not.toBeNull()
    expect(s.locationClicks).toBeGreaterThan(0)
    expect(s.achievements).toEqual([])
  })

  it('does not unlock before the win, whatever the clicks', () => {
    const calm = plain([COD])
    expect(calm.checkWin(owning(calm, { 'bun-tray': 1 })).achievements).toEqual([])
  })

  it('unlocks on a load of a save that holds a win and no clicks in the location, and not with one', () => {
    const old = plain([])
    const text = (patch: Partial<GameState>) =>
      old.save.encode(owning(old, {}, { win: WON, endOfSlice: true, conquered: conquered(), ...patch }), {
        gameVersion: '0.0.0',
        savedAt: 1,
        highWater: 1,
      })
    const reader = plain([COD])
    expect(reader.save.decode(text({})).state.achievements).toEqual(['cod'])
    expect(reader.save.decode(text({ clicks: 3, locationClicks: 3 })).state.achievements).toEqual([])
  })

  it('is cleared by Move on, so the next location starts at zero while the clicks total stays', () => {
    const two = twoPlaces([COD])
    const won = owning(two, { 'bun-tray': 3 }, { win: WON, clicks: 7, locationClicks: 7, achievements: [] })
    const moved = two.apply(won, { type: 'moveOn' })
    expect(moved.location).toBe(1)
    expect(moved.locationClicks).toBe(0)
    expect(moved.clicks).toBe(7)
    expect(two.checkWin(deepFreeze({ ...moved, win: WON })).achievements).toEqual(['cod'])
  })

  it('is kept by an offline settle and by a step', () => {
    const s = owning(core, { 'bun-tray': 5 }, { locationClicks: 4, clicks: 4 })
    expect(core.settleOffline(s, 600).state.locationClicks).toBe(4)
    expect(advance(core, s, 60).locationClicks).toBe(4)
  })
})

function conquered(): GameState['conquered'] {
  return [
    {
      region: 0,
      location: 0,
      peakShare: 0.96,
      secondsHeld: 0,
      dominance: 0,
      startDividendPct: 0.02,
      dominanceBonus: 0,
    },
  ]
}

describe('AC2: Mushy Pea Soup unlocks when the promotion runs its full duration uncountered', () => {
  const running = (core: Core, id: string, patch: Partial<GameState> = {}, counterFactor = 0.3) =>
    owning(
      core,
      { 'bun-tray': 5 },
      {
        attention: true,
        activeEvent: {
          id,
          target: 'yours',
          multiplier: 0.7,
          counterFactor,
          counter: ZERO,
          startedAt: 400,
          endsAt: 440,
        },
        boundaries: [{ at: 440, kind: 'eventEnd' }],
        ...patch,
      },
    )

  it('raises eventExpired with the event id at the natural end, and unlocks then, not before', () => {
    const core = plain([MUSHY])
    const start = running(core, 'free-mushy-peas')
    const before = advance(core, start, 39)
    expect(before.activeEvent).not.toBeNull()
    expect(before.achievements).toEqual([])
    const after = advance(core, start, 41)
    expect(after.activeEvent).toBeNull()
    expect(after.outbox).toContainEqual({ type: 'eventExpired', at: 440, id: 'free-mushy-peas' })
    expect(after.achievements).toEqual(['mushy'])
  })

  it.each(['fish-friday-rush', 'rain-shower'])('does not unlock when %s runs its length', (id) => {
    const core = plain([MUSHY])
    const after = advance(core, running(core, id), 41)
    expect(after.outbox).toContainEqual({ type: 'eventExpired', at: 440, id })
    expect(after.achievements).toEqual([])
  })

  it('raises nothing for a stray end with no event running', () => {
    const core = plain([MUSHY])
    const stray = owning(core, { 'bun-tray': 5 }, { attention: true, boundaries: [{ at: 440, kind: 'eventEnd' }] })
    const after = advance(core, stray, 41)
    expect(after.outbox.some((e) => e.type === 'eventExpired')).toBe(false)
    expect(after.achievements).toEqual([])
  })

  it('does not unlock when clicks counter it early, even once the old end time passes', () => {
    const core = plain([MUSHY])
    let s = running(core, 'free-mushy-peas')
    for (let i = 0; i < 60 && s.activeEvent !== null; i++) s = tap(core, s)
    expect(s.activeEvent).toBeNull()
    expect(s.eventsCountered).toBe(1)
    const later = advance(core, s, 100)
    expect(later.achievements).toEqual([])
    expect(later.outbox.some((e) => e.type === 'eventExpired')).toBe(false)
  })

  it('lets clicks that do not counter it fall short, and still unlocks at the end', () => {
    const core = plain([MUSHY])
    // A goal no click reaches in time: the factor is far above the income.
    let s = running(core, 'free-mushy-peas', {}, 1e6)
    s = tap(core, s)
    expect(s.activeEvent).not.toBeNull()
    expect(advance(core, s, 41).achievements).toEqual(['mushy'])
  })

  it('does not unlock when Move on clears the running promotion', () => {
    const two = twoPlaces([MUSHY])
    const moved = two.apply(running(two, 'free-mushy-peas', { win: WON }), { type: 'moveOn' })
    expect(moved.activeEvent).toBeNull()
    // Under the shortest gap to the next start (half of EVENT_INTERVAL), so no new promotion can run its length.
    const later = advance(two, moved, 100)
    expect(later.achievements).toEqual([])
    expect(later.outbox.some((e) => e.type === 'eventExpired')).toBe(false)
  })

  it('does not unlock when an offline settle passes the end of a running promotion', () => {
    const core = plain([MUSHY])
    const settled = core.settleOffline(running(core, 'free-mushy-peas'), 600).state
    expect(settled.activeEvent).toBeNull()
    expect(settled.outbox.some((e) => e.type === 'eventExpired')).toBe(false)
    expect(settled.achievements).toEqual([])
  })

  it('does not unlock across a save and a load: a running event is never saved', () => {
    const core = plain([MUSHY])
    const text = core.save.encode(running(core, 'free-mushy-peas'), { gameVersion: '0.0.0', savedAt: 1, highWater: 1 })
    const loaded = deepFreeze({ ...core.save.decode(text).state, attention: true })
    expect(loaded.activeEvent).toBeNull()
    const later = advance(core, loaded, 100)
    expect(later.achievements).toEqual([])
  })

  it('unlocks from a natural start and end in play, with the one event the config lists', () => {
    const base = tinyConfig()
    const core = createCore({
      ...base,
      events: base.events.filter((e) => e.id === 'free-mushy-peas'),
      achievements: [MUSHY],
    })
    let s = owning(core, { 'bun-tray': 5 }, { attention: true })
    for (let i = 0; i < 600 && s.activeEvent === null; i++) s = advance(core, s, 1)
    expect(s.activeEvent?.id).toBe('free-mushy-peas')
    const endsAt = s.activeEvent!.endsAt
    expect(advance(core, s, endsAt - s.time - 1).achievements).toEqual([])
    expect(advance(core, s, endsAt - s.time + 1).achievements).toEqual(['mushy'])
  })
})

describe('AC3: Wrong Sauce unlocks at the Grill Master level while the location run holds no Condiment Station', () => {
  const core = plain([SAUCE])

  it.each([
    ['one level below, no station', { grillMaster: 4 }, {}, []],
    ['at the level, no station', { grillMaster: 5 }, {}, ['sauce']],
    ['above the level, no station', { grillMaster: 9 }, {}, ['sauce']],
    ['at the level, another item owned', { grillMaster: 5 }, { 'bun-tray': 3, 'second-griddle': 1 }, ['sauce']],
    ['at the level, one Condiment Station', { grillMaster: 5 }, { 'condiment-station': 1 }, []],
    ['at the level, many Condiment Stations', { grillMaster: 5 }, { 'condiment-station': 40 }, []],
  ])('%s', (_name, patch, owned, expected) => {
    expect(core.checkWin(owning(core, owned, patch)).achievements).toEqual(expected)
  })

  const buy = (state: GameState, item: string) => core.apply(state, { type: 'buy', item })
  it('unlocks in the buy that raises Grill Master to the level', () => {
    const start = owning(core, {}, { grillMaster: 4, cash: fromNumber(1e12) })
    const s = buy(start, GRILL_MASTER_ID)
    expect(s.grillMaster).toBe(5)
    expect(s.achievements).toEqual(['sauce'])
  })

  it('does not unlock when a Condiment Station was bought first, whichever order the levels come in', () => {
    let s = owning(core, {}, { grillMaster: 3, cash: fromNumber(1e12) })
    s = buy(s, 'condiment-station')
    s = buy(s, GRILL_MASTER_ID)
    s = buy(s, GRILL_MASTER_ID)
    expect(s.grillMaster).toBe(5)
    expect(s.achievements).toEqual([])
  })

  it('unlocks on a load of a save at the level with no station, and not one with a station', () => {
    const old = plain([])
    const saved = (owned: Record<string, number>) =>
      old.save.encode(owning(old, owned, { grillMaster: 7 }), { gameVersion: '0.0.0', savedAt: 1, highWater: 1 })
    expect(core.save.decode(saved({})).state.achievements).toEqual(['sauce'])
    expect(core.save.decode(saved({ 'condiment-station': 1 })).state.achievements).toEqual([])
  })

  it('is per location run: Move on clears both levels, so a station bought in the first run does not count', () => {
    const two = twoPlaces([SAUCE])
    const won = owning(two, { 'condiment-station': 2 }, { win: WON, grillMaster: 2, cash: fromNumber(1e12) })
    const moved = two.apply(won, { type: 'moveOn' })
    expect(moved.owned).toEqual({})
    expect(moved.grillMaster).toBe(0)
    const s = deepFreeze({ ...moved, grillMaster: 5 })
    expect(two.checkWin(s).achievements).toEqual(['sauce'])
  })
})

describe('each state-based hidden achievement unlocks once and adds the bonus', () => {
  it('unlocks the two state-based jokes on one state that meets them, once each, and a repeat evaluation adds nothing', () => {
    const core = plain([COD, SAUCE, MUSHY])
    const s = owning(core, {}, { grillMaster: 5, win: WON, endOfSlice: true, conquered: conquered() })
    const once = core.checkWin(s)
    expect(once.achievements).toEqual(['cod', 'sauce'])
    expect(core.checkWin(once).achievements).toEqual(['cod', 'sauce'])
    expect(core.derive(once, core.context()).achievementMultiplier).toBeCloseTo(1.02, 12)
  })
})
