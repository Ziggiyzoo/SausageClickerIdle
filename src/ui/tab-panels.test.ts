// Story 10.3 at component level: what each tab shows (Map, Upgrades, Shares, Achievements) and the hidden achievement's name.
// The Settings tab's wiring is in shell-failure.test.ts. Playwright (tests/e2e/tabs.spec.ts) checks the same tabs in a real
// browser, with axe.
import { h, options } from 'preact'
import type { ComponentChildren } from 'preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ONE, div, fromNumber, max, sub, toNumber } from '../core/big/index.ts'
import { createCore, dividendKey } from '../core/index.ts'
import type { Conquered, GameConfig, GameState } from '../core/index.ts'
import { config } from '../data/index.ts'
import { createSnapshotStore } from '../runtime/index.ts'
import { byRole, byTag, fire, installFakeDom, withAttr } from './fake-dom.testing.ts'
import type { FakeNode } from './fake-dom.testing.ts'
import { format } from './format/index.ts'
import type { OfflineOffersProps } from './OfflineOffers.tsx'
import { NO_PLAY, shownNumber } from './play.ts'
import type { PlayProps } from './play.ts'
import { Shell } from './Shell.tsx'
import { TABS } from './tabs.ts'
import { GameContext } from './useGame.ts'
import type { GameView } from './useGame.ts'

const core = createCore(config)
const balance = config.balance
// Preact runs a component's effects from a 100 ms timer unless `act` is running. A timer left by an earlier render makes
// `act` miss the effects of a later one, so a store subscription lands after `flush` returns and a `move` is not drawn.
// A zero delay keeps every effect inside the `setTimeout(0)` that `flush` already awaits.
options.requestAnimationFrame = (callback) => void setTimeout(callback, 0)
let dom: ReturnType<typeof installFakeDom> | undefined
afterEach(() => dom?.dispose())

const named = (value: number) => format(fromNumber(value), { numberFormat: 'named' })
const bun = config.regions[0]!.itemIds[0]!
const region = config.regions[0]!
const record = (location: number, startDividendPct = 0.04): Conquered => ({
  region: 0,
  location,
  peakShare: 0.9,
  secondsHeld: 60,
  dominance: 0.5,
  startDividendPct,
  dominanceBonus: 0.1,
})
const third: Partial<GameState> = {
  location: 2,
  owned: { [bun]: 20 },
  conquered: [record(0), record(1, 0.06)],
  cash: fromNumber(1e6),
  shares: fromNumber(500),
  revision: 1,
}

const OFFER = { text: 'Before you go: play for a boost.', label: 'Play Sausage Catch for a before-you-go boost' }
const offers = (over: Partial<OfflineOffersProps['beforeYouGo']> = {}, playing = false): OfflineOffersProps => ({
  announcement: '',
  announcementSeq: 0,
  playing,
  welcomeBack: null,
  beforeYouGo: { ...OFFER, canPlay: true, onPlay: () => {}, ...over },
})

const mount = (
  patch: Partial<GameState> = {},
  play: Partial<PlayProps> = {},
  offlineOffers?: OfflineOffersProps,
  viewConfig: GameConfig = config,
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
    config: viewConfig,
    format: (value) => format(value, { numberFormat: 'named' }),
    keyboardShortcuts: () => true,
  }
  const tree = (next: Partial<PlayProps>, extra?: ComponentChildren) =>
    h(
      GameContext.Provider,
      { value: view },
      h(Shell, { play: { ...NO_PLAY, ...next }, offlineOffers, settingsTab: extra }),
    )
  dom.draw(tree(play))
  const move = async (next: Partial<GameState>) => {
    const moved = { ...store.getSnapshot().state, ...next }
    publish({ state: moved, derived: core.derive(moved, core.context()) })
    await dom!.flush()
  }
  return {
    root: dom.root,
    derived: () => store.getSnapshot().derived,
    state: () => store.getSnapshot().state,
    move,
    redraw: (next: Partial<PlayProps>) => dom!.draw(tree(next)),
  }
}

const open = async (root: FakeNode, label: string) => {
  const tab = byRole(root, 'tab').find((t) => t.textContent === label)
  expect(tab, `a tab named ${label}`).toBeDefined()
  fire(tab!, 'click')
  await dom!.flush()
  return byRole(root, 'tabpanel')[0]!
}
const button = (root: FakeNode, name: RegExp | string) => {
  const found = byTag(root, 'button').filter((b) =>
    typeof name === 'string' ? b.textContent.trim() === name : name.test(b.textContent),
  )
  expect(found, `a button named ${String(name)}`).toHaveLength(1)
  return found[0]!
}
const beforeYouGo = (root: FakeNode) => {
  const found = withAttr(root, 'aria-labelledby', 'before-you-go-heading')
  expect(found, 'the Before you go section').toHaveLength(1)
  return found[0]!
}
const section = (root: FakeNode, label: string) => {
  const found = withAttr(root, 'aria-label', label)
  expect(found, `a section labeled ${label}`).toHaveLength(1)
  return found[0]!
}
const items = (list: FakeNode) => list.children.filter((c) => c.localName === 'li')

describe('every tab (AC 6)', () => {
  it.each(TABS.map((t) => t.label))('%s has a heading and is named by its tab', async (label) => {
    const { root } = mount(third)
    const panel = await open(root, label)
    const tab = byRole(root, 'tab').find((t) => t.textContent === label)!
    // Both ids non-empty first: two undefined attributes would be "equal".
    expect(tab.attr('id')).toBeTruthy()
    expect(panel.attr('aria-labelledby')).toBe(tab.attr('id'))
    const headings = byTag(panel, 'h2')
    expect(headings.map((n) => n.textContent)).toEqual([label])
    // Sections inside the panel sit one level below the tab's own heading.
    expect(byTag(panel, 'h1')).toHaveLength(0)
  })

  it.each(['Map', 'Upgrades', 'Shares', 'Achievements'])('%s has sections that are h3 headings', async (label) => {
    const { root } = mount(third, {}, offers())
    const panel = await open(root, label)
    expect(byTag(panel, 'h3').length).toBeGreaterThan(0)
    expect(byTag(panel, 'h2')).toHaveLength(1)
  })
})

describe('the Map tab (AC 1)', () => {
  const [current, next, ...later] = region.locations.map((location) => location.name)
  const readyRows = [
    `${current}: Current, won: ready to move on`,
    `${next}: Next: ready to move on`,
    ...later.map((name) => `${name}: Locked`),
  ]
  const states = (root: FakeNode) => {
    const list = withAttr(root, 'aria-label', 'Locations')[0]!
    return items(list).map((li) => li.textContent.trim())
  }

  it('lists the region with won, current and locked in words, in order', async () => {
    const { root } = mount(third)
    await open(root, 'Map')
    const [a, b, c, d] = region.locations.map((l) => l.name)
    expect(states(root)).toEqual([`${a}: Won`, `${b}: Won`, `${c}: Current`, `${d}: Locked`])
  })

  it('says a current location that is won is ready to move on', async () => {
    const { root } = mount({ ...third, win: { heldSince: 0, peakShare: 0.9 } })
    await open(root, 'Map')
    expect(states(root)[2]).toBe(`${region.locations[2]!.name}: Current, won: ready to move on`)
  })

  it('offers only the next stall on Map when Location status offers Move on', async () => {
    const { root, move } = mount()
    const status = section(root, 'Location status')
    expect(byTag(status, 'button')).toHaveLength(0)
    await open(root, 'Map')
    expect(states(root)).toEqual([`${current}: Current`, ...[next, ...later].map((name) => `${name}: Locked`)])

    await move({ win: { heldSince: 0, peakShare: 0.9 } })
    expect(byTag(section(root, 'Location status'), 'button').map((node) => node.textContent)).toEqual([
      `Move on to ${next}`,
    ])
    expect(states(root)).toEqual(readyRows)
  })

  it('shows the same destination from a fresh won store', async () => {
    const { root } = mount({ win: { heldSince: 0, peakShare: 0.9 } })
    const status = section(root, 'Location status')
    expect(byRole(status, 'status').map((node) => node.textContent)).toEqual([''])
    expect(byTag(status, 'p').map((node) => node.textContent)).toEqual([
      `You have won ${current}. Press Move on when you are ready.`,
    ])
    expect(byTag(status, 'button').map((node) => node.textContent)).toEqual([`Move on to ${next}`])
    await open(root, 'Map')
    expect(states(root)).toEqual(readyRows)
  })

  it('reads the next row by position, not by the identity of a location object', () => {
    // Every read of the region's locations returns fresh copies, as a config that is rebuilt on each access would.
    const cloning: GameConfig = {
      ...config,
      regions: config.regions.map((r) => ({
        ...r,
        get locations() {
          return region.locations.map((l) => ({ ...l }))
        },
      })),
    }
    const { root } = mount({ win: { heldSince: 0, peakShare: 0.9 } }, {}, undefined, cloning)
    return open(root, 'Map').then(() => expect(states(root)).toEqual(readyRows))
  })

  it('does not say a won last location is ready to move on, because the core never leaves it', async () => {
    const { root } = mount({ ...third, location: 3, win: { heldSince: 0, peakShare: 0.9 }, endOfSlice: true })
    await open(root, 'Map')
    expect(states(root)[3]).toBe(`${region.locations[3]!.name}: Current, won: the region is complete`)
  })

  it('shows a fresh game with the first location current and the others locked', async () => {
    const { root } = mount()
    await open(root, 'Map')
    expect(states(root)).toEqual(region.locations.map((l, i) => `${l.name}: ${i === 0 ? 'Current' : 'Locked'}`))
  })

  it('follows the region being played', async () => {
    const { root } = mount({ region: 1, location: 1, conquered: [] })
    await open(root, 'Map')
    const second = config.regions[1]!
    expect(states(root)).toEqual(
      second.locations.map((l, i) => `${l.name}: ${i < 1 ? 'Won' : i === 1 ? 'Current' : 'Locked'}`),
    )
  })

  it('updates when the player moves on', async () => {
    const { root, move } = mount(third)
    await open(root, 'Map')
    await move({ location: 3, win: null })
    expect(states(root).map((s) => s.split(': ')[1])).toEqual(['Won', 'Won', 'Won', 'Current'])
  })

  it('keeps the placeholder map tiles, apart from the locations list', async () => {
    const { root } = mount()
    const panel = await open(root, 'Map')
    expect(withAttr(panel, 'data-art-slot').length).toBeGreaterThan(0)
    expect(withAttr(panel, 'aria-label', 'Map tiles')).toHaveLength(1)
  })
})

describe('the Upgrades tab: dividends at the end of the slice (Story 10.5)', () => {
  it('lists the earlier locations and not the one being played, which is why the empty text says it pays none to itself', async () => {
    const { root } = mount(
      {
        location: 3,
        win: { heldSince: 0, peakShare: 0.9 },
        endOfSlice: true,
        conquered: [0, 1, 2, 3].map((i) => record(i)),
        owned: { [bun]: 20 },
        revision: 1,
      },
      {},
      offers(),
    )
    const dividends = section(await open(root, 'Upgrades'), 'Dividends')
    const names = byTag(dividends, 'li').map((li) => li.textContent)
    expect(names).toHaveLength(3)
    expect(names.join(' ')).not.toContain(region.locations[3]!.name)
  })

  it('does not tell a finished region to win a location and move on, because the core never leaves the last one', async () => {
    const { root } = mount(
      { location: 3, win: { heldSince: 0, peakShare: 0.9 }, endOfSlice: true, revision: 1 },
      {},
      offers(),
    )
    const dividends = section(await open(root, 'Upgrades'), 'Dividends')
    expect(dividends.textContent).not.toMatch(/Win a location and move on/)
    expect(dividends.textContent).toMatch(/there is no next location to move on to/)
  })
})

describe('the Upgrades tab: dividends (AC 2)', () => {
  it('says there are no dividends before a location is conquered, and still shows Night Shift', async () => {
    const { root } = mount({ owned: { [bun]: 3 }, revision: 1 }, {}, offers())
    const panel = await open(root, 'Upgrades')
    const dividends = section(panel, 'Dividends')
    expect(dividends.textContent).toMatch(/No dividends yet/)
    expect(byTag(dividends, 'button')).toHaveLength(0)
    expect(section(panel, 'Night Shift')).toBeDefined()
  })

  // Issue #143: the figure both upgrades are priced on, first in the section, also when there is nothing to upgrade yet.
  it('shows the best income at the top of the Dividends section', async () => {
    const { root, derived, move, redraw } = mount({ ...third, highestIncome: fromNumber(1e12) })
    const panel = await open(root, 'Upgrades')
    // The tab opens outside `act`, so Preact runs the new panel's subscriptions from its own ~100 ms timer. Drawing again
    // runs them now; without it this test only passed after another test had left that timer pending.
    redraw({})
    const text = () => section(panel, 'Dividends').children.map((c) => c.textContent)
    expect(text()[0]).toBe('Dividends')
    expect(toNumber(derived().bestIncome)).toBe(1e12)
    expect(text()[1]).toBe(`Best income: £${named(1e12)}/s`)
    await move({ highestIncome: fromNumber(5e12) })
    expect(text()[1]).toBe(`Best income: £${named(5e12)}/s`)
    // Above the saved best, the line follows the income now, as the prices do.
    await move({ highestIncome: fromNumber(1) })
    expect(text()[1]).toBe(`Best income: £${format(derived().bestIncome, { numberFormat: 'named' })}/s`)
    expect(toNumber(derived().bestIncome)).toBe(toNumber(derived().incomeBeforeEvents))
  })

  it('shows the best income when there are no dividend lines, and at 0', async () => {
    const { root } = mount({ owned: {}, revision: 1 }, {}, offers())
    const dividends = section(await open(root, 'Upgrades'), 'Dividends')
    expect(dividends.textContent).toMatch(/No dividends yet/)
    expect(dividends.children.map((c) => c.textContent)[1]).toBe('Best income: £0/s')
  })

  it('shows each conquered location as "Name: £X/s" through the number format, not the played location', async () => {
    const { root, derived } = mount(third)
    const panel = await open(root, 'Upgrades')
    const lines = derived().dividends
    expect(lines).toHaveLength(2)
    const text = section(panel, 'Dividends').textContent
    for (const line of lines) {
      const figure = format(line.income, { numberFormat: 'named' })
      expect(text).toContain(`${region.locations[line.location]!.name}: £${figure}/s`)
    }
    expect(text).not.toContain(`${region.locations[2]!.name}: £`)
    expect(toNumber(lines[0]!.income)).toBeGreaterThan(0)
  })

  // Issue #133: the core prices on the higher of the current income and the best so far, so a move on does not make an
  // upgrade nearly free. The second case is the state straight after a move, with the best far above the income now.
  it.each([
    ['the current income', fromNumber(0)],
    ['the best income, after a move on', fromNumber(1e12)],
  ])('prices each upgrade in seconds of the best income, as the core prices it: %s', async (_, best) => {
    const levels = { [dividendKey(0, 0)]: 0, [dividendKey(0, 1)]: 2 }
    const { root, derived, state } = mount({ ...third, dividendLevels: levels, highestIncome: best })
    const panel = await open(root, 'Upgrades')
    const rows = items(byTag(section(panel, 'Dividends'), 'ul')[0]!)
    expect(rows).toHaveLength(2)
    expect(derived().dividends).toHaveLength(2)
    const pricedOn = max(derived().incomeBeforeEvents, state().highestIncome)
    derived().dividends.forEach((line, i) => {
      // The core's cost over the income it prices on: the seconds the player reads.
      const seconds = Math.round(toNumber(div(line.upgradeCost, pricedOn)))
      expect(seconds).toBe(balance.DIVIDEND_UPGRADE_SECONDS * balance.DIVIDEND_UPGRADE_GROWTH ** line.level)
      expect(rows[i]!.textContent).toContain(`${named(seconds)} seconds of your best income`)
      expect(rows[i]!.textContent).toContain(`£${format(line.upgradeCost, { numberFormat: 'named' })}`)
    })
  })

  it('names the percentage an upgrade raises the line to, and calls the handler with the place', async () => {
    const onBuyDividend = vi.fn()
    const { root } = mount(third, { onBuyDividend })
    const panel = await open(root, 'Upgrades')
    const [first, second] = region.locations
    expect(section(panel, 'Dividends').textContent).toMatch(/(?<!\d)4%/)
    const up = button(panel, `Upgrade ${first!.name} dividend to 6%`)
    expect(up.attr('type')).toBe('button')
    fire(up, 'click')
    expect(onBuyDividend).toHaveBeenCalledWith(0, 0)
    fire(button(panel, `Upgrade ${second!.name} dividend to 8%`), 'click')
    expect(onBuyDividend).toHaveBeenLastCalledWith(0, 1)
  })

  it('never offers more than the cap, and the core pays that after a real buy', async () => {
    // Four per cent and five levels is 14%: one more step would be 16%, over the 15% cap.
    const levels = { [dividendKey(0, 0)]: 5 }
    const { root, derived, state } = mount({ ...third, conquered: [record(0)], dividendLevels: levels })
    const panel = await open(root, 'Upgrades')
    const first = region.locations[0]!.name
    expect(derived().dividends[0]!.pct).toBeCloseTo(0.14, 12)
    fire(button(panel, `Upgrade ${first} dividend to ${shownNumber(balance.DIVIDEND_CAP * 100)}%`), 'click')
    const bought = core.applyResult(state(), { type: 'buyDividend', region: 0, location: 0 })
    expect(bought.result).toBe('ok')
    expect(core.derive(bought.state, core.context()).dividends[0]!.pct).toBe(balance.DIVIDEND_CAP)
  })

  it('says a line at its cap is at its cap, and offers no button', async () => {
    const capped = { [dividendKey(0, 0)]: 6 }
    const { root } = mount({ ...third, dividendLevels: capped })
    const panel = await open(root, 'Upgrades')
    const first = region.locations[0]!.name
    expect(byTag(panel, 'button').some((b) => b.textContent.includes(`Upgrade ${first} dividend`))).toBe(false)
    expect(section(panel, 'Dividends').textContent).toMatch(new RegExp(`${first}.*at its cap`))
  })

  it('never disables an upgrade, and says in words when the Cash is short', async () => {
    const { root } = mount({ ...third, conquered: [record(0)], cash: fromNumber(0) })
    const panel = await open(root, 'Upgrades')
    const up = button(panel, /Upgrade .* dividend to/)
    expect(up.attr('disabled')).toBeUndefined()
    expect(up.attr('aria-disabled')).toBeUndefined()
    expect(section(panel, 'Dividends').textContent).toContain('Not enough Cash yet')
  })
})

describe('the shortfall words (AC 2, AC 3)', () => {
  it('are absent, and not described by, a row the player can afford', async () => {
    const { root } = mount({ ...third, cash: fromNumber(1e12), shares: fromNumber(1e6), conquered: [record(0)] })
    const upgrades = await open(root, 'Upgrades')
    expect(upgrades.textContent).not.toContain('Not enough')
    const buys = byTag(upgrades, 'button').filter((n) => /^(Upgrade|Buy Night)/.test(n.textContent))
    expect(buys.length).toBeGreaterThan(0)
    for (const b of buys) expect(b.attr('aria-describedby')).toMatch(/^(dividend|night-shift)-cost\S*$/)
    const shares = await open(root, 'Shares')
    expect(shares.textContent).not.toContain('Not enough')
  })

  it('show for a zero price, which the core refuses, and the row says there is no price yet', async () => {
    // A new location with no income and no best income recorded: every price is 0.
    const { root } = mount({ ...third, owned: {}, cash: fromNumber(1e12), revision: 2 })
    const upgrades = await open(root, 'Upgrades')
    expect(upgrades.textContent).toContain('Not enough Cash yet')
    expect(upgrades.textContent).toContain('No price yet: earn some income first')
    expect(upgrades.textContent).not.toContain('Costs £0')
    // Each row says it in its own words and the button is described by both the cost and the shortfall.
    const lines = [...byTag(section(upgrades, 'Dividends'), 'li'), section(upgrades, 'Night Shift')]
    expect(lines).toHaveLength(3)
    for (const line of lines) {
      expect(line.textContent).toContain('Not enough Cash yet')
      const described = byTag(line, 'button')[0]!.attr('aria-describedby')!.split(' ')
      expect(described).toHaveLength(2)
      expect(described[1]).toMatch(/-short/)
      expect(withAttr(line, 'id').map((n) => n.attr('id'))).toEqual(described)
    }
  })
})

describe.each([
  {
    kind: 'dividend',
    name: /Upgrade .* dividend to/,
    costId: `dividend-cost-${dividendKey(0, 0)}`,
    shortId: `dividend-short-${dividendKey(0, 0)}`,
    handler: 'onBuyDividend',
    args: [0, 0],
    price: (derived: ReturnType<typeof core.derive>) => derived.dividends[0]!.upgradeCost,
  },
  {
    kind: 'Night Shift',
    name: 'Buy Night Shift level 1',
    costId: 'night-shift-cost',
    shortId: 'night-shift-short',
    handler: 'onBuyNightShift',
    args: [],
    price: (derived: ReturnType<typeof core.derive>) => derived.nightShift.cost,
  },
])('the $kind Buy button shortfall', ({ name, costId, shortId, handler, args, price }) => {
  it('follows Cash across the price and stays operable', async () => {
    const onBuy = vi.fn()
    const { root, derived, move } = mount(
      { ...third, conquered: [record(0)], cash: fromNumber(0) },
      { [handler]: onBuy },
    )
    const panel = await open(root, 'Upgrades')
    const buy = button(panel, name)
    expect(buy.attr('class')).toBe('buy-short')
    expect(buy.attr('aria-describedby')).toBe(`${costId} ${shortId}`)
    expect(withAttr(panel, 'id', shortId)[0]?.textContent).toBe('Not enough Cash yet')
    expect(buy.attr('disabled')).toBeUndefined()
    expect(buy.attr('aria-disabled')).toBeUndefined()
    fire(buy, 'click')
    // Night Shift takes no purchase arguments. Its direct click handler receives only the event.
    expect(onBuy).toHaveBeenCalledTimes(1)
    if (args.length > 0) expect(onBuy.mock.calls[0]!.slice(0, args.length)).toEqual(args)

    const cost = price(derived())
    expect(toNumber(cost)).toBeGreaterThan(1)
    await move({ cash: cost })
    expect(buy.attr('class')).toBeUndefined()
    expect(buy.attr('aria-describedby')).toBe(costId)
    expect(withAttr(panel, 'id', shortId)).toHaveLength(0)

    await move({ cash: sub(cost, ONE) })
    expect(buy.attr('class')).toBe('buy-short')
    expect(buy.attr('aria-describedby')).toBe(`${costId} ${shortId}`)
    expect(withAttr(panel, 'id', shortId)[0]?.textContent).toBe('Not enough Cash yet')
  })

  it('styles a zero price as short even with plenty of Cash', async () => {
    const { root } = mount({ ...third, conquered: [record(0)], owned: {}, cash: fromNumber(1e12) })
    const panel = await open(root, 'Upgrades')
    expect(withAttr(panel, 'id', costId)[0]?.textContent).toBe('No price yet: earn some income first')
    const buy = button(panel, name)
    expect(buy.attr('class')).toBe('buy-short')
    expect(buy.attr('aria-describedby')).toBe(`${costId} ${shortId}`)
    expect(withAttr(panel, 'id', shortId)[0]?.textContent).toBe('Not enough Cash yet')
  })
})

describe('the Upgrades tab: Night Shift (AC 2)', () => {
  // Issue #143: the price is hours of the best income, the higher of the income now and the saved best.
  it.each([
    ['the saved best is the higher', fromNumber(1e12)],
    ['the income now is the higher', fromNumber(1)],
  ])(
    'shows the level, the cost in Cash and in hours of your best income, and the effect of a level: %s',
    async (_, saved) => {
      const { root, derived, state } = mount({ ...third, highestIncome: saved, dimensionScope: { nightShift: 1 } })
      const panel = await open(root, 'Upgrades')
      const night = section(panel, 'Night Shift')
      const line = derived().nightShift
      expect(line.level).toBe(1)
      expect(night.textContent).toContain(`level 1 of ${line.maxLevel}`)
      expect(night.textContent).toContain(`£${format(line.cost, { numberFormat: 'named' })}`)
      // GDD D19 prices Night Shift in hours of income, so the screen says hours, not seconds.
      const hours = balance.NIGHT_SHIFT_BASE_HOURS * balance.NIGHT_SHIFT_GROWTH ** line.level
      const best = max(derived().incomeBeforeEvents, state().highestIncome)
      expect(toNumber(best)).toBe(Math.max(toNumber(saved), toNumber(derived().incomeBeforeEvents)))
      expect(Math.round(toNumber(div(line.cost, best)))).toBe(hours * 3600)
      expect(night.textContent).toContain(`${shownNumber(hours)} hours of your best income`)
      expect(night.textContent).not.toContain('seconds of')
      expect(night.textContent).toContain(`${shownNumber(balance.NIGHT_SHIFT_RATE_STEP * 100)}%`)
      expect(night.textContent).toContain(`${balance.NIGHT_SHIFT_CAP_STEP_HOURS} hour`)
    },
  )

  it('shows a price, not "No price yet", when nothing is earned now but a best income is saved', async () => {
    const { root, derived } = mount({ ...third, owned: {}, grillMaster: 0, highestIncome: fromNumber(1e6) })
    const night = section(await open(root, 'Upgrades'), 'Night Shift')
    expect(toNumber(derived().incomeBeforeEvents)).toBe(0)
    expect(night.textContent).toContain(`Costs £${format(derived().nightShift.cost, { numberFormat: 'named' })}`)
    expect(night.textContent).not.toContain('No price yet')
  })

  it('buys through the handler, and is never disabled', async () => {
    const onBuyNightShift = vi.fn()
    const { root } = mount({ ...third, cash: fromNumber(0) }, { onBuyNightShift })
    const panel = await open(root, 'Upgrades')
    const buy = button(panel, 'Buy Night Shift level 1')
    expect(buy.attr('disabled')).toBeUndefined()
    expect(section(panel, 'Night Shift').textContent).toContain('Not enough Cash yet')
    fire(buy, 'click')
    expect(onBuyNightShift).toHaveBeenCalledTimes(1)
  })

  it('says the top level is reached and offers no button', async () => {
    const { root } = mount({ ...third, dimensionScope: { nightShift: balance.NIGHT_SHIFT_MAX_LEVEL } })
    const panel = await open(root, 'Upgrades')
    const night = section(panel, 'Night Shift')
    expect(night.textContent).toMatch(/top level/)
    expect(byTag(night, 'button')).toHaveLength(0)
  })
})

describe('the Upgrades tab: Before you go and messages (AC 2)', () => {
  it('holds a Before you go panel with the offer text and its button', async () => {
    const onPlay = vi.fn()
    const { root } = mount(third, {}, offers({ onPlay }))
    const panel = await open(root, 'Upgrades')
    const before = beforeYouGo(panel)
    expect(before.textContent).toContain(OFFER.text)
    fire(button(before, OFFER.label), 'click')
    expect(onPlay).toHaveBeenCalledTimes(1)
    // A region the focus can return to when the game closes.
    expect(before.attr('tabindex')).toBe('-1')
  })

  it('shows a boost that already waits as text only', async () => {
    const { root } = mount(third, {}, offers({ canPlay: false, text: 'Your boost is waiting.' }))
    const before = beforeYouGo(await open(root, 'Upgrades'))
    expect(before.textContent).toContain('Your boost is waiting.')
    expect(byTag(before, 'button')).toHaveLength(0)
  })

  it('says the game is open, and draws no button, while Sausage Catch is open', async () => {
    const { root } = mount(third, {}, offers({}, true))
    const before = beforeYouGo(await open(root, 'Upgrades'))
    expect(before.textContent).toMatch(/Sausage Catch is open/)
    expect(byTag(before, 'button')).toHaveLength(0)
  })

  it('is not drawn on another tab', async () => {
    const { root } = mount(third, {}, offers())
    await open(root, 'Shares')
    expect(withAttr(root, 'aria-labelledby', 'before-you-go-heading')).toHaveLength(0)
  })

  // The play region above the tabs speaks the message; the tab only shows the last one as text (Story 10.6, AC 3).
  it('shows what an upgrade said as plain text, with no live region inside the tab', async () => {
    const { root, redraw } = mount(third, { upgradeNote: '' })
    const panel = await open(root, 'Upgrades')
    expect(withAttr(panel, 'role', 'status')).toHaveLength(0)
    expect(panel.textContent).not.toContain('Not enough Cash to upgrade Parish Green.')
    redraw({ upgradeNote: 'Not enough Cash to upgrade Parish Green.' })
    await dom!.flush()
    expect(panel.textContent).toContain('Not enough Cash to upgrade Parish Green.')
    expect(withAttr(panel, 'role', 'status')).toHaveLength(0)
  })
})

describe('the Shares tab (AC 3)', () => {
  it('shows the balance and the rate through the number format', async () => {
    const { root, derived } = mount({ ...third, shares: fromNumber(1234567) })
    const panel = await open(root, 'Shares')
    expect(panel.textContent).toContain(`Shares: ${named(1234567)}`)
    const rate = format(derived().sharesPerSecond, { numberFormat: 'named' })
    expect(toNumber(derived().sharesPerSecond)).toBeGreaterThan(0)
    expect(panel.textContent).toContain(`${rate} Shares per second`)
  })

  it('lists the four Franchise upgrades with level, cost and effect', async () => {
    const { root, derived } = mount({ ...third, franchiseLevels: { 'sharper-tongs': 2, 'franchise-handbook': 3 } })
    const panel = await open(root, 'Shares')
    const rows = items(byTag(section(panel, 'Franchise upgrades'), 'ul')[0]!)
    expect(rows).toHaveLength(4)
    expect(config.franchise.map((f) => f.name)).toEqual([
      'Sharper Tongs',
      'Open Late',
      'Float in the Till',
      'Franchise Handbook',
    ])
    expect(derived().franchise).toHaveLength(4)
    derived().franchise.forEach((line, i) => {
      const entry = config.franchise[i]!
      const row = rows[i]!.textContent
      expect(row).toContain(entry.name)
      expect(row).toContain(`Level ${line.level} of ${line.maxLevel}`)
      expect(row).toContain(`Costs ${format(line.cost, { numberFormat: 'named' })} Shares`)
    })
    const text = rows.map((r) => r.textContent)
    expect(text[0]).toContain('+20% counter strength per level')
    expect(text[0]).toContain('now +40%')
    expect(text[1]).toMatch(/customers arrive.*x0\.95 per level/i)
    expect(text[2]).toContain('+1 minute of previous income')
    expect(text[3]).toContain('income x1.1 per level')
    expect(text[3]).toContain('now x1.33')
  })

  it('says where each leveled effect stands now, from the level, not from the per-level figure', async () => {
    const { root, derived } = mount({ ...third, franchiseLevels: { 'open-late': 3, 'float-in-the-till': 3 } })
    const panel = await open(root, 'Shares')
    const rows = items(byTag(section(panel, 'Franchise upgrades'), 'ul')[0]!).map((r) => r.textContent)
    const late = config.franchise.find((f) => f.id === 'open-late')!
    // The core's own multiplier for that level over the one at level 0.
    const base = core.derive({ ...core.initialState(1), ...third, franchiseLevels: {} }, core.context())
    const ratio = derived().customerIntervalMultiplier / base.customerIntervalMultiplier
    expect(ratio).toBeCloseTo(late.effect ** 3, 12)
    expect(rows[1]).toContain(`now x${shownNumber(ratio)}`)
    expect(rows[1]).toContain('now x0.86')
    expect(rows[2]).toContain('now +3 minutes')
  })

  it('words the effect of every Franchise upgrade in the config, so a new one is not left with the generic text', async () => {
    const { root } = mount(third)
    const panel = await open(root, 'Shares')
    const rows = items(byTag(section(panel, 'Franchise upgrades'), 'ul')[0]!)
    expect(rows).toHaveLength(config.franchise.length)
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) expect(row.textContent).not.toMatch(/Effect [\d.]+ per level/)
  })

  it('buys through the handler with the id, never disabled, and says in words when Shares are short', async () => {
    const onBuyFranchise = vi.fn()
    const { root } = mount({ ...third, shares: fromNumber(0) }, { onBuyFranchise })
    const panel = await open(root, 'Shares')
    const buy = button(panel, 'Buy Open Late')
    expect(buy.attr('disabled')).toBeUndefined()
    expect(buy.attr('aria-disabled')).toBeUndefined()
    fire(buy, 'click')
    expect(onBuyFranchise).toHaveBeenCalledWith('open-late')
    expect(section(panel, 'Franchise upgrades').textContent).toContain('Not enough Shares yet')
  })

  it('offers no button for a maxed upgrade, and says so', async () => {
    const { root } = mount({ ...third, franchiseLevels: { 'sharper-tongs': 10 } })
    const panel = await open(root, 'Shares')
    expect(byTag(panel, 'button').some((b) => b.textContent === 'Buy Sharper Tongs')).toBe(false)
    expect(section(panel, 'Franchise upgrades').textContent).toContain('Level 10 of 10')
    expect(section(panel, 'Franchise upgrades').textContent).toMatch(/Sharper Tongs.*top level/)
  })

  it('shows what a Franchise purchase said as plain text, with no live region inside the tab (Story 10.6)', async () => {
    const { root } = mount(third, { sharesNote: 'Bought Open Late.' })
    const panel = await open(root, 'Shares')
    expect(panel.textContent).toContain('Bought Open Late.')
    expect(withAttr(panel, 'role', 'status')).toHaveLength(0)
  })
})

describe('the Achievements tab (AC 4)', () => {
  const HIDDEN = config.achievements.filter((a) => a.hidden === true)
  const rowsOf = (panel: FakeNode) => items(withAttr(panel, 'aria-label', 'Achievements')[0]!)

  it('lists every achievement, unlocked and locked, in words', async () => {
    const { root } = mount({ ...third, achievements: ['hot-off-the-grill'] })
    const panel = await open(root, 'Achievements')
    const rows = rowsOf(panel).map((r) => r.textContent.trim())
    expect(rows).toHaveLength(config.achievements.length)
    expect(rows).toContain('Hot Off the Grill: unlocked')
    expect(rows).toContain('Mustard Keen: locked')
  })

  it('shows a locked hidden achievement as "Hidden achievement" and never by its name', async () => {
    const { root } = mount({ ...third, achievements: ['hot-off-the-grill'] })
    const panel = await open(root, 'Achievements')
    const rows = rowsOf(panel).map((r) => r.textContent.trim())
    expect(HIDDEN.length).toBeGreaterThan(0)
    expect(rows.filter((r) => r === 'Hidden achievement: locked')).toHaveLength(HIDDEN.length)
    // The core still returns a hidden entry's id, which is its name in kebab case, so the id must stay off the screen too.
    for (const { name, id } of HIDDEN) {
      for (const secret of [name, id]) {
        expect(root.textContent).not.toContain(secret)
        // Not in an attribute either: an accessible name can come from aria-label, title, alt or a data attribute.
        for (const node of root.descendants())
          for (const value of Object.values(node.attrs)) expect(value).not.toContain(secret)
      }
    }
  })

  it('names a hidden achievement once it is unlocked, and only that one', async () => {
    const { root, move } = mount({ ...third, achievements: ['cod-almighty'] })
    const panel = await open(root, 'Achievements')
    const rows = rowsOf(panel).map((r) => r.textContent.trim())
    expect(rows).toContain('Cod Almighty: unlocked')
    expect(root.textContent).not.toContain('Wrong Sauce')
    expect(root.textContent).not.toContain('Mushy Pea Soup')
    expect(rows.filter((r) => r === 'Hidden achievement: locked')).toHaveLength(HIDDEN.length - 1)
    await move({ achievements: ['cod-almighty', 'wrong-sauce'] })
    expect(rowsOf(panel).map((r) => r.textContent.trim())).toContain('Wrong Sauce: unlocked')
  })

  it('shows the bonus total from the core, counting generated families too', async () => {
    const { root, derived } = mount({
      ...third,
      achievements: ['hot-off-the-grill', 'cod-almighty'],
      familyCounts: { 'cash-earned': 3 },
    })
    const panel = await open(root, 'Achievements')
    const bonus = shownNumber((derived().achievementMultiplier - 1) * 100)
    expect(bonus).toBe(shownNumber(5 * balance.ACHIEVEMENT_BONUS * 100))
    expect(panel.textContent).toContain(`Achievement bonus: +${bonus}% income from 5 achievements`)
  })

  it('shows no bonus as zero, in words', async () => {
    const { root } = mount()
    const panel = await open(root, 'Achievements')
    expect(panel.textContent).toContain('Achievement bonus: +0% income from 0 achievements')
  })

  it('lists the generated families with what is next', async () => {
    const { root, state } = mount({ ...third, familyCounts: { 'cash-earned': 1 } })
    const panel = await open(root, 'Achievements')
    const families = core.achievements.families(state())
    const rows = items(withAttr(panel, 'aria-label', 'Milestone families')[0]!).map((r) => r.textContent.trim())
    expect(rows).toHaveLength(families.length)
    const cash = families.find((f) => f.id === 'cash-earned')!
    expect(rows).toContain(`${cash.name}: 1 unlocked, next at ${format(cash.next, { numberFormat: 'named' })}`)
  })
})
