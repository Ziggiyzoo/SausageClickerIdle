import { test, expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { fromNumber } from '../../src/core/big/index.ts'
import { createCore } from '../../src/core/index.ts'
import type { GameState } from '../../src/core/index.ts'
import { config } from '../../src/data/index.ts'

// Story 10.4 in a real browser, where focus, Tab and key repeat are real: the key map, the focus on Grill Master, the
// Keyboard shortcuts setting (WCAG 2.1.4), a held Enter against the click cap, the tab order, and a customer, an event and a
// mini-game played with the keyboard alone. The e2e build is a debug build, so the panel moves the game deterministically.
type Probe = {
  time: number
  cash: number
  clicks: number
  eventsCountered: number
  customer: { type: string; stay: number; held: boolean } | null
  nextCustomerAt: number | null
  nextEventAt: number | null
}
const POLL = { timeout: 15_000 }
const probe = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sausageProbe: () => Probe }).__sausageProbe())
const live = (region: Locator) => region.locator('[role="status"]')
const messages = (page: Page) => page.locator('[data-region="play-messages"]')
const grillMaster = (page: Page) => page.getByRole('button', { name: 'Click Grill Master' })

const seedSave = (page: Page, patch: Partial<GameState>) => {
  const core = createCore(config)
  const now = Date.now()
  const save = core.save.encode(
    { ...core.initialState(1), ...patch },
    { gameVersion: '0.0.0', savedAt: now, highWater: now },
  )
  return page.addInitScript((text: string) => {
    if (sessionStorage.getItem('sc-e2e-seeded') !== null) return
    sessionStorage.setItem('sc-e2e-seeded', '1')
    localStorage.setItem('sc:save:current', text)
  }, save)
}
const seedSettings = (page: Page, keyboardShortcuts: boolean) =>
  page.addInitScript(
    (value: string) => {
      if (sessionStorage.getItem('sc-e2e-settings') !== null) return
      sessionStorage.setItem('sc-e2e-settings', '1')
      localStorage.setItem('sc:settings', value)
    },
    JSON.stringify({
      version: 1,
      numberFormat: 'named',
      buyAmount: 1,
      reducedMotion: false,
      sound: true,
      relaxedTiming: false,
      keyboardShortcuts,
    }),
  )
const open = async (page: Page) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  await expect(grillMaster(page)).toBeVisible()
}
const skip = async (page: Page, seconds: number) => {
  await page.getByLabel('Seconds').fill(String(seconds))
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page.locator('[data-sc-debug-panel]').getByRole('status')).toHaveText(`Skipped ${seconds} seconds.`)
}
const RICH = { cash: fromNumber(1e9) }
const FETE = { achievements: ['fete-worse-than-death'], cash: fromNumber(1e9) }

test.describe('the key map (AC 1, 5)', () => {
  test('starts on Click Grill Master, and Space and Enter each click it once', async ({ page }) => {
    await open(page)
    await expect(grillMaster(page)).toBeFocused()
    const before = await probe(page)
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await probe(page)).clicks, POLL).toBe(before.clicks + 1)
    // The bucket refills in real time: wait a tick so the second press has a token to spend.
    await page.waitForTimeout(150)
    await page.keyboard.press('Space')
    await expect.poll(async () => (await probe(page)).clicks, POLL).toBe(before.clicks + 2)
  })

  test('digits buy the rows of the Equipment list in order, each once, and say so', async ({ page }) => {
    await seedSave(page, RICH)
    await open(page)
    await page.keyboard.press('2')
    await expect(messages(page)).toHaveText('Bought Bun Tray. Now level 1.')
    await expect(page.locator('.items')).toContainText(/Bun Tray\s*Level 1, costs £/)
    await page.keyboard.press('1')
    await expect(messages(page)).toHaveText(/^Bought Grill Master\. Now level \d+\.$/)
    await page.keyboard.press('5')
    await expect(messages(page)).toHaveText('Bought Tea Urn. Now level 1.')
    await expect(page.locator('.items')).toContainText(/Tea Urn\s*Level 1, costs £/)
  })

  test('a digit with no row, an unbound key and a chord do nothing', async ({ page }) => {
    await seedSave(page, RICH)
    await open(page)
    const before = await probe(page)
    for (const key of ['6', '9', '0', 'q', 'Control+2', 'Alt+1']) await page.keyboard.press(key)
    await expect(messages(page)).toHaveText('')
    expect((await probe(page)).cash).toBeGreaterThanOrEqual(before.cash)
    await expect(page.locator('.items')).not.toContainText(/Level [1-9]/)
  })

  test('B changes the buy amount once bulk-buy is unlocked, and does nothing before', async ({ page }) => {
    await seedSave(page, FETE)
    await open(page)
    const buy = page.getByRole('button', { name: /^Buy Bun Tray/ })
    await expect(buy).toHaveText('Buy Bun Tray')
    for (const [key, amount] of [
      ['b', 'x10'],
      ['B', 'x100'],
      ['b', 'Max'],
      ['b', 'x1'],
    ] as const) {
      await page.keyboard.press(key)
      await expect(messages(page)).toHaveText(`Buy amount: ${amount}.`)
    }
    await page.keyboard.press('b')
    await expect(buy).toHaveText(/^Buy Bun Tray 10 for £/)
    await page.keyboard.press('2')
    await expect(messages(page)).toHaveText('Bought 10 Bun Tray. Now level 10.')
  })

  test('B does nothing while bulk-buy is locked', async ({ page }) => {
    await seedSave(page, RICH)
    await open(page)
    await page.keyboard.press('b')
    await expect(messages(page)).toHaveText('')
    await expect(page.getByRole('button', { name: /^Buy Bun Tray/ })).toHaveText('Buy Bun Tray')
  })

  test('with Keyboard shortcuts off, digits and B do nothing and Enter, Space and Tab still work (WCAG 2.1.4)', async ({
    page,
  }) => {
    await seedSave(page, FETE)
    await seedSettings(page, false)
    await open(page)
    for (const key of ['1', '2', '5', 'b']) await page.keyboard.press(key)
    await expect(messages(page)).toHaveText('')
    await expect(page.getByRole('button', { name: /^Buy Bun Tray/ })).toHaveText('Buy Bun Tray')
    const before = await probe(page)
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await probe(page)).clicks, POLL).toBe(before.clicks + 1)
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: /^Buy Grill Master/ })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(messages(page)).toHaveText(/^Bought Grill Master\. Now level \d+\.$/)
  })

  test('turning the setting off in the Settings tab stops the digits, and on again starts them', async ({ page }) => {
    await seedSave(page, RICH)
    await open(page)
    await page.getByRole('tab', { name: 'Settings', exact: true }).click()
    await expect(page.locator('.key-hint')).toHaveCount(1)
    await expect(page.locator('button[aria-keyshortcuts]')).toHaveCount(5)
    await page.getByRole('checkbox', { name: 'Keyboard shortcuts' }).uncheck()
    // A page that named keys that no longer work would promise what it does not do (WCAG 3.3.2).
    await expect(page.locator('.key-hint')).toHaveCount(0)
    await expect(page.locator('button[aria-keyshortcuts]')).toHaveCount(0)
    await grillMaster(page).focus()
    await page.keyboard.press('2')
    await expect(messages(page)).toHaveText('')
    await page.getByRole('checkbox', { name: 'Keyboard shortcuts' }).check()
    await expect(page.locator('.key-hint')).toHaveCount(1)
    await expect(page.locator('button[aria-keyshortcuts]')).toHaveCount(5)
    await grillMaster(page).focus()
    await page.keyboard.press('2')
    await expect(messages(page)).toHaveText('Bought Bun Tray. Now level 1.')
  })

  test('digits and B belong to the play area: with focus in the tabs, a panel or the debug panel, they do nothing (WCAG 2.1.4)', async ({
    page,
  }) => {
    await seedSave(page, FETE)
    await open(page)
    await page.getByRole('tab', { name: 'Upgrades', exact: true }).focus()
    for (const key of ['2', 'b']) await page.keyboard.press(key)
    await page.getByRole('tabpanel').focus()
    for (const key of ['2', 'b']) await page.keyboard.press(key)
    // The debug panel's field is outside the play area. The handler's own field guard (`isField`) has no field to meet in the
    // play area in Phase 1, so it is covered by the unit test only.
    await page.getByLabel('Seconds').fill('')
    for (const key of ['2', 'b']) await page.keyboard.press(key)
    await expect(messages(page)).toHaveText('')
    await expect(page.getByLabel('Seconds')).toHaveValue('2')
    await expect(page.getByRole('button', { name: /^Buy Bun Tray/ })).toHaveText('Buy Bun Tray')
  })
})

test.describe('a held key (AC 2)', () => {
  test('a held Enter counts no more clicks than the cap allows, and says the rest were too fast', async ({ page }) => {
    // Keep the bucket from refilling between keydowns, which could make the final repeat replace the refusal.
    const start = Date.now()
    await page.clock.install({ time: start })
    await page.clock.pauseAt(start + 1_000)
    await open(page)
    await page.evaluate(() => {
      const w = window as unknown as { __keydowns: number; __repeats: number; __said: string[] }
      w.__keydowns = 0
      w.__repeats = 0
      w.__said = []
      const region = document.querySelector('[data-region="play-messages"]')!
      new MutationObserver(() => w.__said.push(region.textContent ?? '')).observe(region, {
        childList: true,
        characterData: true,
        subtree: true,
      })
      window.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return
        w.__keydowns += 1
        if (e.repeat) w.__repeats += 1
      })
    })
    const first = await probe(page)
    for (let i = 0; i < 80; i++) await page.keyboard.down('Enter')
    await page.keyboard.up('Enter')
    const last = await probe(page)
    const { keydowns, repeats, said } = await page.evaluate(() => {
      const w = window as unknown as { __keydowns: number; __repeats: number; __said: string[] }
      return { keydowns: w.__keydowns, repeats: w.__repeats, said: w.__said }
    })
    expect(repeats).toBeGreaterThan(40)
    const counted = last.clicks - first.clicks
    // The bucket: the burst, then CLICK_CAP a second of game time (Spec Change Log 1).
    expect(counted).toBeLessThanOrEqual(
      config.balance.CLICK_BURST + config.balance.CLICK_CAP * (last.time - first.time),
    )
    // The key really did press more often than the core counted, so the cap was what held it.
    expect(keydowns).toBeGreaterThan(counted)
    await expect(page.getByText('Too fast: that click did not count.')).toBeVisible()
    // The visual line is aria-hidden: the polite region is what a screen reader hears (WCAG 4.1.3).
    expect(said).toContain('You are clicking too fast, so that click did not count.')
  })

  test('a held digit or B acts once, not once per repeat', async ({ page }) => {
    await seedSave(page, FETE)
    await open(page)
    for (let i = 0; i < 8; i++) await page.keyboard.down('2')
    await page.keyboard.up('2')
    await expect(messages(page)).toHaveText('Bought Bun Tray. Now level 1.')
    await expect(page.locator('.items')).toContainText(/Bun Tray\s*Level 1, costs £/)
    for (let i = 0; i < 8; i++) await page.keyboard.down('b')
    await page.keyboard.up('b')
    await expect(messages(page)).toHaveText('Buy amount: x10.')
    await expect(page.getByRole('button', { name: /^Buy Bun Tray/ })).toHaveText(/^Buy Bun Tray 10 for £/)
  })
})

type Stop = { name: string; top: number; left: number; w: number; h: number; shown: boolean; inPlay: boolean }
// Presses Tab from where focus is until it comes back round, and checks every stop is shown, has a box and follows the one
// before it on the screen. Returns the stops inside the play screen.
const walkTabs = async (page: Page, minInPlay: number): Promise<Stop[]> => {
  const here = () =>
    page.evaluate((): Stop => {
      const el = document.activeElement as HTMLElement
      const r = el.getBoundingClientRect()
      return {
        name: el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 40) ?? el.tagName,
        top: r.top + window.scrollY,
        left: r.left + window.scrollX,
        w: r.width,
        h: r.height,
        shown: el.checkVisibility({ visibilityProperty: true }) && el.closest('[aria-hidden="true"]') === null,
        inPlay: el.closest('.play-screen') !== null,
      }
    })
  const stops: Stop[] = [await here()]
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab')
    const stop = await here()
    if (stop.name === stops[0]!.name && stop.top === stops[0]!.top) break
    stops.push(stop)
  }
  for (const stop of stops) {
    expect(stop.shown, `${stop.name} is shown`).toBe(true)
    expect(stop.w, `${stop.name} has a width`).toBeGreaterThan(0)
    expect(stop.h, `${stop.name} has a height`).toBeGreaterThan(0)
  }
  const inPlay = stops.filter((s) => s.inPlay)
  expect(inPlay.length).toBeGreaterThanOrEqual(minInPlay)
  for (let i = 1; i < inPlay.length; i++) {
    const a = inPlay[i - 1]!
    const b = inPlay[i]!
    // 2 px: sub-pixel rounding of boxes on one row, not slack for a stop that moved up.
    const ok = b.top > a.top + 2 || (Math.abs(b.top - a.top) <= 2 && b.left > a.left)
    expect(ok, `${b.name} follows ${a.name} on the screen`).toBe(true)
  }
  return inPlay
}

test.describe('tab order (AC 3)', () => {
  test('follows the visual order and never lands on a hidden control', async ({ page }) => {
    await seedSave(page, RICH)
    await open(page)
    await walkTabs(page, 8)
  })

  test('does the same with a customer open', async ({ page }) => {
    await seedSave(page, FETE)
    await open(page)
    await expect.poll(async () => (await probe(page)).nextCustomerAt, POLL).not.toBeNull()
    const { time, nextCustomerAt } = await probe(page)
    await skip(page, Math.ceil(nextCustomerAt! - time) + 1)
    const region = page.getByRole('region', { name: 'Customer' })
    await expect(region.getByRole('button').first()).toBeVisible(POLL)
    const stops = await walkTabs(page, 10)
    expect(stops.some((s) => /Food critic|Bulk order/.test(s.name))).toBe(true)
  })

  test('does the same on the Settings tab with bulk-buy unlocked', async ({ page }) => {
    await seedSave(page, FETE)
    await open(page)
    await page.getByRole('tab', { name: 'Settings', exact: true }).click()
    await expect(page.getByRole('combobox', { name: 'Buy amount' })).toBeVisible()
    await grillMaster(page).focus()
    await walkTabs(page, 14)
  })
})

test.describe('an event, a customer and a mini-game by keyboard (AC 4)', () => {
  test('a rival event is countered by pressing Enter on Grill Master, and its end is announced', async ({ page }) => {
    await open(page)
    await page.getByLabel('Item').selectOption({ label: 'Grill Master' })
    await page.getByLabel('Level').fill('20')
    await page.getByRole('button', { name: 'Set level' }).click()
    await page.getByLabel('Item').selectOption({ label: 'Bun Tray' })
    await page.getByLabel('Level').fill('10')
    await page.getByRole('button', { name: 'Set level' }).click()
    await expect.poll(async () => (await probe(page)).nextEventAt, POLL).not.toBeNull()
    const { time, nextEventAt } = await probe(page)
    await skip(page, Math.ceil(nextEventAt! - time) + 1)
    const event = page.getByRole('region', { name: 'Rival event' })
    await expect(event).toContainText(/Counter: 0%/)
    const before = (await probe(page)).eventsCountered
    await grillMaster(page).focus()
    await expect
      .poll(
        async () => {
          await page.keyboard.press('Enter')
          return (await probe(page)).eventsCountered
        },
        { timeout: 60_000, intervals: [80] },
      )
      .toBeGreaterThan(before)
    await expect(live(event)).toContainText(/was countered\.$/)
    await expect(grillMaster(page)).toBeFocused()
  })

  test('a customer opens, plays Sausage Catch and is dismissed by Tab, Enter and Space, with focus returning', async ({
    page,
  }) => {
    // Bulk-buy unlocked, so a `B` that leaked out of the game would visibly change the buy amount.
    await seedSave(page, FETE)
    await open(page)
    await expect.poll(async () => (await probe(page)).nextCustomerAt, POLL).not.toBeNull()
    const { time, nextCustomerAt } = await probe(page)
    await skip(page, Math.ceil(nextCustomerAt! - time) + 1)
    const region = page.getByRole('region', { name: 'Customer' })
    await expect(region.getByRole('button').first()).toHaveText(/^(Food critic|Bulk order)$/, POLL)

    await grillMaster(page).focus()
    await page.keyboard.press('Tab')
    await expect(region.getByRole('button').first()).toBeFocused()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    await expect(region.getByRole('button', { name: 'Take the free reward' })).toBeFocused()
    await page.keyboard.press('Tab')
    const play = region.getByRole('button', { name: 'Play Sausage Catch for a bigger reward' })
    await expect(play).toBeFocused()
    await page.keyboard.press('Space')

    const host = page.getByRole('region', { name: 'Mini-game', exact: true })
    await expect(host.getByRole('group', { name: /^Play area/ })).toBeFocused()
    // Layout only: the host is not inside the play area. That a key the game plays is marked handled is the unit test's job
    // (keyboard-play.test.ts), which nests a host in the play area; nothing here shows the game received these keys.
    await expect(page.locator('.play-area').getByRole('region', { name: 'Mini-game', exact: true })).toHaveCount(0)
    for (const key of ['2', 'b', 'ArrowLeft', 'a', 'Space']) await page.keyboard.press(key)
    await expect(messages(page)).toHaveText('')
    await expect(page.locator('.items')).toContainText(/Bun Tray\s*Level 0, costs £/)
    await expect(page.getByRole('button', { name: /^Buy Bun Tray/ })).toHaveText('Buy Bun Tray')

    const close = host.getByRole('button', { name: /^Close/ })
    for (let i = 0; i < 12 && !(await close.evaluate((el) => el === document.activeElement)); i++)
      await page.keyboard.press('Tab')
    await expect(close).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(host).toHaveCount(0)
    // The button that held focus is gone; focus returns to the customer, not to the page (WCAG 2.4.3).
    await expect(region).toBeFocused()

    const dismiss = region.getByRole('button', { name: /^Dismiss / })
    for (let i = 0; i < 6 && !(await dismiss.evaluate((el) => el === document.activeElement)); i++)
      await page.keyboard.press('Tab')
    await expect(dismiss).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(region.getByRole('button')).toHaveCount(0)
    await expect(region).toBeFocused()
    expect((await probe(page)).customer).toBeNull()
  })
})
