import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { fromNumber } from '../../src/core/big/index.ts'
import { createCore } from '../../src/core/index.ts'
import type { GameState } from '../../src/core/index.ts'
import { config } from '../../src/data/index.ts'

// Story 10.6 in a real browser: the Timing setting, Take one Tab from the customer, live regions mounted empty with
// role="status", focus that never falls to <body> (one case per row of the focus table in src/ui/focus.ts), the cooldown as
// text, numbers read as words, reduced motion on the root and Sausage Catch's announcements. The 320 px, text-spacing and
// 200% runs are in reflow.spec.ts. The manual screen-reader pass is the owner's (OD4); nothing here claims to replace it.
type Probe = {
  time: number
  cash: number
  customer: { type: string; stay: number | null; held: boolean; waits: boolean } | null
  nextCustomerAt: number | null
  customersServed: number
  minigameReadyAt: number
  location: number
  win: boolean
}
const POLL = { timeout: 15_000 }
const probe = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sausageProbe: () => Probe }).__sausageProbe())
const core = createCore(config)
const bun = config.regions[0]!.itemIds[0]!
const debug = (page: Page) => page.locator('[data-sc-debug-panel]')
const CURRENT = 'sc:save:current'
const BACKUP_1 = 'sc:save:backup:1'

const settingsText = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    version: 2,
    numberFormat: 'named',
    buyAmount: 1,
    reducedMotion: false,
    sound: true,
    timing: 'standard',
    keyboardShortcuts: true,
    ...over,
  })
const seed = (page: Page, entries: Record<string, string>) =>
  page.addInitScript((items: Record<string, string>) => {
    if (sessionStorage.getItem('sc-e2e-seeded') !== null) return
    sessionStorage.setItem('sc-e2e-seeded', '1')
    for (const [key, value] of Object.entries(items)) localStorage.setItem(key, value)
  }, entries)
const saveOf = (patch: Partial<GameState>) => {
  const now = Date.now()
  return core.save.encode({ ...core.initialState(1), ...patch }, { gameVersion: '0.0.0', savedAt: now, highWater: now })
}
const grillMaster = (page: Page) => page.getByRole('button', { name: 'Click Grill Master' })
const start = async (page: Page, entries: Record<string, string> = {}) => {
  await seed(page, entries)
  await page.goto('/')
  await expect(grillMaster(page)).toBeVisible()
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
}
// Skips to a second or two past the next arrival, well inside a standard stay.
const visit = async (page: Page, entries: Record<string, string> = {}) => {
  await start(page, entries)
  await expect.poll(async () => (await probe(page)).nextCustomerAt, POLL).not.toBeNull()
  const { time, nextCustomerAt } = await probe(page)
  const seconds = Math.ceil(nextCustomerAt! - time) + 1
  await page.getByLabel('Seconds').fill(String(seconds))
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(debug(page).getByRole('status')).toHaveText(`Skipped ${seconds} seconds.`)
  const region = page.getByRole('region', { name: 'Customer' })
  await expect(region.getByRole('button').first()).toHaveText(/^(Food critic|Bulk order)$/, POLL)
  return region
}

test.describe('the Timing setting (AC 1)', () => {
  test('offers Standard, Relaxed (x2) and Customers wait, and stores version 2', async ({ page }) => {
    await start(page)
    await page.getByRole('tab', { name: 'Settings', exact: true }).click()
    const group = page.getByRole('group', { name: 'Timing' })
    await expect(group.getByRole('radio')).toHaveCount(3)
    await expect(group.getByRole('radio', { name: 'Standard' })).toBeChecked()
    await group.getByRole('radio', { name: 'Customers wait' }).check()
    await expect
      .poll(async () => JSON.parse((await page.evaluate(() => localStorage.getItem('sc:settings')))!), POLL)
      .toMatchObject({ version: 2, timing: 'wait' })
  })

  test('a stored version 1 relaxedTiming: true reads as Relaxed, the stay is 30 s, and nothing is written until a change', async ({
    page,
  }) => {
    const v1 = JSON.stringify({
      version: 1,
      numberFormat: 'named',
      buyAmount: 1,
      reducedMotion: false,
      sound: true,
      relaxedTiming: true,
      keyboardShortcuts: true,
    })
    await visit(page, { 'sc:settings': v1 })
    expect((await probe(page)).customer?.stay).toBe(30)
    expect(await page.evaluate(() => localStorage.getItem('sc:settings'))).toBe(v1)
    await page.getByRole('tab', { name: 'Settings', exact: true }).click()
    await expect(page.getByRole('radio', { name: /^Relaxed/ })).toBeChecked()
  })

  test('under Customers wait a customer stays past any stay until it is dismissed, and the next one arrives after', async ({
    page,
  }) => {
    const region = await visit(page, { 'sc:settings': settingsText({ timing: 'wait' }) })
    expect((await probe(page)).customer).toMatchObject({ waits: true })
    await page.getByLabel('Seconds').fill('300')
    await page.getByRole('button', { name: 'Skip', exact: true }).click()
    await expect(debug(page).getByRole('status')).toHaveText('Skipped 300 seconds.')
    expect((await probe(page)).customer).not.toBeNull()
    await region.getByRole('button', { name: /^Dismiss / }).click()
    expect((await probe(page)).customer).toBeNull()
    await expect.poll(async () => (await probe(page)).nextCustomerAt, POLL).not.toBeNull()
    const { time, nextCustomerAt } = await probe(page)
    await page.getByLabel('Seconds').fill(String(Math.ceil(nextCustomerAt! - time) + 1))
    await page.getByRole('button', { name: 'Skip', exact: true }).click()
    await expect.poll(async () => (await probe(page)).customer, POLL).not.toBeNull()
  })
})

test('Take is one Tab from the customer button, with the offer closed (AC 2)', async ({ page }) => {
  const region = await visit(page)
  const customer = region.getByRole('button').first()
  await customer.focus()
  await expect(customer).toHaveAttribute('aria-expanded', 'false')
  await page.keyboard.press('Tab')
  await expect(region.getByRole('button', { name: 'Take the free reward' })).toBeFocused()
})

test.describe('live regions (AC 3)', () => {
  // Records the text each live region held when it was first inserted into the page, before any script can have filled it.
  const watchFirstTexts = (page: Page) =>
    page.addInitScript(() => {
      const first = new WeakMap<Element, string>()
      ;(window as unknown as { __firstText: WeakMap<Element, string> }).__firstText = first
      const note = (node: Node) => {
        if (!(node instanceof Element)) return
        for (const el of [node, ...node.querySelectorAll('[role="status"], [role="alert"], [aria-live]')])
          if (el.matches('[role="status"], [role="alert"], [aria-live]') && !first.has(el))
            first.set(el, el.textContent ?? '')
      }
      new MutationObserver((records) => {
        for (const r of records) r.addedNodes.forEach(note)
      }).observe(document, { childList: true, subtree: true })
    })
  const regionReport = (page: Page) =>
    page.evaluate(() => {
      const first = (window as unknown as { __firstText: WeakMap<Element, string> }).__firstText
      const regions = [...document.querySelectorAll('[role="status"], [role="alert"], [aria-live]')].filter(
        (el) => !el.closest('[data-sc-debug-panel], [data-sc-minigame-check]'),
      )
      return {
        count: regions.length,
        ariaLive: regions.filter((el) => el.hasAttribute('aria-live')).length,
        alerts: regions.filter((el) => el.getAttribute('role') === 'alert').length,
        firstTexts: regions.map((el) => first.get(el) ?? '(unseen)'),
      }
    })

  test('every live region is mounted empty and is role="status"; nothing uses aria-live; no alert shows on a healthy page', async ({
    page,
  }) => {
    await watchFirstTexts(page)
    await start(page)
    // Read with Settings open, then with Upgrades open: each tab's own regions are only in the page while it shows.
    await page.getByRole('tab', { name: 'Settings', exact: true }).click()
    await expect(page.getByRole('group', { name: 'Timing' })).toBeVisible()
    const withSettings = await regionReport(page)
    await page.getByRole('tab', { name: 'Upgrades', exact: true }).click()
    const withUpgrades = await regionReport(page)
    expect(withSettings.count).toBeGreaterThan(withUpgrades.count)
    for (const found of [withSettings, withUpgrades]) {
      expect(found.count).toBeGreaterThanOrEqual(6)
      expect(found.ariaLive).toBe(0)
      expect(found.alerts).toBe(0)
      expect(found.firstTexts.filter((text) => text !== '')).toEqual([])
    }
  })

  test('regions are in the page empty even when the screen opens with something to say: a restored backup and a returned save', async ({
    page,
  }) => {
    await watchFirstTexts(page)
    const hourAgo = Date.now() - 3_600_000
    const away = core.save.encode(
      { ...core.initialState(1), owned: { [bun]: 10 } },
      { gameVersion: '0.0.0', savedAt: hourAgo, highWater: hourAgo },
    )
    await start(page, { [CURRENT]: '{"format": "sausage-clicker-sa', [BACKUP_1]: away })
    const notice = page.getByRole('region', { name: 'Restored from backup' })
    await expect(notice.getByRole('status')).toHaveText('Restored from backup 1.')
    await expect(page.getByRole('region', { name: 'Offline offers' }).getByRole('status')).toHaveText(/\S/)
    const found = await regionReport(page)
    expect(found.count).toBeGreaterThanOrEqual(7)
    expect(found.firstTexts.filter((text) => text !== '')).toEqual([])
  })

  test('an identical consecutive message is announced again: the region gets a new node each time', async ({
    page,
  }) => {
    await start(page)
    await page.evaluate(() => {
      const region = document.querySelector('[data-region="play-messages"]')!
      const log: string[] = []
      ;(window as unknown as { __added: string[] }).__added = log
      new MutationObserver((records) => {
        for (const r of records) r.addedNodes.forEach((n) => log.push(n.textContent ?? ''))
      }).observe(region, { childList: true, subtree: true })
    })
    const buy = page.getByRole('button', { name: /^Buy Condiment Station/ })
    await buy.click()
    await buy.click()
    await buy.click()
    await expect(page.locator('[data-region="play-messages"]')).toHaveText('Not enough Cash to buy Condiment Station.')
    const added = await page.evaluate(() => (window as unknown as { __added: string[] }).__added)
    expect(added.filter((text) => text === 'Not enough Cash to buy Condiment Station.').length).toBe(3)
  })

  test('the debug panel owns its own status: scoping to it finds exactly one, and the page has several', async ({
    page,
  }) => {
    await start(page)
    await expect(debug(page).getByRole('status')).toHaveCount(1)
    expect(await page.getByRole('status').count()).toBeGreaterThan(1)
  })

  test('a screen that changes tabs does not announce a stale message when it comes back', async ({ page }) => {
    await start(page, { [CURRENT]: saveOf({ location: 2, cash: fromNumber(1e9) }) })
    await page.getByRole('tab', { name: 'Upgrades', exact: true }).click()
    await page.getByRole('button', { name: /^Buy Night Shift/ }).click()
    await page.getByRole('tab', { name: 'Shares', exact: true }).click()
    await page.getByRole('tab', { name: 'Upgrades', exact: true }).click()
    // The purchase message lives in the play region above the tabs, so no region inside a panel holds an old message.
    const inPanel = page.getByRole('tabpanel').locator('[role="status"]')
    expect(await inPanel.count()).toBe(0)
    await expect(page.locator('[data-region="play-messages"]')).toHaveText(/Night Shift/)
  })
})

test.describe('focus never falls to the page (AC 4)', () => {
  test('customerTaken: the customer region takes focus', async ({ page }) => {
    const region = await visit(page)
    await region.getByRole('button', { name: 'Take the free reward' }).focus()
    await page.keyboard.press('Enter')
    await expect(region).toBeFocused()
    expect((await probe(page)).customersServed).toBe(1)
  })

  test('customerDismissed', async ({ page }) => {
    const region = await visit(page)
    await region.getByRole('button', { name: /^Dismiss / }).focus()
    await page.keyboard.press('Enter')
    await expect(region).toBeFocused()
  })

  test('customerLeft: a customer that expires while its button holds focus leaves focus on the region', async ({
    page,
  }) => {
    const region = await visit(page)
    await region.getByRole('button').first().focus()
    await expect.poll(async () => (await probe(page)).customer, { timeout: 20_000 }).toBeNull()
    await expect(region).toBeFocused()
  })

  test("customerGameClosed: closing the customer's Sausage Catch puts focus on the customer region", async ({
    page,
  }) => {
    const region = await visit(page)
    await region.getByRole('button').first().click()
    await region.getByRole('button', { name: 'Play Sausage Catch for a bigger reward' }).click()
    const host = page.getByRole('region', { name: 'Mini-game', exact: true })
    await expect(host).toBeVisible()
    await host.getByRole('button', { name: /^Close/ }).click()
    await expect(region).toBeFocused()
  })

  test('movedOn: the location status takes focus when Move on removes its button', async ({ page }) => {
    await start(page)
    await page.getByLabel('Item').selectOption({ label: 'Bun Tray' })
    await page.getByLabel('Level').fill('3000')
    await page.getByRole('button', { name: 'Set level' }).click()
    const moveOn = page.getByRole('button', { name: /^Move on to / })
    await expect(moveOn).toBeVisible(POLL)
    await moveOn.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('region', { name: 'Location status' })).toBeFocused()
  })

  test('tier-up by keyboard moves focus to the location status', async ({ page }) => {
    const location = config.regions[0]!.locations.length - 1
    const record = (location: number) => ({
      region: 0,
      location,
      peakShare: 0.9,
      secondsHeld: 60,
      dominance: 0.5,
      startDividendPct: 0.04,
      dominanceBonus: 0.1,
    })
    await start(page, {
      [CURRENT]: saveOf({ location, win: { heldSince: 0, peakShare: 0.97 }, conquered: [record(location)] }),
    })
    const moveOn = page.getByRole('button', { name: 'Move on to Market Square' })
    await expect(moveOn).toBeVisible()
    await moveOn.focus()
    await page.keyboard.press('Enter')
    const status = page.getByRole('region', { name: 'Location status' })
    await expect(status).toBeFocused()
    await expect(status.getByRole('status')).toContainText('You have moved on to Market Square.')
  })

  test('purchaseMaxed: the tab panel takes focus when a purchase reaches its top level and its button leaves', async ({
    page,
  }) => {
    await start(page, { [CURRENT]: saveOf({ location: 2, owned: { [bun]: 20 }, cash: fromNumber(1e300) }) })
    await page.getByRole('tab', { name: 'Upgrades', exact: true }).click()
    const buy = page.getByRole('button', { name: /^Buy Night Shift level/ })
    for (let i = 0; i < config.balance.NIGHT_SHIFT_MAX_LEVEL; i++) {
      await buy.focus()
      await page.keyboard.press('Enter')
    }
    await expect(buy).toHaveCount(0)
    await expect(page.getByRole('tabpanel')).toBeFocused()
  })

  test('importPreview, importCanceled: the import heading takes focus after a check and after Cancel, and not on a tab revisit', async ({
    page,
  }) => {
    await start(page)
    await page.getByRole('tab', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Show save text' }).click()
    const text = await page.getByLabel('Save text').inputValue()
    await page.getByLabel('Save code or save file text').fill(text)
    await page.getByRole('button', { name: 'Check this save' }).click()
    const preview = page.getByRole('heading', { name: /^Replace your current game/ })
    await expect(preview).toBeFocused()
    await page.getByRole('button', { name: 'No, keep my game' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Import a save' })).toBeFocused()
    // Visit another tab with a preview showing: coming back does not pull focus.
    await page.getByLabel('Save code or save file text').fill(text)
    await page.getByRole('button', { name: 'Check this save' }).click()
    await page.getByRole('tab', { name: 'Shares', exact: true }).click()
    await page.getByRole('tab', { name: 'Settings', exact: true }).click()
    await expect(page.getByRole('tab', { name: 'Settings', exact: true })).toBeFocused()
  })

  test('a refused check leaves focus on the button that was pressed, and an import that cannot be kept puts it on the heading (importFailed)', async ({
    page,
  }) => {
    await start(page)
    await page.getByRole('tab', { name: 'Settings', exact: true }).click()
    const check = page.getByRole('button', { name: 'Check this save' })
    await page.getByLabel('Save code or save file text').fill('not a save')
    await check.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('alert')).toContainText(/save/i)
    await expect(check).toBeFocused()
    // A real save passes the check; then the browser refuses every write, so the backup of the game cannot be made.
    await page.getByRole('button', { name: 'Show save text' }).click()
    await page.getByLabel('Save code or save file text').fill(await page.getByLabel('Save text').inputValue())
    await check.click()
    const confirm = page.getByRole('button', { name: 'Replace my game with this save' })
    await expect(confirm).toBeVisible()
    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('full', 'QuotaExceededError')
      }
    })
    await confirm.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText(/nothing was imported/i)).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Import a save' })).toBeFocused()
  })

  test('newGameKept and the new game: No keeps the damaged screen with focus on its heading, Yes starts the game with focus in it', async ({
    page,
  }) => {
    await seed(page, { [CURRENT]: 'not a save' })
    await page.goto('/')
    await page.getByRole('button', { name: /new game/i }).click()
    await page.getByRole('button', { name: /^No/ }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Your saved game could not be loaded' })).toBeFocused()
    await page.getByRole('button', { name: /new game/i }).click()
    await page.getByRole('button', { name: /^Yes/ }).focus()
    await page.keyboard.press('Enter')
    await expect(grillMaster(page)).toBeFocused()
  })

  test('noticeDismissed: dismissing the restored notice puts focus on Click Grill Master', async ({ page }) => {
    await start(page, { [CURRENT]: '{"format": "sausage-clicker-sa', [BACKUP_1]: saveOf({}) })
    const notice = page.getByRole('region', { name: 'Restored from backup' })
    // The words are said through the region once the screen has drawn, and the region was in the page before them.
    await expect(notice.getByRole('status')).toHaveText('Restored from backup 1.')
    await notice.getByRole('button', { name: 'Dismiss' }).focus()
    await page.keyboard.press('Enter')
    await expect(grillMaster(page)).toBeFocused()
  })

  test('problemDismissed: dismissing an unexpected-error message puts focus on Click Grill Master', async ({
    page,
  }) => {
    await start(page)
    await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { error: new Error('synthetic') })))
    const alert = page.getByRole('alert')
    await expect(alert).toContainText('Something unexpected went wrong')
    await page.getByRole('button', { name: 'Dismiss' }).focus()
    await page.keyboard.press('Enter')
    await expect(grillMaster(page)).toBeFocused()
  })

  test('a click with no pointer on an on-screen mini-game button returns focus to the play area', async ({ page }) => {
    await start(page)
    const check = page.getByRole('button', { name: 'Open Sausage Catch (rewards off)' })
    await check.focus()
    await page.keyboard.press('Enter')
    const host = page.getByRole('region', { name: 'Mini-game', exact: true })
    await host.getByRole('button', { name: 'Left', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(host.getByRole('group', { name: /^Play area/ })).toBeFocused()
  })

  test('a welcome-back dialog does not take focus from a text field the player is typing in', async ({ page }) => {
    await start(page, { [CURRENT]: saveOf({ owned: { [bun]: 20 } }) })
    await page.getByRole('tab', { name: 'Settings', exact: true }).click()
    const box = page.getByLabel('Save code or save file text')
    await page.getByLabel('Seconds').fill('7200')
    await debug(page).getByLabel('Offline').check()
    await box.focus()
    // Pressed from the page's own script, so the click does not move focus away from the box first.
    await page.evaluate(() =>
      [...document.querySelectorAll<HTMLButtonElement>('[data-sc-debug-panel] button')]
        .find((b) => b.textContent === 'Skip')!
        .click(),
    )
    await expect(page.getByRole('dialog', { name: 'Welcome back' })).toBeVisible(POLL)
    await expect(box).toBeFocused()
  })
})

test.describe('the mini-game cooldown is text before Play is pressed (AC 5)', () => {
  test("the customer's Play button is described by the wait", async ({ page }) => {
    const resting = { [CURRENT]: saveOf({ minigameReadyAt: 4000 }) }
    const region = await visit(page, resting)
    await region.getByRole('button').first().click()
    const play = region.getByRole('button', { name: 'Play Sausage Catch for a bigger reward' })
    await expect(play).toHaveAccessibleDescription(/Sausage Catch is resting\. Try again in \d+ seconds?\./)
  })

  test('the Before you go Play button in the Upgrades tab is described by the wait too', async ({ page }) => {
    await start(page, { [CURRENT]: saveOf({ minigameReadyAt: 4000 }) })
    await page.getByRole('tab', { name: 'Upgrades', exact: true }).click()
    const play = page.getByRole('region', { name: 'Before you go' }).getByRole('button')
    await expect(play).toHaveAccessibleDescription(/Sausage Catch is resting\. Try again in \d+ seconds?\./)
  })
})

test.describe('figures read as words (AC 6)', () => {
  test('under Scientific a large figure has a visually hidden twin that reads as words', async ({ page }) => {
    await start(page, {
      'sc:settings': settingsText({ numberFormat: 'scientific' }),
      [CURRENT]: saveOf({ cash: fromNumber(1) }),
    })
    await page.getByLabel('Amount').fill('1.23e45')
    await page.getByRole('button', { name: 'Grant' }).click()
    const status = page.locator('.play-status')
    await expect(status).toContainText('1.23e45')
    await expect(status.locator('.visually-hidden').first()).toContainText('times ten to the 45')
    await expect(status.locator('[aria-hidden="true"]').first()).toContainText('1.23e45')
  })
})

test.describe("a control's name holds its visible text (WCAG 2.5.3, review question 3)", () => {
  test('under Scientific a Buy button for several is named by the written figure, and described in words', async ({
    page,
  }) => {
    const unlockers = ['hot-off-the-grill', config.achievements.find((a) => a.unlock === 'bulk-buy')!.id]
    await start(page, {
      'sc:settings': settingsText({ numberFormat: 'scientific', buyAmount: 10 }),
      [CURRENT]: saveOf({ location: 2, owned: { [bun]: 600 }, cash: fromNumber(1e300), achievements: unlockers }),
    })
    await page.getByRole('tab', { name: 'Upgrades', exact: true }).click()
    const buy = page.getByRole('button', { name: /^Buy Bun Tray \d+ for £[\d.]+e\d+$/ })
    await expect(buy).toBeVisible()
    await expect(buy).toHaveAccessibleDescription(/times ten to the \d+/)
  })
})

test.describe('reduced motion (AC 8)', () => {
  test('the class is on the document root, not <main>, so the debug panel is covered, and it follows the setting', async ({
    page,
  }) => {
    await start(page, { 'sc:settings': settingsText({ reducedMotion: true }) })
    expect(await page.evaluate(() => document.documentElement.classList.contains('reduced-motion'))).toBe(true)
    expect(await page.evaluate(() => document.querySelector('main')!.classList.contains('reduced-motion'))).toBe(false)
    expect(await debug(page).evaluate((el) => !!el.closest('.reduced-motion'))).toBe(true)
    await page.getByRole('tab', { name: 'Settings', exact: true }).click()
    await page.getByRole('checkbox', { name: 'Reduced motion' }).uncheck()
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains('reduced-motion')))
      .toBe(false)
  })
})

test.describe('Sausage Catch announces what happens, at most once a second (AC 9, D37)', () => {
  test('a game of Sausage Catch says catches and misses in its region, no faster than once a second', async ({
    page,
  }) => {
    await start(page)
    await page.getByRole('button', { name: 'Open Sausage Catch (rewards off)' }).click()
    const messages = page.locator('[data-region="mini-game"]')
    await page.evaluate(() => {
      const region = document.querySelector('[data-region="mini-game"]')!
      const log: number[] = []
      ;(window as unknown as { __said: number[] }).__said = log
      new MutationObserver((records) => {
        for (const r of records) if (r.addedNodes.length > 0) log.push(performance.now())
      }).observe(region, { childList: true, subtree: true })
    })
    await expect(messages).toHaveText(/(Caught|Missed) \d+ (burnt )?sausages?\./, { timeout: 12_000 })
    await page.waitForTimeout(6000)
    const times = await page.evaluate(() => (window as unknown as { __said: number[] }).__said)
    expect(times.length).toBeGreaterThanOrEqual(2)
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(950)
  })
})

// Story 10.7 (a Story 10.6 review finding): src/ui/a11y-css.test.ts reads the CSS source for the forced-colors rule; this reads
// what the browser computes with the mode on, so a rule that never applies (a selector that matches nothing, a later rule that
// wins) fails here. Windows high-contrast mode drops the page's own colors, and the share bar's fill is a background.
test.describe('forced colors (WCAG 1.4.1, 1.4.11)', () => {
  test('uses a dashed border for unaffordable Buy buttons and a solid border for affordable ones', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' })
    await start(page, { [CURRENT]: saveOf({ cash: fromNumber(10) }) })
    await expect(page.getByRole('button', { name: /^Buy Condiment Station/ })).toHaveCSS('border-top-style', 'dashed')
    await expect(page.getByRole('button', { name: /^Buy Bun Tray/ })).toHaveCSS('border-top-style', 'solid')
  })

  test('uses a dashed border for unaffordable dividend and Night Shift buttons', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' })
    await start(page, {
      [CURRENT]: saveOf({
        location: 1,
        cash: fromNumber(0),
        highestIncome: fromNumber(100),
        conquered: [
          {
            region: 0,
            location: 0,
            peakShare: 0.9,
            secondsHeld: 60,
            dominance: 0.5,
            startDividendPct: 0.04,
            dominanceBonus: 0.1,
          },
        ],
      }),
    })
    await page.getByRole('tab', { name: 'Upgrades', exact: true }).click()
    const upgrades = page.getByRole('tabpanel', { name: 'Upgrades' })
    await expect(upgrades.getByRole('button', { name: /^Upgrade .* dividend to/ })).toHaveCSS(
      'border-top-style',
      'dashed',
    )
    await expect(upgrades.getByRole('button', { name: /^Buy Night Shift/ })).toHaveCSS('border-top-style', 'dashed')
  })

  const computed = (page: Page) =>
    page.evaluate(() => {
      const fill = document.querySelector('.share-bar-fill')!
      const probe = document.createElement('div')
      probe.style.backgroundColor = 'Highlight'
      document.body.append(probe)
      const highlight = getComputedStyle(probe).backgroundColor
      probe.remove()
      const style = getComputedStyle(fill)
      return { fill: style.backgroundColor, adjust: style.forcedColorAdjust, highlight }
    })

  test('the share bar fill is the system highlight, and the focus ring has an outline of at least 2 px in forced colors', async ({
    page,
  }) => {
    await start(page)
    await expect(page.locator('.share-bar-fill')).toBeAttached()
    const normal = await computed(page)
    // The control: outside the mode the fill is the page's own blue, so the equality below can fail.
    expect(normal.fill).not.toBe(normal.highlight)
    await page.emulateMedia({ forcedColors: 'active' })
    const forced = await computed(page)
    expect(forced.fill).toBe(forced.highlight)
    expect(forced.adjust).toBe('none')
    await grillMaster(page).focus()
    const ring = await grillMaster(page).evaluate((el) => {
      const style = getComputedStyle(el)
      return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) }
    })
    expect(ring.style).not.toBe('none')
    expect(ring.width).toBeGreaterThanOrEqual(2)
  })
})
