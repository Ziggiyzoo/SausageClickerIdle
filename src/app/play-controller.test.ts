// Story 10.2: what the play screen says and does, from the game's own state. Component rendering is in src/ui/play.test.ts.
import { describe, expect, it, vi } from 'vitest'
import { ZERO, fromNumber, toNumber } from '../core/big/index.ts'
import type { Big } from '../core/big/index.ts'
import { GRILL_MASTER_ID, createCore } from '../core/index.ts'
import type { Action, ApplyResult, BuyAmount, GameState } from '../core/index.ts'
import { config } from '../data/index.ts'
import { createSnapshotStore } from '../runtime/index.ts'
import { createPlayController } from './play-controller.ts'

const core = createCore(config)
const snapshotOf = (state: GameState) => ({ state, derived: core.derive(state, core.context()) })
const bun = config.regions[0]!.itemIds[0]!
const bunName = config.items.find((i) => i.id === bun)!.name
const rain = config.events.find((e) => e.id === 'rain-shower')!
const fish = config.events.find((e) => e.id === 'fish-friday-rush')!

const event = (def: (typeof config.events)[number], now: number) => ({
  id: def.id,
  target: def.target,
  multiplier: def.multiplier,
  counterFactor: def.counterFactor,
  counter: ZERO,
  startedAt: now,
  endsAt: now + def.durationSeconds,
})

const format = (value: Big) => String(toNumber(value))
const first = () => core.initialState(1)

const setup = (
  patch: Partial<GameState> = {},
  results: ApplyResult[] = ['ok'],
  cycleBuyAmount: () => BuyAmount | null = () => null,
) => {
  const { store, publish } = createSnapshotStore(snapshotOf({ ...first(), ...patch }), () => undefined)
  const dispatched: Action[] = []
  const queue = [...results]
  const dispatch = vi.fn((action: Action): ApplyResult => {
    dispatched.push(action)
    return queue.length > 1 ? queue.shift()! : queue[0]!
  })
  const redraw = vi.fn()
  const focusStatus = vi.fn()
  const focusPlay = vi.fn()
  const focusPanel = vi.fn()
  const controller = createPlayController({
    store,
    dispatch,
    buyAction: (item) => ({ type: 'buy', item, amount: 1 }),
    cycleBuyAmount,
    config,
    format,
    redraw,
    focusStatus,
    focusPlay,
    focusPanel,
  })
  const move = (next: Partial<GameState>) => publish(snapshotOf({ ...store.getSnapshot().state, ...next }))
  // A publish whose derived click value differs from the state's own, as an achievement's bonus makes it.
  const moveWithClickValue = (next: Partial<GameState>, clickValue: Big) => {
    const snap = snapshotOf({ ...store.getSnapshot().state, ...next })
    publish({ ...snap, derived: { ...snap.derived, clickValue } })
  }
  return {
    controller,
    dispatched,
    dispatch,
    redraw,
    focusStatus,
    focusPlay,
    focusPanel,
    move,
    moveWithClickValue,
    store,
    props: () => controller.props(),
  }
}

describe('Grill Master clicks (AC 2)', () => {
  it('dispatches a click and shows feedback for a counted one', () => {
    const { props, dispatched, redraw } = setup({}, ['ok'])
    expect(props().feedback).toBeNull()
    props().onClick()
    expect(dispatched).toEqual([{ type: 'click' }])
    // Fixed at the click: the figure the click paid, as the number format prints it.
    const paid = format(core.derive(first(), core.context()).clickValue)
    expect(props().feedback).toEqual({ sequence: 1, counted: true, text: `+£${paid}` })
    expect(props().actionNote).toBe('')
    expect(redraw).toHaveBeenCalled()
  })

  it('shows what the click paid, not a click value an achievement it unlocked then raised', () => {
    const { props, dispatch, dispatched, moveWithClickValue } = setup({}, ['ok'])
    const paid = format(core.derive(first(), core.context()).clickValue)
    dispatch.mockImplementation((action: Action) => {
      dispatched.push(action)
      moveWithClickValue(
        { clicks: 1, revision: 1 },
        fromNumber(toNumber(core.derive(first(), core.context()).clickValue) * 2),
      )
      return 'ok'
    })
    props().onClick()
    expect(props().feedback?.text).toBe(`+£${paid}`)
  })

  it('shows feedback even when the cap ignores the click, and says so politely', () => {
    const { props } = setup({}, ['capped'])
    props().onClick()
    expect(props().feedback).toEqual({ sequence: 1, counted: false, text: 'Too fast: that click did not count.' })
    expect(props().actionNote).toMatch(/too fast/i)
    expect(props().actionNote).toMatch(/did not count/i)
  })

  it('gives each click its own sequence, so the feedback restarts', () => {
    const { props } = setup({}, ['ok'])
    props().onClick()
    props().onClick()
    props().onClick()
    expect(props().feedback?.sequence).toBe(3)
  })

  it('clears the cap message again once a click counts', () => {
    const { props } = setup({}, ['capped', 'ok'])
    props().onClick()
    expect(props().actionNote).not.toBe('')
    props().onClick()
    expect(props().actionNote).toBe('')
  })
})

describe('buying (AC 2)', () => {
  it('dispatches the action the buy helper builds for that item', () => {
    const { props, dispatched } = setup({}, ['ok'])
    props().onBuy(bun)
    expect(dispatched).toEqual([{ type: 'buy', item: bun, amount: 1 }])
  })

  it('says what was bought and the new level, formatted', () => {
    const { props, dispatch, dispatched, move } = setup({}, ['ok'])
    // The dispatch is faked, so the level moves here as the runtime would move it.
    dispatch.mockImplementation((action: Action) => {
      dispatched.push(action)
      move({ owned: { [bun]: 3 }, revision: 1 })
      return 'ok'
    })
    props().onBuy(bun)
    expect(props().actionNote).toBe(`Bought 3 ${bunName}. Now level 3.`)
  })

  it('names a one-level buy without a count', () => {
    const { props, dispatch, dispatched, move } = setup({}, ['ok'])
    dispatch.mockImplementation((action: Action) => {
      dispatched.push(action)
      move({ owned: { [bun]: 1 }, revision: 1 })
      return 'ok'
    })
    props().onBuy(bun)
    expect(props().actionNote).toBe(`Bought ${bunName}. Now level 1.`)
  })

  it('says there is not enough Cash for an insufficient buy', () => {
    const { props } = setup({}, ['insufficient'])
    props().onBuy(bun)
    expect(props().actionNote).toBe(`Not enough Cash to buy ${bunName}.`)
  })

  it('says it could not be bought for any other refusal', () => {
    const { props } = setup({}, ['locked'])
    props().onBuy(bun)
    expect(props().actionNote).toBe(`${bunName} could not be bought.`)
  })
})

describe('keyboard shortcuts (Story 10.4, AC 1, 5)', () => {
  const items = config.regions[0]!.itemIds

  it("buys the nth row of the Equipment list: Grill Master first, then the region's items in order", () => {
    const { props, dispatched } = setup({}, ['ok'])
    expect([props().onBuyNth(0), props().onBuyNth(1), props().onBuyNth(items.length)]).toEqual([true, true, true])
    expect(dispatched).toEqual([
      { type: 'buy', item: GRILL_MASTER_ID, amount: 1 },
      { type: 'buy', item: items[0], amount: 1 },
      { type: 'buy', item: items[items.length - 1], amount: 1 },
    ])
  })

  it('follows the region being played', () => {
    const { props, dispatched } = setup({ region: 1 }, ['ok'])
    props().onBuyNth(1)
    expect(dispatched).toEqual([{ type: 'buy', item: config.regions[1]!.itemIds[0], amount: 1 }])
  })

  it('does nothing and says nothing for a row that is not there, or a bad index', () => {
    const { props, dispatch, redraw } = setup({}, ['ok'])
    for (const index of [items.length + 1, 8, -1, 1.5, Number.NaN]) expect(props().onBuyNth(index)).toBe(false)
    expect(dispatch).not.toHaveBeenCalled()
    expect(redraw).not.toHaveBeenCalled()
    expect(props().actionNote).toBe('')
  })

  it('says the same as the Buy button does, for a refusal and for a buy', () => {
    const refused = setup({}, ['insufficient'])
    expect(refused.props().onBuyNth(1)).toBe(true)
    expect(refused.props().actionNote).toBe(`Not enough Cash to buy ${bunName}.`)
    const bought = setup({}, ['ok'])
    bought.dispatch.mockImplementation((action: Action) => {
      bought.dispatched.push(action)
      bought.move({ owned: { [bun]: 1 }, revision: 1 })
      return 'ok'
    })
    bought.props().onBuyNth(1)
    expect(bought.props().actionNote).toBe(`Bought ${bunName}. Now level 1.`)
    expect(bought.redraw).toHaveBeenCalled()
  })

  it('says Grill Master by name when the first row is bought', () => {
    const { props } = setup({}, ['insufficient'])
    props().onBuyNth(0)
    expect(props().actionNote).toBe('Not enough Cash to buy Grill Master.')
  })

  it('cycles the buy amount and says the new one politely', () => {
    const amounts: (BuyAmount | null)[] = [10, 100, 'max', 1]
    const { props, redraw, dispatch } = setup({}, ['ok'], () => amounts.shift()!)
    const said: string[] = []
    for (let i = 0; i < 4; i++) {
      expect(props().onCycleBuyAmount()).toBe(true)
      said.push(props().actionNote)
    }
    expect(said).toEqual(['Buy amount: x10.', 'Buy amount: x100.', 'Buy amount: Max.', 'Buy amount: x1.'])
    expect(redraw).toHaveBeenCalledTimes(4)
    expect(dispatch).not.toHaveBeenCalled()
  })

  it('does nothing when the buy amount is not unlocked', () => {
    const { props, redraw, dispatch } = setup({}, ['ok'], () => null)
    expect(props().onCycleBuyAmount()).toBe(false)
    expect(redraw).not.toHaveBeenCalled()
    expect(dispatch).not.toHaveBeenCalled()
    expect(props().actionNote).toBe('')
  })
})

describe('a rival event (AC 4)', () => {
  it('announces the start with its name and effect, and that clicks counter it', () => {
    const { props, move } = setup()
    expect(props().eventNote).toBe('')
    move({ activeEvent: event(rain, 10), revision: 1 })
    expect(props().eventNote).toBe(
      `${rain.name} has started: your income x${rain.multiplier}. Click Grill Master to counter it.`,
    )
  })

  it('words the effect of a rival event as the rival earning more', () => {
    const { props, move } = setup()
    move({ activeEvent: event(fish, 10), revision: 1 })
    expect(props().eventNote).toContain(`rival income x${fish.multiplier}`)
  })

  it('starts every note empty, so the first message is a change a screen reader announces', () => {
    const { props } = setup()
    expect([props().eventNote, props().boostNote, props().locationNote, props().actionNote]).toEqual(['', '', '', ''])
  })

  it('announces an end by the counter as countered', () => {
    const { props, move } = setup({ activeEvent: event(rain, 10), eventsCountered: 0 })
    move({ activeEvent: null, eventsCountered: 1 })
    expect(props().eventNote).toBe(`${rain.name} was countered.`)
  })

  it('announces a natural end as ended', () => {
    const { props, move } = setup({ activeEvent: event(rain, 10) })
    move({ activeEvent: null })
    expect(props().eventNote).toBe(`${rain.name} has ended.`)
  })

  it('does not announce again for a publish that changes nothing about the event', () => {
    const { props, move, redraw } = setup()
    move({ activeEvent: event(rain, 10), revision: 1 })
    const calls = redraw.mock.calls.length
    move({ time: 12 })
    expect(redraw.mock.calls.length).toBe(calls)
    expect(props().eventNote).toContain('has started')
  })
})

describe('a Food critic boost (AC 6)', () => {
  it('announces the end of the boost', () => {
    const { props, move } = setup({ customerBoost: { multiplier: 2, endsAt: 40 } })
    expect(props().boostNote).toBe('')
    move({ customerBoost: null })
    expect(props().boostNote).toBe('The Food critic boost has ended.')
  })

  it('does not announce an end when a new boost replaces the old one', () => {
    const { props, move } = setup({ customerBoost: { multiplier: 2, endsAt: 40 } })
    move({ customerBoost: { multiplier: 3, endsAt: 90 } })
    expect(props().boostNote).toBe('')
  })

  it('clears the ended note when a new boost starts', () => {
    const { props, move } = setup({ customerBoost: { multiplier: 2, endsAt: 40 } })
    move({ customerBoost: null })
    expect(props().boostNote).toBe('The Food critic boost has ended.')
    move({ customerBoost: { multiplier: 3, endsAt: 90 } })
    expect(props().boostNote).toBe('')
  })

  it('does not redraw for a publish that changes nothing about the boost', () => {
    const { move, redraw } = setup({ customerBoost: { multiplier: 2, endsAt: 40 } })
    move({ customerBoost: null })
    const calls = redraw.mock.calls.length
    move({ time: 12 })
    expect(redraw.mock.calls.length).toBe(calls)
  })
})

describe('a won location (AC 3)', () => {
  const win = { heldSince: 5, peakShare: 0.96 }

  it('announces the win and says Move on is up to the player', () => {
    const { props, move, dispatched } = setup()
    move({ win, revision: 1 })
    expect(props().locationNote).toContain('Parish Green')
    expect(props().locationNote).toMatch(/Move on/)
    expect(dispatched).toEqual([])
  })

  it('does not dispatch a Move on by itself', () => {
    const { dispatch, move } = setup()
    move({ win, revision: 1 })
    expect(dispatch).not.toHaveBeenCalled()
  })

  it('dispatches Move on when asked, and puts focus on the status region', () => {
    const { props, dispatched, focusStatus } = setup({ win }, ['ok'])
    props().onMoveOn()
    expect(dispatched).toEqual([{ type: 'moveOn' }])
    expect(focusStatus).toHaveBeenCalledTimes(1)
  })

  it('announces the new location after Move on', () => {
    const { props, move } = setup({ win })
    move({ win: null, location: 1, revision: 2 })
    expect(props().locationNote).toBe('You have moved on to Duck Pond Fair. You now face Batterside Pond Stall.')
  })

  it('says a refused Move on did not happen, and leaves focus on the button that is still there', () => {
    const { props, focusStatus } = setup({}, ['notWon'])
    props().onMoveOn()
    expect(props().locationNote).toMatch(/cannot move on/i)
    expect(focusStatus).not.toHaveBeenCalled()
  })

  it('says the region is done when the win is at its last location', () => {
    const last = config.regions[0]!.locations.length - 1
    const { props, move } = setup({ location: last })
    move({ win, endOfSlice: true, revision: 1 })
    expect(props().locationNote).toBe(
      `You have won ${config.regions[0]!.locations[last]!.name}, the last location of ${config.regions[0]!.name}.`,
    )
  })
})

describe('what survives an unrelated publish (AC 3, 4)', () => {
  const win = { heldSince: 5, peakShare: 0.96 }

  it('says a win once: a later publish leaves the note and the redraw count alone', () => {
    const { props, move, redraw } = setup()
    move({ win, revision: 1 })
    const note = props().locationNote
    const calls = redraw.mock.calls.length
    move({ time: 12 })
    expect(redraw.mock.calls.length).toBe(calls)
    expect(props().locationNote).toBe(note)
  })

  it('keeps a refused Move on message through a later publish', () => {
    const { props, move } = setup({}, ['notWon'])
    props().onMoveOn()
    move({ time: 12 })
    expect(props().locationNote).toBe('You cannot move on yet.')
  })

  it('tells a new start of the same event again, by when it started', () => {
    const { props, move, redraw } = setup()
    move({ activeEvent: event(rain, 10), revision: 1 })
    const calls = redraw.mock.calls.length
    move({ activeEvent: event(rain, 50), revision: 2 })
    expect(redraw.mock.calls.length).toBe(calls + 1)
    expect(props().eventNote).toContain('has started')
  })

  it('tells a running event ended when a Move on clears it, as well as the move', () => {
    const { props, move } = setup({ win, activeEvent: event(rain, 10) })
    move({ activeEvent: null, win: null, location: 1, revision: 2 })
    expect(props().eventNote).toBe(`${rain.name} has ended.`)
    expect(props().locationNote).toBe('You have moved on to Duck Pond Fair. You now face Batterside Pond Stall.')
  })
})

describe('disposing', () => {
  it('stops listening to the store', () => {
    const { controller, move, redraw } = setup()
    controller.dispose()
    move({ activeEvent: event(rain, 10), revision: 1 })
    expect(redraw).not.toHaveBeenCalled()
  })
})

// Story 10.3: the purchases of the Upgrades and Shares tabs go through the core's own actions, and each result is said in words.
describe('buying a dividend upgrade, Night Shift and Franchise upgrades (AC 2, AC 3)', () => {
  const conquered = [
    {
      region: 0,
      location: 0,
      peakShare: 0.9,
      secondsHeld: 60,
      dominance: 0.5,
      startDividendPct: 0.04,
      dominanceBonus: 0,
    },
  ]
  const parish = config.regions[0]!.locations[0]!.name
  const tongs = config.franchise.find((f) => f.id === 'sharper-tongs')!
  const lead = { location: 1, conquered, owned: { [bun]: 5 }, revision: 1 }

  it('has no purchase note until something is bought', () => {
    const { props } = setup(lead)
    expect(props().upgradeNote).toBe('')
    expect(props().sharesNote).toBe('')
  })

  it('dispatches buyDividend with the place and says the new percentage', () => {
    const { props, dispatch, dispatched, move, redraw } = setup(lead, ['ok'])
    dispatch.mockImplementation((action: Action) => {
      dispatched.push(action)
      move({ dividendLevels: { '0.0': 1 }, revision: 2 })
      return 'ok'
    })
    props().onBuyDividend(0, 0)
    expect(dispatched).toEqual([{ type: 'buyDividend', region: 0, location: 0 }])
    expect(props().upgradeNote).toBe(`The ${parish} dividend is now 6%.`)
    expect(redraw).toHaveBeenCalled()
  })

  it.each([
    ['insufficient', `Not enough Cash to upgrade the ${parish} dividend.`],
    ['maxed', `The ${parish} dividend is already at its cap.`],
    ['notConquered', `The ${parish} dividend could not be upgraded.`],
  ] as const)('says a refused dividend upgrade (%s)', (result, words) => {
    const { props, dispatch } = setup(lead, [result])
    props().onBuyDividend(0, 0)
    expect(props().upgradeNote).toBe(words)
    expect(dispatch).toHaveBeenCalledTimes(1)
  })

  it('dispatches buyNightShift and says the new level, or why not', () => {
    const { props, dispatch, dispatched, move } = setup(lead, ['ok'])
    dispatch.mockImplementation((action: Action) => {
      dispatched.push(action)
      move({ dimensionScope: { nightShift: 1 }, revision: 2 })
      return 'ok'
    })
    props().onBuyNightShift()
    expect(dispatched).toEqual([{ type: 'buyNightShift' }])
    expect(props().upgradeNote).toBe('Night Shift is now level 1.')
    for (const [result, words] of [
      ['insufficient', 'Not enough Cash to buy Night Shift.'],
      ['maxed', 'Night Shift is already at its top level.'],
      ['unknown', 'Night Shift could not be bought.'],
    ] as const) {
      dispatch.mockImplementation(() => result)
      props().onBuyNightShift()
      expect(props().upgradeNote).toBe(words)
    }
  })

  it('dispatches buyFranchise with the id and says the new level, or why not, in the Shares note', () => {
    const { props, dispatch, dispatched, move } = setup(lead, ['ok'])
    dispatch.mockImplementation((action: Action) => {
      dispatched.push(action)
      move({ franchiseLevels: { [tongs.id]: 1 }, revision: 2 })
      return 'ok'
    })
    props().onBuyFranchise(tongs.id)
    expect(dispatched).toEqual([{ type: 'buyFranchise', id: tongs.id }])
    expect(props().sharesNote).toBe(`Bought ${tongs.name}. Now level 1.`)
    expect(props().upgradeNote).toBe('')
    for (const [result, words] of [
      ['insufficient', `Not enough Shares to buy ${tongs.name}.`],
      ['maxed', `${tongs.name} is already at its top level.`],
      ['unknown', `${tongs.name} could not be bought.`],
    ] as const) {
      dispatch.mockImplementation(() => result)
      props().onBuyFranchise(tongs.id)
      expect(props().sharesNote).toBe(words)
    }
  })

  it('keeps each note through an unrelated publish, and redraws on a purchase only', () => {
    const { props, move, redraw } = setup(lead, ['insufficient'])
    props().onBuyNightShift()
    const note = props().upgradeNote
    const calls = redraw.mock.calls.length
    move({ time: 12 })
    expect(redraw.mock.calls.length).toBe(calls)
    expect(props().upgradeNote).toBe(note)
  })

  describe('departing cart feedback (AC3 and AC4)', () => {
    const win = { heldSince: 5, peakShare: 0.96 }
    const destination = config.regions[0]!.locations[2]!
    const arrival = `You have moved on to ${destination.name}. You now face ${destination.rivalName}.`
    type Props = ReturnType<ReturnType<typeof createPlayController>['props']>
    const buyDividend = (props: Props) => props.onBuyDividend(0, 0)
    const buyNightShift = (props: Props) => props.onBuyNightShift()

    const setupDeparture = (running: Partial<GameState> = {}) => {
      const game = setup({ ...lead, win, ...running }, ['ok'], () => 'max')
      const { dispatch, focusStatus, move, props, redraw } = game
      const frames: Props[] = []
      const moveOn = () => {
        const arrivals: Props[] = []
        redraw.mockImplementation(() => {
          const drawn = props()
          frames.push(drawn)
          if (drawn.locationNote === arrival) arrivals.push(drawn)
        })
        focusStatus.mockImplementation(() => expect(arrivals).not.toHaveLength(0))
        dispatch.mockImplementationOnce(() => {
          move({ location: 2, win: null, owned: {}, revision: 3, activeEvent: null, customerBoost: null })
          return 'ok'
        })
        props().onMoveOn()
        expect(focusStatus).toHaveBeenCalledTimes(1)
        return arrivals[0]!
      }
      return { ...game, frames, moveOn }
    }

    it.each([
      [`Not enough Cash to upgrade the ${parish} dividend.`, buyDividend, 'insufficient'],
      [`The ${parish} dividend could not be upgraded.`, buyDividend, 'notConquered'],
      ['Not enough Cash to buy Night Shift.', buyNightShift, 'insufficient'],
      ['Night Shift could not be bought.', buyNightShift, 'unknown'],
    ] as const)(
      'clears departing sale and purchase feedback before announcing arrival (%s)',
      (refusal, upgrade, result) => {
        const { dispatch, move, moveOn, props } = setupDeparture()
        props().onClick()
        dispatch.mockImplementationOnce(() => {
          move({ owned: { [bun]: 6 }, revision: 2 })
          return 'ok'
        })
        props().onBuy(bun)
        expect(props().feedback?.counted).toBe(true)
        expect(props().actionNote).toBe(`Bought ${bunName}. Now level 6.`)

        dispatch.mockReturnValueOnce(result)
        upgrade(props())
        expect(props()).toMatchObject({ upgradeNote: refusal, actionNote: refusal })
        expect(moveOn()).toMatchObject({ feedback: null, upgradeNote: '', actionNote: '', locationNote: arrival })
      },
    )

    // Dispatch publishes synchronously, so a redraw from the subscriber would paint the old cart beside no arrival note.
    it.each([
      ['a rival event', { activeEvent: event(rain, 10) }],
      ['a Food critic boost', { customerBoost: { multiplier: 2, endsAt: 40 } }],
    ] as const)('never draws the departing sale without the arrival note when %s ends with the move', (_, running) => {
      const { dispatch, frames, move, moveOn, props } = setupDeparture(running)
      props().onClick()
      dispatch.mockImplementationOnce(() => {
        move({ owned: { [bun]: 6 }, revision: 2 })
        return 'ok'
      })
      props().onBuy(bun)
      expect(props()).toMatchObject({ feedback: { counted: true }, actionNote: `Bought ${bunName}. Now level 6.` })
      moveOn()
      expect(frames.length).toBeGreaterThan(0)
      for (const frame of frames) expect(frame).toMatchObject({ feedback: null, actionNote: '', locationNote: arrival })
    })

    it.each([
      [`The ${parish} dividend is now 6%.`, buyDividend, 'ok', { dividendLevels: { '0.0': 1 } }],
      [`The ${parish} dividend is already at its cap.`, buyDividend, 'maxed', {}],
      ['Night Shift is now level 1.', buyNightShift, 'ok', { dimensionScope: { nightShift: 1 } }],
      ['Night Shift is already at its top level.', buyNightShift, 'maxed', {}],
    ] as const)('keeps notes for progress that carries over (%s)', (note, upgrade, result, progress) => {
      const { dispatch, move, moveOn, props } = setupDeparture()
      props().onClick()
      dispatch.mockImplementationOnce(() => {
        move({ ...progress, revision: 2 })
        return result
      })
      upgrade(props())
      expect(props()).toMatchObject({ upgradeNote: note, actionNote: note })
      expect(moveOn()).toMatchObject({ feedback: null, upgradeNote: note, actionNote: note })
    })

    it.each([
      ['equipment receipt', `Bought ${bunName}. Now level 6.`],
      ['equipment refusal', `Not enough Cash to buy ${bunName}.`],
      ['ignored click', 'You are clicking too fast, so that click did not count.'],
    ] as const)('clears the %s announcement and keeps the unrelated tab notes', (source, actionNote) => {
      const { dispatch, move, moveOn, props } = setupDeparture()
      dispatch.mockReturnValueOnce('maxed')
      props().onBuyNightShift()
      dispatch.mockReturnValueOnce('insufficient')
      props().onBuyFranchise(tongs.id)
      dispatch.mockReturnValueOnce('capped')
      props().onClick()
      if (source === 'equipment receipt') {
        dispatch.mockImplementationOnce(() => {
          move({ owned: { [bun]: 6 }, revision: 2 })
          return 'ok'
        })
        props().onBuy(bun)
      } else if (source === 'equipment refusal') {
        dispatch.mockReturnValueOnce('insufficient')
        props().onBuy(bun)
      }
      const upgradeNote = 'Night Shift is already at its top level.'
      const sharesNote = `Not enough Shares to buy ${tongs.name}.`
      expect(props()).toMatchObject({
        feedback: { counted: false },
        upgradeNote,
        sharesNote,
        actionNote,
      })
      expect(moveOn()).toMatchObject({ feedback: null, upgradeNote, sharesNote, actionNote: '' })
    })

    it.each(['Shares', 'buy amount'] as const)(
      'keeps the %s announcement while clearing a Cash refusal from Upgrades',
      (source) => {
        const { dispatch, moveOn, props } = setupDeparture()
        dispatch.mockReturnValueOnce('insufficient')
        props().onBuyNightShift()
        const sharesNote = source === 'Shares' ? `Not enough Shares to buy ${tongs.name}.` : ''
        if (source === 'Shares') {
          dispatch.mockReturnValueOnce('insufficient')
          props().onBuyFranchise(tongs.id)
        } else {
          props().onCycleBuyAmount()
        }
        const actionNote = sharesNote || 'Buy amount: Max.'
        expect(props()).toMatchObject({ upgradeNote: 'Not enough Cash to buy Night Shift.', sharesNote, actionNote })
        expect(moveOn()).toMatchObject({ upgradeNote: '', sharesNote, actionNote })
      },
    )

    it.each([
      ['notWon', 'You cannot move on yet.'],
      ['noNext', 'This is the last location of the region, so there is nowhere to move on to.'],
    ] as const)('keeps feedback when Move on returns %s', (result, locationNote) => {
      const { dispatch, focusStatus, props } = setup(lead, ['ok'])
      props().onClick()
      dispatch.mockReturnValueOnce('insufficient')
      props().onBuyFranchise(tongs.id)
      dispatch.mockReturnValueOnce('insufficient')
      props().onBuyNightShift()
      dispatch.mockReturnValueOnce('insufficient')
      props().onBuy(bun)
      const before = {
        feedback: props().feedback,
        actionNote: `Not enough Cash to buy ${bunName}.`,
        upgradeNote: 'Not enough Cash to buy Night Shift.',
        sharesNote: `Not enough Shares to buy ${tongs.name}.`,
      }
      expect(props().feedback?.counted).toBe(true)
      expect(props()).toMatchObject(before)
      dispatch.mockReturnValueOnce(result)
      props().onMoveOn()
      expect(props()).toMatchObject({ ...before, locationNote })
      expect(focusStatus).not.toHaveBeenCalled()
    })
  })
})

// Story 10.5: the end-of-slice screen's session state (whether Keep playing was pressed, and whether the region-complete
// achievement was unlocked in this session), and the location line of a game that loads already won.
describe('the end of the slice (Story 10.5, AC 3 and 4)', () => {
  const last = config.regions[0]!.locations.length - 1
  const win = { heldSince: 5, peakShare: 0.96 }
  const fete = config.achievements.find((a) => a.condition.kind === 'endOfSlice')!
  const placed = { location: last, win, endOfSlice: true }

  it('starts with the screen not dismissed and no unlock this session', () => {
    expect(setup().props().endOfSlice).toEqual({ dismissed: false, unlocked: [] })
  })

  it('names the region-complete achievement as unlocked now when it arrives while the player is here', () => {
    const { props, move, redraw } = setup({ location: last })
    move({ ...placed, achievements: [fete.id], revision: 1 })
    expect(props().endOfSlice).toEqual({ dismissed: false, unlocked: [fete.name] })
    expect(redraw).toHaveBeenCalled()
  })

  it('names nothing for a game that loads with the achievement already held, so a reload does not repeat it', () => {
    const { props, move } = setup({ ...placed, achievements: [fete.id] })
    move({ revision: 1 })
    expect(props().endOfSlice).toEqual({ dismissed: false, unlocked: [] })
  })

  it('does not name an achievement that has nothing to do with the end of the slice', () => {
    const other = config.achievements.find((a) => a.condition.kind !== 'endOfSlice')!
    const { props, move } = setup()
    move({ achievements: [other.id], revision: 1 })
    expect(props().endOfSlice.unlocked).toEqual([])
  })

  it('Keep playing dismisses the screen for this session, redraws, and puts focus on the play area', () => {
    const { props, redraw, focusPlay, dispatch } = setup(placed)
    props().onKeepPlaying()
    expect(props().endOfSlice.dismissed).toBe(true)
    expect(redraw).toHaveBeenCalled()
    expect(focusPlay).toHaveBeenCalledTimes(1)
    // Nothing is sent to the core: the slice has ended for good and every system already runs (D17).
    expect(dispatch).not.toHaveBeenCalled()
  })

  it('a second controller, as after a reload, starts with the screen not dismissed', () => {
    const one = setup(placed)
    one.props().onKeepPlaying()
    expect(setup(placed).props().endOfSlice.dismissed).toBe(false)
  })
})

// Story 10.6: sequences for identical messages, the achievement announcement, the branches no test reached, and focus when a
// purchase removes its own button.
describe('messages, achievements and focus (Story 10.6, AC 3 and 4)', () => {
  it('counts an identical refusal as a new message, so it is announced again (AC 3)', () => {
    const { props } = setup({}, ['insufficient'])
    props().onBuy(bun)
    const first = props().seq.action
    const said = props().actionNote
    props().onBuy(bun)
    expect(props().actionNote).toBe(said)
    expect(props().seq.action).toBeGreaterThan(first)
  })

  it('says a purchase from the Upgrades or Shares tab through the same play region, so it is mounted before it is used (AC 3)', () => {
    const { props } = setup({}, ['insufficient'])
    props().onBuyNightShift()
    expect(props().actionNote).toBe('Not enough Cash to buy Night Shift.')
    props().onBuyFranchise(config.franchise[0]!.id)
    expect(props().actionNote).toMatch(/^Not enough Shares to buy /)
  })

  it('starts with every region empty and every sequence at 0', () => {
    const { props } = setup()
    expect(props().seq).toEqual({ action: 0, event: 0, boost: 0, location: 0, achievement: 0 })
    expect(props().achievementNote).toBe('')
  })

  it('announces an achievement unlocked while playing, naming it', () => {
    const { props, move } = setup()
    const hot = config.achievements.find((a) => a.id === 'hot-off-the-grill')!
    move({ achievements: [hot.id], revision: 1 })
    expect(props().achievementNote).toBe(`Achievement unlocked: ${hot.name}.`)
    expect(props().seq.achievement).toBe(1)
  })

  it('does not announce what the loaded game already holds (the load unlocks are retroactive)', () => {
    const ids = config.achievements.slice(0, 4).map((a) => a.id)
    const { props } = setup({ achievements: ids })
    expect(props().achievementNote).toBe('')
    expect(props().seq.achievement).toBe(0)
  })

  it('says several unlocks from one publish as one message, not one each', () => {
    const { props, move, redraw } = setup()
    const [a, b, c] = config.achievements
    const before = redraw.mock.calls.length
    move({ achievements: [a!.id, b!.id, c!.id], revision: 1 })
    expect(props().seq.achievement).toBe(1)
    expect(props().achievementNote).toMatch(
      new RegExp(`^Achievements unlocked: ${a!.name}, ${b!.name} and ${c!.name}\\.`),
    )
    expect(redraw.mock.calls.length).toBe(before + 1)
  })

  it('says what bulk-buy is when the achievement that unlocks it arrives, so the Buy amount control is not a surprise (AC 3)', () => {
    const { props, move } = setup()
    const fete = config.achievements.find((a) => a.unlock === 'bulk-buy')!
    move({ achievements: [fete.id], revision: 1 })
    expect(props().achievementNote).toBe(
      `Achievement unlocked: ${fete.name}. Bulk-buy is unlocked: choose a Buy amount in the Settings tab. Phase 1 ends here.`,
    )
  })

  it('words the branches of Move on and Buy that no test reached', () => {
    const noNext = setup({}, ['noNext'])
    noNext.props().onMoveOn()
    expect(noNext.props().locationNote).toBe(
      'This is the last location of the region, so there is nowhere to move on to.',
    )
    const other = setup({}, ['unknown'])
    other.props().onMoveOn()
    expect(other.props().locationNote).toBe('Move on did not happen.')
    const clicked = setup({}, ['unknown'])
    clicked.props().onClick()
    expect(clicked.props().actionNote).toBe('That click could not be counted.')
    for (const result of ['maxed', 'capped', 'notUnlocked'] as const) {
      const bought = setup({}, [result])
      bought.props().onBuy(bun)
      expect(bought.props().actionNote).toBe(`${bunName} could not be bought.`)
    }
  })

  it('puts focus on the tab panel when Night Shift reaches its top level and its button leaves (AC 4)', () => {
    const { props, dispatch, move, focusPanel } = setup({ conquered: [] }, ['ok'])
    dispatch.mockImplementation(() => {
      move({ dimensionScope: { nightShift: config.balance.NIGHT_SHIFT_MAX_LEVEL }, revision: 2 })
      return 'ok'
    })
    props().onBuyNightShift()
    expect(focusPanel).toHaveBeenCalledTimes(1)
  })

  it('leaves focus on the button for a purchase that does not reach the top level', () => {
    const { props, dispatch, move, focusPanel } = setup({}, ['ok'])
    dispatch.mockImplementation(() => {
      move({ dimensionScope: { nightShift: 1 }, revision: 2 })
      return 'ok'
    })
    props().onBuyNightShift()
    expect(focusPanel).not.toHaveBeenCalled()
  })

  it('puts focus on the tab panel when a Franchise upgrade reaches its top level', () => {
    const { props, dispatch, move, focusPanel } = setup({}, ['ok'])
    const tongs = config.franchise[0]!
    dispatch.mockImplementation(() => {
      move({ franchiseLevels: { [tongs.id]: tongs.maxLevel }, revision: 2 })
      return 'ok'
    })
    props().onBuyFranchise(tongs.id)
    expect(focusPanel).toHaveBeenCalledTimes(1)
  })

  it('puts focus on the tab panel when a dividend reaches its cap, and says a dividend refusal through the play region', () => {
    const lead = {
      location: 1,
      conquered: [
        {
          region: 0,
          location: 0,
          peakShare: 0.9,
          secondsHeld: 60,
          dominance: 0.5,
          startDividendPct: 0.04,
          dominanceBonus: 0,
        },
      ],
      owned: { [bun]: 5 },
      revision: 1,
    }
    const { props, dispatch, move, focusPanel } = setup(lead, ['insufficient'])
    props().onBuyDividend(0, 0)
    expect(props().actionNote).toBe(props().upgradeNote)
    expect(props().actionNote).toMatch(/^Not enough Cash to upgrade/)
    expect(focusPanel).not.toHaveBeenCalled()
    dispatch.mockImplementation(() => {
      move({ dividendLevels: { '0.0': 8 }, revision: 3 })
      return 'ok'
    })
    props().onBuyDividend(0, 0)
    expect(focusPanel).toHaveBeenCalledTimes(1)
  })

  it('says the end of the slice in the achievement message, because its dialog may not be able to take focus', () => {
    const { props, move } = setup()
    const fete = config.achievements.find((a) => a.condition.kind === 'endOfSlice')!
    move({ achievements: [fete.id], revision: 1 })
    expect(props().achievementNote).toMatch(/Phase 1 ends here\.$/)
  })

  it('announces nothing for a publish that changes nothing after a load that held achievements', () => {
    const ids = config.achievements.slice(0, 4).map((a) => a.id)
    const { props, move } = setup({ achievements: ids })
    move({ time: 5 })
    expect(props().achievementNote).toBe('')
    expect(props().seq.achievement).toBe(0)
  })
})
