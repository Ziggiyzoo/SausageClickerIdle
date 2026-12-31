import { test, expect } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'
import { axeViolations } from './support/axe.ts'

// Two pages of the game in one browser share one save (fix one-tab-saves). The page opened last owns it: an earlier page
// writes nothing more and tells the player why, and Reload there carries on from the latest save. Before the fix an earlier
// page wrote its older game over the newer one whenever it saved. The e2e build exposes the read-only probe.
type Probe = { clicks: number }
const POLL = { timeout: 15_000 }
const SAVE_KEYS = ['sc:save:current', 'sc:save:backup:1', 'sc:save:backup:2', 'sc:save:backup:3']
const TAKEN_OVER = /opened in another tab or window/

const probe = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sausageProbe?: () => Probe }).__sausageProbe?.())
const savedClicks = (page: Page) =>
  page.evaluate(() => {
    const text = localStorage.getItem('sc:save:current')
    return text === null ? null : (JSON.parse(text) as { payload: { clicks: number } }).payload.clicks
  })
const saves = (page: Page) => page.evaluate((keys) => keys.map((key) => localStorage.getItem(key)), SAVE_KEYS)
const grillMaster = (page: Page) => page.getByRole('button', { name: 'Click Grill Master' })
const takenOver = (page: Page) => page.getByRole('alert').filter({ hasText: TAKEN_OVER })
// The hidden save is written inside the visibilitychange handler, so any write it makes has happened when this returns.
const setVisibility = (page: Page, state: 'hidden' | 'visible') =>
  page.evaluate((s) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s })
    document.dispatchEvent(new Event('visibilitychange'))
  }, state)
// A frozen or cached page is not told of the other page's change: this one never hears a `storage` event.
const missStorageEvents = (page: Page) =>
  page.addInitScript(() => window.addEventListener('storage', (event) => event.stopImmediatePropagation(), true))

const open = async (page: Page) => {
  await page.goto('/')
  await expect(grillMaster(page)).toBeVisible()
}
// Spaced past the core click cap (15 a second), which would refuse some of a burst.
const click = async (page: Page, times: number) => {
  const before = (await probe(page))!.clicks
  for (let i = 0; i < times; i++) {
    await grillMaster(page).click()
    await page.waitForTimeout(100)
  }
  await expect.poll(async () => (await probe(page))?.clicks, POLL).toBe(before + times)
}

// Page A plays one click and saves it when hidden, as a phone does when the player opens another tab. Page B then opens,
// loads that save, plays ten more clicks and saves 11 when it is hidden in turn.
const twoPages = async (context: BrowserContext, { aMisses = false } = {}) => {
  const a = await context.newPage()
  if (aMisses) await missStorageEvents(a)
  await open(a)
  await click(a, 1)
  await setVisibility(a, 'hidden')
  await expect.poll(() => savedClicks(a), POLL).toBe(1)
  const b = await context.newPage()
  await open(b)
  await click(b, 10)
  await setVisibility(b, 'hidden')
  await expect.poll(() => savedClicks(b), POLL).toBe(11)
  return { a, b, newer: await saves(b) }
}

test('a single page stores the save keys it always has, and its owner key besides', async ({ page }) => {
  await open(page)
  await click(page, 1)
  await setVisibility(page, 'hidden')
  await expect.poll(() => savedClicks(page), POLL).toBe(1)
  expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual(['sc:save:current', 'sc:save:owner'])
})

test('a page opened later takes over saving, and the earlier page stops at once and says so', async ({ context }) => {
  const { a, newer } = await twoPages(context)
  await expect(takenOver(a)).toBeVisible()
  const reload = a.getByRole('button', { name: 'Reload' })
  await expect(reload).toBeVisible()
  await expect(grillMaster(a)).toHaveCount(0)
  // The stopped page passes the same scan as every other screen (WCAG 4.1.2, 4.1.3). Axe's target-size rule lets a small
  // button with space round it pass, so the 44 px target is measured here.
  expect(await axeViolations(a)).toEqual([])
  const box = (await reload.boundingBox())!
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
  // Back to page A and away again: before the fix its hidden save wrote its 1 click over page B's 11.
  await setVisibility(a, 'visible')
  await setVisibility(a, 'hidden')
  expect(await saves(a)).toEqual(newer)
})

test('a page that missed the takeover writes nothing when it hides, then says so', async ({ context }) => {
  const { a, newer } = await twoPages(context, { aMisses: true })
  await expect(grillMaster(a)).toBeVisible()
  // `pagehide` on the page that is already hidden, as when a phone closes or caches a background tab. Showing it first would
  // let the check on becoming visible stop it, so only the check before the write can stop this one.
  await a.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  expect(await saves(a)).toEqual(newer)
  await expect(takenOver(a)).toBeVisible()
  expect(await saves(a)).toEqual(newer)
})

test('a page that missed the takeover stops when it is shown again', async ({ context }) => {
  const { a, newer } = await twoPages(context, { aMisses: true })
  // Still running: a slow run whose 30 s timer save stopped page A already would pass below without the check on showing.
  await expect(grillMaster(a)).toBeVisible()
  await setVisibility(a, 'visible')
  await expect(takenOver(a)).toBeVisible()
  await expect(grillMaster(a)).toHaveCount(0)
  await setVisibility(a, 'hidden')
  expect(await saves(a)).toEqual(newer)
})

test('Reload on the stopped page carries on there from the latest save, and the other page stops', async ({
  context,
}) => {
  const { a, b } = await twoPages(context)
  await expect(takenOver(a)).toBeVisible()
  await a.getByRole('button', { name: 'Reload' }).click()
  await expect(grillMaster(a)).toBeVisible()
  expect((await probe(a))!.clicks).toBe(11)
  await expect(takenOver(a)).toHaveCount(0)
  await expect(takenOver(b)).toBeVisible()
})
