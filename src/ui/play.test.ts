// Story 10.2 at component level: the play screen's click and buy controls, rival event and boost panels, Move on, the
// customer and the live regions. Playwright (tests/e2e/play.spec.ts) checks the same screen in a real browser, with axe.
import { h } from 'preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ZERO, fromNumber, toNumber } from '../core/big/index.ts'
import { GRILL_MASTER_ID, createCore } from '../core/index.ts'
import type { BuyAmount, GameState } from '../core/index.ts'
import { config } from '../data/index.ts'
import { createSnapshotStore } from '../runtime/index.ts'
import type { CustomerProps } from './Customer.tsx'
import { byRole, byTag, fire, installFakeDom, withAttr } from './fake-dom.testing.ts'
import type { FakeNode } from './fake-dom.testing.ts'
import { format } from './format/index.ts'
import { NO_PLAY, moveOnDestination, wonNote } from './play.ts'
import type { PlayProps } from './play.ts'
import { Shell } from './Shell.tsx'
import { GameContext } from './useGame.ts'
import type { GameView } from './useGame.ts'

const core = createCore(config)
let dom: ReturnType<typeof installFakeDom> | undefined
afterEach(() => dom?.dispose())

const named = (value: number) => format(fromNumber(value), { numberFormat: 'named' })
const bun = config.regions[0]!.itemIds[0]!
const bunName = config.items.find((i) => i.id === bun)!.name
const earning = { owned: { [bun]: 5 }, revision: 1 }

const mount = (
  patch: Partial<GameState> = {},
  play: Partial<PlayProps> = {},
  options: { amount?: BuyAmount; customer?: CustomerProps } = {},
) => {
  dom = installFakeDom()
  const state = { ...core.initialState(1), ...patch }
  const { store, publish } = createSnapshotStore(
    { state, derived: core.derive(state, core.context()) },
    () => undefined,
  )
  const view: GameView = {
    store,
    core,
    config,
    format: (value) => format(value, { numberFormat: 'named' }),
    buyAmount: () => options.amount ?? 1,
    keyboardShortcuts: () => true,
  }
  const tree = (nextPlay: Partial<PlayProps>) =>
    h(
      GameContext.Provider,
      { value: view },
      h(Shell, { play: { ...NO_PLAY, ...nextPlay }, customer: options.customer }),
    )
  dom.draw(tree(play))
  const move = async (next: Partial<GameState>) => {
    const moved = { ...store.getSnapshot().state, ...next }
    publish({ state: moved, derived: core.derive(moved, core.context()) })
    await dom!.flush()
  }
  return { root: dom.root, move, redraw: (nextPlay: Partial<PlayProps>) => dom!.draw(tree(nextPlay)) }
}

const button = (root: FakeNode, name: RegExp | string) => {
  const found = byTag(root, 'button').filter((b) =>
    typeof name === 'string' ? b.textContent.trim() === name : name.test(b.textContent),
  )
  expect(found, `a button named ${String(name)}`).toHaveLength(1)
  return found[0]!
}
const section = (root: FakeNode, label: string) => {
  const found = withAttr(root, 'aria-label', label)
  expect(found, `a section labeled ${label}`).toHaveLength(1)
  return found[0]!
}
const liveRegions = (node: FakeNode) => node.descendants().filter((n) => n.attr('role') === 'status')

describe('Grill Master and the Cash line (AC 2)', () => {
  it('has a native Click Grill Master button that calls the click handler once per press', () => {
    const onClick = vi.fn()
    const { root } = mount({}, { onClick })
    const click = button(root, /Click Grill Master/)
    expect(click.attr('type')).toBe('button')
    fire(click, 'click')
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('shows the Cash and the income through the number format', () => {
    const { root } = mount({ ...earning, cash: fromNumber(1.5e9) })
    const income = toIncome({ ...core.initialState(1), ...earning })
    // Named, not the raw digits: the figure goes through ui/format.
    expect(named(1.5e9)).not.toBe('1500000000')
    expect(root.textContent).toContain(`Cash £${named(1.5e9)}`)
    expect(root.textContent).toContain(`£${income} per second`)
  })

  it('shows a counted click as the value it paid, and an ignored one as words, both as visible text', () => {
    const counted = mount({ ...earning }, { feedback: { sequence: 1, counted: true, text: '+£7' } })
    expect(counted.root.textContent).toContain('+£7')
    dom!.dispose()
    const ignored = mount(
      {},
      { feedback: { sequence: 2, counted: false, text: 'Too fast: that click did not count.' } },
    )
    expect(ignored.root.textContent).toMatch(/Too fast: that click did not count/)
    expect(ignored.root.textContent).not.toContain('+£')
  })

  it('shows no feedback before the first click', () => {
    const { root } = mount()
    expect(root.textContent).not.toContain('+£')
    expect(root.textContent).not.toContain('Too fast')
  })

  it('restarts the feedback for each click by giving it a new key, so a CSS animation plays again', async () => {
    const { root, redraw } = mount({}, { feedback: { sequence: 1, counted: true, text: '+£1' } })
    const first = withAttr(root, 'data-click-feedback')[0]!
    redraw({ feedback: { sequence: 2, counted: true, text: '+£1' } })
    await dom!.flush()
    expect(withAttr(root, 'data-click-feedback')[0]).not.toBe(first)
  })
})

describe('the share bar on the play screen (AC 1)', () => {
  const bar = (root: FakeNode) => byRole(root, 'progressbar')[0]!
  const shown = (root: FakeNode) => /Your market share: ([\d.]+)%/.exec(root.textContent)![1]!

  it('keeps its numeric label and its value the same as the game moves', async () => {
    const { root, move } = mount()
    const before = Number(bar(root).attr('aria-valuenow'))
    expect(String(before)).toBe(shown(root))
    await move({ owned: { [bun]: 50 }, revision: 1 })
    const after = Number(bar(root).attr('aria-valuenow'))
    expect(after).toBeGreaterThan(before)
    expect(String(after)).toBe(shown(root))
  })
})

describe('buying (AC 2)', () => {
  it('has a native Buy button for Grill Master and for each item of the region, named for what it buys', () => {
    const { root } = mount()
    const names = [
      'Grill Master',
      ...config.regions[0]!.itemIds.map((id) => config.items.find((i) => i.id === id)!.name),
    ]
    for (const name of names) {
      const buy = button(root, new RegExp(`^Buy ${name}`))
      expect(buy.attr('type')).toBe('button')
    }
  })

  it.each([1, 2])('shows all reached equipment in config order in region index %i', (region) => {
    const { root } = mount({ region })
    const reached = config.regions.slice(0, region + 1).flatMap(({ itemIds }) => itemIds)
    const names = ['Grill Master', ...reached.map((id) => config.items.find((item) => item.id === id)!.name)]
    const [list] = withAttr(root, 'aria-labelledby', 'equipment-heading')
    expect(byTag(list!, 'button').map((buy) => buy.textContent.trim())).toEqual(names.map((name) => `Buy ${name}`))
  })

  it('calls the buy handler with the item id', () => {
    const onBuy = vi.fn()
    const { root } = mount({}, { onBuy })
    fire(button(root, new RegExp(`^Buy ${bunName}`)), 'click')
    fire(button(root, /^Buy Grill Master/), 'click')
    expect(onBuy.mock.calls).toEqual([[bun], [GRILL_MASTER_ID]])
  })

  it('prints levels and costs through the number format', () => {
    const { root } = mount({ owned: { [bun]: 1234 }, revision: 1 })
    const cost = core.derive({ ...core.initialState(1), owned: { [bun]: 1234 }, revision: 1 }, core.context())
      .itemCosts[bun]!
    const [list] = withAttr(root, 'aria-labelledby', 'equipment-heading')
    expect(list!.textContent).toContain(`Level 1,234, costs £${format(cost, { numberFormat: 'named' })}`)
  })

  it('says in words when the Cash does not cover the next level, and not when it does', () => {
    const poor = mount({ cash: ZERO })
    expect(poor.root.textContent).toContain('Not enough Cash yet')
    dom!.dispose()
    const rich = mount({ cash: fromNumber(1e12) })
    expect(rich.root.textContent).not.toContain('Not enough Cash yet')
  })

  it('shows the amount that will be bought, with the core price of that many levels', () => {
    const state = { ...core.initialState(1), cash: fromNumber(1e15) }
    const first = core.derive(state, core.context()).itemCosts[bun]!
    const ten = format(core.bulk.cost(first, 10), { numberFormat: 'named' })
    const { root } = mount({ cash: fromNumber(1e15) }, {}, { amount: 10 })
    expect(button(root, new RegExp(`^Buy ${bunName}`)).textContent).toContain(`10 for £${ten}`)
  })

  it('shows how many Max would buy now', () => {
    const state = { ...core.initialState(1), cash: fromNumber(1e15) }
    const first = core.derive(state, core.context()).itemCosts[bun]!
    const count = core.bulk.affordable(first, state.cash, Number.MAX_SAFE_INTEGER)
    expect(count).toBeGreaterThan(10)
    const { root } = mount({ cash: fromNumber(1e15) }, {}, { amount: 'max' })
    expect(button(root, new RegExp(`^Buy ${bunName}`)).textContent).toContain(`${count} for £`)
  })

  it('links the button to the words that say the Cash falls short, and to nothing when it does not', () => {
    const poor = mount({ cash: ZERO })
    const buy = button(poor.root, new RegExp(`^Buy ${bunName}`))
    const short = withAttr(poor.root, 'id', `short-${bun}`)[0]!
    expect(buy.attr('aria-describedby')).toBe(`short-${bun}`)
    expect(short.textContent).toBe('Not enough Cash yet')
    dom!.dispose()
    const rich = mount({ cash: fromNumber(1e12) })
    expect(button(rich.root, new RegExp(`^Buy ${bunName}`)).attr('aria-describedby')).toBeUndefined()
  })

  it('never disables a Buy button: the core decides, and says why', () => {
    const { root } = mount({ cash: ZERO })
    for (const b of byTag(root, 'button')) {
      expect(b.attr('disabled')).toBeUndefined()
      expect(b.attr('aria-disabled')).toBeUndefined()
    }
  })

  it('styles the equipment shortfall as Cash crosses the price and still handles a press', async () => {
    const onBuy = vi.fn()
    const { root, move } = mount({ cash: ZERO }, { onBuy })
    const buy = button(root, new RegExp(`^Buy ${bunName}`))
    const shortId = `short-${bun}`
    expect(buy.attr('class')).toBe('buy-short')
    expect(buy.attr('aria-describedby')).toBe(shortId)
    expect(withAttr(root, 'id', shortId)[0]?.textContent).toBe('Not enough Cash yet')
    expect(buy.attr('disabled')).toBeUndefined()
    expect(buy.attr('aria-disabled')).toBeUndefined()
    fire(buy, 'click')
    expect(onBuy.mock.calls).toEqual([[bun]])

    await move({ cash: fromNumber(1e12) })
    expect(buy.attr('class')).toBeUndefined()
    expect(buy.attr('aria-describedby')).toBeUndefined()
    expect(withAttr(root, 'id', shortId)).toHaveLength(0)

    await move({ cash: ZERO })
    expect(buy.attr('class')).toBe('buy-short')
    expect(buy.attr('aria-describedby')).toBe(shortId)
    expect(withAttr(root, 'id', shortId)[0]?.textContent).toBe('Not enough Cash yet')
  })

  it('styles an equipment Buy button when Cash covers one level but falls short of ten', () => {
    const state = core.initialState(1)
    const first = core.derive(state, core.context()).itemCosts[bun]!
    const { root } = mount({ cash: first }, {}, { amount: 10 })
    expect(button(root, new RegExp(`^Buy ${bunName}`)).attr('class')).toBe('buy-short')
  })

  it('leaves an equipment Buy button unstyled when Cash exactly covers ten levels', () => {
    const state = core.initialState(1)
    const first = core.derive(state, core.context()).itemCosts[bun]!
    const { root } = mount({ cash: core.bulk.cost(first, 10) }, {}, { amount: 10 })
    expect(button(root, new RegExp(`^Buy ${bunName} 10 for £`)).attr('class')).toBeUndefined()
  })

  it('styles the Max fallback as short until Cash covers exactly one level', async () => {
    const state = core.initialState(1)
    const first = core.derive(state, core.context()).itemCosts[bun]!
    const { root, move } = mount({ cash: ZERO }, {}, { amount: 'max' })
    const buy = button(root, new RegExp(`^Buy ${bunName} 1 for £`))
    expect(buy.attr('class')).toBe('buy-short')
    expect(withAttr(root, 'id', `short-${bun}`)[0]?.textContent).toBe('Not enough Cash yet')

    await move({ cash: first })
    expect(buy.attr('class')).toBeUndefined()
    expect(withAttr(root, 'id', `short-${bun}`)).toHaveLength(0)
  })

  it('says in words that the Cash falls short of the chosen amount, though it covers one level', () => {
    const state = core.initialState(1)
    const first = core.derive(state, core.context()).itemCosts[bun]!
    const cash = fromNumber(toNumber(first) * 2)
    expect(toNumber(core.bulk.cost(first, 10))).toBeGreaterThan(toNumber(cash))
    const { root } = mount({ cash }, {}, { amount: 10 })
    expect(root.textContent).toContain('Not enough Cash yet')
    expect(button(root, new RegExp(`^Buy ${bunName}`)).attr('aria-describedby')).toBe(`short-${bun}`)
  })

  it('names the price of one level for Max when the Cash covers none, and says it falls short', () => {
    const state = core.initialState(1)
    const first = core.derive(state, core.context()).itemCosts[bun]!
    const { root } = mount({ cash: ZERO }, {}, { amount: 'max' })
    const label = button(root, new RegExp(`^Buy ${bunName}`)).textContent
    expect(label).toBe(`Buy ${bunName} 1 for £${format(first, { numberFormat: 'named' })}`)
    expect(root.textContent).toContain('Not enough Cash yet')
  })

  it('shows a single level without a count', () => {
    const { root } = mount()
    expect(button(root, new RegExp(`^Buy ${bunName}`)).textContent).toBe(`Buy ${bunName}`)
  })
})

describe('a rival event (AC 4)', () => {
  const rain = config.events.find((e) => e.id === 'rain-shower')!
  const active = (patch: Partial<NonNullable<GameState['activeEvent']>> = {}): Partial<GameState> => ({
    ...earning,
    time: 100,
    activeEvent: {
      id: rain.id,
      target: rain.target,
      multiplier: rain.multiplier,
      counterFactor: rain.counterFactor,
      counter: ZERO,
      startedAt: 100,
      endsAt: 100 + rain.durationSeconds,
      ...patch,
    },
  })

  it('shows its name, effect and time left as text', () => {
    const { root } = mount(active())
    const panel = section(root, 'Rival event')
    expect(panel.textContent).toContain(rain.name)
    expect(panel.textContent).toContain(`Your income x${rain.multiplier}`)
    expect(panel.textContent).toContain(`${rain.durationSeconds} seconds left`)
  })

  it('does not count a float error as an extra second for an event either', () => {
    const { root } = mount({ ...active({ startedAt: 2.2, endsAt: 32.2 }), time: 2.2 })
    expect(section(root, 'Rival event').textContent).toContain('30 seconds left')
  })

  it('rounds the time left up, and says one second for one', () => {
    const { root } = mount(active({ endsAt: 100.2 }))
    expect(section(root, 'Rival event').textContent).toContain('1 second left')
    expect(section(root, 'Rival event').textContent).not.toContain('1 seconds')
  })

  it('shows the counter progress as text and as a progress element with a name', () => {
    const state = { ...core.initialState(1), ...earning }
    const goal = core.derive(state, core.context()).locationIncomeBeforeEvents
    // A quarter of the way: the goal is the income before events times the counter factor.
    const quarter = fromNumber(toNumber(goal) * rain.counterFactor * 0.25)
    const { root } = mount(active({ counter: quarter }))
    const panel = section(root, 'Rival event')
    const [bar] = byTag(panel, 'progress')
    expect(bar).toBeDefined()
    expect(bar!.attr('max')).toBe('100')
    expect(Number(bar!.attr('value'))).toBe(25)
    expect(bar!.attr('aria-label')).toBe('Counter progress')
    expect(panel.textContent).toContain('Counter: 25%')
  })

  it('shows no progress element and no event text when no event runs', () => {
    const { root } = mount(earning)
    const panel = section(root, 'Rival event')
    expect(byTag(panel, 'progress')).toHaveLength(0)
    expect(panel.textContent.trim()).toBe('')
  })

  it('says what a rival event does to the rival in words', () => {
    const fish = config.events.find((e) => e.id === 'fish-friday-rush')!
    const { root } = mount(
      active({ id: fish.id, target: fish.target, multiplier: fish.multiplier, counterFactor: fish.counterFactor }),
    )
    expect(section(root, 'Rival event').textContent).toContain(`Rival income x${fish.multiplier}`)
  })

  it('announces through a polite live region that is in the page before the message', async () => {
    const { root, redraw } = mount(earning)
    const [region] = liveRegions(section(root, 'Rival event'))
    expect(region).toBeDefined()
    expect(region!.textContent).toBe('')
    redraw({ eventNote: `${rain.name} has started.` })
    await dom!.flush()
    expect(liveRegions(section(root, 'Rival event'))[0]).toBe(region)
    expect(region!.textContent).toBe(`${rain.name} has started.`)
  })
})

describe('a Food critic boost (AC 6)', () => {
  it('does not count a float error as an extra second: 30 seconds of boost read 30', () => {
    // 32.2 - 2.2 is 30.000000000000004, which rounded up would read 31.
    const { root } = mount({ time: 2.2, customerBoost: { multiplier: 2, endsAt: 32.2 } })
    expect(section(root, 'Food critic boost').textContent).toContain('income x2, 30 seconds left')
  })

  it('shows its multiplier and time left as text', () => {
    const { root } = mount({ time: 50, customerBoost: { multiplier: 2, endsAt: 62.4 } })
    expect(section(root, 'Food critic boost').textContent).toContain('Food critic boost: income x2, 13 seconds left')
  })

  it('shows nothing while no boost runs, and announces its end through a polite live region', async () => {
    const { root, redraw } = mount()
    const panel = section(root, 'Food critic boost')
    expect(panel.textContent.trim()).toBe('')
    const [region] = liveRegions(panel)
    expect(region!.textContent).toBe('')
    redraw({ boostNote: 'The Food critic boost has ended.' })
    await dom!.flush()
    expect(region!.textContent).toBe('The Food critic boost has ended.')
  })
})

describe('a won location (AC 3)', () => {
  const win = { heldSince: 5, peakShare: 0.96 }

  it('shows Move on once the location is won, and the handler runs only when it is pressed', () => {
    const onMoveOn = vi.fn()
    const { root } = mount({ win }, { onMoveOn })
    expect(onMoveOn).not.toHaveBeenCalled()
    fire(button(root, /^Move on/), 'click')
    expect(onMoveOn).toHaveBeenCalledTimes(1)
  })

  it('names the location Move on goes to', () => {
    const { root } = mount({ win })
    expect(button(root, /^Move on/).textContent).toContain('Duck Pond Fair')
  })

  it('has no Move on button before the win', () => {
    const { root } = mount()
    expect(byTag(root, 'button').some((b) => /Move on/.test(b.textContent))).toBe(false)
  })

  it('has no Move on button at the terminal location', () => {
    const region = config.dimensionUnlockRegion - 1
    const last = config.regions[region]!.locations.length - 1
    const { root } = mount({ win, region, location: last, endOfSlice: true })
    expect(byTag(root, 'button').some((b) => /Move on/.test(b.textContent))).toBe(false)
  })

  // The spec-10-2 entry: a game that loads already won has said nothing in the live region, which is mounted empty.
  it('states a win the game loaded with as plain text, and keeps the live region empty', () => {
    const { root } = mount({ win })
    const status = section(root, 'Location status')
    expect(liveRegions(status).map((n) => n.textContent)).toEqual([''])
    expect(status.textContent).toContain('You have won Parish Green. Press Move on when you are ready.')
  })

  it('states a loaded win of the last location without a Move on to press', () => {
    const region = config.dimensionUnlockRegion - 1
    const { name, locations } = config.regions[region]!
    const last = locations.length - 1
    const { root } = mount({ win, region, location: last, endOfSlice: true })
    expect(section(root, 'Location status').textContent).toContain(
      `You have won ${locations[last]!.name}, the last location of ${name}.`,
    )
  })

  it('does not say it twice once the live region has said it', () => {
    const note = 'You have won Parish Green. Press Move on when you are ready.'
    const { root } = mount({ win }, { locationNote: note })
    const said = section(root, 'Location status').textContent.split(note).length - 1
    expect(said).toBe(1)
  })

  it('says nothing before a win', () => {
    expect(section(mount().root, 'Location status').textContent).not.toContain('You have won')
  })

  it('is a focusable region that holds a polite live region, so focus has somewhere to go after Move on', () => {
    const { root } = mount()
    const status = section(root, 'Location status')
    expect(status.attr('tabindex')).toBe('-1')
    expect(liveRegions(status)).toHaveLength(1)
  })
})

describe('the customer (AC 5)', () => {
  const customer: CustomerProps = {
    customer: { type: 'food-critic', name: 'Food critic' },
    announcement: 'A Food critic has arrived.',
    announcementSeq: 1,
    offer: 'Income x2 for 30 seconds.',
    bigOffer: '',
    playing: false,
    open: false,
    onOpen: () => {},
    onTake: () => {},
    onPlay: () => {},
    onDismiss: () => {},
  }

  it('renders the Story 9.1 customer component inside the play screen, once', () => {
    const { root } = mount({}, {}, { customer })
    const region = section(root, 'Customer')
    expect(region.textContent).toContain('A Food critic has arrived.')
    expect(byTag(region, 'button').map((b) => b.textContent)).toEqual([
      'Food critic',
      'Take the free reward',
      'Dismiss Food critic',
    ])
  })

  it('places it between the stand and the item list', () => {
    const { root } = mount({}, {}, { customer })
    const order = root.descendants()
    const at = (n: FakeNode) => order.indexOf(n)
    const stand = withAttr(root, 'data-art-slot', 'stand-1')[0]!
    const items = withAttr(root, 'aria-labelledby', 'equipment-heading')[0]!
    expect(at(stand)).toBeLessThan(at(section(root, 'Customer')))
    expect(at(section(root, 'Customer'))).toBeLessThan(at(items))
  })

  it('draws no customer region when none is supplied', () => {
    const { root } = mount()
    expect(withAttr(root, 'aria-label', 'Customer')).toHaveLength(0)
  })
})

describe('live regions (AC 4, 6; WCAG 4.1.3)', () => {
  it('mounts every live region empty, as role="status" with no aria-live attribute', () => {
    const { root } = mount()
    const regions = liveRegions(root)
    expect(regions.length).toBeGreaterThanOrEqual(4)
    for (const region of regions) expect(region.textContent).toBe('')
    expect(withAttr(root, 'aria-live')).toHaveLength(0)
  })

  it('says a cap-ignored click and a refused buy in a polite live region', async () => {
    const { root, redraw } = mount()
    redraw({ actionNote: 'Not enough Cash to buy Bun Tray.' })
    await dom!.flush()
    expect(liveRegions(root).some((r) => r.textContent === 'Not enough Cash to buy Bun Tray.')).toBe(true)
  })
})

function toIncome(state: GameState): string {
  return format(core.derive(state, core.context()).incomePerSecond, { numberFormat: 'named' })
}

// OD5: the Map row, the Move on button and the win note share one rule, and it is the core's: a won cart moves on whenever a next
// location exists (createMoveOn refuses only `notWon` and `noNext`), whatever that location is called.
describe('the Move on destination (issue #150, finding 7)', () => {
  const places = config.regions[0]!.locations
  const won = { region: 0, win: { heldSince: 0, peakShare: 0.9 }, endOfSlice: false }
  const shipped = config
  const unnamed = {
    dimensionUnlockRegion: 1,
    regions: [{ ...config.regions[0]!, locations: places.map((p, i) => (i === 1 ? { ...p, name: '' } : p)) }],
  }

  it('is the next location once the cart is won', () => {
    expect(moveOnDestination(shipped, { ...won, location: 0 })).toBe(places[1])
    expect(wonNote(shipped, { ...won, location: 0 })).toBe(
      `You have won ${places[0]!.name}. Press Move on when you are ready.`,
    )
  })

  it('is nothing before the win', () => {
    expect(moveOnDestination(shipped, { ...won, location: 0, win: null })).toBeUndefined()
  })

  it.each([0, 1])('offers the first location of the next region after a final win in region index %i', (region) => {
    const location = config.regions[region]!.locations.length - 1
    const state = { ...won, region, location }
    expect(moveOnDestination(shipped, { ...state, win: null })).toBeUndefined()
    expect(moveOnDestination(shipped, state)).toBe(config.regions[region + 1]!.locations[0])
    expect(wonNote(shipped, state)).toContain('Press Move on when you are ready.')
  })

  it('uses the configured cutoff even when more regions exist', () => {
    const state = { ...won, location: places.length - 1 }
    const cutoff = { regions: config.regions, dimensionUnlockRegion: 1 }
    expect(moveOnDestination(cutoff, state)).toBeUndefined()
    expect(wonNote(cutoff, state)).toContain('the last location of')
  })

  it('is nothing once the slice has ended', () => {
    expect(moveOnDestination(shipped, { ...won, location: 0, endOfSlice: true })).toBeUndefined()
  })

  it('still offers a next location whose name is empty, as the core would let the player move', () => {
    expect(moveOnDestination(unnamed, { ...won, location: 0 })).toBe(unnamed.regions[0]!.locations[1])
    expect(wonNote(unnamed, { ...won, location: 0 })).toBe(
      `You have won ${places[0]!.name}. Press Move on when you are ready.`,
    )
  })
})
