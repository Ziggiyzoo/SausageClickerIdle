// Story 9.1, AC 5 and WCAG 4.1.3: the controller turns the runtime's state into what the customer component shows and
// announces, and sends the dismissal as a core action.
import { describe, expect, it, vi } from 'vitest'
import { fromNumber, sub, toNumber, ZERO } from '../core/big/index.ts'
import type { Big } from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import type { Action, GameState } from '../core/index.ts'
import { config } from '../data/index.ts'
import type { RegistryEntry } from '../minigames/registry.ts'
import { createMemoryPlatform } from '../platform/memory/index.ts'
import { createRuntime } from '../runtime/runtime.ts'
import type { Checkpoint } from '../runtime/runtime.ts'
import type { Snapshot } from '../runtime/store.ts'
import { formatSpoken } from '../ui/format/index.ts'
import { createCustomerController } from './customer-controller.ts'
import type { MiniGameController } from './minigame-controller.ts'
import type { OpenOptions } from './minigame-controller.ts'

type Extra = { time?: number; minigameReadyAt?: number; offlineSession?: GameState['offlineSession']; cashEarned?: Big }
const state = (customer: GameState['customer'], customersServed = 0, extra: Extra = {}): Snapshot => ({
  state: {
    customer,
    customersServed,
    cash: ZERO,
    cashEarned: ZERO,
    time: 100,
    minigameReadyAt: 0,
    offlineSession: null,
    ...extra,
  } as unknown as GameState,
  derived: {} as Snapshot['derived'],
})
const ENTRY = { name: 'Sausage Catch', game: { id: 'sausage-catch' } } as unknown as RegistryEntry

// A stand-in for the mini-game controller: it records what the customer asks of it and lets a test close it.
const setupHost = () => {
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
  return { miniGame, options }
}

const setup = (
  first: GameState['customer'] = null,
  focusRegion: () => void = () => {},
  holdsFocus: () => boolean = () => false,
) => {
  let snapshot = state(first)
  const listeners = new Set<() => void>()
  const checkpointListeners = new Set<(point: Checkpoint) => void>()
  const store = {
    getSnapshot: () => snapshot,
    getSaveInput: () => ({ state: snapshot.state, highWater: null }),
    subscribe: (l: () => void) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    onCheckpoint: (l: (point: Checkpoint) => void) => {
      checkpointListeners.add(l)
      return () => void checkpointListeners.delete(l)
    },
  }
  const checkpoint = (action: Action) => {
    for (const l of [...checkpointListeners]) l({ reason: 'beforeAction', action })
  }
  const beforeAction = vi.fn(checkpoint)
  const dispatch = vi.fn<(action: Action) => void>()
  const redraw = vi.fn()
  const formatCash = vi.fn((amount: Big) => `£${toNumber(amount)}`)
  const { miniGame, options } = setupHost()
  const controller = createCustomerController({
    store,
    dispatch: (action) => {
      beforeAction(action)
      dispatch(action)
    },
    redraw,
    focusRegion,
    holdsFocus,
    rewards: {
      criticMultiplier: 2,
      criticSeconds: 30,
      bulkSeconds: 60,
      bigCriticBest: 4.2,
      bigCriticSeconds: 60,
      bigBulkBestSeconds: 720,
    },
    formatCash,
    miniGame: miniGame as unknown as Pick<MiniGameController, 'isOpen' | 'open' | 'close' | 'onOpenChange'>,
    game: ENTRY,
    reward: (type, _gameId, score) => ({
      band: score >= 16 ? 'good' : 'bad',
      multiplier: type === 'food-critic' ? 3.56 : null,
      seconds: type === 'food-critic' ? 60 : 576,
    }),
  })
  let served = 0
  // `serves`: the move is a serve, which raises the counter the controller checks before announcing a reward.
  const move = (customer: GameState['customer'], serves = false, extra: Extra = {}) => {
    if (serves) served++
    snapshot = state(customer, served, { cashEarned: snapshot.state.cashEarned, ...extra })
    for (const l of [...listeners]) l()
  }
  return {
    controller,
    dispatch,
    checkpoint,
    beforeAction,
    formatCash,
    redraw,
    move,
    miniGame,
    options,
    listeners,
    checkpointListeners,
    redrawn: () => redraw.mock.calls.length,
  }
}
const critic = { type: 'food-critic', arrivedAt: 10, leavesAt: 25 } as const
const bulk = { type: 'bulk-order', arrivedAt: 300, leavesAt: 315 } as const

describe('the customer controller (Story 9.1, AC 5)', () => {
  it('starts with no customer and an empty announcement', () => {
    const { controller } = setup()
    expect(controller.props()).toMatchObject({ customer: null, announcement: '', open: false })
  })

  it('shows an arrival, announces it and asks for a redraw', () => {
    const { controller, redraw, move } = setup()
    move(critic)
    expect(controller.props()).toMatchObject({
      customer: { type: 'food-critic', name: 'Food critic' },
      announcement: 'A Food critic has arrived.',
    })
    expect(redraw).toHaveBeenCalled()
  })

  it('announces the leaving, and clears the customer', () => {
    const { controller, move } = setup()
    move(bulk)
    expect(controller.props().announcement).toBe('A Bulk order has arrived.')
    move(null)
    expect(controller.props()).toMatchObject({ customer: null, announcement: 'The Bulk order has left.' })
  })

  it('announces a customer already present when the shell is built, once the screen has drawn (`start`)', () => {
    const { controller } = setup(critic)
    controller.start()
    expect(controller.props().announcement).toBe('A Food critic has arrived.')
  })

  it('does not redraw for a state change that leaves the customer as it was', () => {
    const { redraw, move } = setup()
    move(critic)
    const calls = redraw.mock.calls.length
    move(critic)
    expect(redraw.mock.calls.length).toBe(calls)
  })

  it('opens the offer line on the customer button, and closes it when the customer goes', () => {
    const { controller, move } = setup(critic)
    controller.props().onOpen()
    expect(controller.props().open).toBe(true)
    controller.props().onOpen()
    expect(controller.props().open).toBe(false)
    controller.props().onOpen()
    move(null)
    expect(controller.props().open).toBe(false)
    move(bulk)
    expect(controller.props().open).toBe(false)
  })

  it('dismisses through a core action', () => {
    const { controller, dispatch } = setup(critic)
    controller.props().onDismiss()
    expect(dispatch).toHaveBeenCalledWith({ type: 'dismissCustomer' })
  })

  it('reads a customer who arrives as the previous one leaves, of the same type, as a new one: the offer line closes and it redraws', () => {
    const { controller, redraw, move } = setup(critic)
    controller.props().onOpen()
    const calls = redraw.mock.calls.length
    move({ ...critic, arrivedAt: 25, leavesAt: 40 })
    expect(redraw.mock.calls.length).toBeGreaterThan(calls)
    expect(controller.props().open).toBe(false)
  })

  it('announces a second customer after the leaving between them', () => {
    const { controller, move } = setup()
    move(critic)
    move(null)
    expect(controller.props().announcement).toBe('The Food critic has left.')
    move({ ...critic, arrivedAt: 400, leavesAt: 415 })
    expect(controller.props().announcement).toBe('A Food critic has arrived.')
  })

  it('moves focus to the customer region after a dismissal, which removes the button that held it', () => {
    const order: string[] = []
    const { controller, dispatch } = setup(critic, () => order.push('focus'))
    dispatch.mockImplementation(() => order.push('dismiss'))
    controller.props().onDismiss()
    expect(order).toEqual(['dismiss', 'focus'])
  })

  it('words the offer from the config: income for a duration, or Cash of seconds of income (Story 9.2)', () => {
    expect(setup(critic).controller.props().offer).toBe('Income x2 for 30 seconds.')
    expect(setup(bulk).controller.props().offer).toBe('Cash worth 60 seconds of your income.')
  })

  it('takes the reward through a core action, announces what was paid, then focuses the region (Story 9.2)', () => {
    const order: string[] = []
    const { controller, dispatch, move } = setup(critic, () => order.push('focus'))
    dispatch.mockImplementation((action) => {
      order.push(action.type)
      move(null, true)
    })
    controller.props().onTake()
    expect(dispatch).toHaveBeenCalledWith({ type: 'serveCustomer' })
    expect(order).toEqual(['serveCustomer', 'focus'])
    expect(controller.props()).toMatchObject({
      customer: null,
      announcement: 'Food critic served: income x2 for 30 seconds.',
    })
  })

  it('announces the Bulk order reward, and the plain leaving for a customer who expires afterwards', () => {
    const { controller, dispatch, move } = setup(bulk)
    dispatch.mockImplementation(() => move(null, true, { cashEarned: fromNumber(120) }))
    controller.props().onTake()
    expect(controller.props().announcement).toBe('Bulk order served: £120 Cash added, worth 60 seconds of your income.')
    move({ ...bulk, arrivedAt: 600, leavesAt: 615 })
    move(null)
    expect(controller.props().announcement).toBe('The Bulk order has left.')
  })

  it('does not keep a stale reward announcement when the serve changed nothing (the customer had gone)', () => {
    const { controller, move } = setup(critic)
    controller.props().onTake()
    move(null)
    expect(controller.props().announcement).toBe('The Food critic has left.')
  })

  it('announces the leaving, not a reward, when the customer expired before the action ran', () => {
    const { controller, dispatch, move } = setup(critic)
    dispatch.mockImplementation(() => move(null))
    controller.props().onTake()
    expect(controller.props().announcement).toBe('The Food critic has left.')
  })
})

const claimWith = (options: { current: OpenOptions | null }, score: number) => {
  const opened = options.current
  if (opened === null || opened.rewards !== 'claim') throw new Error('the host was not opened in claim mode')
  opened.onClaim({ gameId: 'sausage-catch', score })
}
const session = { gameId: 'sausage-catch', seed: 77, remaining: 12 }
const critic2 = { ...critic, session }
const bulk2 = { ...bulk, session }

const core = createCore(config)
const balance = core.config.balance
const score = 22
const freeSeconds = balance.CUSTOMER_BULK_FREE_SECONDS
const claimSeconds = balance.CUSTOMER_BULK_BIG_SECONDS * balance.MINIGAME_REWARD_CAP
const sayCash = (amount: Big) => `£${formatSpoken(amount, { numberFormat: 'named' })}`

const bulkReceipt = (route: 'free' | 'claim', { customersServed = 0, cashEarned = 0, elapsedMs = 0 } = {}) => {
  const platform = createMemoryPlatform()
  const reportError = vi.fn()
  const seeded = core.checkWin({
    ...core.initialState(1),
    owned: { 'bun-tray': 12 },
    customersServed,
    cashEarned: fromNumber(cashEarned),
  })
  const runtime = createRuntime({
    core,
    platform,
    seed: 1,
    state: { ...seeded, customer: { ...bulk, arrivedAt: seeded.time, leavesAt: seeded.time + 15 } },
    reportError,
  })
  const { miniGame, options } = setupHost()
  const bestCritic = core.customerReward('food-critic', ENTRY.game.id, score)
  const controller = createCustomerController({
    store: runtime,
    dispatch: runtime.dispatch,
    redraw: () => {},
    focusRegion: () => {},
    rewards: {
      criticMultiplier: balance.CUSTOMER_CRITIC_FREE_MULTIPLIER,
      criticSeconds: balance.CUSTOMER_CRITIC_FREE_SECONDS,
      bulkSeconds: freeSeconds,
      bigCriticBest: bestCritic.multiplier ?? 1,
      bigCriticSeconds: bestCritic.seconds,
      bigBulkBestSeconds: claimSeconds,
    },
    formatCash: sayCash,
    miniGame,
    game: ENTRY,
    reward: core.customerReward,
  })
  const checkpoints: GameState[] = []
  const actionType = route === 'free' ? 'serveCustomer' : 'claimCustomerGame'
  const off = runtime.onCheckpoint((point) => {
    if (point.reason === 'beforeAction' && point.action.type === actionType) {
      checkpoints.push(runtime.getSaveInput().state)
    }
  })
  try {
    runtime.start()
    if (route === 'claim') controller.props().onPlay()
    const prior = runtime.getSnapshot()
    platform.clock.advance(elapsedMs)
    expect(runtime.getSnapshot()).toBe(prior)

    if (route === 'claim') claimWith(options, score)
    else controller.props().onTake()

    const after = runtime.getSnapshot()
    expect(reportError).not.toHaveBeenCalled()
    expect(checkpoints).toHaveLength(1)
    const before = checkpoints[0]!
    return {
      prior,
      before,
      income: toNumber(core.derive(before, core.context()).incomePerSecond),
      after,
      delta: sub(after.state.cashEarned, before.cashEarned),
      receipt: controller.props().announcement,
    }
  } finally {
    off()
    controller.dispose()
    runtime.stop()
  }
}

describe('Bulk order Cash receipts (fix #148)', () => {
  it('removes subtraction noise from a receipt at £100,000 lifetime Cash', () => {
    const { controller, dispatch, formatCash, move } = setup(bulk)
    formatCash.mockImplementation(sayCash)
    move(bulk, false, { cashEarned: fromNumber(100_000.125) })
    // A £3.03/s cart earns £181.80 from 60 seconds. The accumulated total is a billionth of a pound low.
    dispatch.mockImplementation(() => move(null, true, { cashEarned: fromNumber(100_181.924_999_999) }))

    controller.props().onTake()

    expect(controller.props().announcement).toBe(
      'Bulk order served: £181.8 Cash added, worth 60 seconds of your income.',
    )
  })

  it('reports the grant at £1 trillion lifetime Cash with a small spendable balance', () => {
    // 12 trays at £0.20/s with a 1.25 milestone and four pre-existing bonuses give £3.12/s, times 60.
    const { receipt } = bulkReceipt('free', { cashEarned: 1_000_000_000_000.125 })

    expect(receipt).toBe('Bulk order served: £187.2 Cash added, worth 60 seconds of your income.')
  })

  it('announces a paid serve even when no checkpoint fires', () => {
    const { controller, dispatch, beforeAction, move } = setup(bulk)
    beforeAction.mockImplementationOnce(() => {})
    dispatch.mockImplementation(() => move(null, true, { cashEarned: fromNumber(120) }))

    controller.props().onTake()

    expect(controller.props().announcement).toBe('Bulk order served: £120 Cash added, worth 60 seconds of your income.')
  })

  it('ignores a checkpoint for a different action instance mid-take', () => {
    const { controller, dispatch, beforeAction, checkpoint, move } = setup(bulk)
    beforeAction.mockImplementationOnce((action) => {
      move(bulk, false, { cashEarned: fromNumber(3) })
      checkpoint({ ...action })
    })
    dispatch.mockImplementation(() => move(null, true, { cashEarned: fromNumber(120) }))

    controller.props().onTake()

    expect(controller.props().announcement).toBe('Bulk order served: £120 Cash added, worth 60 seconds of your income.')
  })

  it.each([0, 1_000])('reports the grant when the 25th free serve lifts income (%i ms elapsed)', (elapsedMs) => {
    const { prior, before, income, after, delta, receipt } = bulkReceipt('free', { customersServed: 24, elapsedMs })

    expect(toNumber(sub(before.cashEarned, prior.state.cashEarned))).toBeCloseTo(3.03 * (elapsedMs / 1_000), 8)
    expect(before.achievements).not.toContain('regular-custom')
    expect(after.state.customersServed).toBe(25)
    expect(after.state.achievements).toEqual([...before.achievements, 'regular-custom'])
    expect(toNumber(after.derived.incomePerSecond)).toBeGreaterThan(income)
    expect(toNumber(delta)).toBeCloseTo(income * freeSeconds, 8)
    expect(receipt).toBe('Bulk order served: £181.8 Cash added, worth 60 seconds of your income.')
  })

  it('reports the grant when a claim crosses £1m lifetime Cash', () => {
    const { before, income, after, delta, receipt } = bulkReceipt('claim', { cashEarned: 999_999 })

    expect(before.customer?.session?.gameId).toBe(ENTRY.game.id)
    expect(toNumber(before.cashEarned)).toBeLessThan(1_000_000)
    expect(toNumber(after.state.cashEarned)).toBeGreaterThanOrEqual(1_000_000)
    expect(before.familyCounts['cash-earned'] ?? 0).toBe(0)
    expect(after.state.familyCounts['cash-earned']).toBe(1)
    expect(after.state.customer).toBeNull()
    expect(after.state.customersServed).toBe(before.customersServed + 1)
    expect(toNumber(after.derived.incomePerSecond)).toBeGreaterThan(income)
    expect(toNumber(delta)).toBeCloseTo(income * claimSeconds, 8)
    expect(toNumber(sub(after.state.cash, before.cash))).toBeCloseTo(toNumber(delta), 8)
    expect(after.state.minigameReadyAt).toBe(before.time + balance.MINIGAME_COOLDOWN)
    expect(receipt).toBe(
      'Bulk order served with Sausage Catch (perfect, score 22): £727.2 Cash added, worth 240 seconds of your income.',
    )
  })

  it.each(['free', 'claim'] as const)('reports only the grant without a milestone (%s)', (route) => {
    const { prior, before, income, after, delta, receipt } = bulkReceipt(route, { elapsedMs: 1_000 })
    const seconds = route === 'free' ? freeSeconds : claimSeconds
    const prefix =
      route === 'free' ? 'Bulk order served' : `Bulk order served with Sausage Catch (perfect, score ${score})`

    expect(before.time).toBe(prior.state.time + 1)
    expect(toNumber(sub(before.cashEarned, prior.state.cashEarned))).toBeCloseTo(income, 8)
    expect(income).toBeGreaterThan(0)
    expect(after.state.customersServed).toBe(before.customersServed + 1)
    expect(after.state.achievements).toEqual(before.achievements)
    expect(after.state.familyCounts).toEqual(before.familyCounts)
    expect(toNumber(after.derived.incomePerSecond)).toBe(income)
    expect(toNumber(delta)).toBeCloseTo(income * seconds, 8)
    expect(toNumber(sub(after.state.cash, before.cash))).toBeCloseTo(toNumber(delta), 8)
    expect(after.state.minigameReadyAt).toBe(
      route === 'free' ? before.minigameReadyAt : before.time + balance.MINIGAME_COOLDOWN,
    )
    expect(receipt).toBe(`${prefix}: ${sayCash(delta)} Cash added, worth ${seconds} seconds of your income.`)
  })
})

describe('the bigger reward through Sausage Catch (Story 9.5)', () => {
  it('words the bigger offer from the config', () => {
    expect(setup(critic).controller.props().bigOffer).toBe(
      'Play Sausage Catch for up to income x4.2 for 60 seconds, by your score.',
    )
    expect(setup(bulk).controller.props().bigOffer).toBe(
      'Play Sausage Catch for up to Cash worth 720 seconds of your income, by your score.',
    )
  })

  it('starts through a core action, then opens the host in claim mode with the core seed and a way back for focus', () => {
    const order: string[] = []
    const { controller, dispatch, move, miniGame, options } = setup(critic, () => order.push('focus'))
    dispatch.mockImplementation((action) => {
      order.push(action.type)
      move(critic2)
    })
    controller.props().onPlay()
    expect(dispatch).toHaveBeenCalledWith({ type: 'startCustomerGame', gameId: 'sausage-catch' })
    expect(miniGame.open).toHaveBeenCalledTimes(1)
    expect(miniGame.open.mock.calls[0]![0]).toBe(ENTRY)
    expect(options.current).toMatchObject({ seed: 77, rewards: 'claim' })
    expect(typeof options.current!.returnFocus).toBe('function')
    options.current!.returnFocus!()
    expect(order).toEqual(['startCustomerGame', 'focus'])
  })

  it('shows the customer as playing while its session is open, and not otherwise', () => {
    const { controller, move } = setup(critic)
    expect(controller.props().playing).toBe(false)
    move(critic2)
    expect(controller.props().playing).toBe(true)
  })

  it('does not open the host when the start was refused, and explains a cooldown with the wait', () => {
    const { controller, dispatch, move, miniGame } = setup(critic)
    move(critic, false, { time: 100, minigameReadyAt: 145.2 })
    controller.props().onPlay()
    expect(dispatch).toHaveBeenCalledWith({ type: 'startCustomerGame', gameId: 'sausage-catch' })
    expect(miniGame.open).not.toHaveBeenCalled()
    expect(controller.props().announcement).toBe(
      'Sausage Catch is resting. Try again in 46 seconds. The Food critic is still waiting.',
    )
  })

  it('explains a refused start that is not the cooldown (the customer had gone)', () => {
    const { controller, miniGame } = setup(critic)
    controller.props().onPlay()
    expect(miniGame.open).not.toHaveBeenCalled()
    expect(controller.props().announcement).toBe('Sausage Catch could not start. Nothing was paid.')
  })

  it('says another game is open when the start was refused for it (Story 9.6: one session over the three routes)', () => {
    const { controller, move, miniGame } = setup(critic)
    move(critic, false, {
      offlineSession: { route: 'beforeYouGo', gameId: 'sausage-catch', seed: 1 },
    })
    controller.props().onPlay()
    expect(miniGame.open).not.toHaveBeenCalled()
    expect(controller.props().announcement).toBe(
      'Finish the other Sausage Catch game first. The Food critic is still waiting.',
    )
  })

  it('claims what the host handed over (a game and a score, never a band) and announces the reward politely', () => {
    const { controller, dispatch, move, options } = setup(critic)
    dispatch.mockImplementationOnce(() => move(critic2))
    controller.props().onPlay()
    dispatch.mockImplementationOnce((action) => {
      expect(action).toEqual({ type: 'claimCustomerGame', gameId: 'sausage-catch', score: 18 })
      move(null, true, { minigameReadyAt: 280 })
    })
    claimWith(options, 18)
    expect(controller.props()).toMatchObject({
      customer: null,
      announcement: 'Food critic served with Sausage Catch (good, score 18): income x3.56 for 60 seconds.',
    })
  })

  it('announces a Bulk order claim with the Cash paid and the seconds of income', () => {
    const { controller, dispatch, move, options } = setup(bulk)
    dispatch.mockImplementationOnce(() => move(bulk2))
    controller.props().onPlay()
    dispatch.mockImplementationOnce(() => move(null, true, { cashEarned: fromNumber(1152) }))
    claimWith(options, 4)
    expect(controller.props().announcement).toBe(
      'Bulk order served with Sausage Catch (bad, score 4): £1152 Cash added, worth 576 seconds of your income.',
    )
  })

  it('explains a rejected claim and says nothing was paid', () => {
    const { controller, dispatch, move, options } = setup(critic)
    dispatch.mockImplementationOnce(() => move(critic2))
    controller.props().onPlay()
    dispatch.mockImplementationOnce(() => move(critic2, false, { time: 130, minigameReadyAt: 160 }))
    claimWith(options, 30)
    expect(controller.props().announcement).toBe('Sausage Catch is resting. Try again in 30 seconds. Nothing was paid.')
  })

  it('ends the session in the core when the host closes with the customer still there, and says nothing was paid', () => {
    const { controller, dispatch, move, miniGame } = setup(critic)
    dispatch.mockImplementationOnce(() => move(critic2))
    controller.props().onPlay()
    dispatch.mockImplementationOnce((action) => {
      expect(action).toEqual({ type: 'endCustomerGame' })
      move(critic)
    })
    miniGame.close()
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'endCustomerGame' })
    expect(controller.props().announcement).toBe(
      'Sausage Catch closed. Nothing was paid, and the Food critic is still waiting.',
    )
  })

  it('does not end a session that a claim already used: the customer is gone when the host closes', () => {
    const { controller, dispatch, move, miniGame, options } = setup(critic)
    dispatch.mockImplementationOnce(() => move(critic2))
    controller.props().onPlay()
    dispatch.mockImplementationOnce(() => move(null, true))
    claimWith(options, 18)
    const calls = dispatch.mock.calls.length
    miniGame.close()
    expect(dispatch.mock.calls.length).toBe(calls)
  })

  it('closes the host unpaid when the customer goes while it is open (Move on, a settle)', () => {
    const { controller, dispatch, move, miniGame } = setup(critic)
    dispatch.mockImplementationOnce(() => move(critic2))
    controller.props().onPlay()
    move(null)
    expect(miniGame.close).toHaveBeenCalled()
    expect(controller.props().announcement).toBe('The Food critic has left. Sausage Catch closed and nothing was paid.')
  })

  it('sends a Take and a Dismiss to the core as they are, even while a session is open: the core refuses them', () => {
    const { controller, dispatch } = setup(critic2)
    controller.props().onTake()
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'serveCustomer' })
    controller.props().onDismiss()
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'dismissCustomer' })
  })

  it('says nothing more when the customer went before the claim reached the core (review finding 6)', () => {
    const { controller, dispatch, move, miniGame, options } = setup(critic)
    dispatch.mockImplementationOnce(() => move(critic2))
    controller.props().onPlay()
    // The settle that cleared the customer arrives with the claim: the subscriber closes the host and says so.
    dispatch.mockImplementationOnce(() => move(null))
    claimWith(options, 18)
    expect(controller.props().announcement).toBe('The Food critic has left. Sausage Catch closed and nothing was paid.')
    // And leaves no refusal behind for a later close to read out.
    move(bulk)
    dispatch.mockImplementationOnce(() => move(bulk2))
    controller.props().onPlay()
    dispatch.mockImplementationOnce(() => move(bulk))
    miniGame.close()
    expect(controller.props().announcement).toBe(
      'Sausage Catch closed. Nothing was paid, and the Bulk order is still waiting.',
    )
  })

  it('announces a second unfinished close of the same customer afresh, so the polite region reads it again (review finding 7)', () => {
    const { controller, dispatch, move, miniGame } = setup(critic)
    const closed = 'Sausage Catch closed. Nothing was paid, and the Food critic is still waiting.'
    // The text is cleared when the host opens, so the second close is a change the live region announces (WCAG 4.1.3).
    const states: string[] = []
    for (let i = 0; i < 2; i++) {
      dispatch.mockImplementationOnce(() => move(critic2))
      controller.props().onPlay()
      states.push(controller.props().announcement)
      dispatch.mockImplementationOnce(() => move(critic))
      miniGame.close()
      states.push(controller.props().announcement)
    }
    expect(states).toEqual(['', closed, '', closed])
  })

  it('keeps the explanation of a rejected claim through the host closing after it (review finding V2)', () => {
    const { controller, dispatch, move, miniGame, options } = setup(critic)
    dispatch.mockImplementationOnce(() => move(critic2))
    controller.props().onPlay()
    dispatch.mockImplementationOnce(() => move(critic2, false, { time: 130, minigameReadyAt: 160 }))
    claimWith(options, 30)
    dispatch.mockImplementationOnce(() => move(critic))
    miniGame.close()
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'endCustomerGame' })
    expect(controller.props().announcement).toBe('Sausage Catch is resting. Try again in 30 seconds. Nothing was paid.')
  })

  it('does not carry a refusal over to a later close when the customer went in between (review finding B7)', () => {
    const { controller, dispatch, move, miniGame, options } = setup(critic)
    dispatch.mockImplementationOnce(() => move(critic2))
    controller.props().onPlay()
    dispatch.mockImplementationOnce(() => move(critic2, false, { time: 130, minigameReadyAt: 160 }))
    claimWith(options, 30)
    move(null)
    expect(miniGame.close).toHaveBeenCalled()
    move(bulk)
    dispatch.mockImplementationOnce(() => move(bulk2))
    controller.props().onPlay()
    dispatch.mockImplementationOnce(() => move(bulk))
    miniGame.close()
    expect(controller.props().announcement).toBe(
      'Sausage Catch closed. Nothing was paid, and the Bulk order is still waiting.',
    )
  })

  it('says 1 second, not 1 seconds (review finding B8)', () => {
    const { controller, move } = setup(critic)
    move(critic, false, { time: 100, minigameReadyAt: 100.4 })
    controller.props().onPlay()
    expect(controller.props().announcement).toContain('Try again in 1 second.')
  })

  it('ends the session in the core when the host cannot open, and says so (review finding E1)', () => {
    const { controller, dispatch, move, miniGame } = setup(critic)
    miniGame.open.mockImplementationOnce(() => {
      throw new Error('a mini-game session is already open')
    })
    dispatch.mockImplementationOnce(() => move(critic2))
    expect(() => controller.props().onPlay()).toThrow('already open')
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'endCustomerGame' })
    expect(controller.props().announcement).toBe('Sausage Catch could not open. Nothing was paid.')
  })
})

// Story 10.1 (spec-9-1 carry): a second mount replaces the controller, so the first must stop listening to the store.
describe('dispose', () => {
  it('removes its store subscription, so a replaced controller no longer redraws', () => {
    const { controller, listeners, checkpointListeners, move, redraw } = setup()
    expect(listeners.size).toBe(1)
    expect(checkpointListeners.size).toBe(1)
    controller.dispose()
    expect(listeners.size).toBe(0)
    expect(checkpointListeners.size).toBe(0)
    redraw.mockClear()
    move(critic)
    expect(redraw).not.toHaveBeenCalled()
  })
})

// Story 10.6: live regions start empty, an identical message is a new message, the cooldown is text before Play is pressed, and
// focus goes back when a control the player held leaves.
describe('messages, the cooldown and focus (Story 10.6, AC 2 to 5)', () => {
  it('says nothing for a customer already present at construction, until the screen has drawn and `start` is called (AC 3)', () => {
    const { controller, redraw } = setup(critic)
    expect(controller.props().announcement).toBe('')
    controller.start()
    expect(controller.props().announcement).toBe('A Food critic has arrived.')
    expect(redraw).toHaveBeenCalled()
  })

  it('counts an identical arrival as a new message, so a second customer of the same type is announced again (AC 3)', () => {
    const { controller, move } = setup()
    move(critic)
    const first = controller.props().announcementSeq!
    move(null)
    move({ ...critic, arrivedAt: 20, leavesAt: 35 })
    expect(controller.props().announcement).toBe('A Food critic has arrived.')
    expect(controller.props().announcementSeq!).toBeGreaterThan(first)
  })

  it('shows the cooldown as text the Play button is described by, and clears it when the game is ready (AC 5)', () => {
    const { controller, move } = setup()
    move(critic, false, { time: 100, minigameReadyAt: 130 })
    expect(controller.props().cooldown).toBe('Sausage Catch is resting. Try again in 30 seconds.')
    move(critic, false, { time: 129.5, minigameReadyAt: 130 })
    expect(controller.props().cooldown).toBe('Sausage Catch is resting. Try again in 1 second.')
    move(critic, false, { time: 130, minigameReadyAt: 130 })
    expect(controller.props().cooldown).toBe('')
  })

  it('redraws when the wait changes by a second while a customer is there, and not otherwise', () => {
    const { move, redrawn } = setup()
    move(critic, false, { time: 100, minigameReadyAt: 130 })
    const base = redrawn()
    move(critic, false, { time: 100.4, minigameReadyAt: 130 })
    expect(redrawn()).toBe(base)
    move(critic, false, { time: 101.2, minigameReadyAt: 130 })
    expect(redrawn()).toBe(base + 1)
  })

  it('puts focus back on the customer region when the customer leaves on its own while a control in it held focus (AC 4)', () => {
    const focusRegion = vi.fn()
    const { move, redraw } = setup(critic, focusRegion, () => true)
    move(null)
    expect(focusRegion).toHaveBeenCalledTimes(1)
    expect(focusRegion.mock.invocationCallOrder[0]!).toBeGreaterThan(redraw.mock.invocationCallOrder.at(-1)! - 1)
  })

  it('leaves focus alone when the customer leaves and focus was somewhere else', () => {
    const focusRegion = vi.fn()
    const { move } = setup(critic, focusRegion, () => false)
    move(null)
    expect(focusRegion).not.toHaveBeenCalled()
  })

  it('says a refused Play again when the same refusal comes twice (AC 3)', () => {
    const { controller, dispatch, move } = setup()
    move(critic, false, { time: 100, minigameReadyAt: 130 })
    controller.props().onPlay()
    const first = controller.props().announcementSeq!
    const said = controller.props().announcement
    controller.props().onPlay()
    expect(dispatch).toHaveBeenCalledTimes(2)
    expect(controller.props().announcement).toBe(said)
    expect(controller.props().announcementSeq!).toBeGreaterThan(first)
  })
})
