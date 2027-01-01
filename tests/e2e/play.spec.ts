import { readFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { test, expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { fromNumber, mul } from '../../src/core/big/index.ts'
import { createCore } from '../../src/core/index.ts'
import type { GameState } from '../../src/core/index.ts'
import { config } from '../../src/data/index.ts'
import { format } from '../../src/ui/format/index.ts'

// Story 10.2 in a real browser: the play screen's click and buy controls, the rival event and Food critic boost panels, Move on,
// the customer in the screen, and axe. The e2e build is a debug build, so the panel moves the game deterministically: skip to
// just past a scheduled start, set levels, grant Cash. A customer's type is the game's own draw, so those tests visit until the
// type under test arrives (bounded, and failing if it never does) rather than asserting only when one happens to come.
type Probe = {
  time: number
  cash: number
  incomePerSecond: number
  eventsCountered: number
  clicks: number
  location: number
  win: boolean
  endOfSlice: boolean
  customer: { type: string; stay: number; held: boolean } | null
  nextCustomerAt: number | null
  nextEventAt: number | null
  activeEvent: { id: string; endsAt: number } | null
  boost: { multiplier: number; endsAt: number } | null
}
const POLL = { timeout: 15_000 }
const probe = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sausageProbe: () => Probe }).__sausageProbe())

const open = async (page: Page) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  await expect(page.getByRole('button', { name: 'Click Grill Master' })).toBeVisible()
}
const skip = async (page: Page, seconds: number) => {
  await page.getByLabel('Seconds').fill(String(seconds))
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page.locator('[data-sc-debug-panel]').getByRole('status')).toHaveText(`Skipped ${seconds} seconds.`)
}
const setLevel = async (page: Page, item: string, level: number) => {
  await page.getByLabel('Item').selectOption({ label: item })
  await page.getByLabel('Level').fill(String(level))
  await page.getByRole('button', { name: 'Set level' }).click()
  await expect(page.locator('[data-sc-debug-panel]').getByRole('status')).toHaveText(`Set ${item} to level ${level}.`)
}
// A save built by the real core, put in storage once per tab.
const seedSave = (page: Page, patch: Partial<GameState>) => {
  const core = createCore(config)
  const now = Date.now()
  const save = core.save.encode(
    { ...core.initialState(1), ...patch },
    { gameVersion: '0.0.0', savedAt: now, highWater: now },
  )
  return seedSaveText(page, save)
}
const seedSaveText = (page: Page, save: string) =>
  page.addInitScript((text: string) => {
    if (sessionStorage.getItem('sc-e2e-seeded') !== null) return
    sessionStorage.setItem('sc-e2e-seeded', '1')
    localStorage.setItem('sc:save:current', text)
  }, save)
const seedSettings = (page: Page, buyAmount: number) =>
  page.addInitScript(
    (value: string) => {
      if (sessionStorage.getItem('sc-e2e-settings') !== null) return
      sessionStorage.setItem('sc-e2e-settings', '1')
      localStorage.setItem('sc:settings', value)
    },
    JSON.stringify({
      version: 1,
      numberFormat: 'named',
      buyAmount,
      reducedMotion: false,
      sound: true,
      relaxedTiming: false,
      keyboardShortcuts: true,
    }),
  )
const live = (region: Locator) => region.locator('[role="status"]')

const EVENT_NAMES = new RegExp(config.events.map((e) => e.name).join('|'))

const startEvent = async (page: Page) => {
  if ((await page.getByRole('button', { name: 'Click Grill Master' }).count()) === 0) await open(page)
  await setLevel(page, 'Bun Tray', 10)
  await expect.poll(async () => (await probe(page)).nextEventAt, POLL).not.toBeNull()
  const { time, nextEventAt } = await probe(page)
  await skip(page, Math.ceil(nextEventAt! - time) + 1)
  const event = page.getByRole('region', { name: 'Rival event' })
  await expect(event).toContainText(EVENT_NAMES)
  return event
}

test.describe('Grill Master and buying (AC 2)', () => {
  test('a click pays, shows its value, and an ignored click shows feedback and says so', async ({ page }) => {
    await open(page)
    const click = page.getByRole('button', { name: 'Click Grill Master' })
    const before = await probe(page)
    await click.click()
    await expect(page.getByText(/^\+£/)).toBeVisible()
    const after = await probe(page)
    expect(after.clicks).toBe(before.clicks + 1)
    expect(after.cash).toBeGreaterThan(before.cash)
    // Up to fifty clicks in one task, stopping at the first one the cap ignores: the bucket holds CLICK_BURST tokens and no time
    // passes, so one is ignored well inside fifty. Stopping there keeps the message on the page; a loop that always ran fifty
    // could end on a click that counted after a slow run let the bucket refill (a flake on the Windows runner, Story 10.6).
    await click.evaluate((button: HTMLButtonElement) => {
      const messages = document.querySelector('[data-region="play-messages"]')!
      for (let i = 0; i < 50 && !(messages.textContent ?? '').includes('did not count'); i++) button.click()
    })
    await expect(page.getByText('Too fast: that click did not count.')).toBeVisible()
    await expect(page.locator('[data-region="play-messages"]')).toContainText('did not count')
    const capped = await probe(page)
    // The bucket holds CLICK_BURST tokens and refills in real time, so a click or two more may count while the loop runs.
    expect(capped.clicks - after.clicks).toBeLessThanOrEqual(config.balance.CLICK_BURST + 1)
  })

  test('buying goes through the buy button, shows the level and cost, and says so when Cash falls short', async ({
    page,
  }) => {
    await open(page)
    const note = page.locator('[data-region="play-messages"]')
    // The game starts with 10 Cash: a Bun Tray is within reach, a Condiment Station is not.
    await expect(page.getByText('Not enough Cash yet').first()).toBeVisible()
    const condiment = page.getByRole('button', { name: /^Buy Condiment Station/ })
    await expect(condiment).toHaveClass(/\bbuy-short\b/)
    await condiment.click()
    await expect(note).toHaveText('Not enough Cash to buy Condiment Station.')
    const buy = page.getByRole('button', { name: /^Buy Bun Tray/ })
    await page.getByLabel('Amount').fill('1e6')
    await page.getByRole('button', { name: 'Grant', exact: true }).click()
    await expect(page.locator('[data-sc-debug-panel]').getByRole('status')).toHaveText('Granted 1e6 Cash.')
    await expect(condiment).not.toHaveClass(/\bbuy-short\b/)
    const before = await probe(page)
    await buy.click()
    await expect(note).toHaveText('Bought Bun Tray. Now level 1.')
    await expect(page.locator('.items')).toContainText(/Bun Tray\s*Level 1, costs £/)
    expect((await probe(page)).cash).toBeLessThan(before.cash)
  })

  test('an unaffordable equipment button takes keyboard focus and Enter gives the refusal', async ({ page }) => {
    await open(page)
    const condiment = page.getByRole('button', { name: /^Buy Condiment Station/ })
    await expect(condiment).toHaveClass(/\bbuy-short\b/)
    await expect(condiment).toHaveAccessibleDescription('Not enough Cash yet')
    await condiment.focus()
    await expect(condiment).toBeFocused()
    await expect(condiment).toHaveCSS('outline-style', 'solid')
    await expect(condiment).toHaveCSS('outline-width', '3px')
    await expect(condiment).toHaveCSS('outline-color', 'rgb(122, 31, 162)')
    const before = await probe(page)
    await page.keyboard.press('Enter')
    await expect(page.locator('[data-region="play-messages"]')).toHaveText('Not enough Cash to buy Condiment Station.')
    // A new cart owns no equipment and has no dividends, so it earns no passive Cash during the press.
    expect((await probe(page)).cash).toBe(before.cash)
  })
})

test.describe('the share bar and motion (AC 1, 2)', () => {
  test('the share bar value follows the game and matches its visible label', async ({ page }) => {
    await open(page)
    const bar = page.getByRole('progressbar', { name: /Your market share/ })
    const value = async () => Number(await bar.getAttribute('aria-valuenow'))
    const before = await value()
    await setLevel(page, 'Bun Tray', 30)
    await expect.poll(value, POLL).toBeGreaterThan(before)
    await expect(page.locator('.share-bar-label')).toHaveText(`Your market share: ${await value()}%`)
  })

  test('the click feedback animates by default and not when the device asks for reduced motion', async ({ page }) => {
    const animation = () =>
      page.locator('[data-click-feedback]').evaluate((el: HTMLElement) => getComputedStyle(el).animationName)
    await open(page)
    await page.getByRole('button', { name: 'Click Grill Master' }).click()
    expect(await animation()).toBe('click-pop')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.getByRole('button', { name: 'Click Grill Master' }).click()
    await expect.poll(animation).toBe('none')
  })
})

test.describe('buying with a chosen amount (AC 2)', () => {
  // A save that holds the achievement carrying bulk-buy and plenty of Cash, built by the real core.
  const seedBulk = (page: Page) => seedSave(page, { achievements: ['fete-worse-than-death'], cash: fromNumber(1e9) })

  test('with x10 chosen, the button names the amount and one press buys that many levels', async ({ page }) => {
    await seedBulk(page)
    await open(page)
    // The Buy amount control is in the Settings tab (Story 10.3); the Buy buttons are on the play screen.
    await page.getByRole('tab', { name: 'Settings', exact: true }).click()
    await page.getByRole('combobox', { name: 'Buy amount' }).selectOption('10')
    const buy = page.getByRole('button', { name: /^Buy Bun Tray 10 for £/ })
    await expect(buy).toBeVisible()
    await buy.click()
    await expect(page.locator('[data-region="play-messages"]')).toHaveText('Bought 10 Bun Tray. Now level 10.')
    await expect(page.locator('.items')).toContainText(/Bun Tray\s*Level 10, costs £/)
  })

  test('a stored amount of 10 buys one level while bulk-buy is locked, and the button does not name the amount', async ({
    page,
  }) => {
    await seedSave(page, { cash: fromNumber(1e9) })
    await seedSettings(page, 10)
    await open(page)
    await expect(page.getByRole('combobox', { name: 'Buy amount' })).toHaveCount(0)
    const buy = page.getByRole('button', { name: /^Buy Bun Tray/ })
    await expect(buy).toHaveText('Buy Bun Tray')
    await buy.click()
    await expect(page.locator('[data-region="play-messages"]')).toHaveText('Bought Bun Tray. Now level 1.')
  })
})

test.describe('a rival event (AC 4)', () => {
  test('shows its name, effect, time left and counter progress, announces its start and end politely', async ({
    page,
  }) => {
    const event = await startEvent(page)
    await expect(event).toContainText(/(Your|Rival) income x\d/)
    await expect(event).toContainText(/\d+ seconds? left/)
    await expect(event).toContainText(/Counter: \d+%/)
    const bar = event.getByRole('progressbar', { name: 'Counter progress' })
    await expect(bar).toBeVisible()
    await expect(bar).toHaveAttribute('max', '100')
    await expect(live(event)).toContainText('has started')
    const { activeEvent, time } = await probe(page)
    await skip(page, Math.ceil(activeEvent!.endsAt - time) + 1)
    await expect(bar).toHaveCount(0)
    await expect(live(event)).toContainText(/has ended\.$/)
  })

  test('a click moves the counter, and a countered event is announced as countered', async ({ page }) => {
    await open(page)
    // A click worth a few percent of the goal, so the counter moves in steps and a handful of clicks finish it.
    await setLevel(page, 'Grill Master', 20)
    const event = await startEvent(page)
    const click = page.getByRole('button', { name: 'Click Grill Master' })
    await expect(event).toContainText('Counter: 0%')
    await click.click()
    await expect(event).not.toContainText('Counter: 0%')
    const countered = (await probe(page)).eventsCountered
    const bar = event.getByRole('progressbar', { name: 'Counter progress' })
    expect(Number(await bar.getAttribute('value'))).toBeGreaterThan(0)
    // Keep clicking, a few at a time so the cap lets them count, until the counter is full.
    await expect
      .poll(
        async () => {
          await click.click()
          return (await probe(page)).eventsCountered
        },
        { timeout: 60_000, intervals: [80] },
      )
      .toBeGreaterThan(countered)
    await expect(live(event)).toContainText(/was countered\.$/)
  })
})

// Levels far past the rival's income at arrival: the win check runs on the change, so the location is won at once.
const winLocation = async (page: Page) => {
  for (const item of ['Bun Tray', 'Condiment Station', 'Second Griddle', 'Tea Urn']) await setLevel(page, item, 3000)
  await expect.poll(async () => (await probe(page)).win, POLL).toBe(true)
}

test.describe('a won location (AC 3)', () => {
  test('shows Move on only after the win, and nothing advances until it is pressed', async ({ page }) => {
    await open(page)
    expect(await page.getByRole('button', { name: /^Move on/ }).count()).toBe(0)
    await winLocation(page)
    const moveOn = page.getByRole('button', { name: /^Move on/ })
    await expect(moveOn).toBeVisible()
    await skip(page, 60)
    expect((await probe(page)).location).toBe(0)
    await moveOn.click()
    expect((await probe(page)).location).toBe(1)
    const status = page.getByRole('region', { name: 'Location status' })
    await expect(live(status)).toContainText('You have moved on to Duck Pond Fair')
    await expect(status).toBeFocused()
    await expect(moveOn).toHaveCount(0)
  })

  for (const region of [0, 1]) {
    const from = config.regions[region]!
    const to = config.regions[region + 1]!
    test(`a final win in ${from.name} waits for Move on to ${to.name} and expands the equipment list`, async ({
      page,
    }) => {
      const location = from.locations.length - 1
      await seedSave(page, { region, location })
      await open(page)
      const moveOn = page.getByRole('button', { name: `Move on to ${to.locations[0]!.name}` })
      const equipment = page.getByRole('list', { name: 'Equipment', exact: true })
      const names = (through: number) => [
        'Buy Grill Master',
        ...config.regions
          .slice(0, through + 1)
          .flatMap(({ itemIds }) => itemIds.map((id) => `Buy ${config.items.find((item) => item.id === id)!.name}`)),
      ]
      await expect(equipment.getByRole('button')).toHaveText(
        names(region).map((name) => new RegExp(`^${name}(?: \\d|$)`)),
      )
      await expect(moveOn).toHaveCount(0)
      const item = config.items.find(({ id }) => id === from.itemIds[0])!
      await setLevel(page, item.name, 3000)
      await expect.poll(async () => (await probe(page)).win, POLL).toBe(true)
      expect(await probe(page)).toMatchObject({ location, endOfSlice: false })
      await expect(page.getByRole('dialog', { name: 'End of this slice' })).toHaveCount(0)
      await expect(moveOn).toBeVisible()
      await page.getByRole('tab', { name: 'Map', exact: true }).click()
      await expect(page.getByRole('list', { name: 'Locations' })).toContainText(
        `${from.locations[location]!.name}: Current, won: ready to move on`,
      )
      await moveOn.click()
      expect(await probe(page)).toMatchObject({ location: 0, win: false })
      await expect(live(page.getByRole('region', { name: 'Location status' }))).toContainText(
        `You have moved on to ${to.locations[0]!.name}`,
      )
      await expect(page.getByRole('heading', { name: to.name, exact: true })).toBeVisible()
      await expect(equipment.getByRole('button')).toHaveText(
        names(region + 1).map((name) => new RegExp(`^${name}(?: \\d|$)`)),
      )
    })
  }

  test('offers Move on after importing a released Phase 1 save', async ({ page }) => {
    const save = readFileSync(new URL('../fixtures/saves/v4.json', import.meta.url), 'utf8')
    await seedSaveText(page, save)
    await open(page)
    await expect(page.getByRole('button', { name: 'Move on to Market Square' })).toBeVisible()
  })

  // Issue #150 (third-party report): a won cart offered Move on while the Map called the next stall Locked, and the move carried
  // the last sale and purchase into the new cart. The Map reads the same destination as the button, also after a reload.
  test("shows the next stall as ready and clears the departing cart's feedback", async ({ page }) => {
    const places = config.regions[0]!.locations
    const rows = (...states: string[]) => places.map((place, i) => `${place.name}: ${states[i] ?? 'Locked'}`)
    const mapRows = page.getByRole('list', { name: 'Locations' }).getByRole('listitem')
    const moveOn = page.getByRole('button', { name: /^Move on/ })
    const next = places[1]!
    const status = page.getByRole('region', { name: 'Location status' })
    const messages = page.locator('[data-region="play-messages"]')
    await open(page)
    await page.getByRole('tab', { name: 'Map', exact: true }).click()
    await expect(mapRows).toHaveText(rows('Current'))
    await expect(moveOn).toHaveCount(0)

    await winLocation(page)
    await expect(moveOn).toHaveText(`Move on to ${next.name}`)
    await expect(mapRows).toHaveText(rows('Current, won: ready to move on', 'Next: ready to move on'))

    // The page hides for the existing checkpoint save, then the same won game loads again with nothing said live.
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
    const savedWin = async () => {
      const text = await page.evaluate(() => localStorage.getItem('sc:save:current') ?? '')
      return text === ''
        ? undefined
        : (JSON.parse(text) as { payload: { win: { peakShare: number } | null } }).payload.win
    }
    await expect.poll(async () => typeof (await savedWin())?.peakShare, POLL).toBe('number')
    await page.reload()
    await expect(page.getByRole('button', { name: 'Click Grill Master' })).toBeVisible(POLL)
    await page.getByRole('tab', { name: 'Map', exact: true }).click()
    await expect(moveOn).toHaveText(`Move on to ${next.name}`)
    await expect(mapRows).toHaveText(rows('Current, won: ready to move on', 'Next: ready to move on'))
    await expect(live(status)).toHaveText('')

    // A counted sale's +£ feedback, then an equipment purchase and its announcement: both belong to the cart being left. An
    // announced sale, an ignored click and an Upgrades refusal are cleared too, but only the unit tests in
    // src/app/play-controller.test.ts check those (a counted sale has no live text of its own).
    await page.getByRole('button', { name: 'Click Grill Master' }).click()
    await expect(page.locator('[data-click-feedback]')).toHaveText(/^\+£/)
    await page.getByLabel('Amount').fill('1e9')
    await page.getByRole('button', { name: 'Grant', exact: true }).click()
    await expect(page.locator('[data-sc-debug-panel]').getByRole('status')).toHaveText('Granted 1e9 Cash.')
    await page.getByRole('button', { name: /^Buy Grill Master/ }).click()
    await expect(messages).toHaveText('Bought Grill Master. Now level 1.')
    await expect(page.locator('[data-click-feedback]')).toHaveCount(1)

    await moveOn.focus()
    await page.keyboard.press('Enter')
    expect((await probe(page)).location).toBe(1)
    await expect(status).toBeFocused()
    await expect(live(status)).toContainText(`You have moved on to ${next.name}. You now face ${next.rivalName}.`)
    await expect(messages).toHaveText('')
    await expect(page.locator('[data-click-feedback]')).toHaveCount(0)
    await expect(moveOn).toHaveCount(0)
    await expect(mapRows).toHaveText(rows('Won', 'Current'))
  })

  // The win check runs the achievement pass, so by the time the win shows, the best income is the won location's.
  test('after Move on, prices the dividend upgrade of the location left on the best income (issue #133)', async ({
    page,
  }) => {
    await open(page)
    await winLocation(page)
    const won = await probe(page)
    expect(won.activeEvent).toBeNull()
    expect(won.boost).toBeNull()
    await page.getByRole('button', { name: /^Move on/ }).click()
    expect((await probe(page)).incomePerSecond).toBeLessThan(won.incomePerSecond)
    await page.getByRole('tab', { name: 'Upgrades', exact: true }).click()
    const dividends = page
      .getByRole('tabpanel', { name: 'Upgrades', exact: true })
      .getByRole('region', { name: 'Dividends' })
    const seconds = config.balance.DIVIDEND_UPGRADE_SECONDS
    const price = format(mul(fromNumber(won.incomePerSecond), fromNumber(seconds)), { numberFormat: 'named' })
    await expect(dividends).toContainText(`Costs £${price}, ${seconds} seconds of your best income`)
  })
})

// A customer's type is the game's draw: visit until the type arrives, dismissing the other.
const visitUntil = async (page: Page, type: 'Food critic' | 'Bulk order') => {
  const region = page.getByRole('region', { name: 'Customer' })
  for (let attempt = 0; attempt < 14; attempt++) {
    await expect.poll(async () => (await probe(page)).nextCustomerAt, POLL).not.toBeNull()
    const { time, nextCustomerAt } = await probe(page)
    await skip(page, Math.ceil(nextCustomerAt! - time) + 1)
    const customer = region.getByRole('button').first()
    await expect(customer).toHaveText(/^(Food critic|Bulk order)$/, POLL)
    if ((await customer.textContent()) === type) return region
    await region.getByRole('button', { name: /^Dismiss / }).click()
  }
  throw new Error(`no ${type} arrived in 14 visits`)
}

const expectBulkFigure = async (region: Locator, incomeBeforeServe: number) => {
  const said = region.getByRole('status')
  // The probe converts Big to a number. Remove binary rounding noise before formatting these small fixture grants.
  const grant = Number((incomeBeforeServe * 60).toFixed(9))
  const cash = format(fromNumber(grant), { numberFormat: 'named' })
  await expect(said).toBeVisible()
  await expect(said).toHaveText(`Bulk order served: £${cash} Cash added, worth 60 seconds of your income.`)
}

const freezeBulkOrderClock = async (page: Page) => {
  // Drive game time explicitly so a scheduled rate change cannot race the serve.
  const start = Date.now()
  await page.clock.install({ time: start })
  await page.clock.pauseAt(start + 1_000)
}

test.describe('customers and the boost (AC 5, 6)', () => {
  test('the customer component is part of the play screen, between the stand and the equipment', async ({ page }) => {
    await open(page)
    await setLevel(page, 'Bun Tray', 10)
    await expect.poll(async () => (await probe(page)).nextCustomerAt, POLL).not.toBeNull()
    const { time, nextCustomerAt } = await probe(page)
    await skip(page, Math.ceil(nextCustomerAt! - time) + 1)
    const region = page.getByRole('region', { name: 'Customer' })
    await expect(region.getByRole('button').first()).toHaveText(/^(Food critic|Bulk order)$/, POLL)
    const order = await page.evaluate(() => {
      const at = (selector: string) => document.querySelector(selector)
      const stand = at('[data-art-slot="stand-1"]')!
      const customer = at('section[aria-label="Customer"]')!
      const items = at('.items')!
      const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
      return {
        standFirst: before(stand, customer),
        itemsLast: before(customer, items),
        inPlay: !!customer.closest('.play-screen'),
      }
    })
    expect(order).toEqual({ standFirst: true, itemsLast: true, inPlay: true })
  })

  test('a Food critic boost shows its multiplier and time left, counts down, and its end is announced politely', async ({
    page,
  }) => {
    await open(page)
    await setLevel(page, 'Bun Tray', 10)
    const region = await visitUntil(page, 'Food critic')
    await region.getByRole('button', { name: 'Food critic', exact: true }).click()
    await region.getByRole('button', { name: 'Take the free reward' }).click()
    const boost = page.getByRole('region', { name: 'Food critic boost' })
    await expect(boost).toContainText(/Food critic boost: income x2, \d+ seconds left/)
    const first = Number(/(\d+) seconds left/.exec((await boost.textContent()) ?? '')![1])
    expect(first).toBeLessThanOrEqual(30)
    await skip(page, 10)
    const later = Number(/(\d+) seconds? left/.exec((await boost.textContent()) ?? '')![1])
    expect(later).toBeLessThanOrEqual(first - 9)
    await skip(page, 30)
    await expect(boost).not.toContainText('income x2')
    await expect(live(boost)).toHaveText('The Food critic boost has ended.')
  })

  test('a Bulk order serve states the Cash paid', async ({ page }) => {
    await freezeBulkOrderClock(page)
    await open(page)
    await setLevel(page, 'Bun Tray', 10)
    await page.clock.runFor(1_000)
    const region = await visitUntil(page, 'Bulk order')
    await region.getByRole('button', { name: 'Bulk order', exact: true }).click()
    const before = await probe(page)
    await region.getByRole('button', { name: 'Take the free reward' }).click()
    await expectBulkFigure(region, before.incomePerSecond)
    expect((await probe(page)).cash).toBeGreaterThan(before.cash)
  })

  test('a Bulk order that unlocks an achievement states the Cash paid at the earlier rate', async ({ page }) => {
    await seedSave(page, { customersServed: 49, owned: { [config.regions[0]!.itemIds[0]!]: 10 } })
    await freezeBulkOrderClock(page)
    await open(page)
    await page.clock.runFor(1_000)
    const region = await visitUntil(page, 'Bulk order')
    await region.getByRole('button', { name: 'Bulk order', exact: true }).click()
    const before = (await probe(page)).incomePerSecond
    await region.getByRole('button', { name: 'Take the free reward' }).click()
    expect((await probe(page)).incomePerSecond).toBeGreaterThan(before)
    await expectBulkFigure(region, before)
  })
})

test.describe('accessibility (axe; WCAG 1.4.1, 1.4.3, 1.4.6, 4.1.3)', () => {
  // The play screen only: the Epic 7 sections below it move into tabs in Story 10.3, and Story 10.7 covers every tab and the
  // debug panel. 1.4.6 is the adopted AAA contrast criterion, so its enhanced rule runs with the A and AA tags.
  const axe = async (page: Page) => {
    // The click feedback pops over its neighbours for 0.35 s, and axe reads the colour behind an element where it is drawn, so
    // a scan mid-pop reports a contrast that is not the resting one.
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
    const scan = () => new AxeBuilder({ page }).include('.play-screen')
    // `withRules` replaces the tag selection, so the enhanced contrast rule is a second scan.
    const tagged = await scan().withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    const enhanced = await scan().withRules(['color-contrast-enhanced']).analyze()
    // axe cannot decide some contrast checks (text over an animation, say) and files them as incomplete: that is not a pass.
    const undecided = [...tagged.incomplete, ...enhanced.incomplete].filter((i) => i.id.startsWith('color-contrast'))
    // Rules ran: a scan that checked nothing would also report no violations.
    expect(tagged.passes.length).toBeGreaterThan(10)
    expect(enhanced.passes.length + enhanced.violations.length).toBeGreaterThan(0)
    return [...tagged.violations, ...enhanced.violations, ...undecided].map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
    )
  }

  test('axe reports no violations on the play screen at rest', async ({ page }) => {
    await open(page)
    expect(await axe(page)).toEqual([])
  })

  test('axe reports no violations with a rival event showing', async ({ page }) => {
    const event = await startEvent(page)
    await expect(event.getByRole('progressbar', { name: 'Counter progress' })).toBeVisible()
    expect(await axe(page)).toEqual([])
  })

  test('axe reports no violations with click feedback, a too-fast click and a counted event percent showing', async ({
    page,
  }) => {
    await open(page)
    await setLevel(page, 'Grill Master', 20)
    const event = await startEvent(page)
    const click = page.getByRole('button', { name: 'Click Grill Master' })
    await click.click()
    await expect(page.getByText(/^\+£/)).toBeVisible()
    await expect(event).not.toContainText('Counter: 0%')
    expect(await axe(page)).toEqual([])
    await click.evaluate((button: HTMLButtonElement) => {
      for (let i = 0; i < 50; i++) button.click()
    })
    await expect(page.getByText('Too fast: that click did not count.')).toBeVisible()
    expect(await axe(page)).toEqual([])
  })

  test('axe reports no violations with x10 chosen on the Buy buttons', async ({ page }) => {
    await seedSave(page, { achievements: ['fete-worse-than-death'], cash: fromNumber(1e9) })
    await open(page)
    // The Buy amount control is in the Settings tab (Story 10.3); the Buy buttons are on the play screen.
    await page.getByRole('tab', { name: 'Settings', exact: true }).click()
    await page.getByRole('combobox', { name: 'Buy amount' }).selectOption('10')
    await expect(page.getByRole('button', { name: /^Buy Bun Tray 10 for £/ })).toBeVisible()
    expect(await axe(page)).toEqual([])
  })

  test('axe reports no violations with Move on and a message showing', async ({ page }) => {
    await open(page)
    await winLocation(page)
    await expect(page.getByRole('button', { name: /^Move on/ })).toBeVisible()
    await page.getByRole('button', { name: /^Buy Condiment Station/ }).click()
    await expect(page.locator('[data-region="play-messages"]')).not.toBeEmpty()
    await expect(live(page.getByRole('region', { name: 'Location status' }))).toContainText('You have won')
    expect(await axe(page)).toEqual([])
  })

  test('axe reports no violations with a customer, its offer and a boost showing', async ({ page }) => {
    await open(page)
    await setLevel(page, 'Bun Tray', 10)
    const region = await visitUntil(page, 'Food critic')
    await region.getByRole('button', { name: 'Food critic', exact: true }).click()
    await expect(region.getByRole('button', { name: 'Take the free reward' })).toBeVisible()
    expect(await axe(page)).toEqual([])
    await region.getByRole('button', { name: 'Take the free reward' }).click()
    await expect(page.getByRole('region', { name: 'Food critic boost' })).toContainText('income x2')
    expect(await axe(page)).toEqual([])
  })
})
