// Story 7.6, AC 1 and 2: the state behind the settings screen, with a fake store and no DOM.
import { describe, expect, it, vi } from 'vitest'
import { createMemoryPlatform } from '../platform/index.ts'
import { createSettingsController } from './settings-controller.ts'
import { DEFAULT_SETTINGS, SETTINGS_KEY, createSettingsStore } from './settings.ts'

const setup = (over: { bulk?: boolean; failWrites?: boolean } = {}) => {
  const platform = createMemoryPlatform()
  if (over.failWrites === true) platform.storage.failWrites(new Error('quota'))
  const store = createSettingsStore({
    storage: platform.storage,
    initial: DEFAULT_SETTINGS,
    balance: { RELAXED_TIME_SCALE: 2 },
    reportError: vi.fn(),
  })
  const redraw = vi.fn()
  const controller = createSettingsController({ store, bulkBuyUnlocked: () => over.bulk ?? false, redraw })
  return { platform, store, redraw, controller }
}
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('settings props (AC 1)', () => {
  it('carry the stored values, the relaxed multiplier and one example per format', () => {
    const { controller } = setup()
    const props = controller.props()
    expect(props.settings).toEqual(DEFAULT_SETTINGS)
    expect(props.relaxedScale).toBe(2)
    expect(props.examples).toEqual({ named: '1.23 million', scientific: '1.23e6', logarithmic: 'e6.09' })
    expect(props.notice).toBeNull()
  })

  it('say whether bulk-buy is unlocked (Story 8.5 supplies the value)', () => {
    expect(setup({ bulk: false }).controller.props().bulkBuyUnlocked).toBe(false)
    expect(setup({ bulk: true }).controller.props().bulkBuyUnlocked).toBe(true)
  })
})

describe('changing a setting (AC 2)', () => {
  it('stores each one at sc:settings and redraws', async () => {
    const { platform, controller, redraw } = setup()
    const props = controller.props()
    props.onNumberFormat('scientific')
    props.onReducedMotion(true)
    props.onSound(false)
    props.onTiming('wait')
    props.onKeyboardShortcuts(false)
    props.onBuyAmount('max')
    await flush()
    expect(redraw).toHaveBeenCalled()
    expect(controller.props().settings).toEqual({
      numberFormat: 'scientific',
      buyAmount: 'max',
      reducedMotion: true,
      sound: false,
      timing: 'wait',
      keyboardShortcuts: false,
    })
    expect(JSON.parse(platform.storage.dump()[SETTINGS_KEY]!)).toMatchObject({ version: 2, numberFormat: 'scientific' })
  })

  it('reads a buy amount that arrives as text from a form control', async () => {
    const { controller } = setup()
    controller.props().onBuyAmount('100')
    await flush()
    expect(controller.props().settings.buyAmount).toBe(100)
  })

  it('refuses a format that is not one of the three', async () => {
    const { controller, platform } = setup()
    controller.props().onNumberFormat('roman')
    controller.props().onBuyAmount('7')
    await flush()
    expect(controller.props().settings).toEqual(DEFAULT_SETTINGS)
    expect(platform.storage.writeKeys()).toEqual([])
  })

  it('says a setting will not last when it could not be stored, and clears that when one is', async () => {
    const { controller, platform } = setup({ failWrites: true })
    controller.props().onReducedMotion(true)
    await flush()
    expect(controller.props().settings.reducedMotion).toBe(true)
    expect(controller.props().notice).toMatch(/could not be saved on this device/i)
    expect(controller.props().notice).toMatch(/until you close|until you reload|this visit/i)
    platform.storage.failWrites(undefined)
    controller.props().onSound(false)
    await flush()
    expect(controller.props().notice).toBeNull()
  })
})

describe('a refused value', () => {
  it('does not say storage is full or blocked', async () => {
    const { store, controller } = setup()
    vi.spyOn(store, 'set').mockResolvedValue('refused')
    controller.props().onSound(false)
    await flush()
    expect(controller.props().notice).toBeNull()
  })
})

describe('cycling the buy amount from the keyboard (Story 10.4, AC 1)', () => {
  it('goes x1, x10, x100, Max and back to x1, stores each and redraws, once bulk-buy is unlocked', async () => {
    const { controller, store, platform, redraw } = setup({ bulk: true })
    const seen: unknown[] = []
    for (let i = 0; i < 5; i++) {
      seen.push(controller.cycleBuyAmount())
      await flush()
    }
    expect(seen).toEqual([10, 100, 'max', 1, 10])
    expect(store.get().buyAmount).toBe(10)
    expect(JSON.parse(platform.storage.dump()[SETTINGS_KEY]!)).toMatchObject({ buyAmount: 10 })
    expect(redraw).toHaveBeenCalled()
  })

  it('does nothing while bulk-buy is locked: the stored amount is kept', async () => {
    const { controller, store, platform } = setup({ bulk: false })
    await store.set({ buyAmount: 100 })
    expect(controller.cycleBuyAmount()).toBeNull()
    await flush()
    expect(store.get().buyAmount).toBe(100)
    expect(JSON.parse(platform.storage.dump()[SETTINGS_KEY]!)).toMatchObject({ buyAmount: 100 })
  })

  it('goes on from a value the screen shows after a change in the Settings tab', async () => {
    const { controller, store } = setup({ bulk: true })
    controller.props().onBuyAmount('100')
    await flush()
    expect(controller.cycleBuyAmount()).toBe('max')
    expect(store.get().buyAmount).toBe('max')
  })
})

describe('the settings notice (Story 10.6, AC 3)', () => {
  it('counts a second failed write as a new message, so the same words are announced again', async () => {
    const { controller } = setup({ failWrites: true })
    controller.props().onSound(false)
    await flush()
    const first = controller.props().noticeSeq!
    expect(controller.props().notice).toMatch(/could not be saved/)
    controller.props().onSound(true)
    await flush()
    expect(controller.props().notice).toMatch(/could not be saved/)
    expect(controller.props().noticeSeq!).toBeGreaterThan(first)
  })
})
