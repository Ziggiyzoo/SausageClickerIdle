// Story 7.6, AC 5 and ASVS 14.2.3, 16.5.1: what "Copy diagnostics" puts on the clipboard, and the button's state. Against
// in-memory platform and a real runtime, with no browser.
import { describe, expect, it, vi } from 'vitest'
import { fromNumber } from '../core/big/index.ts'
import { tinyConfig } from '../core/config/fixture.ts'
import { SCHEMA_VERSION, createCore } from '../core/index.ts'
import { createMemoryPlatform } from '../platform/index.ts'
import { createRuntime } from '../runtime/index.ts'
import { createBareDiagnostics, createDiagnostics, createDiagnosticsController } from './diagnostics.ts'
import { createProblems } from './problems.ts'
import { DEFAULT_SETTINGS, SETTINGS_KEY, serializeSettings } from './settings.ts'

const core = createCore(tinyConfig())
const T0 = 1_765_470_000_000
const AGENT = 'Mozilla/5.0 (X11; Linux x86_64) TestBrowser/1.0'

const setup = (errors: readonly string[] = []) => {
  const platform = createMemoryPlatform()
  platform.clock.setWall(T0)
  const runtime = createRuntime({ core, platform, seed: 7, reportError: vi.fn() })
  runtime.start()
  const diagnostics = createDiagnostics({
    core,
    runtime,
    platform,
    gameVersion: '0.1.0',
    userAgent: AGENT,
    errors: () => errors,
  })
  return { platform, runtime, diagnostics }
}
const parsed = (text: string) => JSON.parse(text) as Record<string, unknown>

describe('the diagnostics text (AC 5)', () => {
  it('holds exactly the nine fields: the eight of architecture 9.4 and the recent errors', () => {
    const { diagnostics } = setup()
    expect(Object.keys(parsed(diagnostics.text())).sort()).toEqual(
      [
        'configHash',
        'debugUsed',
        'errors',
        'gameVersion',
        'highWater',
        'saveExport',
        'savedAt',
        'schemaVersion',
        'userAgent',
      ].sort(),
    )
  })

  it('gives each field its value', () => {
    const { diagnostics, runtime } = setup()
    const fields = parsed(diagnostics.text())
    expect(fields.gameVersion).toBe('0.1.0')
    expect(fields.schemaVersion).toBe(SCHEMA_VERSION)
    expect(fields.configHash).toBe(core.configHash)
    expect(fields.userAgent).toBe(AGENT)
    expect(fields.debugUsed).toBe(false)
    expect(fields.savedAt).toBe(T0)
    expect(fields.highWater).toBe(runtime.getSaveInput().highWater)
    expect(fields.errors).toEqual([])
  })

  it('carries the save as the same SC1 text the export gives, which imports back to the game', () => {
    const { diagnostics, runtime } = setup()
    const text = parsed(diagnostics.text()).saveExport as string
    expect(text.startsWith('SC1:')).toBe(true)
    const loaded = core.save.importText(text)
    expect(loaded.state.seed).toBe(runtime.getSaveInput().state.seed)
    expect(loaded.meta.savedAt).toBe(T0)
  })

  it('shows debugUsed once the debug hooks have been used', () => {
    const { diagnostics, runtime } = setup()
    runtime.debugHooks!.grantCash(fromNumber(5))
    expect(parsed(diagnostics.text()).debugUsed).toBe(true)
  })

  it('lists the recent errors as messages', () => {
    const { diagnostics } = setup(['Error: kaboom'])
    expect(parsed(diagnostics.text()).errors).toEqual(['Error: kaboom'])
  })

  it('holds no personal data: no settings, no storage keys, no URL, no clock zone', async () => {
    const { diagnostics, platform } = setup()
    await platform.storage.write(SETTINGS_KEY, serializeSettings({ ...DEFAULT_SETTINGS, numberFormat: 'logarithmic' }))
    const text = diagnostics.text()
    expect(text).not.toContain('logarithmic')
    expect(text).not.toContain('numberFormat')
    expect(text).not.toContain('sc:settings')
    expect(text).not.toMatch(/https?:\/\//)
    expect(text).not.toMatch(/timezone|locale|language/i)
  })

  it('holds errors scrubbed of addresses, paths and e-mail addresses when fed from the real log', () => {
    const problems = createProblems({ redraw: vi.fn() })
    problems.record(new Error('Failed https://example.test/a?name=jo at /home/jo/x.ts for jo@example.test'))
    const { diagnostics } = setup(problems.errors())
    const text = diagnostics.text()
    expect(text).toContain('Failed')
    expect(text).not.toMatch(/example\.test|\/home\/jo|name=jo/)
  })

  it('bounds the user agent', () => {
    const platform = createMemoryPlatform()
    platform.clock.setWall(T0)
    const runtime = createRuntime({ core, platform, seed: 7, reportError: vi.fn() })
    runtime.start()
    const diagnostics = createDiagnostics({
      core,
      runtime,
      platform,
      gameVersion: '0.1.0',
      userAgent: 'A'.repeat(5000),
      errors: () => [],
    })
    expect((parsed(diagnostics.text()).userAgent as string).length).toBeLessThanOrEqual(300)
  })
})

describe('the Copy diagnostics button (AC 5)', () => {
  const build = (copy: (text: string) => Promise<void>) => {
    const redraw = vi.fn()
    const diagnostics = { text: vi.fn(() => '{"gameVersion":"0.1.0"}') }
    return { redraw, diagnostics, controller: createDiagnosticsController({ diagnostics, copy, redraw }) }
  }
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

  it('counts a second identical result as a new message, so it is announced again (Story 10.6, AC 3)', async () => {
    const { controller } = build(() => Promise.resolve())
    controller.props().onCopy()
    await flush()
    const first = controller.props().noticeSeq!
    expect(controller.props().notice).toBe('Copied.')
    controller.props().onCopy()
    await flush()
    expect(controller.props().notice).toBe('Copied.')
    expect(controller.props().noticeSeq!).toBeGreaterThan(first)
  })

  it('starts with nothing to say', () => {
    const { controller } = build(() => Promise.resolve())
    expect(controller.props()).toMatchObject({ notice: null, shown: null })
  })

  it('copies the text and says so', async () => {
    const copy = vi.fn(() => Promise.resolve())
    const { controller, redraw } = build(copy)
    controller.props().onCopy()
    await flush()
    expect(copy).toHaveBeenCalledWith('{"gameVersion":"0.1.0"}')
    expect(controller.props().notice).toMatch(/copied/i)
    expect(controller.props().shown).toBeNull()
    expect(redraw).toHaveBeenCalled()
  })

  it('shows the text to copy by hand when the clipboard refuses', async () => {
    const { controller } = build(() => Promise.reject(new Error('denied')))
    controller.props().onCopy()
    await flush()
    expect(controller.props().notice).toMatch(/could not copy/i)
    expect(controller.props().shown).toBe('{"gameVersion":"0.1.0"}')
  })

  it('clears the hand-copy text once a later copy works', async () => {
    const copy = vi.fn().mockRejectedValueOnce(new Error('denied')).mockResolvedValueOnce(undefined)
    const { controller } = build(copy)
    controller.props().onCopy()
    await flush()
    expect(controller.props().shown).not.toBeNull()
    controller.props().onCopy()
    await flush()
    expect(controller.props().shown).toBeNull()
    expect(controller.props().notice).toBe('Copied.')
  })

  it('empties the notice when pressed again, so the same words are announced a second time', async () => {
    const { controller, redraw } = build(() => Promise.resolve())
    controller.props().onCopy()
    await flush()
    redraw.mockClear()
    let noticeAtFirstRedraw: string | null | undefined
    redraw.mockImplementationOnce(() => {
      noticeAtFirstRedraw = controller.props().notice
    })
    controller.props().onCopy()
    expect(noticeAtFirstRedraw).toBeNull()
    await flush()
    expect(controller.props().notice).toBe('Copied.')
  })

  it('says it could not be prepared when the text cannot be made', async () => {
    const { controller, diagnostics } = build(() => Promise.resolve())
    diagnostics.text.mockImplementation(() => {
      throw new Error('bad clock')
    })
    controller.props().onCopy()
    await flush()
    expect(controller.props().notice).toMatch(/could not be prepared/i)
  })
})

// Story 10.1 (7.6 and post-epic 7 carries): the failure screens have no game, so their diagnostics hold no save.
describe('diagnostics without a save', () => {
  it('holds the version, browser and recent errors, and no save or state', () => {
    const text = createBareDiagnostics({
      gameVersion: '0.1.0',
      userAgent: AGENT,
      errors: () => ['Error: storage blocked'],
    }).text()
    const parsed = JSON.parse(text) as Record<string, unknown>
    expect(parsed).toMatchObject({ gameVersion: '0.1.0', schemaVersion: SCHEMA_VERSION, userAgent: AGENT })
    expect(parsed.errors).toEqual(['Error: storage blocked'])
    expect(parsed).not.toHaveProperty('saveExport')
    expect(parsed).not.toHaveProperty('highWater')
    expect(text).not.toMatch(/SC1:/)
  })

  it('says through its controller that the text holds no save, and a controller with a save does not', () => {
    const bare = createBareDiagnostics({ gameVersion: '0.1.0', userAgent: AGENT, errors: () => [] })
    const deps = { diagnostics: bare, copy: vi.fn(), redraw: vi.fn() }
    expect(createDiagnosticsController({ ...deps, includesSave: false }).props().includesSave).toBe(false)
    expect(createDiagnosticsController(deps).props()).not.toHaveProperty('includesSave')
  })
})
