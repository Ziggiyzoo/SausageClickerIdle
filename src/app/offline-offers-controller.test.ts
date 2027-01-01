// Story 9.6: the welcome-back and before-you-go offers play Sausage Catch. The controller turns the runtime's state into what the
// offers component shows and announces, asks the core to open a session, opens the host in claim mode with that session's seed,
// and hands the finished score to the core, never a band. WCAG 2.2.1 (no timer), 2.4.3 (focus), 4.1.3 (polite announcements).
import { describe, expect, it, vi } from 'vitest'
import { ZERO, fromNumber, toNumber } from '../core/big/index.ts'
import type { Action, GameState, OfflineSummary } from '../core/index.ts'
import type { RegistryEntry } from '../minigames/registry.ts'
import type { Snapshot } from '../runtime/store.ts'
import { TABS } from '../ui/tabs.ts'
import type { MiniGameController, OpenOptions } from './minigame-controller.ts'
import { createCore } from '../core/index.ts'
import { claimThrough } from '../core/state/claim-by-band.testing.ts'
import { config } from '../data/index.ts'
import { format } from '../ui/format/index.ts'
import { createOfflineOffersController, offerFigures } from './offline-offers-controller.ts'

type Patch = Partial<
  Pick<GameState, 'welcomeBack' | 'beforeYouGo' | 'offlineSession' | 'customer' | 'time' | 'minigameReadyAt' | 'shares'>
>
const summary = (cash: number, extra: Partial<OfflineSummary> = {}): OfflineSummary => ({
  awaySeconds: 8 * 3600,
  creditedSeconds: 8 * 3600,
  cashEarned: fromNumber(cash),
  capped: false,
  sharesEarned: ZERO,
  rate: 0.5,
  shareBefore: 0,
  shareAfter: 0,
  departureEvent: null,
  boostCashEarned: ZERO,
  boostSharesEarned: ZERO,
  ...extra,
})
const offer = (cash = 5000, claimed = false, bonus: number | null = null, extra: Partial<OfflineSummary> = {}) => ({
  summary: summary(cash, extra),
  claimed,
  bonus: bonus === null ? null : fromNumber(bonus),
})
const snapshot = (patch: Patch): Snapshot => ({
  state: {
    welcomeBack: null,
    beforeYouGo: null,
    offlineSession: null,
    customer: null,
    time: 100,
    minigameReadyAt: 0,
    shares: ZERO,
    ...patch,
  } as unknown as GameState,
  derived: {} as Snapshot['derived'],
})
const ENTRY = { name: 'Sausage Catch', game: { id: 'sausage-catch' } } as unknown as RegistryEntry
const SESSION = { route: 'welcomeBack', gameId: 'sausage-catch', seed: 4242 } as const
const BALANCE = {
  OFFLINE_CAP_HOURS: 8,
  OFFLINE_RATE: 0.5,
  BEFORE_YOU_GO_CAP_HOURS: 4,
  BEFORE_YOU_GO_RATE: 0.25,
  MINIGAME_REWARD_CAP: 0.8,
}

const named = (cash: Parameters<typeof format>[0]) => format(cash, { numberFormat: 'named' })
const setup = (
  first: Patch = { welcomeBack: offer() },
  formatCash: typeof named = (cash) => String(toNumber(cash)),
) => {
  let current = snapshot(first)
  const listeners = new Set<() => void>()
  const store = {
    getSnapshot: () => current,
    subscribe: (l: () => void) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
  }
  const set = (patch: Patch) => {
    current = snapshot({ ...current.state, ...patch } as Patch)
    for (const l of [...listeners]) l()
  }
  // What the runtime does with an action, as far as the controller can tell: a test says what the next dispatch leaves behind.
  const next: { patch: Patch | null } = { patch: null }
  const dispatch = vi.fn<(action: Action) => void>(() => {
    if (next.patch !== null) set(next.patch)
  })
  const redraw = vi.fn()
  const focusRegion = vi.fn()
  const focusPlay = vi.fn()
  const openListeners = new Set<(open: boolean) => void>()
  let isOpen = false
  const options: { current: OpenOptions | null } = { current: null }
  const miniGame = {
    isOpen: () => isOpen,
    open: vi.fn((_entry: RegistryEntry, opts: OpenOptions) => {
      isOpen = true
      options.current = opts
      for (const l of [...openListeners]) l(true)
    }),
    close: vi.fn(() => {
      if (!isOpen) return
      isOpen = false
      for (const l of [...openListeners]) l(false)
      options.current?.returnFocus?.()
    }),
    onOpenChange: (l: (open: boolean) => void) => {
      openListeners.add(l)
      return () => void openListeners.delete(l)
    },
  }
  const controller = createOfflineOffersController({
    store,
    dispatch,
    redraw,
    focusRegion,
    focusPlay,
    balance: BALANCE,
    topFraction: 1,
    miniGame: miniGame as unknown as Pick<MiniGameController, 'isOpen' | 'open' | 'close' | 'onOpenChange'>,
    game: ENTRY,
    formatCash,
    bandOf: (_gameId, score) => (score >= 16 ? 'good' : 'bad'),
  })
  return {
    controller,
    dispatch,
    redraw,
    focusRegion,
    focusPlay,
    set,
    next,
    miniGame,
    options,
    listeners,
    current: () => current.state,
  }
}
const CHANGED = 'Your offer changed while the game was open. Sausage Catch closed and nothing was paid.'
const FRESH = 'Welcome back. You were away 8 hours and earned 9000 Cash. Play Sausage Catch to claim up to 7200 more.'
const SPEND = 'Spend your Shares on Franchise upgrades in the Shares tab.'
const actions = (dispatch: { mock: { calls: unknown[][] } }) => dispatch.mock.calls.map((c) => c[0])

describe('the welcome-back offer (Story 9.6, AC 1)', () => {
  it('says what was earned and what Sausage Catch can add, with a native button to play', () => {
    const { controller } = setup()
    expect(controller.props().welcomeBack).toMatchObject({
      text: 'Welcome back. You were away 8 hours and earned 5000 Cash. Play Sausage Catch to claim up to 4000 more.',
      label: 'Play Sausage Catch to claim the welcome-back bonus',
      canPlay: true,
    })
  })

  it('says how much counted when the absence was capped', () => {
    const { controller } = setup({ welcomeBack: offer(5000, false, null, { awaySeconds: 20 * 3600, capped: true }) })
    expect(controller.props().welcomeBack!.text).toContain('You were away 20 hours')
    expect(controller.props().welcomeBack!.text).toContain('Only the first 8 hours counted.')
  })

  it('shows nothing when there is no offer', () => {
    expect(setup({ welcomeBack: null }).controller.props().welcomeBack).toBeNull()
  })

  it('shows what was claimed, with no button, once the offer is taken', () => {
    const { controller } = setup({ welcomeBack: offer(5000, true, 3200) })
    expect(controller.props().welcomeBack).toMatchObject({
      text: 'Welcome back. You were away 8 hours and earned 5000 Cash. You claimed 3200 more with Sausage Catch.',
      canPlay: false,
    })
  })

  it('says there is nothing to claim for an offer that earned no Cash, and offers no game (owner decision OD10)', () => {
    const { controller } = setup({ welcomeBack: offer(0) })
    expect(controller.props().welcomeBack).toMatchObject({
      text: 'Welcome back. You were away 8 hours, but earned no Cash, so there is nothing to claim.',
      canPlay: false,
    })
  })

  it('asks the core to open a session, then opens the host in claim mode with the session seed and a way back for focus', () => {
    const { controller, dispatch, next, miniGame, options, focusRegion } = setup()
    next.patch = { offlineSession: SESSION }
    controller.props().welcomeBack!.onPlay()
    expect(actions(dispatch)).toEqual([{ type: 'startOfflineGame', route: 'welcomeBack', gameId: 'sausage-catch' }])
    expect(miniGame.open).toHaveBeenCalledTimes(1)
    expect(miniGame.open.mock.calls[0]![0]).toBe(ENTRY)
    expect(options.current).toMatchObject({ seed: 4242, rewards: 'claim' })
    options.current!.returnFocus!()
    expect(focusRegion).toHaveBeenCalledWith('welcomeBack')
  })

  // Story 10.3: the before-you-go offer is in the Upgrades tab, so focus returns to its own panel, not the welcome-back one.
  it('hands the route to the focus function when the game for the before-you-go boost closes', () => {
    const { controller, next, options, focusRegion } = setup()
    next.patch = { offlineSession: { ...SESSION, route: 'beforeYouGo' } }
    controller.props().beforeYouGo.onPlay()
    options.current!.returnFocus!()
    expect(focusRegion).toHaveBeenCalledWith('beforeYouGo')
  })

  it('hands the finished score to the core as a game and a score, never a band, and announces what was paid', () => {
    const { controller, dispatch, next, options, miniGame, current } = setup()
    next.patch = { offlineSession: SESSION }
    controller.props().welcomeBack!.onPlay()
    next.patch = { offlineSession: null, welcomeBack: offer(5000, true, 3200), minigameReadyAt: 280 }
    ;(options.current as { onClaim: (c: { gameId: string; score: number }) => void }).onClaim({
      gameId: 'sausage-catch',
      score: 18,
    })
    expect(actions(dispatch).at(-1)).toEqual({ type: 'claimOfflineGame', gameId: 'sausage-catch', score: 18 })
    expect(Object.keys(actions(dispatch).at(-1) as object)).not.toContain('band')
    // The host closes after the handler; the session is already gone, so nothing more is dispatched.
    miniGame.close()
    expect(dispatch).toHaveBeenCalledTimes(2)
    expect(controller.props().announcement).toBe(
      'Sausage Catch (good, score 18): you claimed 3200 more Cash from your welcome-back.',
    )
    expect(current().welcomeBack!.claimed).toBe(true)
  })
})

describe('the refusals of the welcome-back route, by what the core left behind (Story 9.6)', () => {
  const refused = (patch: Patch) => {
    const harness = setup()
    harness.next.patch = patch
    harness.controller.props().welcomeBack!.onPlay()
    return harness
  }

  it.each<[string, Patch, string]>([
    ['the cooldown', { minigameReadyAt: 137.2 }, 'Sausage Catch is resting. Try again in 38 seconds.'],
    ['one second left', { minigameReadyAt: 100.4 }, 'Sausage Catch is resting. Try again in 1 second.'],
    ['a claimed offer', { welcomeBack: offer(5000, true, 100) }, 'The welcome-back bonus is already claimed.'],
    ['an empty offer', { welcomeBack: offer(0) }, 'Your welcome-back earned no Cash, so there is nothing to claim.'],
    ['no offer', { welcomeBack: null }, 'There is no welcome-back offer to claim.'],
    [
      'a customer game',
      {
        customer: {
          type: 'food-critic',
          arrivedAt: 1,
          leavesAt: 9,
          session: { gameId: 'x', seed: 1, remaining: 3 },
        } as never,
      },
      'Finish the customer’s game first.',
    ],
  ])('announces %s and opens no game', (_name, patch, text) => {
    const { controller, miniGame, dispatch } = refused(patch)
    expect(controller.props().announcement).toBe(text)
    expect(miniGame.open).not.toHaveBeenCalled()
    expect(actions(dispatch)).toHaveLength(1)
  })
})

describe('offers arriving and changing (WCAG 4.1.3)', () => {
  it('announces a welcome-back offer already pending when the shell is built, once the screen has drawn (`start`)', () => {
    const { controller } = setup()
    controller.start()
    expect(controller.props().announcement).toBe(controller.props().welcomeBack!.text)
  })

  it('announces a welcome-back that arrives, once, and asks for a redraw', () => {
    const { controller, set, redraw } = setup({ welcomeBack: null })
    expect(controller.props().announcement).toBe('')
    set({ welcomeBack: offer(2500) })
    expect(controller.props().announcement).toBe(
      'Welcome back. You were away 8 hours and earned 2500 Cash. Play Sausage Catch to claim up to 2000 more.',
    )
    expect(redraw).toHaveBeenCalled()
  })

  it('redraws, without announcing, when a boost starts to wait or is spent', () => {
    const { controller, set, redraw } = setup({ welcomeBack: null })
    set({ beforeYouGo: { band: 'ok', fraction: 0.6 } })
    expect(redraw).toHaveBeenCalledTimes(1)
    expect(controller.props().announcement).toBe('')
    set({ beforeYouGo: null })
    expect(redraw).toHaveBeenCalledTimes(2)
  })

  it('does not redraw for a change that leaves the offers as they were', () => {
    const { set, redraw } = setup()
    set({ time: 120 })
    expect(redraw).not.toHaveBeenCalled()
  })
})

describe('a claim the core did not pay, though the session is gone (review: a settle inside the claim)', () => {
  it.each<[string, Patch, string]>([
    ['the offer was replaced by a fresh one', { offlineSession: null, welcomeBack: offer(9000) }, FRESH],
    ['the offer is gone', { offlineSession: null, welcomeBack: null }, ''],
  ])('announces that nothing was paid, and does not throw, when %s', (_name, gone, fresh) => {
    const { controller, next, options, miniGame } = setup()
    next.patch = { offlineSession: SESSION }
    controller.props().welcomeBack!.onPlay()
    next.patch = gone
    expect(() =>
      (options.current as { onClaim: (c: { gameId: string; score: number }) => void }).onClaim({
        gameId: 'sausage-catch',
        score: 30,
      }),
    ).not.toThrow()
    miniGame.close()
    expect(controller.props().announcement).toBe(`${CHANGED} ${fresh}`.trim())
  })

  it('does the same on the boost route, where no boost came to wait', () => {
    const { controller, next, options, miniGame } = setup({ welcomeBack: null })
    next.patch = { offlineSession: { ...SESSION, route: 'beforeYouGo' } }
    controller.props().beforeYouGo.onPlay()
    next.patch = { offlineSession: null }
    expect(() =>
      (options.current as { onClaim: (c: { gameId: string; score: number }) => void }).onClaim({
        gameId: 'sausage-catch',
        score: 30,
      }),
    ).not.toThrow()
    miniGame.close()
    expect(controller.props().announcement).toBe(
      'Your offer changed while the game was open. Sausage Catch closed and nothing was paid.',
    )
  })
})

describe('a start while a game is already open', () => {
  it('asks for nothing and says to finish the open game, so the host never opens on another route’s session', () => {
    const { controller, dispatch, miniGame } = setup({ welcomeBack: offer(), offlineSession: SESSION })
    controller.props().welcomeBack!.onPlay()
    expect(dispatch).not.toHaveBeenCalled()
    expect(miniGame.open).not.toHaveBeenCalled()
    expect(controller.props().announcement).toBe('Finish the game that is open first.')
  })
})

describe('the figures the shell quotes come from the shipped config (review: the main.ts wiring)', () => {
  it('quotes what the shipped core pays at the top band, for both offers', () => {
    const core = createCore(config)
    const top = config.minigames[0]!.bands.at(-1)!
    const figures = offerFigures(config.balance, config.minigames, 'sausage-catch')
    expect(figures.topFraction).toBe(top.bandFraction)
    const earning = { ...core.initialState(1), owned: { 'bun-tray': 30 } }
    const back = core.settleOffline(earning, 3600).state
    // What the core really pays for a perfect score is what "up to" says.
    const paid = claimThrough(core, back, 'welcomeBack', top.id).state.welcomeBack!.bonus!
    const snapshot = { state: back, derived: {} } as unknown as Snapshot
    const controller = createOfflineOffersController({
      store: { getSnapshot: () => snapshot, subscribe: () => () => {} },
      dispatch: () => {},
      redraw: () => {},
      focusRegion: () => {},
      focusPlay: () => {},
      ...figures,
      miniGame: { isOpen: () => false, open: () => {}, close: () => {}, onOpenChange: () => () => {} },
      game: ENTRY,
      formatCash: (cash) => format(cash, { numberFormat: 'scientific' }),
      bandOf: (gameId, score) => core.bands.resolveBand(gameId, score),
    })
    const offers = controller.props()
    expect(offers.welcomeBack!.text).toContain(`claim up to ${format(paid, { numberFormat: 'scientific' })} more.`)
    // The boost line: what the shipped balance gives at the top band (0.8 of 0.25 on 0.5, and 0.8 of 4 h on 8 h).
    const boosted = claimThrough(core, core.initialState(1), 'beforeYouGo', top.id).state
    const d = core.derive(boosted, core.context())
    expect(offers.beforeYouGo.text).toContain(
      `At best you earn ${Number((d.offlineRate * 100).toFixed(2))}% of your income for up to ${Number((d.offlineCapSeconds / 3600).toFixed(2))} hours, instead of 50% for 8 hours.`,
    )
  })
})

describe('the before-you-go offer (Story 9.6, AC 2)', () => {
  it('is always on offer when no boost waits, with the best it can earn against the plain rate', () => {
    const { controller } = setup({ welcomeBack: null })
    expect(controller.props().beforeYouGo).toMatchObject({
      text: 'Before you go: play Sausage Catch to lift what you earn while you are away, by your score. At best you earn 70% of your income for up to 11.2 hours, instead of 50% for 8 hours. It counts for your next absence only.',
      label: 'Play Sausage Catch for a before-you-go boost',
      canPlay: true,
    })
  })

  it('says a boost is waiting, from its band, and offers no second one', () => {
    const { controller } = setup({ welcomeBack: null, beforeYouGo: { band: 'good', fraction: 0.8 } })
    expect(controller.props().beforeYouGo).toMatchObject({
      text: 'Your before-you-go boost is waiting for your next absence: 66% of your income for up to 10.56 hours.',
      canPlay: false,
    })
  })

  it('opens the session on the boost route, and claims with a score', () => {
    const { controller, dispatch, next, options, miniGame } = setup({ welcomeBack: null })
    next.patch = { offlineSession: { ...SESSION, route: 'beforeYouGo' } }
    controller.props().beforeYouGo.onPlay()
    expect(actions(dispatch)).toEqual([{ type: 'startOfflineGame', route: 'beforeYouGo', gameId: 'sausage-catch' }])
    next.patch = { offlineSession: null, beforeYouGo: { band: 'good', fraction: 0.8 }, minigameReadyAt: 280 }
    ;(options.current as { onClaim: (c: { gameId: string; score: number }) => void }).onClaim({
      gameId: 'sausage-catch',
      score: 20,
    })
    expect(actions(dispatch).at(-1)).toEqual({ type: 'claimOfflineGame', gameId: 'sausage-catch', score: 20 })
    miniGame.close()
    expect(controller.props().announcement).toBe(
      'Sausage Catch (good, score 20): your next absence will earn 66% of your income for up to 10.56 hours.',
    )
  })

  it.each<[string, Patch, string]>([
    ['the cooldown', { minigameReadyAt: 160 }, 'Sausage Catch is resting. Try again in 60 seconds.'],
    [
      'a boost already waiting',
      { beforeYouGo: { band: 'ok', fraction: 0.6 } },
      'A before-you-go boost is already waiting for your next absence.',
    ],
  ])('announces %s and opens no game', (_name, patch, text) => {
    const { controller, next, miniGame } = setup({ welcomeBack: null })
    next.patch = patch
    controller.props().beforeYouGo.onPlay()
    expect(controller.props().announcement).toBe(text)
    expect(miniGame.open).not.toHaveBeenCalled()
  })
})

describe('closing, and the game being taken away (Story 9.6)', () => {
  it('closing unfinished ends the session, pays nothing and says so, and the offer is still there', () => {
    const { controller, dispatch, next, miniGame, set } = setup()
    next.patch = { offlineSession: SESSION }
    controller.props().welcomeBack!.onPlay()
    next.patch = null
    // The core still holds the session when the host closes.
    miniGame.close()
    expect(actions(dispatch).at(-1)).toEqual({ type: 'endOfflineGame' })
    set({ offlineSession: null })
    expect(controller.props().announcement).toBe('Sausage Catch closed. Nothing was paid.')
    expect(controller.props().welcomeBack!.canPlay).toBe(true)
  })

  it('hides the buttons while the game is open, so nothing is pressed under it', () => {
    const { controller, next } = setup()
    expect(controller.props().playing).toBe(false)
    next.patch = { offlineSession: SESSION }
    controller.props().welcomeBack!.onPlay()
    expect(controller.props().playing).toBe(true)
  })

  it('closes the host unpaid, and says why, when the session is taken away (a settle while it was open)', () => {
    const { controller, next, miniGame, set } = setup()
    next.patch = { offlineSession: SESSION }
    controller.props().welcomeBack!.onPlay()
    set({ offlineSession: null, welcomeBack: offer(9000) })
    expect(miniGame.close).toHaveBeenCalled()
    // The new offer's figures are read out too (WCAG 4.1.3): the player never saw them.
    expect(controller.props().announcement).toBe(`${CHANGED} ${FRESH}`)
  })

  it('announces the event and updates spend guidance when a settle replaces the open offer', () => {
    const { controller, next, miniGame, set } = setup({ welcomeBack: offer() }, named)
    next.patch = { offlineSession: SESSION }
    controller.props().welcomeBack!.onPlay()
    const replacement = offer(9000, false, null, {
      shareBefore: 0.5,
      departureEvent: { id: 'rush', name: 'Fish Friday rush', shareAtDeparture: 0.475, cashPercent: null },
    })
    set({ offlineSession: null, welcomeBack: replacement, shares: fromNumber(0.02) })
    expect(miniGame.close).toHaveBeenCalledOnce()
    const offerText = controller.props().welcomeBack!.text
    const eventLine =
      'Rival event when you left: Fish Friday rush, which ended while you were away. Market share when you left: −2.5 points, not counted in the figures above.'
    const announcement = `${CHANGED} ${offerText} ${eventLine}`
    expect(controller.props().announcement).toBe(`${announcement} ${SPEND}`)
    set({ shares: fromNumber(0.009) })
    expect(controller.props().announcement).toBe(announcement)
    set({ shares: fromNumber(0.02) })
    expect(controller.props().announcement).toBe(`${announcement} ${SPEND}`)
  })

  it('does not read out an offer the player already had, when only a boost session is taken away', () => {
    const { controller, next, miniGame, set } = setup()
    next.patch = { offlineSession: { ...SESSION, route: 'beforeYouGo' } }
    controller.props().beforeYouGo.onPlay()
    set({ offlineSession: null })
    expect(miniGame.close).toHaveBeenCalled()
    expect(controller.props().announcement).toBe(CHANGED)
  })

  it('says only that it changed when the offer is gone, with no figures to read', () => {
    const { controller, next, miniGame, set } = setup()
    next.patch = { offlineSession: SESSION }
    controller.props().welcomeBack!.onPlay()
    set({ offlineSession: null, welcomeBack: null })
    expect(miniGame.close).toHaveBeenCalled()
    expect(controller.props().announcement).toBe(CHANGED)
  })

  it('announces a claim the core refused (the cooldown started meanwhile) and leaves the offer to try again', () => {
    const { controller, next, options, miniGame, set } = setup()
    next.patch = { offlineSession: SESSION }
    controller.props().welcomeBack!.onPlay()
    next.patch = { minigameReadyAt: 130 }
    ;(options.current as { onClaim: (c: { gameId: string; score: number }) => void }).onClaim({
      gameId: 'sausage-catch',
      score: 30,
    })
    miniGame.close()
    set({ offlineSession: null })
    expect(controller.props().announcement).toBe('Sausage Catch is resting. Try again in 30 seconds. Nothing was paid.')
  })

  it('ends the core session and rethrows when the host will not open, so the offer is not left held', () => {
    const { controller, dispatch, next, miniGame } = setup()
    miniGame.open.mockImplementationOnce(() => {
      throw new Error('a mini-game session is already open')
    })
    next.patch = { offlineSession: SESSION }
    expect(() => controller.props().welcomeBack!.onPlay()).toThrow(/already open/)
    expect(actions(dispatch).at(-1)).toEqual({ type: 'endOfflineGame' })
    expect(controller.props().announcement).toBe('Sausage Catch could not open. Nothing was paid.')
  })

  it('ignores a session that is not its own: the customer’s game opening and closing says nothing here', () => {
    const { controller, dispatch, miniGame } = setup({ welcomeBack: null })
    miniGame.open(ENTRY, { seed: 1, rewards: 'claim', onClaim: () => {} })
    miniGame.close()
    expect(dispatch).not.toHaveBeenCalled()
    expect(controller.props().announcement).toBe('')
  })
})

// Story 10.1 (spec-9-1 carry): a second mount replaces the controller, so the first must stop listening to the store.
describe('dispose', () => {
  it('removes its store subscription, so a replaced controller no longer redraws', () => {
    const { controller, listeners, set, redraw } = setup()
    expect(listeners.size).toBe(1)
    controller.dispose()
    expect(listeners.size).toBe(0)
    redraw.mockClear()
    set({ welcomeBack: null })
    expect(redraw).not.toHaveBeenCalled()
  })
})

// Story 10.5: the welcome-back dialog's own lines and offers. The dialog reads the state's record, so a screen drawn late (or
// after a missed listener) still shows it; Close dismisses the record through the core and puts focus back on the play area.
describe('the welcome-back dialog (Story 10.5, AC 1 and 2)', () => {
  const detailed = (extra: Partial<OfflineSummary> = {}) =>
    offer(5000, false, null, {
      awaySeconds: 20 * 3600,
      creditedSeconds: 8 * 3600,
      capped: true,
      sharesEarned: fromNumber(40),
      shareBefore: 0.62,
      shareAfter: 0.58,
      ...extra,
    })

  it('is absent without a record', () => {
    expect(setup({ welcomeBack: null }).controller.props().dialog).toBeNull()
  })

  it('names the time away, the credited time, whether the cap was hit, the Cash and Shares, and the share before and after', () => {
    const { controller } = setup({ welcomeBack: detailed() })
    expect(controller.props().dialog!.lines).toEqual([
      'You were away 20 hours.',
      'Time credited: 8 hours.',
      'The offline cap was hit, so only the first 8 hours counted.',
      'Cash earned: 5000.',
      'Shares earned: 40.',
      'Your market share was 62% when you left and is 58% now, so the rival pulled ahead by 4 points.',
    ])
  })

  it('says the cap was not hit when all of the absence counted', () => {
    const { controller } = setup({ welcomeBack: detailed({ awaySeconds: 3600, creditedSeconds: 3600, capped: false }) })
    const lines = controller.props().dialog!.lines
    expect(lines.slice(0, 3)).toEqual([
      'You were away 1 hour.',
      'Time credited: 1 hour.',
      'The offline cap was not hit.',
    ])
  })

  it('says what the before-you-go boost added, in Cash and in Shares, and says nothing when none was spent', () => {
    const boosted = setup({
      welcomeBack: detailed({ boostCashEarned: fromNumber(800), boostSharesEarned: fromNumber(5) }),
    })
    expect(boosted.controller.props().dialog!.lines).toContain('Your before-you-go boost added 800 Cash and 5 Shares.')
    const plain = setup({ welcomeBack: detailed() })
    expect(plain.controller.props().dialog!.lines.join(' ')).not.toContain('boost added')
  })

  // The line is drawn when either half is above zero, and prints the other half as 0.
  it.each<[string, number, number, string]>([
    ['Cash only', 800, 0, 'Your before-you-go boost added 800 Cash and 0 Shares.'],
    ['Shares only', 0, 5, 'Your before-you-go boost added 0 Cash and 5 Shares.'],
  ])('says what the boost added when it added %s', (_name, cash, shares, line) => {
    const { controller } = setup({
      welcomeBack: detailed({ boostCashEarned: fromNumber(cash), boostSharesEarned: fromNumber(shares) }),
    })
    expect(controller.props().dialog!.lines).toContain(line)
  })

  // The sentence is built from the figures as printed, so it can never say "was 50% and is still 49.99%", or a negative gain.
  it.each<[string, number, number, string]>([
    [
      'a true gap under a printed hundredth that still prints two figures',
      0.49996,
      0.49994,
      'was 50% when you left and is 49.99% now, so the rival pulled ahead by 0.01 points',
    ],
    [
      'a gap of one printed hundredth',
      0.5,
      0.4999,
      'was 50% when you left and is 49.99% now, so the rival pulled ahead by 0.01 points',
    ],
    [
      'figures that print the same, though the true gap is not nothing',
      0.50004,
      0.50001,
      'was 50% when you left and is still 50%, so the rival did not pull ahead',
    ],
    ['a share that rose, which the core never lets happen', 0.4, 0.45, 'is still 45%, so the rival did not pull ahead'],
  ])('reads the share line from the printed figures: %s', (_name, before, after, words) => {
    const { controller } = setup({ welcomeBack: detailed({ shareBefore: before, shareAfter: after }) })
    expect(controller.props().dialog!.lines.at(-1)).toContain(words)
    expect(controller.props().dialog!.lines.at(-1)).not.toMatch(/-\d/)
  })

  it('says the rival did not pull ahead when the share did not fall', () => {
    const { controller } = setup({ welcomeBack: detailed({ shareBefore: 0.5, shareAfter: 0.5 }) })
    expect(controller.props().dialog!.lines.at(-1)).toContain('and is still 50%, so the rival did not pull ahead')
  })

  it('says a one-point loss in the singular', () => {
    const { controller } = setup({ welcomeBack: detailed({ shareBefore: 0.51, shareAfter: 0.5 }) })
    expect(controller.props().dialog!.lines.at(-1)).toContain('pulled ahead by 1 point.')
  })

  it('offers the x2 without repeating the summary, and a button to play it', () => {
    const { controller } = setup({ welcomeBack: detailed() })
    expect(controller.props().dialog!.offer).toMatchObject({
      text: 'Play Sausage Catch to claim up to 4000 more Cash. Closing this window gives it up.',
      label: 'Play Sausage Catch to claim the welcome-back bonus',
      canPlay: true,
    })
  })

  it('shows what was claimed, with no button, once the x2 is taken, and the record stays until Close', () => {
    const { controller } = setup({ welcomeBack: offer(5000, true, 3200) })
    expect(controller.props().dialog!.offer).toMatchObject({
      text: 'You claimed 3200 more Cash with Sausage Catch.',
      canPlay: false,
    })
  })

  it('says there is nothing to claim for a welcome-back that earned no Cash', () => {
    const { controller } = setup({ welcomeBack: offer(0) })
    expect(controller.props().dialog!.offer).toMatchObject({
      text: 'Your welcome-back earned no Cash, so there is nothing to claim.',
      canPlay: false,
    })
  })

  it('offers the before-you-go boost too, and says it counts for the next absence only', () => {
    const { controller } = setup()
    expect(controller.props().dialog!.boost).toMatchObject({
      label: 'Play Sausage Catch for a before-you-go boost',
      canPlay: true,
    })
    expect(controller.props().dialog!.boost.text).toContain('It counts for your next absence only.')
  })

  it('says a waiting boost is waiting, and offers no second one', () => {
    const { controller } = setup({ welcomeBack: offer(), beforeYouGo: { band: 'good', fraction: 0.8 } })
    expect(controller.props().dialog!.boost).toMatchObject({ canPlay: false })
    expect(controller.props().dialog!.boost.text).toContain('Your before-you-go boost is waiting')
  })

  it('says Sausage Catch is resting while the shared cooldown runs, on both offers, before anything is pressed', () => {
    const { controller } = setup({ welcomeBack: offer(), time: 100, minigameReadyAt: 160 })
    // The wait itself is text the Play button is described by, ticking once a second (Story 10.6, AC 5).
    const resting = 'Sausage Catch is resting. Try again in 60 seconds.'
    expect(controller.props().dialog!.offer.cooldown).toBe(resting)
    expect(controller.props().dialog!.boost.cooldown).toBe(resting)
    const ready = setup({ welcomeBack: offer(), time: 100, minigameReadyAt: 100 })
    expect(ready.controller.props().dialog!.offer.cooldown).toBe('')
  })

  it('says the game is open while a session is open', () => {
    const { controller } = setup({ welcomeBack: offer(), offlineSession: SESSION })
    expect(controller.props().dialog!.playing).toBe(true)
    expect(setup().controller.props().dialog!.playing).toBe(false)
  })

  it('plays the x2 from the dialog and sends focus back to the dialog when the game closes', () => {
    const { controller, next, options, focusRegion } = setup()
    next.patch = { offlineSession: SESSION }
    controller.props().dialog!.offer.onPlay()
    options.current!.returnFocus!()
    expect(focusRegion).toHaveBeenCalledWith('welcomeBack', 'dialog')
  })

  it('plays the boost from the dialog and sends focus back to the dialog, not the Upgrades panel', () => {
    const { controller, next, options, focusRegion } = setup()
    next.patch = { offlineSession: { ...SESSION, route: 'beforeYouGo' } }
    controller.props().dialog!.boost.onPlay()
    options.current!.returnFocus!()
    expect(focusRegion).toHaveBeenCalledWith('beforeYouGo', 'dialog')
  })

  it('Close dismisses the record through the core, redraws, and puts focus on the play area', () => {
    const { controller, dispatch, next, redraw, focusPlay } = setup()
    next.patch = { welcomeBack: null }
    controller.props().dialog!.onClose()
    expect(actions(dispatch)).toEqual([{ type: 'dismissWelcomeBack' }])
    expect(redraw).toHaveBeenCalled()
    expect(focusPlay).toHaveBeenCalledTimes(1)
    expect(controller.props().dialog).toBeNull()
  })

  it('clears the arrival announcement when Close succeeds, so the offer it quoted is not left on the page', () => {
    const { controller, next } = setup()
    controller.start()
    expect(controller.props().announcement).toContain('Welcome back.')
    next.patch = { welcomeBack: null }
    controller.props().dialog!.onClose()
    expect(controller.props().announcement).toBe('')
  })

  it('says it could not close when the core refused for a reason that is not an open game, and leaves the dialog', () => {
    const { controller, next, focusPlay } = setup()
    next.patch = null
    controller.props().dialog!.onClose()
    expect(controller.props().announcement).toBe('The welcome-back could not be closed.')
    expect(focusPlay).not.toHaveBeenCalled()
    expect(controller.props().dialog).not.toBeNull()
  })

  it('says to finish the open game when Close is pressed while it is open, and moves nothing', () => {
    const { controller, next, focusPlay, redraw } = setup({ welcomeBack: offer(), offlineSession: SESSION })
    next.patch = null
    controller.props().dialog!.onClose()
    expect(controller.props().announcement).toBe('Finish the game that is open first.')
    expect(focusPlay).not.toHaveBeenCalled()
    expect(redraw).toHaveBeenCalled()
    expect(controller.props().dialog).not.toBeNull()
  })
})

describe('the play catch branch (spec-9-6, Story 10.5)', () => {
  it('does not close a game it did not open when its own host will not open', () => {
    const { controller, dispatch, next, miniGame } = setup()
    // A debug test game holds the host, so the offer's own open throws.
    miniGame.open(ENTRY, { seed: 1, rewards: 'claim', onClaim: () => {} })
    miniGame.open.mockImplementationOnce(() => {
      next.patch = { offlineSession: null }
      throw new Error('a mini-game session is already open')
    })
    next.patch = { offlineSession: SESSION }
    expect(() => controller.props().welcomeBack!.onPlay()).toThrow(/already open/)
    expect(actions(dispatch).at(-1)).toEqual({ type: 'endOfflineGame' })
    expect(miniGame.close).not.toHaveBeenCalled()
    expect(controller.props().announcement).toBe('Sausage Catch could not open. Nothing was paid.')
  })
})

// Story 10.6: regions start empty, an identical message is a new message, the cooldown is text before Play is pressed.
describe('messages and the cooldown (Story 10.6, AC 3 and 5)', () => {
  it('says nothing for an offer already pending at construction until `start` is called (AC 3)', () => {
    const { controller, redraw } = setup()
    expect(controller.props().announcement).toBe('')
    controller.start()
    expect(controller.props().announcement).toBe(FRESH.replace('9000', '5000').replace('7200', '4000'))
    expect(redraw).toHaveBeenCalled()
  })

  it('says nothing at start when there is no pending offer', () => {
    const { controller } = setup({ welcomeBack: null })
    controller.start()
    expect(controller.props().announcement).toBe('')
  })

  it('counts an identical refusal as a new message (AC 3)', () => {
    const { controller, set } = setup({ welcomeBack: null, time: 100, minigameReadyAt: 130 })
    controller.props().beforeYouGo.onPlay()
    const first = controller.props().announcementSeq!
    const said = controller.props().announcement
    expect(said).toMatch(/resting/)
    set({ time: 100 })
    controller.props().beforeYouGo.onPlay()
    expect(controller.props().announcement).toBe(said)
    expect(controller.props().announcementSeq!).toBeGreaterThan(first)
  })

  it('shows the wait as text on every offer a Play button is drawn for, and nothing when the game is ready (AC 5)', () => {
    const { controller, set } = setup({ welcomeBack: offer(), time: 100, minigameReadyAt: 130 })
    const wait = 'Sausage Catch is resting. Try again in 30 seconds.'
    const props = controller.props()
    expect(props.welcomeBack!.cooldown).toBe(wait)
    expect(props.beforeYouGo.cooldown).toBe(wait)
    expect(props.dialog!.offer.cooldown).toBe(wait)
    expect(props.dialog!.boost.cooldown).toBe(wait)
    set({ time: 130 })
    expect(controller.props().welcomeBack!.cooldown).toBe('')
    expect(controller.props().dialog!.boost.cooldown).toBe('')
  })

  it('redraws when the wait changes by a second, and not for an unrelated tick', () => {
    const { set, redraw } = setup({ welcomeBack: offer(), time: 100, minigameReadyAt: 130 })
    const base = redraw.mock.calls.length
    set({ time: 100.3 })
    expect(redraw.mock.calls.length).toBe(base)
    set({ time: 101.1 })
    expect(redraw.mock.calls.length).toBe(base + 1)
  })

  it('sends the offer played from the dialog back to the dialog, and a refusal that removes the button too (AC 4)', () => {
    const { controller, focusRegion, next } = setup({ welcomeBack: offer() })
    // A boost already waits by the time the press reaches the core: the offer, and its button, are gone.
    next.patch = { beforeYouGo: { band: 'good', fraction: 0.8 } }
    controller.props().dialog!.boost.onPlay()
    expect(focusRegion).toHaveBeenCalledWith('beforeYouGo', 'dialog')
  })
})

describe('a refused press when the offer is gone (Story 10.6, AC 4)', () => {
  it('does not throw when the welcome-back record vanished before the press reached the core, and returns focus', () => {
    const { controller, focusRegion, next } = setup({ welcomeBack: offer() })
    next.patch = { welcomeBack: null }
    expect(() => controller.props().dialog!.offer.onPlay()).not.toThrow()
    expect(focusRegion).toHaveBeenCalledWith('welcomeBack', 'dialog')
  })
})

// Issue 152 (OD6): a qualifying absence that earned Shares and no Cash makes no record, so the shell is told by the runtime and
// shows an informational notice. It lives in the controller, never in the state: Close and Escape dispatch nothing.
const sharesOnly = (extra: Partial<OfflineSummary> = {}): OfflineSummary =>
  summary(0, {
    awaySeconds: 2 * 3600,
    creditedSeconds: 2 * 3600,
    sharesEarned: fromNumber(97.2),
    ...extra,
  })

describe('the Shares-only notice (issue 152, AC 4 and 5)', () => {
  const NOTICE_LINES = [
    'You were away 2 hours.',
    'Time credited: 2 hours.',
    'The offline cap was not hit.',
    'Shares earned: 97.2.',
    'Your market share was 0% when you left and is still 0%, so the rival did not pull ahead.',
    SPEND,
    'You earned no Cash, so there is no x2 to claim.',
  ]
  const SAID =
    'Welcome back. You were away 2 hours and earned 97.2 Shares, but no Cash, so there is no x2 to claim. Spend your Shares on Franchise upgrades in the Shares tab.'

  it('shows no notice until one is given, and the record dialog is unchanged', () => {
    const { controller } = setup({ welcomeBack: null })
    expect(controller.props().notice ?? null).toBeNull()
    expect(controller.props().dialog).toBeNull()
  })

  it('lists the time away, the credited time, the cap, the Shares and where to spend them, with no offer to play', () => {
    const { controller } = setup({ welcomeBack: null, shares: fromNumber(97.2) })
    controller.start()
    controller.showNotice(sharesOnly())
    expect(controller.props().notice!.lines).toEqual(NOTICE_LINES)
    expect(controller.props().dialog).toBeNull()
  })

  // Owner decision 2027-01-01 (PR #164): "Cash earned: 0." only repeated the no-x2 line, so the notice drops it; a record's
  // dialog keeps its Cash line.
  it('has no Cash earned line, although the record dialog keeps one', () => {
    const { controller } = setup({ welcomeBack: null })
    controller.start()
    controller.showNotice(sharesOnly())
    expect(controller.props().notice!.lines.filter((line) => line.startsWith('Cash earned'))).toEqual([])
    const record = setup({ welcomeBack: offer(5000) })
    expect(record.controller.props().dialog!.lines).toContain('Cash earned: 5000.')
  })

  it('names the tab Franchise upgrades are bought in by the label the tab bar draws', () => {
    const { controller } = setup({ welcomeBack: null, shares: fromNumber(97.2) })
    controller.start()
    controller.showNotice(sharesOnly())
    const label = TABS.find((tab) => tab.id === 'shares')!.label
    expect(controller.props().notice!.lines).toContain(`Spend your Shares on Franchise upgrades in the ${label} tab.`)
  })

  it('says the cap was hit for a 24 hour absence', () => {
    const { controller } = setup({ welcomeBack: null })
    controller.start()
    controller.showNotice(sharesOnly({ awaySeconds: 24 * 3600, creditedSeconds: 8 * 3600, capped: true }))
    expect(controller.props().notice!.lines).toContain('The offline cap was hit, so only the first 8 hours counted.')
  })

  it('announces a notice that arrives after the first draw once, and asks for a redraw', () => {
    const { controller, redraw } = setup({ welcomeBack: null, shares: fromNumber(97.2) })
    controller.start()
    const seq = controller.props().announcementSeq!
    controller.showNotice(sharesOnly())
    expect(controller.props().announcement).toBe(SAID)
    expect(controller.props().announcementSeq!).toBe(seq + 1)
    expect(redraw).toHaveBeenCalled()
  })

  it('holds a notice given before `start` quiet until `start`, then announces it once and redraws', () => {
    const { controller, redraw } = setup({ welcomeBack: null, shares: fromNumber(97.2) })
    controller.showNotice(sharesOnly())
    expect(controller.props().announcement).toBe('')
    expect(redraw).not.toHaveBeenCalled()
    expect(controller.props().notice!.lines).toEqual(NOTICE_LINES)
    controller.start()
    expect(controller.props().announcement).toBe(SAID)
    expect(controller.props().announcementSeq!).toBe(1)
    expect(redraw).toHaveBeenCalled()
  })

  it('Close dispatches nothing, clears the notice and its announcement, and puts focus on the play area', () => {
    const { controller, dispatch, redraw, focusPlay } = setup({ welcomeBack: null })
    controller.start()
    controller.showNotice(sharesOnly())
    redraw.mockClear()
    controller.props().notice!.onClose()
    expect(dispatch).not.toHaveBeenCalled()
    expect(controller.props().notice ?? null).toBeNull()
    expect(controller.props().announcement).toBe('')
    expect(redraw).toHaveBeenCalled()
    expect(focusPlay).toHaveBeenCalledTimes(1)
  })

  it('lets an older record keep the dialog, and shows the notice after the record is closed', () => {
    const { controller, next, focusPlay, dispatch } = setup({ welcomeBack: offer(), shares: fromNumber(97.2) })
    controller.start()
    const record = controller.props().announcement
    controller.showNotice(sharesOnly())
    expect(controller.props().dialog).not.toBeNull()
    expect(controller.props().notice ?? null).toBeNull()
    expect(controller.props().announcement).toBe(record)
    next.patch = { welcomeBack: null }
    controller.props().dialog!.onClose()
    expect(actions(dispatch)).toEqual([{ type: 'dismissWelcomeBack' }])
    expect(controller.props().notice!.lines).toEqual(NOTICE_LINES)
    expect(controller.props().announcement).toBe(SAID)
    // The notice takes focus when it mounts, as the record's dialog did.
    expect(focusPlay).not.toHaveBeenCalled()
  })

  it('drops a notice when a newer record arrives, so it does not come back after that record closes', () => {
    const { controller, set, next, focusPlay } = setup({ welcomeBack: null })
    controller.start()
    controller.showNotice(sharesOnly())
    set({ welcomeBack: offer(9000) as unknown as GameState['welcomeBack'] })
    expect(controller.props().dialog).not.toBeNull()
    expect(controller.props().announcement).toBe(FRESH)
    next.patch = { welcomeBack: null }
    controller.props().dialog!.onClose()
    expect(controller.props().notice ?? null).toBeNull()
    expect(controller.props().announcement).toBe('')
    expect(focusPlay).toHaveBeenCalledTimes(1)
  })

  it('keeps a notice when the record already on screen is claimed, which is no newer absence', () => {
    const { controller, set } = setup({ welcomeBack: offer(), shares: fromNumber(97.2) })
    controller.start()
    controller.showNotice(sharesOnly())
    set({ welcomeBack: offer(5000, true, 1000) as unknown as GameState['welcomeBack'] })
    set({ welcomeBack: null })
    expect(controller.props().notice!.lines).toEqual(NOTICE_LINES)
  })

  it('is marked as playing while a before-you-go game is open, and not after it ends', () => {
    const { controller, set } = setup({ welcomeBack: null, offlineSession: SESSION })
    controller.start()
    controller.showNotice(sharesOnly())
    expect(controller.props().notice!.playing).toBe(true)
    set({ offlineSession: null })
    expect(controller.props().notice!.playing).toBe(false)
  })

  it('does not announce the notice at `start` when an unclaimed record holds the dialog', () => {
    const { controller } = setup({ welcomeBack: offer() })
    controller.showNotice(sharesOnly())
    controller.start()
    expect(controller.props().announcement).toContain('Welcome back. You were away 8 hours and earned 5000 Cash.')
    expect(controller.props().announcement).not.toContain('Shares')
  })

  it('replaces an undismissed notice with a newer one and announces the newer', () => {
    const { controller } = setup({ welcomeBack: null })
    controller.start()
    controller.showNotice(sharesOnly())
    controller.showNotice(
      sharesOnly({ sharesEarned: fromNumber(388.8), awaySeconds: 8 * 3600, creditedSeconds: 8 * 3600 }),
    )
    expect(controller.props().notice!.lines).toContain('Shares earned: 388.8.')
    expect(controller.props().notice!.lines).toContain('You were away 8 hours.')
    expect(controller.props().announcement).toContain('earned 388.8 Shares')
  })
})

describe('optional welcome-back lines (OD10)', () => {
  const DISCARDED = 'A rival event that was running is not counted in either figure.'
  const withSurface = (surface: 'record' | 'notice', shares: number, extra: Partial<OfflineSummary> = {}) => {
    const harness = setup(
      {
        shares: fromNumber(shares),
        welcomeBack:
          surface === 'record' ? offer(5000, false, null, { sharesEarned: fromNumber(97.2), ...extra }) : null,
      },
      named,
    )
    const { controller } = harness
    controller.start()
    if (surface === 'notice') controller.showNotice(sharesOnly(extra))
    const lines = () => controller.props()[surface === 'record' ? 'dialog' : 'notice']!.lines
    return { ...harness, lines }
  }

  describe.each(['record', 'notice'] as const)('the %s', (surface) => {
    it.each([0, 0.009, 0.02])(
      'gates visible and spoken spend guidance on the current Shares balance (%s)',
      (shares) => {
        const { controller, lines } = withSurface(surface, shares)
        const optional = shares === 0.02 ? [SPEND] : []
        expect.soft(lines().filter((line) => line === SPEND)).toEqual(optional)
        expect.soft(controller.props().announcement.includes(SPEND)).toBe(shares === 0.02)
        expect(lines().join(' ')).not.toContain(DISCARDED)
      },
    )

    it('omits event copy if no event ran', () => {
      const { controller, lines } = withSurface(surface, 0.02)
      for (const text of [lines().join(' '), controller.props().announcement]) {
        expect(text).not.toContain(DISCARDED)
        expect(text).not.toContain('Rival event when you left')
      }
    })

    it('refreshes the displayed and spoken spend line only when the displayed balance crosses zero', () => {
      const { controller, lines, redraw, set } = withSurface(surface, 0.02)
      const initialSeq = controller.props().announcementSeq!
      redraw.mockClear()
      set({ shares: fromNumber(0.04) })
      expect(redraw).not.toHaveBeenCalled()
      expect(controller.props().announcementSeq).toBe(initialSeq)

      set({ shares: fromNumber(0.009) })
      expect(redraw).toHaveBeenCalledTimes(1)
      expect(lines()).not.toContain(SPEND)
      expect(controller.props().announcement).not.toContain(SPEND)
      expect(controller.props().announcementSeq).toBe(initialSeq + 1)

      set({ shares: fromNumber(0.02) })
      expect(redraw).toHaveBeenCalledTimes(2)
      expect(lines()).toContain(SPEND)
      expect(controller.props().announcement).toContain(SPEND)
      expect(controller.props().announcementSeq).toBe(initialSeq + 2)
    })
  })

  it('refreshes the lines without overwriting a refusal in the same status', () => {
    const { controller, lines, set } = withSurface('record', 0)
    controller.props().dialog!.onClose()
    const { announcement, announcementSeq } = controller.props()
    expect(announcement).toBe('The welcome-back could not be closed.')
    set({ shares: fromNumber(0.02) })
    expect(lines()).toContain(SPEND)
    expect(controller.props()).toMatchObject({ announcement, announcementSeq })
  })

  it('uses the current Shares balance when a notice takes over from an older record', () => {
    const { controller, next, set } = withSurface('record', 0.02)
    controller.showNotice(sharesOnly())
    set({ shares: fromNumber(0.009) })
    next.patch = { welcomeBack: null }
    controller.props().dialog!.onClose()
    expect(controller.props().notice!.lines).not.toContain(SPEND)
    expect(controller.props().announcement).toContain('earned 97.2 Shares')
    expect(controller.props().announcement).not.toContain(SPEND)
  })

  const tiny = sharesOnly({ sharesEarned: fromNumber(0.009) })
  it.each(['boot', 'live', 'behind a record'] as const)(
    'suppresses a Shares-only credit that formats to zero (%s)',
    (when) => {
      const holdingRecord = when === 'behind a record'
      const { controller, next, redraw } = setup(
        {
          welcomeBack: holdingRecord ? offer(5000, false, null, { sharesEarned: tiny.sharesEarned }) : null,
          shares: fromNumber(0.02),
        },
        named,
      )
      if (when !== 'boot') controller.start()
      controller.showNotice(tiny)
      if (when === 'boot') controller.start()
      if (holdingRecord) {
        expect(controller.props().dialog!.lines.slice(3, 5)).toEqual(['Cash earned: 5,000.', 'Shares earned: 0.'])
        next.patch = { welcomeBack: null }
        controller.props().dialog!.onClose()
      } else {
        expect.soft(redraw).not.toHaveBeenCalled()
      }
      expect.soft(controller.props().notice).toBeNull()
      expect(controller.props().announcement).toBe('')
    },
  )

  it('keeps an eligible notice and its announcement when a newer tiny credit arrives', () => {
    const { controller, lines } = withSurface('notice', 0.02)
    const { announcement, announcementSeq } = controller.props()
    controller.showNotice(tiny)
    expect(lines()).toContain('Shares earned: 97.2.')
    expect(controller.props()).toMatchObject({ announcement, announcementSeq })
  })

  it.each([
    {
      surface: 'record',
      id: 'rain',
      name: 'Rain shower',
      before: 0.5,
      eventShare: 0.525,
      cash: 12.345,
      effects: 'Cash earned: +12.35%. Market share when you left: +2.5 points',
    },
    {
      surface: 'record',
      id: 'rush',
      name: 'Fish Friday rush',
      before: 0.392,
      eventShare: 0.402,
      cash: null,
      effects: 'Market share when you left: +1 point',
    },
    {
      surface: 'record',
      id: 'rush',
      name: 'Fish Friday rush',
      before: 0.402,
      eventShare: 0.392,
      cash: null,
      effects: 'Market share when you left: −1 point',
    },
    {
      surface: 'record',
      id: 'rain',
      name: 'Rain shower',
      before: 0.5,
      eventShare: 0.475,
      cash: -4.321,
      effects: 'Cash earned: −4.32%. Market share when you left: −2.5 points',
    },
    {
      surface: 'record',
      id: 'rain',
      name: 'Rain shower',
      before: 0.5,
      eventShare: 0.49999,
      cash: -0.001,
      effects: 'Cash earned: −<0.01%. Market share when you left: −<0.01 points',
    },
    {
      surface: 'record',
      id: 'rush',
      name: 'Fish Friday rush',
      before: 0.49994,
      eventShare: 0.49996,
      cash: null,
      effects: 'Market share when you left: +0.01 points',
    },
    {
      surface: 'record',
      id: 'rush',
      name: 'Fish Friday rush',
      before: 0.5,
      eventShare: 0.50001,
      cash: null,
      effects: 'Market share when you left: +<0.01 points',
    },
    {
      surface: 'notice',
      id: 'peas',
      name: 'Free mushy peas promotion',
      before: 0,
      eventShare: 0,
      cash: null,
      effects: 'Market share when you left: 0 points',
    },
    {
      surface: 'notice',
      id: 'rain',
      name: 'Rain shower',
      before: 0,
      eventShare: 0,
      cash: null,
      effects: 'Market share when you left: 0 points',
    },
  ] as const)(
    'names the event and speaks only the applicable signed effects ($surface, $effects)',
    ({ surface, id, name, before, eventShare, cash, effects }) => {
      const { controller, lines } = withSurface(surface, 0.02, {
        shareBefore: before,
        departureEvent: { id, name, shareAtDeparture: eventShare, cashPercent: cash },
      })
      const line = `Rival event when you left: ${name}, which ended while you were away. ${effects}, not counted in the figures above.`
      expect.soft(lines().filter((item) => item.startsWith('Rival event'))).toEqual([line])
      expect(controller.props().announcement).toContain(line)
    },
  )
})
