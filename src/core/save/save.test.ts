import { crc32 as nodeCrc32 } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { encodeBig, fromNumber, mul, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import type { GameConfig } from '../config/index.ts'
import { SAVE_FORMAT, SCHEMA_VERSION, SaveError, createCore, schedule } from '../index.ts'
import type { Core, GameState, SaveErrorCode } from '../index.ts'
import { restoreRng } from '../rng/index.ts'
import { claimThrough } from '../state/claim-by-band.testing.ts'
import { deepFreeze } from '../state/freeze.ts'
import { MAX_SAVE_CHARS, createSave } from './index.ts'

// Acceptance tests for Story 7.1. The checksum oracle is written here, not imported, so a wrong
// canonical form in the code under test cannot agree with itself.

const META = { gameVersion: '0.1.0', savedAt: 1_765_470_000_000, highWater: 1_765_470_001_000 }

const build = (): GameConfig => {
  const base = tinyConfig()
  return {
    ...base,
    balance: {
      ...base.balance,
      START_CASH: 1e6,
      RIVAL_REGION_BASE: 0.05,
      RIVAL_LOCATION_STEP: 2,
      RIVAL_LIMIT_RATIO: 100,
      RIVAL_GROWTH: 0.001,
      WIN_THRESHOLD: 0.9,
      EVENT_INTERVAL: 20,
    },
    regions: [
      {
        ...base.regions[0]!,
        locations: ['a', 'b', 'c'].map((id) => ({
          id,
          name: id,
          rivalName: `Batterside ${id}`,
          rivalGrowthScale: 1,
        })),
      },
    ],
  }
}

const sorted = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sorted)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, x]) => [k, sorted(x)]),
    )
  }
  return value
}
const checksumOf = (payload: unknown): string =>
  `crc32:${nodeCrc32(Buffer.from(JSON.stringify(sorted(payload)), 'utf8'))
    .toString(16)
    .padStart(8, '0')}`

type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

// A save whose payload was edited and whose checksum was recomputed, so only the schema and the
// semantic checks stand between it and a load.
const reseal = (text: string, edit: (payload: Json) => void, editEnvelope: (envelope: Json) => void = () => {}) => {
  const envelope = JSON.parse(text) as Json
  edit(envelope.payload as Json)
  envelope.checksum = checksumOf(envelope.payload)
  editEnvelope(envelope)
  return JSON.stringify(envelope)
}

const advance = (core: Core, from: GameState, dt: number): GameState => {
  let s = core.step(from, dt, restoreRng(from.rng))
  for (let i = 0; s.pending > 0 && i < 10_000; i++) s = core.step(s, 0, restoreRng(s.rng))
  return s
}

// A state with every kind of saved data present, asserted below so no test is vacuous.
const richState = (core: Core): GameState => {
  let s = core.apply(core.initialState(7), { type: 'setAttention', on: true })
  for (let i = 0; i < 12; i++) s = core.apply(s, { type: 'buy', item: 'bun-tray' })
  s = core.apply(s, { type: 'buy', item: 'grill-master' })
  s = core.apply(s, { type: 'clickBatch', count: 5, window: 1 })
  s = core.apply(s, { type: 'moveOn' })
  // Move on resets Cash and items, so the new location gets some of each, and Shares to spend.
  s = deepFreeze({
    ...s,
    cash: fromNumber(1e9),
    owned: { 'bun-tray': 20 },
    shares: fromNumber(5e3),
    sharesEarned: fromNumber(5e3),
    revision: s.revision + 1,
  })
  s = core.apply(s, { type: 'buyFranchise', id: 'franchise-handbook' })
  s = core.apply(s, { type: 'buyFranchise', id: 'sharper-tongs' })
  s = core.apply(s, { type: 'buyDividend', region: 0, location: 0 })
  s = advance(core, s, 37.5)
  const settled = core.settleOffline(s, 7200).state
  s = claimThrough(core, settled, 'beforeYouGo', 'good').state
  return deepFreeze({ ...s, debugUsed: true, minigameReadyAt: -250 })
}

const mulBy = (x: Parameters<typeof mul>[0], factor: number) => mul(x, fromNumber(factor))
const core = createCore(build())
const rich = richState(core)
const richText = core.save.encode(rich, META)

describe('the rich fixture state (guards against vacuous tests)', () => {
  it('holds a conquered place, upgrades, Shares spent, a boost, a pending cooldown and a debug flag', () => {
    expect(rich.conquered.length).toBeGreaterThan(0)
    expect(Object.keys(rich.dividendLevels).length).toBeGreaterThan(0)
    expect(Object.keys(rich.franchiseLevels).length).toBe(2)
    expect(rich.beforeYouGo).not.toBeNull()
    expect(rich.minigameReadyAt).toBe(-250)
    expect(rich.debugUsed).toBe(true)
    expect(rich.location).toBe(1)
  })
})

describe('envelope (AC 1)', () => {
  const envelope = JSON.parse(richText) as Json

  it('carries exactly format, schemaVersion, gameVersion, configHash, savedAt, highWater, checksum and the payload', () => {
    expect(Object.keys(envelope).sort()).toEqual(
      ['checksum', 'configHash', 'format', 'gameVersion', 'highWater', 'payload', 'savedAt', 'schemaVersion'].sort(),
    )
  })

  it('names the format and version, and carries the caller metadata and the config hash', () => {
    expect(envelope.format).toBe('sausage-clicker-save')
    expect(SAVE_FORMAT).toBe('sausage-clicker-save')
    expect(envelope.schemaVersion).toBe(SCHEMA_VERSION)
    expect(SCHEMA_VERSION).toBe(5)
    expect(envelope.gameVersion).toBe(META.gameVersion)
    expect(envelope.savedAt).toBe(META.savedAt)
    expect(envelope.highWater).toBe(META.highWater)
    expect(envelope.configHash).toBe(core.configHash)
  })

  it('has a CRC32 checksum over the canonical payload JSON, "crc32:" and eight hex digits', () => {
    expect(envelope.checksum).toMatch(/^crc32:[0-9a-f]{8}$/)
    expect(envelope.checksum).toBe(checksumOf(envelope.payload))
  })

  it('does not depend on the key order of the payload', () => {
    const reordered = JSON.parse(richText) as Json
    reordered.payload = Object.fromEntries(Object.entries(reordered.payload as Json).reverse())
    expect(core.save.decode(JSON.stringify(reordered)).state.seed).toBe(rich.seed)
  })

  it('is the same text for the same state and metadata', () => {
    expect(core.save.encode(rich, META)).toBe(richText)
  })

  it('refuses metadata that is not a finite time or a bounded version string', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -1]) {
      expect(() => core.save.encode(rich, { ...META, savedAt: bad }), String(bad)).toThrow(SaveError)
      expect(() => core.save.encode(rich, { ...META, highWater: bad }), String(bad)).toThrow(SaveError)
    }
    expect(() => core.save.encode(rich, { ...META, gameVersion: 'x'.repeat(65) })).toThrow(SaveError)
  })
})

// The architecture 9.1 group each payload field belongs to. A new field fails the first test until it is placed.
const GROUPS: Readonly<Record<string, string>> = {
  seed: 'run',
  time: 'run',
  pending: 'run',
  rng: 'run',
  boundaries: 'run',
  region: 'map',
  location: 'map',
  arrivedAt: 'map',
  win: 'map',
  endOfSlice: 'map',
  cash: 'economy',
  owned: 'economy',
  grillMaster: 'economy',
  conquered: 'dividends',
  dividendLevels: 'dividends',
  shares: 'shares',
  sharesEarned: 'shares',
  franchiseLevels: 'shares',
  clicks: 'counters',
  eventsCountered: 'counters',
  locationClicks: 'counters',
  customersServed: 'counters',
  cashEarned: 'counters',
  highestIncome: 'counters',
  achievements: 'achievements',
  familyCounts: 'achievements',
  dimensionScope: 'offline',
  beforeYouGo: 'offline',
  minigameReadyAt: 'cooldowns',
  debugUsed: 'debugUsed',
}

describe('payload (AC 2)', () => {
  const payload = (JSON.parse(richText) as Json).payload as Json

  it('holds only fields that belong to an architecture 9.1 group', () => {
    expect(Object.keys(payload).sort()).toEqual(Object.keys(GROUPS).sort())
  })

  it('saves the events-countered count and the debug flag', () => {
    const counted = deepFreeze({ ...rich, eventsCountered: 3, debugUsed: true })
    const saved = (JSON.parse(core.save.encode(counted, META)) as Json).payload as Json
    expect(saved.eventsCountered).toBe(3)
    expect(saved.debugUsed).toBe(true)
  })

  it('drops the active rival event and its boundaries, and keeps the saved events stream words', () => {
    const open = advance(core, core.apply(core.initialState(3), { type: 'setAttention', on: true }), 0)
    const at = open.boundaries.find((b) => b.kind === 'eventStart')!.at
    const running = advance(core, open, at - open.time + 0.001)
    expect(running.activeEvent).not.toBeNull()
    expect(running.boundaries.some((b) => b.kind === 'eventEnd')).toBe(true)
    const saved = (JSON.parse(core.save.encode(running, META)) as Json).payload as Json
    expect(JSON.stringify(saved)).not.toContain('activeEvent')
    expect(saved.boundaries).toEqual([])
    expect(saved.rng.events).toEqual(running.rng.events)
  })

  it('drops click tokens, the outbox, the revision, attention and the welcome-back record', () => {
    const noisy = deepFreeze({
      ...rich,
      clickTokens: 1.5,
      clickTokenAt: 9,
      attention: true,
      revision: 41,
      outbox: [{ type: 'toast' as const, at: 1, message: 'zzz-outbox-marker' }],
    })
    const text = JSON.stringify((JSON.parse(core.save.encode(noisy, META)) as Json).payload)
    for (const gone of [
      'clickTokens',
      'clickTokenAt',
      'attention',
      'revision',
      'outbox',
      'zzz-outbox-marker',
      'welcomeBack',
    ]) {
      expect(text, gone).not.toContain(gone)
    }
  })

  it('drops derived values, entitlements, generated content, the active customer and mini-game sessions', () => {
    // Vacuous today: GameState has none of these fields, so the test forces invented ones onto a state. The real guard
    // is the key-set equality with GROUPS below; a new GameState field must be added to a group or it fails.
    const extra = {
      ...rich,
      incomePerSecond: encodeBig(fromNumber(5)),
      itemCosts: { 'bun-tray': 'x' },
      entitlements: ['zzz-sku'],
      generated: { regions: ['zzz-generated'] },
      activeCustomer: { id: 'zzz-customer' },
      minigameSession: { score: 99, id: 'zzz-session' },
    } as unknown as GameState
    const saved = (JSON.parse(core.save.encode(deepFreeze(extra), META)) as Json).payload as Json
    expect(Object.keys(saved).sort()).toEqual(Object.keys(GROUPS).sort())
    const text = JSON.stringify(saved)
    for (const marker of ['zzz-sku', 'zzz-generated', 'zzz-customer', 'zzz-session', 'incomePerSecond', 'itemCosts']) {
      expect(text, marker).not.toContain(marker)
    }
  })

  it('writes every Big field as its codec string', () => {
    expect(payload.cash).toBe(encodeBig(rich.cash))
    expect(payload.shares).toBe(encodeBig(rich.shares))
    expect(payload.sharesEarned).toBe(encodeBig(rich.sharesEarned))
  })
})

describe('decode (AC 3)', () => {
  it('returns the state, decoding Big fields exactly through decodeBig', () => {
    const huge = deepFreeze({ ...rich, cash: fromNumber(1.2345678901234567e300) })
    const loaded = core.save.decode(core.save.encode(huge, META))
    expect(toNumber(loaded.state.cash)).toBe(1.2345678901234567e300)
    expect(encodeBig(loaded.state.shares)).toBe(encodeBig(rich.shares))
  })

  it('returns the envelope metadata', () => {
    const { meta } = core.save.decode(richText)
    expect(meta).toEqual({
      schemaVersion: SCHEMA_VERSION,
      gameVersion: META.gameVersion,
      configHash: core.configHash,
      savedAt: META.savedAt,
      highWater: META.highWater,
    })
  })

  it('refuses an unknown key in the envelope, the payload or a nested record (strict objects)', () => {
    const cases: [string, SaveErrorCode, (e: Json) => void][] = [
      ['envelope', 'format', (e) => (e.surprise = 1)],
      ['payload', 'invalid', (e) => (e.payload.surprise = 1)],
      ['win', 'invalid', (e) => (e.payload.win = { heldSince: 1, peakShare: 0.95, surprise: 1 })],
      ['conquered', 'invalid', (e) => (e.payload.conquered[0].surprise = 1)],
      ['dimensionScope', 'invalid', (e) => (e.payload.dimensionScope.surprise = 1)],
      ['beforeYouGo', 'invalid', (e) => (e.payload.beforeYouGo.surprise = 1)],
    ]
    for (const [name, code, edit] of cases) {
      const envelope = JSON.parse(richText) as Json
      edit(envelope)
      envelope.checksum = checksumOf(envelope.payload)
      let caught: unknown
      try {
        core.save.decode(JSON.stringify(envelope))
      } catch (error) {
        caught = error
      }
      expect(caught, name).toBeInstanceOf(SaveError)
      expect((caught as SaveError).code, name).toBe(code)
    }
  })

  it('refuses a Big field that does not decode, naming the field', () => {
    for (const bad of ['1.0e2', 'banana', '', 12, null, '5e99999999999999999999']) {
      const text = reseal(richText, (p) => (p.cash = bad))
      expect(() => core.save.decode(text), String(bad)).toThrow(/cash/)
    }
  })

  it('refuses a negative Cash, Shares or Shares earned', () => {
    for (const field of ['cash', 'shares', 'sharesEarned']) {
      const text = reseal(richText, (p) => (p[field] = encodeBig(fromNumber(-1))))
      expect(() => core.save.decode(text), field).toThrow(new RegExp(field))
    }
  })

  it('restores the streams so restoreRng accepts them and play continues from the same words', () => {
    const { state } = core.save.decode(richText)
    expect(state.rng).toEqual(rich.rng)
    expect(() => restoreRng(state.rng)).not.toThrow()
  })
})

describe('what a load resets (the dropped fields)', () => {
  const { state } = core.save.decode(richText)

  it('starts with a full click bucket at the loaded time', () => {
    expect(state.clickTokens).toBe(core.config.balance.CLICK_BURST)
    expect(state.clickTokenAt).toBe(state.time)
  })

  it('starts with no event, no welcome-back, no attention, revision 0 and no outbox (this state already records its win)', () => {
    expect(state.win).not.toBeNull()
    expect(state.activeEvent).toBeNull()
    expect(state.welcomeBack).toBeNull()
    expect(state.attention).toBe(false)
    expect(state.revision).toBe(0)
    expect(state.outbox).toEqual([])
  })

  it('is deep-frozen', () => {
    expect(Object.isFrozen(state)).toBe(true)
    expect(Object.isFrozen(state.cash)).toBe(true)
    expect(Object.isFrozen(state.rng.events)).toBe(true)
    expect(Object.isFrozen(state.conquered[0])).toBe(true)
  })

  it('keeps a cooldown that is behind the clock, and the debug flag', () => {
    expect(state.minigameReadyAt).toBe(-250)
    expect(state.debugUsed).toBe(true)
  })

  it('runs normalizeLoaded: a far-future cooldown is capped, a boost with an unknown band is dropped, a scope level above the maximum is capped', () => {
    const far = core.save.decode(reseal(richText, (p) => (p.minigameReadyAt = 1e12))).state
    expect(far.minigameReadyAt).toBe(far.time + core.config.balance.MINIGAME_COOLDOWN)
    const unknown = core.save.decode(reseal(richText, (p) => (p.beforeYouGo = { band: 'zzz', fraction: 0.5 }))).state
    expect(unknown.beforeYouGo).toBeNull()
    const over = core.save.decode(reseal(richText, (p) => (p.dimensionScope = { nightShift: 99 }))).state
    expect(over.dimensionScope.nightShift).toBe(core.config.balance.NIGHT_SHIFT_MAX_LEVEL)
  })

  it('runs the win check: a save that lost its win, at a location the player has already won, records it again', () => {
    // Location 0 is conquered and left; build a state sitting in a won location and strip the win from the text.
    let won = core.apply(core.initialState(7), { type: 'setAttention', on: true })
    for (let i = 0; i < 12; i++) won = core.apply(won, { type: 'buy', item: 'bun-tray' })
    expect(won.win).not.toBeNull()
    const text = reseal(core.save.encode(won, META), (p) => (p.win = null))
    const loaded = core.save.decode(text).state
    expect(loaded.win).not.toBeNull()
    expect(loaded.win!.peakShare).toBeGreaterThanOrEqual(0.9)
    // The load's outbox is exactly what the win check raises, nothing from play.
    expect(loaded.outbox.map((e) => e.type)).toEqual(['win'])
  })

  it('leaves a lost event for the next step to reschedule (no event boundaries after a load)', () => {
    expect(state.boundaries.filter((b) => b.kind === 'eventStart' || b.kind === 'eventEnd')).toEqual([])
    const stepped = advance(core, core.apply(state, { type: 'setAttention', on: true }), 100)
    expect(stepped.boundaries.some((b) => b.kind === 'eventStart' || b.kind === 'eventEnd')).toBe(true)
  })

  it('loads a save made in an event-free state with clicks allowed straight away', () => {
    const clicked = core.apply(state, { type: 'click' })
    expect(clicked.clicks).toBe(state.clicks + 1)
  })
})

describe('regional final wins (Story 11.1, AC5 and AC7)', () => {
  const base = build()
  const first = base.regions[0]!
  const tiers = createCore({
    ...base,
    dimensionUnlockRegion: 2,
    regions: [first, { ...first, id: 'high-street' }, { ...first, id: 'seaside-promenade' }],
  })
  const saveAtRegionalWin = (region: number, endOfSlice: boolean) => {
    const won = {
      ...tiers.initialState(7),
      time: 120,
      region,
      location: first.locations.length - 1,
      win: { heldSince: 60, peakShare: 0.99 },
      endOfSlice,
    }
    const conquered = [tiers.dominance.conquer(won)]
    return { state: { ...won, conquered }, text: tiers.save.encode({ ...won, conquered }, META) }
  }

  it('round-trips both a pre-cutoff win and a win at the configured cutoff', () => {
    for (const [region, endOfSlice] of [
      [0, false],
      [1, true],
    ] as const) {
      const { state, text } = saveAtRegionalWin(region, endOfSlice)
      const loaded = tiers.save.decode(text)
      expect(loaded.state).toMatchObject({
        region,
        location: state.location,
        win: state.win,
        conquered: state.conquered,
        endOfSlice,
      })
    }
  })

  it('refuses a flag before the cutoff and requires it on a terminal win', () => {
    for (const [region, endOfSlice] of [
      [0, true],
      [1, false],
    ] as const) {
      expect(() => tiers.save.decode(saveAtRegionalWin(region, endOfSlice).text)).toThrow(
        expect.objectContaining({ code: 'invalid', message: expect.stringContaining('payload.endOfSlice') }),
      )
    }
  })

  it('refuses a regional final win without its conquered record', () => {
    const { text } = saveAtRegionalWin(0, false)
    const edited = reseal(text, (p) => {
      p.conquered = []
    })
    expect(() => tiers.save.decode(edited)).toThrow(
      expect.objectContaining({ code: 'invalid', message: expect.stringContaining('payload.conquered') }),
    )
  })

  it('admits the early final record only for a won last location and only once', () => {
    const { text } = saveAtRegionalWin(0, false)
    expect(tiers.save.decode(text).state.conquered).toHaveLength(1)
    const edits = [
      (p: Json) => (p.win = null),
      (p: Json) => (p.conquered[0].location = --p.location),
      (p: Json) => p.conquered.push(p.conquered[0]),
    ]
    for (const edit of edits) {
      expect(() => tiers.save.decode(reseal(text, edit))).toThrow(
        expect.objectContaining({ code: 'invalid', message: expect.stringContaining('payload.conquered') }),
      )
    }
  })
})

describe('semantic checks the loader owns (deferred work from Stories 1.4 to 5.4 and 6.3)', () => {
  const invalid = (edit: (p: Json) => void, fragment: string | RegExp) => {
    const text = reseal(richText, edit)
    let caught: unknown
    try {
      core.save.decode(text)
    } catch (error) {
      caught = error
    }
    expect(caught, `expected a SaveError for ${String(fragment)}`).toBeInstanceOf(SaveError)
    expect((caught as SaveError).code).toBe('invalid')
    expect((caught as SaveError).message).toMatch(fragment)
  }

  describe('items, Grill Master and clicks (Stories 1.5 and 2.2)', () => {
    it('refuses an owned count that is negative, fractional, not a number or too large to price', () => {
      for (const bad of [-1, 1.5, '3', null, 1e300, Number.MAX_SAFE_INTEGER + 2]) {
        invalid((p) => (p.owned = { 'bun-tray': bad }), /owned/)
      }
    })

    it('refuses an owned id that is not an item, including prototype keys', () => {
      invalid((p) => (p.owned = { 'not-an-item': 1 }), /owned/)
      invalid((p) => (p.owned = { 'grill-master': 1 }), /owned/)
      // The key is swapped in the text itself: assigning `__proto__` in script would not create an own key.
      const withProto = reseal(richText, (p) => (p.owned = { zzkey: 1 })).replace('zzkey', '__proto__')
      expect(() => core.save.decode(withProto)).toThrow(/key that is not allowed/)
    })

    it('refuses __proto__, constructor and prototype as a key in the envelope, the streams and the owned record', () => {
      const places: [string, (e: Json) => void][] = [
        ['envelope', (e) => (e.zzkey = 1)],
        ['rng', (e) => (e.payload.rng.zzkey = [1, 2, 3, 4])],
        ['owned', (e) => (e.payload.owned = { zzkey: 1 })],
      ]
      for (const key of ['__proto__', 'constructor', 'prototype']) {
        for (const [name, edit] of places) {
          const envelope = JSON.parse(richText) as Json
          edit(envelope)
          envelope.checksum = checksumOf(envelope.payload)
          const text = JSON.stringify(envelope).replace('"zzkey"', `"${key}"`)
          let caught: unknown
          try {
            core.save.decode(text)
          } catch (error) {
            caught = error
          }
          expect(caught, `${key} in ${name}`).toBeInstanceOf(SaveError)
          expect((caught as SaveError).code, `${key} in ${name}`).toBe('invalid')
          expect((caught as SaveError).message, `${key} in ${name}`).toMatch(/key that is not allowed/)
        }
      }
    })

    it('refuses a Grill Master level or click count that is negative, fractional or not a number', () => {
      for (const field of ['grillMaster', 'clicks', 'eventsCountered']) {
        for (const bad of [-1, 0.5, null, 'x', 1e300]) invalid((p) => (p[field] = bad), new RegExp(field))
      }
    })
  })

  describe('run, place and win (Stories 4.1 and 4.4)', () => {
    it('refuses a seed outside the 32-bit range, time that is negative or not finite, and a bad pending', () => {
      for (const bad of [-1, 1.5, 2 ** 32, null]) invalid((p) => (p.seed = bad), /seed/)
      for (const bad of [-1, null, 'x']) invalid((p) => (p.time = bad), /time/)
      for (const bad of [-1, null]) invalid((p) => (p.pending = bad), /pending/)
    })

    it('refuses a region or location outside the config, and an arrival time that is not finite', () => {
      invalid((p) => (p.region = 1), /payload\.region/)
      invalid((p) => (p.region = -1), /payload\.region/)
      invalid((p) => (p.location = 3), /payload\.location/)
      invalid((p) => (p.location = 0.5), /payload\.location/)
      invalid((p) => (p.arrivedAt = null), /arrivedAt/)
    })

    it('refuses times that would stop the clock (not finite as a sum) and stamps later than the save time', () => {
      invalid((p) => (p.time = 1e300), /time/)
      invalid((p) => (p.pending = 1e300), /pending/)
      invalid((p) => (p.arrivedAt = p.time + 1), /arrivedAt/)
      invalid((p) => (p.win = { heldSince: p.time + 1, peakShare: 0.95 }), /win/)
    })

    it('refuses a record for a place the player has not reached', () => {
      const ahead = (location: number) => (p: Json) => (p.conquered = [{ ...p.conquered[0], location }])
      invalid(ahead(2), /not been reached/)
      // The current location is not the last in its region.
      invalid(ahead(1), /not been reached/)
      invalid((p) => (p.conquered = [{ ...p.conquered[0], region: 1 }]), /conquered/)
    })

    it('keeps a negative arrival time, which a settle can produce', () => {
      const text = reseal(richText, (p) => (p.arrivedAt = -3600))
      expect(core.save.decode(text).state.arrivedAt).toBe(-3600)
    })

    it('refuses a win whose peak share is outside 0 to 1 or whose hold time is not finite', () => {
      let won = core.apply(core.initialState(7), { type: 'setAttention', on: true })
      for (let i = 0; i < 12; i++) won = core.apply(won, { type: 'buy', item: 'bun-tray' })
      const text = core.save.encode(won, META)
      for (const win of [
        { heldSince: 1, peakShare: 1.5 },
        { heldSince: 1, peakShare: -0.1 },
        { heldSince: null, peakShare: 0.95 },
      ]) {
        expect(() => core.save.decode(reseal(text, (p) => (p.win = win))), JSON.stringify(win)).toThrow(SaveError)
      }
    })

    it('refuses an end of slice with no win, or with no record for the place', () => {
      const lastNoWin = (p: Json) => {
        p.location = 2
        p.endOfSlice = true
        p.win = null
      }
      invalid(lastNoWin, /endOfSlice/)
      invalid((p) => {
        p.location = 2
        p.endOfSlice = true
        p.win = { heldSince: 1, peakShare: 0.95 }
        p.conquered = []
        p.dividendLevels = {}
      }, /endOfSlice/)
      invalid((p) => {
        p.endOfSlice = true
        p.win = { heldSince: 1, peakShare: 0.95 }
      }, /endOfSlice/)
    })

    it('refuses a field a v1 save must carry (defaults belong in a migration, never at the read site)', () => {
      for (const field of Object.keys(GROUPS)) {
        const text = reseal(richText, (p) => delete p[field])
        expect(() => core.save.decode(text), field).toThrow(SaveError)
      }
    })

    it('loads a save with the end of slice and its record intact', () => {
      const text = reseal(richText, (p) => {
        p.location = 2
        p.endOfSlice = true
        p.win = { heldSince: 1, peakShare: 0.95 }
        p.conquered = [
          ...p.conquered,
          {
            region: 0,
            location: 2,
            peakShare: 0.95,
            secondsHeld: 0,
            dominance: 0,
            startDividendPct: 0.02,
            dominanceBonus: 0,
          },
        ]
      })
      expect(core.save.decode(text).state.endOfSlice).toBe(true)
    })
  })

  describe('RNG streams (Story 1.4, owner decision OD5)', () => {
    it('requires exactly the five streams: a missing or an extra one is refused', () => {
      invalid((p) => delete p.rng.bot, /rng/)
      invalid((p) => (p.rng.extra = [1, 2, 3, 4]), /rng/)
    })

    it('refuses a stream whose words are not four integers in 0 to 2^32', () => {
      for (const bad of [[1, 2, 3], [1, 2, 3, 2 ** 32], [1, 2, 3, -1], [1, 2, 3, 0.5], 'x', null]) {
        invalid((p) => (p.rng.events = bad), /rng/)
      }
    })
  })

  describe('cooldown and boost (Stories 6.3 and 6.4)', () => {
    it('refuses a cooldown that is not a finite number, and keeps a negative one', () => {
      for (const bad of [null, 'x']) {
        const text = reseal(richText, (p) => (p.minigameReadyAt = bad))
        expect(() => core.save.decode(text), String(bad)).toThrow(SaveError)
      }
      // 1e999 parses to Infinity, which canonical JSON writes as null, so the checksum of a null still matches.
      const infinite = reseal(richText, (p) => (p.minigameReadyAt = null)).replace(
        '"minigameReadyAt":null',
        '"minigameReadyAt":1e999',
      )
      expect(() => core.save.decode(infinite)).toThrow(/minigameReadyAt/)
      expect(core.save.decode(richText).state.minigameReadyAt).toBe(-250)
    })

    it('refuses a boost that is not null or a band and a fraction', () => {
      for (const bad of ['x', 3, [], { band: 5, fraction: 0.5 }, { band: 'good' }, { band: 'good', fraction: null }]) {
        invalid((p) => (p.beforeYouGo = bad), /beforeYouGo/)
      }
    })

    it('refuses boundaries that are not finite, or of a kind no handler owns', () => {
      invalid((p) => (p.boundaries = [{ at: 5, kind: 'zzz-unknown' }]), /boundaries/)
      invalid((p) => (p.boundaries = [{ at: null, kind: 'eventStart' }]), /boundaries/)
    })

    it('refuses boundaries that are out of time order', () => {
      const withHandler = createCore(build(), { zzz: (state) => state })
      const text = reseal(
        richText,
        (p) =>
          (p.boundaries = [
            { at: 9, kind: 'zzz' },
            { at: 4, kind: 'zzz' },
          ]),
      )
      expect(() => withHandler.save.decode(text)).toThrow(/time order/)
    })

    it('keeps a boundary of a kind a handler owns, which step then fires', () => {
      let fired = 0
      const withHandler = createCore(build(), {
        zzz: (state) => {
          fired++
          return state
        },
      })
      const scheduled = schedule(withHandler.save.decode(richText).state, { at: rich.time + 5, kind: 'zzz' })
      const loaded = withHandler.save.decode(withHandler.save.encode(scheduled, META)).state
      expect(loaded.boundaries).toEqual([{ at: rich.time + 5, kind: 'zzz' }])
      advance(withHandler, loaded, 10)
      expect(fired).toBe(1)
    })

    it('drops event boundaries that a text carries', () => {
      const text = reseal(richText, (p) => (p.boundaries = [{ at: rich.time + 3, kind: 'eventStart' }]))
      expect(core.save.decode(text).state.boundaries).toEqual([])
    })
  })

  describe('conquered records (Story 5.1)', () => {
    const record = (p: Json) => p.conquered[0] as Json
    it('refuses a record with a bad place, share, hold time, dominance or dividend percentage', () => {
      invalid((p) => (record(p).region = 4), /conquered/)
      invalid((p) => (record(p).location = 9), /conquered/)
      invalid((p) => (record(p).peakShare = 2), /conquered/)
      invalid((p) => (record(p).secondsHeld = -1), /conquered/)
      invalid((p) => (record(p).dominance = 1.5), /conquered/)
      invalid((p) => (record(p).startDividendPct = 1.01), /conquered/)
      invalid((p) => (record(p).startDividendPct = -0.01), /conquered/)
      invalid((p) => (record(p).startDividendPct = null), /conquered/)
    })

    it('refuses two records for one place, which derive would pay twice', () => {
      invalid((p) => (p.conquered = [p.conquered[0], { ...p.conquered[0] }]), /conquered/)
    })
  })

  describe('dividend levels (Story 5.2)', () => {
    it('refuses a key that is not a place, a place with no record, and a level that is not a whole number from 0', () => {
      invalid((p) => (p.dividendLevels = { 'not-a-place': 1 }), /dividendLevels/)
      invalid((p) => (p.dividendLevels = { '0.7': 1 }), /dividendLevels/)
      // Place 0.2 exists in the config but nothing was conquered there.
      invalid((p) => (p.dividendLevels = { '0.2': 1 }), /dividendLevels/)
      for (const bad of [-1, 0.5, null, 'x']) invalid((p) => (p.dividendLevels = { '0.0': bad }), /dividendLevels/)
    })

    it('clamps a level above the top level of the current config, because a retune can lower it (the player paid for it)', () => {
      const { DIVIDEND_CAP, DIVIDEND_STEP } = core.config.balance
      const top = Math.ceil(DIVIDEND_CAP / DIVIDEND_STEP - 1e-12)
      for (const huge of [top + 5, 1e300]) {
        const loaded = core.save.decode(reseal(richText, (p) => (p.dividendLevels = { '0.0': huge }))).state
        expect(loaded.dividendLevels['0.0']).toBe(top)
        expect(() => core.derive(loaded, core.context())).not.toThrow()
      }
    })
  })

  describe('Shares and the Franchise tree (Stories 5.3 and 5.4)', () => {
    it('refuses Shares above Shares earned', () => {
      invalid((p) => {
        p.shares = encodeBig(fromNumber(10))
        p.sharesEarned = encodeBig(fromNumber(5))
      }, /shares/)
    })

    it('refuses Franchise levels that name an unknown id, are fractional or negative, or exceed the maximum', () => {
      invalid((p) => (p.franchiseLevels = { 'not-an-upgrade': 1 }), /franchiseLevels/)
      invalid((p) => (p.franchiseLevels = { 'sharper-tongs': 0.5 }), /franchiseLevels/)
      invalid((p) => (p.franchiseLevels = { 'sharper-tongs': -1 }), /franchiseLevels/)
      invalid((p) => (p.franchiseLevels = { 'sharper-tongs': 11 }), /franchiseLevels/)
    })

    it('refuses Shares spent beyond Shares earned', () => {
      invalid((p) => {
        p.franchiseLevels = { 'franchise-handbook': 20 }
        p.shares = encodeBig(fromNumber(0))
        p.sharesEarned = encodeBig(fromNumber(100))
      }, /franchiseLevels/)
    })

    it('accepts held Shares equal to Shares earned, and one a rounding step above it', () => {
      for (const held of [encodeBig(rich.sharesEarned), encodeBig(mulBy(rich.sharesEarned, 1 + 1e-12))]) {
        const text = reseal(richText, (p) => {
          p.franchiseLevels = {}
          p.shares = held
        })
        expect(() => core.save.decode(text)).not.toThrow()
      }
    })

    it('accepts held plus spent that equals Shares earned', () => {
      expect(() => core.save.decode(richText)).not.toThrow()
    })

    it('refuses a dominance bonus that is negative or not a number, and clamps one above the maximum', () => {
      invalid((p) => (p.conquered[0].dominanceBonus = -0.1), /conquered/)
      invalid((p) => (p.conquered[0].dominanceBonus = null), /conquered/)
      const loaded = core.save.decode(reseal(richText, (p) => (p.conquered[0].dominanceBonus = 1e300))).state
      expect(loaded.conquered[0]!.dominanceBonus).toBe(core.config.balance.SHARES_DOMINANCE_MAX)
      expect(() => core.derive(loaded, core.context())).not.toThrow()
    })
  })

  describe('night shift scope (Story 6.5)', () => {
    it('refuses a scope that is not a whole level, and a key the registry does not list', () => {
      for (const bad of [-1, 0.5, null, 'x']) invalid((p) => (p.dimensionScope = { nightShift: bad }), /dimensionScope/)
      invalid((p) => (p.dimensionScope = {}), /dimensionScope/)
    })
  })

  describe('a loaded save derives without throwing', () => {
    it('derives with the largest owned count the reader accepts', () => {
      const text = reseal(richText, (p) => (p.owned = { 'bun-tray': Number.MAX_SAFE_INTEGER }))
      const { state } = core.save.decode(text)
      expect(() => core.derive(state, core.context())).not.toThrow()
    })

    it('runs derive and a minute of play on the loaded rich state', () => {
      const { state } = core.save.decode(richText)
      expect(() => core.derive(state, core.context())).not.toThrow()
      expect(() => advance(core, state, 60)).not.toThrow()
    })
  })
})

describe('failures (AC 5)', () => {
  const code = (text: unknown): SaveErrorCode => {
    try {
      core.save.decode(text as string)
    } catch (error) {
      expect(error).toBeInstanceOf(SaveError)
      return (error as SaveError).code
    }
    throw new Error('expected a SaveError')
  }
  const failure = (text: unknown): SaveError => {
    try {
      core.save.decode(text as string)
    } catch (error) {
      return error as SaveError
    }
    throw new Error('expected a SaveError')
  }

  it('fails truncated JSON at every cut with the code `unreadable` and a message that names it', () => {
    const cuts = Array.from({ length: 60 }, (_, i) => Math.floor((richText.length * (i + 0.5)) / 60))
    for (const cut of [0, 1, richText.length - 1, ...cuts]) {
      const error = failure(richText.slice(0, cut))
      expect(error.code, String(cut)).toBe('unreadable')
      expect(error.message).toMatch(/truncated|damaged|not valid JSON/i)
    }
  })

  it('fails a changed payload with the code `checksum`, and a changed checksum too', () => {
    const edited = JSON.parse(richText) as Json
    edited.payload.clicks = edited.payload.clicks + 1
    expect(code(JSON.stringify(edited))).toBe('checksum')
    const wrong = JSON.parse(richText) as Json
    wrong.checksum = 'crc32:00000000'
    expect(code(JSON.stringify(wrong))).toBe('checksum')
    expect(failure(JSON.stringify(wrong)).message).toMatch(/checksum/i)
  })

  it('names the cause and carries no stack trace into the message', () => {
    const samples = [
      richText.slice(0, 100),
      richText.replace('"clicks":', '"clicks":1,"x":'),
      JSON.stringify({ ...(JSON.parse(richText) as Json), checksum: 'crc32:00000000' }),
      '[]',
      'null',
      '{"format":"other"}',
    ]
    for (const text of samples) {
      const error = failure(text)
      expect(error.name).toBe('SaveError')
      expect(error.message.length).toBeGreaterThan(0)
      expect(error.message).not.toMatch(/\n\s+at |\.ts:\d+|node_modules|SyntaxError|ValiError/)
      expect(error.message).not.toContain('\n')
    }
  })

  it('refuses a save from a newer build, never downgrading it, and names the version', () => {
    const text = JSON.stringify({ ...(JSON.parse(richText) as Json), schemaVersion: 7 })
    const error = failure(text)
    expect(error.code).toBe('newer-version')
    expect(error.message).toContain('7')
    // Checked before the checksum: the newer build may have changed what is checksummed.
    expect(
      failure(
        JSON.stringify({
          ...(JSON.parse(richText) as Json),
          schemaVersion: SCHEMA_VERSION + 1,
          checksum: 'crc32:00000000',
        }),
      ).code,
    ).toBe('newer-version')
  })

  it('refuses another format, and text that is not an envelope object', () => {
    expect(
      code(
        reseal(
          richText,
          () => {},
          (e) => (e.format = 'other-game'),
        ),
      ),
    ).toBe('format')
    for (const text of ['[]', 'null', '"x"', '12', 'true', '{}']) expect(code(text), text).toBe('format')
  })

  it('refuses a schemaVersion that is not a positive whole number, a bad checksum shape, and bad metadata', () => {
    for (const edit of [
      (e: Json) => (e.schemaVersion = 0),
      (e: Json) => (e.schemaVersion = 1.5),
      (e: Json) => (e.schemaVersion = '1'),
      (e: Json) => (e.checksum = 'crc32:XYZ'),
      (e: Json) => (e.checksum = 'adler:00000000'),
      (e: Json) => (e.savedAt = null),
      (e: Json) => (e.highWater = -1),
      (e: Json) => (e.gameVersion = 5),
      (e: Json) => (e.configHash = 'x'.repeat(200)),
      (e: Json) => (e.payload = null),
    ]) {
      const envelope = JSON.parse(richText) as Json
      edit(envelope)
      expect(code(JSON.stringify(envelope)), String(edit)).toBe('format')
    }
  })

  it('does not gate on the config hash: a save made under another config still loads', () => {
    const text = reseal(
      richText,
      () => {},
      (e) => (e.configHash = 'deadbeefdeadbeef'),
    )
    expect(core.save.decode(text).meta.configHash).toBe('deadbeefdeadbeef')
  })

  it('refuses text over the size limit before parsing it', () => {
    expect(MAX_SAVE_CHARS).toBe(1024 * 1024)
    expect(code('x'.repeat(MAX_SAVE_CHARS + 1))).toBe('too-large')
  })

  it('fails a payload nested too deeply for the checksum with a SaveError, not a stack overflow', () => {
    const depth = 100_000
    const nested = `${'['.repeat(depth)}${']'.repeat(depth)}`
    const text = JSON.stringify({ ...(JSON.parse(richText) as Json), payload: null }).replace(
      '"payload":null',
      `"payload":{"a":${nested}}`,
    )
    // V8 refuses to parse this deep (a stack overflow inside JSON.parse's reviver), so the code reached is `unreadable`.
    expect(code(text)).toBe('unreadable')
  })

  it('refuses input that is not a string', () => {
    for (const bad of [undefined, null, 12, {}, ['x']]) expect(code(bad)).toBe('unreadable')
  })

  it('fails a schema or semantic error with the code `invalid` and the field in the message', () => {
    const text = reseal(richText, (p) => (p.clicks = -5))
    expect(code(text)).toBe('invalid')
    expect(failure(text).message).toMatch(/clicks/)
  })

  it('does not echo long untrusted text into the message', () => {
    // Valibot echoes an unknown key of a strict object and a bad value, so these reach `clip`.
    for (const edit of [
      (p: Json) => (p['q'.repeat(5000)] = 1),
      (p: Json) => (p.rng['q'.repeat(5000)] = [1, 2, 3, 4]),
      (p: Json) => (p.cash = 'q'.repeat(5000)),
    ]) {
      const message = failure(reseal(richText, edit)).message
      expect(message.length, message.slice(0, 60)).toBeLessThan(250)
    }
    const envelope = JSON.parse(richText) as Json
    envelope['q'.repeat(5000)] = 1
    expect(failure(JSON.stringify(envelope)).message.length).toBeLessThan(250)
  })

  it('refuses text of exactly the size limit as damaged, not as too large (the limit counts characters)', () => {
    expect(code('x'.repeat(MAX_SAVE_CHARS))).toBe('unreadable')
    expect(failure('x'.repeat(MAX_SAVE_CHARS + 1)).message).toMatch(/characters/)
  })
})

describe('review hardening (Story 7.1 review)', () => {
  const invalid = (edit: (p: Json) => void, fragment: string | RegExp) => {
    let caught: unknown
    try {
      core.save.decode(reseal(richText, edit))
    } catch (error) {
      caught = error
    }
    expect(caught, `expected a SaveError for ${String(fragment)}`).toBeInstanceOf(SaveError)
    expect((caught as SaveError).code).toBe('invalid')
    expect((caught as SaveError).message).toMatch(fragment)
  }
  const zero = encodeBig(fromNumber(0))

  describe('Franchise levels and Shares spent', () => {
    it('loads each line at its maximum level, and refuses one above it', () => {
      const text = reseal(richText, (p) => {
        p.franchiseLevels = { 'sharper-tongs': 10, 'franchise-handbook': 20 }
        p.shares = zero
        p.sharesEarned = encodeBig(fromNumber(1e30))
      })
      expect(core.save.decode(text).state.franchiseLevels).toEqual({ 'sharper-tongs': 10, 'franchise-handbook': 20 })
      invalid((p) => (p.franchiseLevels = { 'sharper-tongs': 11 }), /maximum of 10/)
      invalid((p) => (p.franchiseLevels = { 'franchise-handbook': 21 }), /maximum of 20/)
    })

    // Written from the config's prices: Tongs 10 * 2.2^l for l < 5 and Handbook 50 * 2.8^l for l < 4.
    const spent = 421.136 + 1679.6
    const levelled =
      (earned: number, held = 0) =>
      (p: Json) => {
        p.franchiseLevels = { 'sharper-tongs': 5, 'franchise-handbook': 4 }
        p.shares = encodeBig(fromNumber(held))
        p.sharesEarned = encodeBig(fromNumber(earned))
      }

    it('accepts Shares earned equal to held plus spent over several levels, and refuses a shortfall of one part in a million', () => {
      expect(() => core.save.decode(reseal(richText, levelled(spent)))).not.toThrow()
      expect(() => core.save.decode(reseal(richText, levelled(spent + 100, 100)))).not.toThrow()
      invalid(levelled(spent * (1 - 1e-6)), /more Shares were spent/)
      invalid(levelled(spent + 100 - 1e-4 * 100, 100), /more Shares were spent/)
    })
  })

  describe('the load is typed', () => {
    it('turns a throw from the core finish step into a SaveError, with no detail from the cause', () => {
      for (const cause of [new TypeError('secret detail'), new Error('secret detail')]) {
        const save = createSave(core.config, {
          configHash: core.configHash,
          boundaryKinds: [],
          finish: () => {
            throw cause
          },
        })
        let caught: unknown
        try {
          save.decode(richText)
        } catch (error) {
          caught = error
        }
        expect(caught).toBeInstanceOf(SaveError)
        expect((caught as SaveError).code).toBe('invalid')
        expect((caught as SaveError).message).toBe('This save could not be loaded.')
      }
    })
  })

  describe('bounds at the limit and one above', () => {
    it('allows as many conquered records as the config has places, and no more', () => {
      const all = (p: Json) => {
        p.location = 2
        p.endOfSlice = true
        p.win = { heldSince: 1, peakShare: 0.95 }
        const base = p.conquered[0] as Json
        p.conquered = [0, 1, 2].map((location) => ({ ...base, location }))
      }
      expect(core.save.decode(reseal(richText, all)).state.conquered).toHaveLength(3)
      invalid((p) => {
        all(p)
        p.conquered.push({ ...p.conquered[0] })
      }, /payload\.conquered is outside what this game allows/)
    })

    it('allows 10000 boundaries and refuses 10001', () => {
      const many = (n: number) => (p: Json) =>
        (p.boundaries = Array.from({ length: n }, () => ({ at: 1, kind: 'eventEnd' })))
      expect(core.save.decode(reseal(richText, many(10_000))).state.boundaries).toEqual([])
      invalid(many(10_001), /boundaries/)
    })

    it('allows a boundary kind of 64 characters and refuses 65', () => {
      invalid((p) => (p.boundaries = [{ at: 1, kind: 'x'.repeat(64) }]), /kind this game does not know/)
      invalid((p) => (p.boundaries = [{ at: 1, kind: 'x'.repeat(65) }]), /boundaries\.0\.kind/)
    })

    it('allows a boost band of 32 characters and refuses 33', () => {
      const band = (n: number) => (p: Json) => (p.beforeYouGo = { band: 'b'.repeat(n), fraction: 0.5 })
      expect(core.save.decode(reseal(richText, band(32))).state.beforeYouGo).toBeNull()
      invalid(band(33), /beforeYouGo\.band/)
    })

    it('bounds the hold time of a record so a settle and derive stay finite', () => {
      const held = (secondsHeld: number) => (p: Json) => (p.conquered[0].secondsHeld = secondsHeld)
      const { state } = core.save.decode(reseal(richText, held(Number.MAX_SAFE_INTEGER)))
      expect(() => core.derive(state, core.context())).not.toThrow()
      invalid(held(1e308), /secondsHeld/)
    })
  })

  describe('the end of the slice and the win agree both ways (Story 4.4)', () => {
    it('refuses a win in the last location of a region that has not ended the slice', () => {
      // The live game sets the win, the end of slice and the record in one transition.
      invalid((p) => {
        p.location = 2
        p.win = { heldSince: 1, peakShare: 0.95 }
      }, /ends the slice/)
    })
  })

  describe('a reload during a rival event (build owner-to-confirm 6)', () => {
    it('records a win the dropped event hid at the save time, never earlier', () => {
      let won = core.apply(core.initialState(7), { type: 'setAttention', on: true })
      for (let i = 0; i < 12; i++) won = core.apply(won, { type: 'buy', item: 'bun-tray' })
      const hidden = deepFreeze({
        ...won,
        win: null,
        activeEvent: {
          id: 'rival-push',
          target: 'rival' as const,
          multiplier: 50,
          counterFactor: 1,
          counter: won.cash,
          startedAt: won.time,
          endsAt: won.time + 60,
        },
      })
      expect(core.rival.share(hidden, core.context())).toBeLessThan(core.config.balance.WIN_THRESHOLD)
      const loaded = core.save.decode(core.save.encode(hidden, META)).state
      expect(loaded.win?.heldSince).toBe(hidden.time)
    })
  })
})

describe('the shipped surface', () => {
  it('exposes one core per config, with the config hash it writes', () => {
    expect(createCore(build()).configHash).toBe(core.configHash)
  })
})
