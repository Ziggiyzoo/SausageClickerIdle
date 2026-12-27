// Story 7.4: export and import against in-memory storage and a fake clock, with no browser. The import must never touch
// the running game, the damaged keys or the settings until the player has confirmed a preview.
import { crc32 as nodeCrc32 } from 'node:zlib'
import { describe, expect, it, vi } from 'vitest'
import { fromNumber, toNumber } from '../core/big/index.ts'
import { tinyConfig } from '../core/config/fixture.ts'
import { createCore } from '../core/index.ts'
import { GAME_VERSION } from './version.ts'
import type { GameState } from '../core/index.ts'
import { createMemoryPlatform } from '../platform/index.ts'
import { SAVE_KEYS, createSaveStore } from '../runtime/index.ts'
import { bootGame } from './boot.ts'
import type { BootFailed, BootReady } from './boot.ts'
import { createProblems } from './problems.ts'
import { readSettings, serializeSettings } from './settings.ts'
import type { Settings } from './settings.ts'
import { commitToFailed, commitToGame, createExport, exportFileName, prepareImport } from './transfer.ts'

const config = tinyConfig()
const core = createCore(config)
const T0 = 1_765_470_000_000
const DAY = 86_400_000
const SETTINGS = 'sc:settings'
// Bytes a real settings value might hold, including ones JSON would normalize: the value must come through untouched.
const SETTINGS_RAW = '{"numberFormat":"scientific",  "reducedMotion":true,"x":"é"}\n'

type Json = Record<string, unknown>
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
const reseal = (text: string, edit: (payload: Json) => void, editEnvelope: (envelope: Json) => void = () => {}) => {
  const envelope = JSON.parse(text) as Json
  edit(envelope.payload as Json)
  envelope.checksum = checksumOf(envelope.payload)
  editEnvelope(envelope)
  return JSON.stringify(envelope)
}

const stateWith = (cash: number, items = 5): GameState => {
  const s = core.initialState(1)
  return { ...s, owned: { 'bun-tray': items }, cash: fromNumber(cash), revision: s.revision + 1 }
}
const friend = core.save.exportText(stateWith(777, 9), {
  gameVersion: '9.9.9-test',
  savedAt: T0 - 3 * DAY,
  highWater: T0 - 3 * DAY,
})
const friendJson = core.save.encode(stateWith(777, 9), {
  gameVersion: '9.9.9-test',
  savedAt: T0 - 3 * DAY,
  highWater: T0 - 3 * DAY,
})

const platformAt = (wall = T0) => {
  const platform = createMemoryPlatform()
  platform.clock.setWall(wall)
  return platform
}
type TestPlatform = ReturnType<typeof platformAt>
const seed = async (platform: TestPlatform, state: GameState) => {
  const store = createSaveStore({ storage: platform.storage, save: core.save, gameVersion: '0.1.0' })
  await store.load()
  await store.write(state, { savedAt: platform.clock.wallNow(), highWater: platform.clock.wallNow() })
}
const boot = (platform: TestPlatform) =>
  bootGame({ core, platform, gameVersion: '0.1.0', seed: 7, reportError: vi.fn() })
const ready = async (platform: TestPlatform): Promise<BootReady> => {
  const result = await boot(platform)
  if (result.status !== 'ready') throw new Error('expected a ready game')
  return result
}
const failed = async (platform: TestPlatform): Promise<BootFailed> => {
  const result = await boot(platform)
  if (result.status !== 'failed') throw new Error('expected a failed boot')
  return result
}
const cashIn = (platform: TestPlatform, key: string) =>
  toNumber(core.save.decode(platform.storage.dump()[key]!).state.cash)
const prepared = (input: string) => {
  const result = prepareImport(core, config, input, () => undefined)
  if (!result.ok) throw new Error(`expected a valid import: ${result.message}`)
  return result.prepared
}

describe('export (AC 1)', () => {
  it('gives the SC1 text and the file for the running game, which import back to the same state', async () => {
    const platform = platformAt()
    await seed(platform, stateWith(321))
    const game = await ready(platform)
    const out = createExport({ core, runtime: game.runtime, platform, gameVersion: '0.1.0' })
    const text = out.text()
    expect(text.startsWith('SC1:')).toBe(true)
    const file = out.file()
    expect(file.content).toBe(Buffer.from(text.slice(4), 'base64url').toString('utf8'))
    expect(file.name).toBe(`sausage-clicker-${new Date(T0).toISOString().slice(0, 10)}.json`)
    const back = core.save.importText(text)
    expect(toNumber(back.state.cash)).toBe(toNumber(game.runtime.getSnapshot().state.cash))
    expect(core.save.decode(file.content).state).toEqual(back.state)
  })

  it('carries the clock now as savedAt and the runtime highWater, read once, after time has passed', async () => {
    const platform = platformAt()
    await seed(platform, stateWith(321))
    const game = await ready(platform)
    platform.clock.advance(90_000)
    platform.frames.tick(platform.clock.monotonicNow())
    // The wall clock now reads behind the high-water mark, so a mix-up of the two shows.
    platform.clock.setWall(platform.clock.wallNow() - 30_000)
    const highWater = game.runtime.getSaveInput().highWater
    expect(highWater).not.toBeNull()
    expect(highWater).toBeGreaterThan(platform.clock.wallNow())
    const out = createExport({ core, runtime: game.runtime, platform, gameVersion: '0.1.0' })
    for (const meta of [core.save.importText(out.text()).meta, core.save.decode(out.file().content).meta]) {
      expect(meta.savedAt).toBe(platform.clock.wallNow())
      expect(meta.highWater).toBe(highWater)
    }
  })

  it('names the file by the UTC date, and survives a clock that is not a date', () => {
    expect(exportFileName(Date.UTC(2026, 11, 1, 23, 59))).toBe('sausage-clicker-2026-12-01.json')
    expect(exportFileName(Number.NaN)).toBe('sausage-clicker.json')
    expect(exportFileName(Number.POSITIVE_INFINITY)).toBe('sausage-clicker.json')
    expect(exportFileName(8.64e15)).toBe('sausage-clicker.json')
    expect(exportFileName(-8.64e15)).toBe('sausage-clicker.json')
    expect(exportFileName(Date.UTC(1970, 0, 1))).toBe('sausage-clicker-1970-01-01.json')
  })

  it('writes nothing to storage', async () => {
    const platform = platformAt()
    const game = await ready(platform)
    const before = platform.storage.writeKeys().length
    createExport({ core, runtime: game.runtime, platform, gameVersion: '0.1.0' }).text()
    expect(platform.storage.writeKeys()).toHaveLength(before)
  })
})

describe('preview (AC 3)', () => {
  it('shows dimension, location and saved time from the save, and writes nothing', async () => {
    const platform = platformAt()
    await seed(platform, stateWith(100))
    const game = await ready(platform)
    const storedBefore = platform.storage.dump()
    const stateBefore = game.runtime.getSnapshot().state
    for (const input of [friend, friendJson]) {
      const { preview } = prepared(input)
      expect(preview).toEqual({
        dimension: 1,
        region: 'Village Fête',
        location: 'Parish Green',
        savedAt: T0 - 3 * DAY,
        gameVersion: '9.9.9-test',
      })
    }
    expect(platform.storage.dump()).toEqual(storedBefore)
    expect(game.runtime.getSnapshot().state).toBe(stateBefore)
  })
})

describe('invalid input: a clear message, and the current game untouched (AC 4)', () => {
  const good = friendJson
  const cases: [name: string, input: string][] = [
    ['oversized', `SC1:${'A'.repeat(1_048_576)}`],
    ['malformed base64', 'SC1:not*base64*at*all'],
    ['prototype-pollution keys', good.replace('"payload":{', '"payload":{"__proto__":{"polluted":true},')],
    ['a nested constructor key', good.replace('"payload":{', '"payload":{"constructor":{"prototype":{}},')],
    [
      'a wrong format',
      reseal(
        good,
        () => {},
        (e) => (e.format = 'other-game'),
      ),
    ],
    ['an unknown item ID', reseal(good, (p) => (p.owned = { 'no-such-item': 1 }))],
    ['a negative Cash value', reseal(good, (p) => (p.cash = '-1'))],
    [
      'markup in the game version',
      reseal(
        good,
        () => {},
        (e) => (e.gameVersion = '<img src=x onerror=alert(1)>'),
      ),
    ],
    ['empty input', ''],
  ]

  it.each(cases)('%s', async (_name, input) => {
    const platform = platformAt()
    await seed(platform, stateWith(100))
    await platform.storage.write(SETTINGS, SETTINGS_RAW)
    const game = await ready(platform)
    const storedBefore = platform.storage.dump()
    const writesBefore = platform.storage.writeKeys().length
    const stateBefore = game.runtime.getSnapshot().state

    const result = prepareImport(core, config, input, () => undefined)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.message.length).toBeGreaterThan(10)
    expect(result.message.length).toBeLessThan(400)
    expect(result.message).not.toMatch(/\bat .*:\d+:\d+|valibot|SyntaxError|Unexpected token|undefined|\[object/i)

    expect(platform.storage.dump()).toEqual(storedBefore)
    expect(platform.storage.writeKeys()).toHaveLength(writesBefore)
    expect(game.runtime.getSnapshot().state).toBe(stateBefore)
    expect(game.runtime.isRunning()).toBe(true)
    expect(({} as Json).polluted).toBeUndefined()
  })

  it('every refusal ends with how to fix it, and repeats nothing the sender wrote or the library said (WCAG 3.3.1, 3.3.3)', () => {
    const attack = '<script>alert(1)</script>'
    const inputs = [
      reseal(
        good,
        () => {},
        (e) => (e.savedAt = attack),
      ),
      reseal(
        good,
        () => {},
        (e) => (e.extra = attack),
      ),
      reseal(good, (p) => (p.cash = '-1')),
      reseal(good, (p) => (p.clicks = attack)),
      reseal(
        good,
        () => {},
        (e) => (e.schemaVersion = 99),
      ),
      reseal(
        good,
        () => {},
        (e) => (e.checksum = 'crc32:00000000'),
      ),
      'SC1:not*base64*at*all',
      'not a save',
    ]
    for (const input of inputs) {
      const result = prepareImport(core, config, input, () => undefined)
      expect(result.ok).toBe(false)
      if (result.ok) continue
      expect(result.message).not.toMatch(/Invalid|Expected|received|script|alert/i)
      expect(result.message).toMatch(/Export it again from the other game|Copy the whole code again/)
    }
  })

  it('a game version of this build is one the save format accepts, or every autosave would fail', () => {
    expect(() =>
      core.save.encode(core.initialState(1), { gameVersion: GAME_VERSION, savedAt: 1, highWater: 1 }),
    ).not.toThrow()
  })

  it('shows the cause and a fix, not only the fact (WCAG 3.3.3)', () => {
    const result = prepareImport(core, config, 'SC1:not*base64*at*all', () => undefined)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.message).toMatch(/copy|export|whole|again/i)
  })

  it('a thrown fault that is not a SaveError still gives a plain message', () => {
    const broken = {
      ...core,
      save: {
        ...core.save,
        importText: () => {
          throw new TypeError('secret internals at x.ts:1:2')
        },
      },
    }
    const result = prepareImport(broken as unknown as typeof core, config, friend, () => undefined)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.message).not.toMatch(/secret|x\.ts/)
  })
})

describe('commit into a running game (AC 3)', () => {
  it('backs up the replaced game to backup 1 first, then writes the imported game to current', async () => {
    const platform = platformAt()
    await seed(platform, stateWith(100))
    const game = await ready(platform)
    const live = toNumber(game.runtime.getSnapshot().state.cash)
    const keysBefore = platform.storage.writeKeys().length

    const result = await commitToGame(game, prepared(friend), platform, vi.fn())

    expect(result).toEqual({ ok: true })
    const keys = platform.storage.writeKeys().slice(keysBefore)
    expect(keys.indexOf(SAVE_KEYS.backups[0])).toBeGreaterThanOrEqual(0)
    expect(keys.indexOf(SAVE_KEYS.backups[0])).toBeLessThan(keys.lastIndexOf(SAVE_KEYS.current))
    expect(keys.at(-1)).toBe(SAVE_KEYS.current)
    expect(cashIn(platform, SAVE_KEYS.backups[0])).toBeCloseTo(live, 6)
    expect(cashIn(platform, SAVE_KEYS.current)).toBe(777)
    const imported = core.save.decode(platform.storage.dump()[SAVE_KEYS.current]!)
    // Written now, so backup spacing is normal; the imported game's own highWater is kept for the absence.
    expect(imported.meta.savedAt).toBe(T0)
    expect(imported.meta.highWater).toBe(T0 - 3 * DAY)
    expect(game.runtime.isRunning()).toBe(false)
  })

  it('shifts a backup that already sat in backup 1 down to backup 2, so two games are kept', async () => {
    const platform = platformAt()
    await seed(platform, stateWith(100))
    const store = createSaveStore({ storage: platform.storage, save: core.save, gameVersion: '0.1.0' })
    await store.load()
    // Eleven minutes on: current moves into backup 1 at this write.
    await store.write(stateWith(200), { savedAt: T0 + 11 * 60_000, highWater: T0 + 11 * 60_000 })
    expect([cashIn(platform, SAVE_KEYS.backups[0]), cashIn(platform, SAVE_KEYS.current)]).toEqual([100, 200])
    platform.clock.setWall(T0 + 12 * 60_000)
    const game = await ready(platform)
    const live = toNumber(game.runtime.getSnapshot().state.cash)
    await commitToGame(game, prepared(friend), platform, vi.fn())
    expect(cashIn(platform, SAVE_KEYS.backups[0])).toBeCloseTo(live, 6)
    expect(cashIn(platform, SAVE_KEYS.backups[1])).toBe(100)
    expect(cashIn(platform, SAVE_KEYS.current)).toBe(777)
  })

  it('credits no offline time for an imported highWater that is not believable, as for any save (the clock guard)', async () => {
    const platform = platformAt()
    const odd = core.save.exportText(stateWith(777, 9), { gameVersion: '0.1.0', savedAt: 1, highWater: 1 })
    const game = await ready(platform)
    await commitToGame(game, prepared(odd), platform, vi.fn())
    const offered: unknown[] = []
    const next = await bootGame({
      core,
      platform,
      gameVersion: '0.1.0',
      seed: 7,
      reportError: vi.fn(),
      beforeStart: (runtime) => void runtime.onWelcomeBack((summary) => offered.push(summary)),
    })
    expect(next.status).toBe('ready')
    expect(offered).toHaveLength(0)
  })

  it('a later boot loads the imported game, with its absence settled by the normal load path', async () => {
    const platform = platformAt()
    await seed(platform, stateWith(100))
    const game = await ready(platform)
    await commitToGame(game, prepared(friend), platform, vi.fn())
    const next = await ready(platform)
    expect(next.restoredFrom).toBeNull()
    expect(next.runtime.getSnapshot().state.owned['bun-tray']).toBe(9)
    expect(toNumber(next.runtime.getSnapshot().state.cash)).toBeGreaterThan(777)
  })

  it('keeps the replaced game in a backup through the autosaves that follow, not just in backup 1', async () => {
    const platform = platformAt()
    await seed(platform, stateWith(100))
    const game = await ready(platform)
    const live = toNumber(game.runtime.getSnapshot().state.cash)
    await commitToGame(game, prepared(friend), platform, vi.fn())
    const next = await ready(platform)
    for (let i = 0; i < 8; i++) {
      platform.clock.advance(30_000)
      platform.frames.tick(platform.clock.monotonicNow())
      platform.timers.fire()
      await Promise.resolve()
    }
    expect(next.runtime.isRunning()).toBe(true)
    const held = SAVE_KEYS.backups.map((key) => (key in platform.storage.dump() ? cashIn(platform, key) : undefined))
    expect(held.some((cash) => cash !== undefined && Math.abs(cash - live) < 1e-6)).toBe(true)
  })

  it('does not stop the game or write anything when the backup cannot be stored', async () => {
    const platform = platformAt()
    await seed(platform, stateWith(100))
    const game = await ready(platform)
    const before = platform.storage.dump()
    platform.storage.failWrites(new Error('quota'))
    const result = await commitToGame(game, prepared(friend), platform, vi.fn())
    platform.storage.failWrites(undefined)
    expect(result).toMatchObject({ ok: false, stage: 'backup', retired: false })
    if (!result.ok) expect(result.message).toMatch(/free some space/i)
    expect(platform.storage.dump()).toEqual(before)
    expect(game.runtime.isRunning()).toBe(true)
  })

  it('stops, writing nothing, when the game is not running so no backup can be taken', async () => {
    const platform = platformAt()
    await seed(platform, stateWith(100))
    const game = await ready(platform)
    game.runtime.stop()
    const before = platform.storage.dump()
    const result = await commitToGame(game, prepared(friend), platform, vi.fn())
    expect(result).toMatchObject({ ok: false, stage: 'backup', retired: false })
    if (!result.ok) expect(result.message).toMatch(/reload/i)
    expect(platform.storage.dump()).toEqual(before)
  })

  it('reports a failed write of the imported game after the game was stopped, with current still the backed-up game', async () => {
    const platform = platformAt()
    await seed(platform, stateWith(100))
    const game = await ready(platform)
    platform.storage.failAfter(2)
    const result = await commitToGame(game, prepared(friend), platform, vi.fn())
    platform.storage.failAfter(undefined)
    expect(result).toMatchObject({ ok: false, stage: 'write', retired: true })
    if (!result.ok) expect(result.message).toMatch(/reload/i)
    expect(cashIn(platform, SAVE_KEYS.current)).toBeLessThan(777)
    expect(cashIn(platform, SAVE_KEYS.backups[0])).toBeLessThan(777)
    expect(game.runtime.isRunning()).toBe(false)
  })

  it('says what went wrong in each case: a state that cannot be written, a store that is full, a game that has stopped', async () => {
    const platform = platformAt()
    await seed(platform, stateWith(100))
    const game = await ready(platform)
    const messageOf = async (over: Partial<BootReady['autosave']>) => {
      const result = await commitToGame(
        { ...game, autosave: { ...game.autosave, ...over } },
        prepared(friend),
        platform,
        vi.fn(),
      )
      expect(result).toMatchObject({ ok: false, stage: 'backup', retired: false })
      return result.ok ? '' : result.message
    }
    const rejected = await messageOf({ saveNow: () => Promise.reject(new Error('cannot encode')) })
    const full = await messageOf({ saveNow: () => Promise.resolve({ ok: false, failedKeys: ['sc:save:current'] }) })
    const halted = await messageOf({ saveNow: () => Promise.resolve({ ok: false, failedKeys: [] }) })
    expect(full).toMatch(/free some space/i)
    expect(full).not.toMatch(/reload/i)
    expect(halted).toMatch(/reload/i)
    expect(halted).not.toMatch(/free some space/i)
    expect(rejected).toMatch(/reload/i)
    expect(rejected).not.toMatch(/free some space/i)
    expect(new Set([rejected, full, halted]).size).toBe(3)
    for (const message of [rejected, full, halted]) expect(message).not.toMatch(/has not been changed/i)
    expect(game.runtime.isRunning()).toBe(true)
  })

  it('stops the autosave before writing, so no later save puts the old game over the imported one', async () => {
    const platform = platformAt()
    await seed(platform, stateWith(100))
    const game = await ready(platform)
    expect(platform.timers.pending()).toBeGreaterThan(0)
    await commitToGame(game, prepared(friend), platform, vi.fn())
    expect(platform.timers.pending()).toBe(0)
    const written = platform.storage.writeKeys().length
    const imported = platform.storage.dump()[SAVE_KEYS.current]
    platform.clock.advance(60_000)
    platform.lifecycle.hide()
    platform.lifecycle.pageHide()
    platform.timers.fire()
    expect(platform.storage.dump()[SAVE_KEYS.current]).toBe(imported)
    expect(platform.storage.writeKeys()).toHaveLength(written)
  })

  it('leaves the raw settings value byte-identical (owner decision OD3b; Story 7.6 repeats it with real settings)', async () => {
    const platform = platformAt()
    await seed(platform, stateWith(100))
    await platform.storage.write(SETTINGS, SETTINGS_RAW)
    const game = await ready(platform)
    await commitToGame(game, prepared(friend), platform, vi.fn())
    expect(platform.storage.dump()[SETTINGS]).toBe(SETTINGS_RAW)
    expect(platform.storage.writeKeys().filter((k) => k === SETTINGS)).toHaveLength(1)
    const failedScreen = platformAt()
    await failedScreen.storage.write(SAVE_KEYS.current, 'not a save')
    await failedScreen.storage.write(SETTINGS, SETTINGS_RAW)
    await commitToFailed(await failed(failedScreen), prepared(friend), failedScreen, vi.fn())
    expect(failedScreen.storage.dump()[SETTINGS]).toBe(SETTINGS_RAW)
  })

  // Owner decision OD3b: Story 7.4 pinned the raw key; with real settings the value must also still read back as chosen.
  it('leaves real settings byte-identical and still reading as chosen, on both routes (Story 7.6)', async () => {
    const chosen: Settings = {
      numberFormat: 'logarithmic',
      buyAmount: 100,
      reducedMotion: true,
      sound: false,
      relaxedTiming: true,
      keyboardShortcuts: false,
    }
    const raw = serializeSettings(chosen)
    expect(raw).not.toBe('')
    const platform = platformAt()
    await seed(platform, stateWith(100))
    await platform.storage.write(SETTINGS, raw)
    const game = await ready(platform)
    await expect(commitToGame(game, prepared(friend), platform, vi.fn())).resolves.toEqual({ ok: true })
    expect(platform.storage.dump()[SETTINGS]).toBe(raw)
    await expect(readSettings(platform.storage)).resolves.toEqual(chosen)
    expect(platform.storage.writeKeys().filter((k) => k === SETTINGS)).toHaveLength(1)

    const failedScreen = platformAt()
    await failedScreen.storage.write(SAVE_KEYS.current, 'not a save')
    await failedScreen.storage.write(SETTINGS, raw)
    await expect(commitToFailed(await failed(failedScreen), prepared(friend), failedScreen, vi.fn())).resolves.toEqual({
      ok: true,
    })
    expect(failedScreen.storage.dump()[SETTINGS]).toBe(raw)
    await expect(readSettings(failedScreen.storage)).resolves.toEqual(chosen)
  })

  it('does not read the settings key either', async () => {
    const platform = platformAt()
    await seed(platform, stateWith(100))
    const reads: string[] = []
    const read = platform.storage.read
    platform.storage.read = (key) => {
      reads.push(key)
      return read(key)
    }
    const game = await ready(platform)
    reads.length = 0
    await commitToGame(game, prepared(friend), platform, vi.fn())
    expect(reads).not.toContain(SETTINGS)
  })
})

describe('the all-keys-failed screen (AC 6)', () => {
  it('imports through the same pipeline: the imported game replaces the damaged current and boots next', async () => {
    const platform = platformAt()
    await platform.storage.write(SAVE_KEYS.current, 'not a save')
    await platform.storage.write(SAVE_KEYS.backups[1], '{"format":"sausage-clicker-sa')
    const screen = await failed(platform)
    expect(screen.store).toBeDefined()
    const result = await commitToFailed(screen, prepared(friend), platform, vi.fn())
    expect(result).toEqual({ ok: true })
    expect(cashIn(platform, SAVE_KEYS.current)).toBe(777)
    const next = await ready(platform)
    expect(next.runtime.getSnapshot().state.owned['bun-tray']).toBe(9)
  })

  it('writes nothing for an invalid import, so the damaged keys stay as they were', async () => {
    const platform = platformAt()
    await platform.storage.write(SAVE_KEYS.current, 'not a save')
    await failed(platform)
    const before = platform.storage.dump()
    const result = prepareImport(
      core,
      config,
      reseal(friendJson, (p) => (p.cash = '-9')),
      () => undefined,
    )
    expect(result.ok).toBe(false)
    expect(platform.storage.dump()).toEqual(before)
  })

  it('reports a failed write and leaves the screen as it was', async () => {
    const platform = platformAt()
    await platform.storage.write(SAVE_KEYS.current, 'not a save')
    const screen = await failed(platform)
    platform.storage.failWrites(new Error('quota'))
    const result = await commitToFailed(screen, prepared(friend), platform, vi.fn())
    platform.storage.failWrites(undefined)
    expect(result).toMatchObject({ ok: false, stage: 'write', retired: false })
    expect(platform.storage.dump()[SAVE_KEYS.current]).toBe('not a save')
  })
})

describe('a rejection inside an import commit reaches the problems log', () => {
  const problemsLog = () => {
    const problems = createProblems({ redraw: () => undefined })
    return { problems, report: (error: unknown) => problems.record(error) }
  }

  it('a backup that rejects is reported, with the result unchanged', async () => {
    const platform = platformAt()
    await seed(platform, stateWith(100))
    const game = await ready(platform)
    const { problems, report } = problemsLog()
    const result = await commitToGame(
      { ...game, autosave: { ...game.autosave, saveNow: () => Promise.reject(new TypeError('cannot encode')) } },
      prepared(friend),
      platform,
      report,
    )
    expect(result).toMatchObject({ ok: false, stage: 'backup', retired: false })
    expect(problems.errors()).toEqual(['TypeError: cannot encode'])
  })

  it('a write that rejects after the game was stopped is reported, with the result unchanged', async () => {
    const platform = platformAt()
    await seed(platform, stateWith(100))
    const game = await ready(platform)
    const { problems, report } = problemsLog()
    const result = await commitToGame(
      { ...game, store: { ...game.store, write: () => Promise.reject(new RangeError('state is not finite')) } },
      prepared(friend),
      platform,
      report,
    )
    expect(result).toMatchObject({ ok: false, stage: 'write', retired: true })
    expect(problems.errors()).toEqual(['RangeError: state is not finite'])
  })

  it('a write that rejects on the all-keys-failed screen is reported too, scrubbed and with no stack', async () => {
    const platform = platformAt()
    await platform.storage.write(SAVE_KEYS.current, 'not a save')
    const screen = await failed(platform)
    const { problems, report } = problemsLog()
    const error = new Error('cannot write /home/someone/save.json for someone@example.test')
    const result = await commitToFailed(
      { store: { ...screen.store, write: () => Promise.reject(error) } },
      prepared(friend),
      platform,
      report,
    )
    expect(result).toMatchObject({ ok: false, stage: 'write', retired: false })
    expect(problems.errors()).toEqual(['Error: cannot write [path] for [address]'])
  })

  it('a commit that works, and one that fails in the ordinary way, report nothing', async () => {
    const platform = platformAt()
    await seed(platform, stateWith(100))
    const game = await ready(platform)
    const report = vi.fn()
    await commitToGame(game, prepared(friend), platform, report)
    const other = platformAt()
    await other.storage.write(SAVE_KEYS.current, 'not a save')
    const screen = await failed(other)
    other.storage.failWrites(new Error('quota'))
    await commitToFailed(screen, prepared(friend), other, report)
    expect(report).not.toHaveBeenCalled()
  })
})

// Story 10.1 (post-epic 7 carry): an unexpected throw while checking an import reaches the diagnostics, and a refusal does not.
describe('prepareImport reporting', () => {
  it('reports a throw that is not a SaveError, and still returns the plain message', () => {
    const boom = new TypeError('library fault')
    const broken = {
      ...core,
      save: {
        ...core.save,
        importText: () => {
          throw boom
        },
      },
    } as unknown as typeof core
    const reportError = vi.fn()
    const result = prepareImport(broken, config, 'SC1:anything', reportError)
    expect(result.ok).toBe(false)
    expect(reportError).toHaveBeenCalledWith(boom)
  })

  it('does not report an ordinary refusal of a bad save', () => {
    const reportError = vi.fn()
    const result = prepareImport(core, config, 'SC1:not*base64*at*all', reportError)
    expect(result.ok).toBe(false)
    expect(reportError).not.toHaveBeenCalled()
  })
})
