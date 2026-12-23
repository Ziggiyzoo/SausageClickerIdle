// Story 7.6, AC 2, 4, 7 and ASVS 14.2.3, 14.3.3: the device settings in their own key, read strictly from untrusted
// storage, and `timeScale`. Against in-memory storage, with no browser.
import { describe, expect, it, vi } from 'vitest'
import { fromNumber } from '../core/big/index.ts'
import { tinyConfig } from '../core/config/fixture.ts'
import { createCore } from '../core/index.ts'
import { config as shipped } from '../data/index.ts'
import { createMemoryPlatform } from '../platform/index.ts'
import { SAVE_KEYS, createSaveStore } from '../runtime/index.ts'
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  SETTINGS_VERSION,
  bulkBuyUnlocked,
  createSettingsStore,
  parseSettings,
  readSettings,
  serializeSettings,
  timeScale,
} from './settings.ts'
import type { Settings } from './settings.ts'

const CHOSEN: Settings = {
  numberFormat: 'scientific',
  buyAmount: 10,
  reducedMotion: true,
  sound: false,
  relaxedTiming: true,
  keyboardShortcuts: false,
}
const stored = (over: Record<string, unknown> = {}) => JSON.stringify({ version: 1, ...CHOSEN, ...over })

describe('the defaults and the stored text (AC 2)', () => {
  it('defaults to Named, x1, motion on, sound on, Relaxed off and shortcuts on', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      numberFormat: 'named',
      buyAmount: 1,
      reducedMotion: false,
      sound: true,
      relaxedTiming: false,
      keyboardShortcuts: true,
    })
  })

  it('writes a small version and the six settings, and reads them back', () => {
    expect(SETTINGS_KEY).toBe('sc:settings')
    expect(SETTINGS_VERSION).toBe(1)
    const text = serializeSettings(CHOSEN)
    expect(JSON.parse(text)).toEqual({ version: 1, ...CHOSEN })
    expect(parseSettings(text)).toEqual(CHOSEN)
  })

  it('reads every format and buy amount it can write', () => {
    for (const numberFormat of ['named', 'scientific', 'logarithmic'] as const)
      expect(parseSettings(stored({ numberFormat })).numberFormat).toBe(numberFormat)
    for (const buyAmount of [1, 10, 100, 'max'] as const)
      expect(parseSettings(stored({ buyAmount })).buyAmount).toBe(buyAmount)
  })
})

// Anything in storage may have been written by another build, by hand, or by a page of the same origin (ASVS 14.3.3).
describe('untrusted stored text falls back to the defaults and never throws (AC 7)', () => {
  const bad: readonly [string, string | null][] = [
    ['no value', null],
    ['empty', ''],
    ['not JSON', 'not json'],
    ['truncated', '{"version":1,"numberFormat":"sci'],
    ['an array', '[]'],
    ['null', 'null'],
    ['a number', '7'],
    ['an empty object', '{}'],
    ['a missing field', JSON.stringify({ version: 1, numberFormat: 'named' })],
    ['an unknown version', stored({ version: 2 })],
    ['a version as text', stored({ version: '1' })],
    ['no version', JSON.stringify(CHOSEN)],
    ['an unknown key', stored({ extra: 1 })],
    ['a __proto__ key', `{"version":1,"__proto__":{"sound":true},"numberFormat":"named"}`],
    ['a constructor key', stored({ constructor: {} })],
    ['an unknown format', stored({ numberFormat: 'roman' })],
    ['a format that is a prototype name', stored({ numberFormat: 'toString' })],
    ['a buy amount outside the list', stored({ buyAmount: 5 })],
    ['a buy amount that is NaN text', stored({ buyAmount: 'NaN' })],
    ['a buy amount of zero', stored({ buyAmount: 0 })],
    ['a flag as text', stored({ sound: 'true' })],
    ['a flag as a number', stored({ reducedMotion: 1 })],
    ['a null flag', stored({ relaxedTiming: null })],
    ['more than 4,096 characters of whitespace around valid settings', `${stored()}${' '.repeat(5000)}`],
  ]
  it.each(bad)('%s', (_name, text) => {
    expect(parseSettings(text)).toEqual(DEFAULT_SETTINGS)
  })

  it('accepts valid settings padded with whitespace to just under the size limit', () => {
    const text = stored()
    expect(parseSettings(text + ' '.repeat(4096 - text.length))).toEqual(CHOSEN)
    expect(parseSettings(text + ' '.repeat(4097 - text.length))).toEqual(DEFAULT_SETTINGS)
  })

  it('refuses otherwise valid settings that carry an own __proto__ key', () => {
    const text = stored().replace('{', '{"__proto__":{"sound":true},')
    expect(Object.getOwnPropertyNames(JSON.parse(text))).toContain('__proto__')
    expect(parseSettings(text)).toEqual(DEFAULT_SETTINGS)
  })

  it('does not let a __proto__ key reach the returned object', () => {
    const settings = parseSettings(`{"version":1,"__proto__":{"polluted":true}}`)
    expect(settings).toEqual(DEFAULT_SETTINGS)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(Object.getPrototypeOf(settings)).toBe(Object.prototype)
  })

  it('reads the defaults when storage rejects, and when it holds nothing', async () => {
    const platform = createMemoryPlatform()
    await expect(readSettings(platform.storage)).resolves.toEqual(DEFAULT_SETTINGS)
    platform.storage.failReads(new Error('blocked'))
    await expect(readSettings(platform.storage)).resolves.toEqual(DEFAULT_SETTINGS)
  })

  it('reads a stored value, and writes nothing when it reads an invalid one', async () => {
    const platform = createMemoryPlatform()
    await platform.storage.write(SETTINGS_KEY, serializeSettings(CHOSEN))
    await expect(readSettings(platform.storage)).resolves.toEqual(CHOSEN)
    const junk = '{"version":9,  "keep":"me"}\n'
    await platform.storage.write(SETTINGS_KEY, junk)
    const writes = platform.storage.writeKeys().length
    await expect(readSettings(platform.storage)).resolves.toEqual(DEFAULT_SETTINGS)
    expect(platform.storage.writeKeys()).toHaveLength(writes)
    expect(platform.storage.dump()[SETTINGS_KEY]).toBe(junk)
  })
})

describe('the settings store (AC 2)', () => {
  const setup = (initial: Settings = DEFAULT_SETTINGS) => {
    const platform = createMemoryPlatform()
    const reportError = vi.fn()
    const store = createSettingsStore({
      storage: platform.storage,
      initial,
      balance: { RELAXED_TIME_SCALE: 2 },
      reportError,
    })
    return { platform, store, reportError }
  }

  it('starts from what it was given and writes nothing until a change', () => {
    const { platform, store } = setup(CHOSEN)
    expect(store.get()).toEqual(CHOSEN)
    expect(platform.storage.writeKeys()).toEqual([])
  })

  it('stores a change at sc:settings, whole and versioned, and only there', async () => {
    const { platform, store } = setup()
    await expect(store.set({ numberFormat: 'logarithmic', sound: false })).resolves.toBe('stored')
    expect(store.get()).toEqual({ ...DEFAULT_SETTINGS, numberFormat: 'logarithmic', sound: false })
    expect(platform.storage.writeKeys()).toEqual([SETTINGS_KEY])
    expect(JSON.parse(platform.storage.dump()[SETTINGS_KEY]!)).toEqual({
      version: 1,
      ...DEFAULT_SETTINGS,
      numberFormat: 'logarithmic',
      sound: false,
    })
  })

  it('keeps the buy amount in what it writes while the control is hidden', async () => {
    const { platform, store } = setup({ ...DEFAULT_SETTINGS, buyAmount: 100 })
    await store.set({ reducedMotion: true })
    expect(JSON.parse(platform.storage.dump()[SETTINGS_KEY]!).buyAmount).toBe(100)
  })

  it('refuses a value outside the schema and changes nothing', async () => {
    const { platform, store } = setup()
    await expect(store.set({ numberFormat: 'roman' as never })).resolves.toBe('refused')
    await expect(store.set({ buyAmount: 7 as never })).resolves.toBe('refused')
    await expect(store.set({ sound: 'yes' as never })).resolves.toBe('refused')
    expect(store.get()).toEqual(DEFAULT_SETTINGS)
    expect(platform.storage.writeKeys()).toEqual([])
  })

  it('ignores a key that is not a setting, so it is never written', async () => {
    const { platform, store } = setup()
    await store.set({ sound: false, extra: 1 } as never)
    expect(Object.keys(JSON.parse(platform.storage.dump()[SETTINGS_KEY]!)).sort()).toEqual(
      ['version', ...Object.keys(DEFAULT_SETTINGS)].sort(),
    )
  })

  it('keeps a change in memory when it cannot be stored, and says it was not stored', async () => {
    const { platform, store } = setup()
    platform.storage.failWrites(new Error('quota'))
    await expect(store.set({ reducedMotion: true })).resolves.toBe('failed')
    expect(store.get().reducedMotion).toBe(true)
  })

  it('writes an unchanged value again after a failed write, so memory and storage meet', async () => {
    const { platform, store } = setup()
    platform.storage.failWrites(new Error('quota'))
    await expect(store.set({ sound: false })).resolves.toBe('failed')
    platform.storage.failWrites(undefined)
    await expect(store.set({ sound: false })).resolves.toBe('stored')
    expect(JSON.parse(platform.storage.dump()[SETTINGS_KEY]!).sound).toBe(false)
  })

  it('writes in the order of the changes even when the adapter finishes them out of order', async () => {
    const calls: { value: string; done: () => void }[] = []
    const store = createSettingsStore({
      storage: {
        write: (_key, value) =>
          new Promise<void>((resolve) => {
            calls.push({ value, done: resolve })
          }),
      },
      initial: DEFAULT_SETTINGS,
      balance: { RELAXED_TIME_SCALE: 2 },
      reportError: vi.fn(),
    })
    const first = store.set({ sound: false })
    const second = store.set({ reducedMotion: true })
    await Promise.resolve()
    expect(calls).toHaveLength(1)
    calls[0]!.done()
    await first
    await vi.waitFor(() => expect(calls).toHaveLength(2))
    expect(JSON.parse(calls[1]!.value)).toMatchObject({ sound: false, reducedMotion: true })
    calls[1]!.done()
    await second
  })

  it('tells each subscriber of a change, once, and stops when one unsubscribes', async () => {
    const { store } = setup()
    const a = vi.fn()
    const b = vi.fn()
    const off = store.subscribe(a)
    store.subscribe(b)
    await store.set({ sound: false })
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(1)
    off()
    await store.set({ sound: true })
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(2)
  })

  it('reports a subscriber that throws and still tells the others', async () => {
    const { store, reportError } = setup()
    const boom = new Error('listener')
    store.subscribe(() => {
      throw boom
    })
    const other = vi.fn()
    store.subscribe(other)
    await store.set({ sound: false })
    expect(reportError).toHaveBeenCalledWith(boom)
    expect(other).toHaveBeenCalledTimes(1)
  })

  it('does not tell anyone when nothing changed', async () => {
    const { store } = setup()
    const listener = vi.fn()
    store.subscribe(listener)
    await store.set({ sound: DEFAULT_SETTINGS.sound })
    expect(listener).not.toHaveBeenCalled()
  })
})

describe('settings are not in a save or an export (AC 2)', () => {
  it('a save written beside real settings holds none of them', async () => {
    const core = createCore(tinyConfig())
    const platform = createMemoryPlatform()
    platform.clock.setWall(1_765_470_000_000)
    await platform.storage.write(SETTINGS_KEY, serializeSettings(CHOSEN))
    const saves = createSaveStore({ storage: platform.storage, save: core.save, gameVersion: '0.1.0' })
    await saves.load()
    const state = core.initialState(1)
    await saves.write(state, { savedAt: 1_765_470_000_000, highWater: 1_765_470_000_000 })
    const dump = platform.storage.dump()
    for (const key of [SAVE_KEYS.current]) {
      for (const word of ['numberFormat', 'reducedMotion', 'relaxedTiming', 'keyboardShortcuts', 'buyAmount'])
        expect(dump[key]).not.toContain(word)
    }
    const exported = core.save.exportText(state, { gameVersion: '0.1.0', savedAt: 1, highWater: 1 })
    const json = Buffer.from(exported.slice(4), 'base64url').toString('utf8')
    for (const word of ['numberFormat', 'reducedMotion', 'relaxedTiming', 'keyboardShortcuts', 'buyAmount'])
      expect(json).not.toContain(word)
    expect(dump[SETTINGS_KEY]).toBe(serializeSettings(CHOSEN))
  })
})

describe('timeScale (AC 4, owner decision OD3d)', () => {
  it('is RELAXED_TIME_SCALE when Relaxed timing is on, 1 when off', () => {
    expect(timeScale({ ...DEFAULT_SETTINGS, relaxedTiming: true }, { RELAXED_TIME_SCALE: 3.5 })).toBe(3.5)
    expect(timeScale({ ...DEFAULT_SETTINGS, relaxedTiming: false }, { RELAXED_TIME_SCALE: 3.5 })).toBe(1)
  })

  it('reads the shipped key (2 today) through the store, and follows a change at once', async () => {
    const platform = createMemoryPlatform()
    const store = createSettingsStore({
      storage: platform.storage,
      initial: DEFAULT_SETTINGS,
      balance: shipped.balance,
      reportError: vi.fn(),
    })
    expect(shipped.balance.RELAXED_TIME_SCALE).toBe(2)
    expect(store.timeScale()).toBe(1)
    await store.set({ relaxedTiming: true })
    expect(store.timeScale()).toBe(2)
    await store.set({ relaxedTiming: false })
    expect(store.timeScale()).toBe(1)
  })

  it('follows the config: another key value gives another scale', async () => {
    const platform = createMemoryPlatform()
    const store = createSettingsStore({
      storage: platform.storage,
      initial: { ...DEFAULT_SETTINGS, relaxedTiming: true },
      balance: { RELAXED_TIME_SCALE: 4 },
      reportError: vi.fn(),
    })
    expect(store.timeScale()).toBe(4)
  })
})

describe('formatting from the stored setting (the Story 7.5 entry)', () => {
  it('passes the stored number format to format, and Named by default', async () => {
    const platform = createMemoryPlatform()
    const store = createSettingsStore({
      storage: platform.storage,
      initial: DEFAULT_SETTINGS,
      balance: { RELAXED_TIME_SCALE: 2 },
      reportError: vi.fn(),
    })
    const value = fromNumber(1.23e45)
    expect(store.format(value)).toBe('1.23 quattuordecillion')
    await store.set({ numberFormat: 'scientific' })
    expect(store.format(value)).toBe('1.23e45')
    await store.set({ numberFormat: 'logarithmic' })
    expect(store.format(value)).toBe('e45.08')
  })
})

describe('bulk-buy (Story 8.5, owner decision OD8)', () => {
  const core = createCore(shipped)
  const state = (achievements: string[]) => ({ ...core.initialState(1), achievements })

  it('is locked until Fete Worse Than Death is unlocked, then follows the achievements state', () => {
    expect(bulkBuyUnlocked(core, state([]))).toBe(false)
    expect(bulkBuyUnlocked(core, state(['fete-worse-than-death']))).toBe(true)
  })
})
