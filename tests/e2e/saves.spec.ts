import { test, expect } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

// Story 7.2 in a real browser: the save is written when the page hides, a reload continues from it, a bad current falls
// back to a backup with a notice, and when every key fails the player is offered a new game and nothing is overwritten.
// The e2e build exposes the read-only probe (see playwright.config.ts).
type Probe = { time: number; revision: number; attention: boolean; debugUsed: boolean }
const POLL = { timeout: 15_000 }
const BASE_URL = 'http://127.0.0.1:4173'
const CURRENT = 'sc:save:current'
const BACKUP_1 = 'sc:save:backup:1'

const probe = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sausageProbe?: () => Probe }).__sausageProbe?.())
const stored = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key)
// For polls that can run while the page navigates: `page.evaluate` then throws "Execution context was destroyed", which
// `expect.poll` does not retry. The value a poll treats as "not yet" is returned instead (`undefined` for a missing
// probe, `null` for a missing key), so the poll retries and its assertion is unchanged.
const navigating = (error: unknown): boolean =>
  /Execution context was destroyed|Cannot find context with specified id/.test(String(error))
const tolerant = <T>(read: () => Promise<T>, notYet: T): Promise<T> =>
  read().catch((error: unknown) => {
    if (!navigating(error)) throw error
    return notYet
  })
const pollProbe = (page: Page) => tolerant(() => probe(page), undefined)
const pollStored = (page: Page, key: string) => tolerant(() => stored(page, key), null)
const hide = (page: Page) =>
  page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })

// Plays for a moment in a throwaway browser context and returns the text the game saved when the page hid.
const makeSave = async (browser: Browser): Promise<string> => {
  const context = await browser.newContext({ baseURL: BASE_URL })
  try {
    const page = await context.newPage()
    await page.goto('/')
    await expect.poll(async () => (await pollProbe(page))?.time ?? 0, POLL).toBeGreaterThan(1.2)
    await hide(page)
    await expect.poll(() => pollStored(page, CURRENT), POLL).not.toBeNull()
    return (await stored(page, CURRENT))!
  } finally {
    await context.close()
  }
}

// Fills storage before the page's own scripts run, on the first navigation only.
const seed = (page: Page, entries: Record<string, string>) =>
  page.addInitScript((items: Record<string, string>) => {
    if (sessionStorage.getItem('sc-e2e-seeded') !== null) return
    sessionStorage.setItem('sc-e2e-seeded', '1')
    for (const [key, value] of Object.entries(items)) localStorage.setItem(key, value)
  }, entries)

// A reload mid-poll must be retried and any other error must still fail the test (the wrappers above). The reload is
// forced inside an evaluate that never returns, so the navigation error is certain, not a matter of timing.
test('a poll that meets a reload retries, and any other error still throws', async ({ page }) => {
  await page.goto('/')
  const reloadAndHang = () =>
    page.evaluate(() => {
      location.reload()
      return new Promise<never>(() => undefined)
    })
  expect(await tolerant(reloadAndHang, 'not yet')).toBe('not yet')
  await expect(tolerant(() => Promise.reject(new Error('boom')), 'not yet')).rejects.toThrow('boom')
  await expect.poll(() => pollProbe(page), POLL).toBeDefined()
})

test('hiding the page writes a checked save', async ({ page }) => {
  await page.goto('/')
  await expect.poll(async () => (await pollProbe(page))?.time ?? 0, POLL).toBeGreaterThan(0.5)
  expect(await stored(page, CURRENT)).toBeNull()
  await hide(page)
  await expect.poll(() => pollStored(page, CURRENT), POLL).not.toBeNull()
  const envelope = JSON.parse((await stored(page, CURRENT))!) as Record<string, unknown>
  expect(envelope.format).toBe('sausage-clicker-save')
  expect(envelope.checksum).toMatch(/^crc32:[0-9a-f]{8}$/)
})

test('a new page continues from the save instead of starting again', async ({ page, browser }) => {
  const text = await makeSave(browser)
  const savedTime = (JSON.parse(text) as { payload: { time: number } }).payload.time
  expect(savedTime).toBeGreaterThan(1)
  await seed(page, { [CURRENT]: text })
  await page.goto('/')
  await expect.poll(() => pollProbe(page), POLL).toBeDefined()
  // The first reading, not a later one: a new game would also get there given a few seconds.
  expect((await probe(page))!.time).toBeGreaterThanOrEqual(savedTime)
  await expect(page.getByText('could not be loaded')).toHaveCount(0)
  await expect(page.getByText(/Restored from backup/)).toHaveCount(0)
})

test('a damaged current is replaced by backup 1 and the notice says so', async ({ page, browser }) => {
  const text = await makeSave(browser)
  await seed(page, { [CURRENT]: '{"format": "sausage-clicker-sa', [BACKUP_1]: text })
  await page.goto('/')
  const notice = page.getByRole('region', { name: 'Restored from backup' })
  await expect(notice).toBeVisible(POLL)
  await expect(notice).toContainText('saved')
  await expect.poll(() => pollProbe(page), POLL).toBeDefined()
  expect((await probe(page))!.time).toBeGreaterThan(1)
  await notice.getByRole('button', { name: 'Dismiss' }).click()
  await expect(notice).toHaveCount(0)
})

test('when every key fails the player is offered a new game and nothing is overwritten until they choose', async ({
  page,
}) => {
  await seed(page, { [CURRENT]: 'not a save' })
  await page.goto('/')
  // Story 10.6: only the error paragraph is an alert now, so the screen is found by its name. Before: the whole section was role="alert".
  const alert = page.getByRole('region', { name: 'Your saved game could not be loaded' })
  await expect(alert).toContainText('could not be loaded', POLL)
  await expect(alert).not.toContainText(/\bat .*:\d+:\d+/)
  // The alert itself, not only the screen, says what failed (WCAG 4.1.3): the slot and its message are inside it.
  await expect(page.getByRole('alert')).toContainText(/Current save: .+/)
  // No game runs behind the screen, so there is nothing that could save over the damaged key.
  expect(await probe(page)).toBeUndefined()
  await page.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'))
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.waitForTimeout(500)
  expect(await stored(page, CURRENT)).toBe('not a save')
  await page.getByRole('button', { name: /new game/i }).click()
  // Asking is not choosing: nothing is replaced until the player confirms, and "No" leaves the screen as it was.
  await expect(alert).toContainText('This replaces the saves listed above')
  await page.getByRole('button', { name: /^No/ }).click()
  await expect(alert).toContainText('could not be loaded')
  expect(await probe(page)).toBeUndefined()
  expect(await stored(page, CURRENT)).toBe('not a save')
  await page.getByRole('button', { name: /new game/i }).click()
  await page.getByRole('button', { name: /^Yes/ }).click()
  await expect.poll(async () => (await pollProbe(page))?.time ?? -1, POLL).toBeGreaterThanOrEqual(0)
  await expect(page.getByRole('region', { name: 'Your saved game could not be loaded' })).toHaveCount(0)
  await hide(page)
  await expect.poll(async () => (await pollStored(page, CURRENT))?.startsWith('{'), POLL).toBe(true)
})

test('a save from a newer version is refused and the message names the version', async ({ page, browser }) => {
  const text = JSON.parse(await makeSave(browser)) as Record<string, unknown>
  text.schemaVersion = 99
  await seed(page, { [CURRENT]: JSON.stringify(text) })
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Your saved game could not be loaded' })).toContainText('99', POLL)
})
