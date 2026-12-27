// Story 10.2: what the play screen says and does, from the game's own state. Component rendering is in src/ui/play.test.ts.
import { describe, expect, it, vi } from 'vitest'
import { ZERO, fromNumber, toNumber } from '../core/big/index.ts'
import type { Big } from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import type { Action, ApplyResult, GameState } from '../core/index.ts'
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

const setup = (patch: Partial<GameState> = {}, results: ApplyResult[] = ['ok']) => {
  const { store, publish } = createSnapshotStore(snapshotOf({ ...first(), ...patch }), () => undefined)
  const dispatched: Action[] = []
  const queue = [...results]
  const dispatch = vi.fn((action: Action): ApplyResult => {
    dispatched.push(action)
    return queue.length > 1 ? queue.shift()! : queue[0]!
  })
  const redraw = vi.fn()
  const focusStatus = vi.fn()
  const controller = createPlayController({
    store,
    dispatch,
    buyAction: (item) => ({ type: 'buy', item, amount: 1 }),
    config,
    format,
    redraw,
    focusStatus,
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
})
