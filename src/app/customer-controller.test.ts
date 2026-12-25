// Story 9.1, AC 5 and WCAG 4.1.3: the controller turns the runtime's state into what the customer component shows and
// announces, and sends the dismissal as a core action.
import { describe, expect, it, vi } from 'vitest'
import type { Action, GameState } from '../core/index.ts'
import type { Snapshot } from '../runtime/store.ts'
import { createCustomerController } from './customer-controller.ts'

const state = (customer: GameState['customer'], customersServed = 0): Snapshot => ({
  state: { customer, customersServed } as unknown as GameState,
  derived: {} as Snapshot['derived'],
})

const setup = (first: GameState['customer'] = null, focusRegion: () => void = () => {}) => {
  let snapshot = state(first)
  const listeners = new Set<() => void>()
  const store = {
    getSnapshot: () => snapshot,
    subscribe: (l: () => void) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
  }
  const dispatch = vi.fn<(action: Action) => void>()
  const redraw = vi.fn()
  const controller = createCustomerController({
    store,
    dispatch,
    redraw,
    focusRegion,
    rewards: { criticMultiplier: 2, criticSeconds: 30, bulkSeconds: 60 },
  })
  let served = 0
  // `serves`: the move is a serve, which raises the counter the controller checks before announcing a reward.
  const move = (customer: GameState['customer'], serves = false) => {
    if (serves) served++
    snapshot = state(customer, served)
    for (const l of [...listeners]) l()
  }
  return { controller, dispatch, redraw, move }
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

  it('announces a customer already present when the shell is built', () => {
    const { controller } = setup(critic)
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
    dispatch.mockImplementation(() => move(null, true))
    controller.props().onTake()
    expect(controller.props().announcement).toBe('Bulk order served: Cash worth 60 seconds of your income added.')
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
