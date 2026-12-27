// Story 10.6, AC 1 (D36, OD9): the Timing setting has three levels, and `sc:settings` bumps from version 1 to 2 with a
// migration from `relaxedTiming`. SCHEMA_VERSION is untouched: the customer is never saved.
import { describe, expect, it } from 'vitest'
import { createMemoryPlatform } from '../platform/index.ts'
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  SETTINGS_VERSION,
  TIMING_LEVELS,
  createSettingsStore,
  customersWait,
  parseSettings,
  readSettings,
  serializeSettings,
  timeScale,
} from './settings.ts'

const V1 = {
  version: 1,
  numberFormat: 'scientific',
  buyAmount: 10,
  reducedMotion: true,
  sound: false,
  relaxedTiming: true,
  keyboardShortcuts: false,
}
const V2 = {
  version: 2,
  numberFormat: 'scientific',
  buyAmount: 10,
  reducedMotion: true,
  sound: false,
  timing: 'wait',
  keyboardShortcuts: false,
}

describe('the Timing setting (Story 10.6, AC 1)', () => {
  it('has three levels, Standard, Relaxed and Customers wait, and defaults to Standard', () => {
    expect(TIMING_LEVELS).toEqual(['standard', 'relaxed', 'wait'])
    expect(DEFAULT_SETTINGS.timing).toBe('standard')
    expect('relaxedTiming' in DEFAULT_SETTINGS).toBe(false)
  })

  it('stores version 2 with the timing level and reads it back', () => {
    expect(SETTINGS_VERSION).toBe(2)
    const settings = parseSettings(JSON.stringify(V2))
    expect(settings).toEqual({ ...V2, version: undefined })
    expect('version' in settings).toBe(false)
    expect(JSON.parse(serializeSettings(settings))).toEqual(V2)
  })

  it('multiplies time by RELAXED_TIME_SCALE for Relaxed and Customers wait (mini-games), and by 1 for Standard', () => {
    const balance = { RELAXED_TIME_SCALE: 2 }
    expect(timeScale({ ...DEFAULT_SETTINGS, timing: 'standard' }, balance)).toBe(1)
    expect(timeScale({ ...DEFAULT_SETTINGS, timing: 'relaxed' }, balance)).toBe(2)
    expect(timeScale({ ...DEFAULT_SETTINGS, timing: 'wait' }, balance)).toBe(2)
  })

  it('tells the core that customers wait only at the Customers wait level', () => {
    expect(customersWait({ ...DEFAULT_SETTINGS, timing: 'standard' })).toBe(false)
    expect(customersWait({ ...DEFAULT_SETTINGS, timing: 'relaxed' })).toBe(false)
    expect(customersWait({ ...DEFAULT_SETTINGS, timing: 'wait' })).toBe(true)
  })

  it('the store changes the level at once, exposes the supplier and writes version 2', async () => {
    const platform = createMemoryPlatform()
    const store = createSettingsStore({
      storage: platform.storage,
      initial: DEFAULT_SETTINGS,
      balance: { RELAXED_TIME_SCALE: 2 },
      reportError: () => {},
    })
    expect(store.customersWait()).toBe(false)
    expect(await store.set({ timing: 'wait' })).toBe('stored')
    expect(store.customersWait()).toBe(true)
    expect(store.timeScale()).toBe(2)
    expect(JSON.parse((await platform.storage.read(SETTINGS_KEY))!)).toMatchObject({ version: 2, timing: 'wait' })
    expect(await store.set({ timing: 'sometimes' as never })).toBe('refused')
    expect(store.get().timing).toBe('wait')
  })
})

describe('the version 1 to 2 migration (Story 10.6, AC 1, OD9)', () => {
  it('reads relaxedTiming true as Relaxed and false as Standard, and keeps every other setting', () => {
    expect(parseSettings(JSON.stringify(V1))).toMatchObject({
      timing: 'relaxed',
      numberFormat: 'scientific',
      buyAmount: 10,
    })
    expect(parseSettings(JSON.stringify({ ...V1, relaxedTiming: false })).timing).toBe('standard')
    expect('relaxedTiming' in parseSettings(JSON.stringify(V1))).toBe(false)
  })

  it('never writes on a read: the stored text stays version 1 until a setting changes', async () => {
    const platform = createMemoryPlatform()
    await platform.storage.write(SETTINGS_KEY, JSON.stringify(V1))
    const read = await readSettings(platform.storage)
    expect(read.timing).toBe('relaxed')
    expect(JSON.parse((await platform.storage.read(SETTINGS_KEY))!).version).toBe(1)
  })

  it('writes a whole version 2 text, with the migrated level, when the first change is to another setting', async () => {
    const platform = createMemoryPlatform()
    await platform.storage.write(SETTINGS_KEY, JSON.stringify(V1))
    const store = createSettingsStore({
      storage: platform.storage,
      initial: await readSettings(platform.storage),
      balance: { RELAXED_TIME_SCALE: 2 },
      reportError: () => {},
    })
    expect(await store.set({ sound: true })).toBe('stored')
    expect(JSON.parse((await platform.storage.read(SETTINGS_KEY))!)).toEqual({ ...V2, timing: 'relaxed', sound: true })
  })

  it.each([
    ['a garbled relaxedTiming', { ...V1, relaxedTiming: 'yes' }],
    ['a null relaxedTiming', { ...V1, relaxedTiming: null }],
    ['version 1 holding a timing field', { ...V1, timing: 'wait' }],
    ['version 1 with the field missing', { ...V1, relaxedTiming: undefined }],
    ['an unknown timing level', { ...V2, timing: 'sometimes' }],
    ['a numeric timing level', { ...V2, timing: 1 }],
    ['a null timing level', { ...V2, timing: null }],
    ['version 2 holding relaxedTiming', { ...V2, relaxedTiming: true }],
    ['an unknown version', { ...V2, version: 3 }],
    ['version 0', { ...V2, version: 0 }],
    ['a string version', { ...V2, version: '2' }],
  ])('gives the defaults, whole, for %s', (_name, value) => {
    expect(parseSettings(JSON.stringify(value))).toEqual(DEFAULT_SETTINGS)
  })

  it('gives the defaults for text that is not an object', () => {
    for (const text of ['null', '[]', '"wait"', '7', '{', '']) expect(parseSettings(text)).toEqual(DEFAULT_SETTINGS)
  })

  it('does not let a version 1 key set a version 2 field or the prototype', () => {
    const text = '{"version":1,"__proto__":{"timing":"wait"},"numberFormat":"named"}'
    expect(parseSettings(text)).toEqual(DEFAULT_SETTINGS)
  })
})
