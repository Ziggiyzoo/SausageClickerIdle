import { test, expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

// Story 10.7 (AR14, NFR4; WCAG 2.1.1): a location played from boot to Move on with the keyboard alone. The page records every
// pointer event it sees from before its own scripts run, and the test fails if there was one, so "no pointer" is checked
// rather than promised: a Playwright `click()` or `page.mouse` call would show up as a pointer or a click with a position.
// Enter and Space on a button make a click with no position (`detail` 0, no pointer type), which is what a keyboard sends.
// The debug panel's Level, Amount and Grant controls stand in for the minutes a real win takes; they are driven by keys too.
type Probe = { time: number; cash: number; clicks: number; location: number; win: boolean }
const POLL = { timeout: 15_000 }
const probe = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sausageProbe: () => Probe }).__sausageProbe())
const grillMaster = (page: Page) => page.getByRole('button', { name: 'Click Grill Master' })
const panel = (page: Page) => page.locator('[data-sc-debug-panel]')

const recordPointer = (page: Page) =>
  page.addInitScript(() => {
    const seen: string[] = []
    ;(window as unknown as { __pointerSeen: string[] }).__pointerSeen = seen
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'mousemove'])
      window.addEventListener(type, () => seen.push(type), true)
    window.addEventListener(
      'click',
      (event) => {
        if (event.detail !== 0 || (event as PointerEvent).pointerType) seen.push('click with a position')
      },
      true,
    )
  })
const pointerSeen = (page: Page) =>
  page.evaluate(() => (window as unknown as { __pointerSeen: string[] }).__pointerSeen)

// Tab until the target holds focus, so the order the player meets is the order the test walks.
const tabTo = async (page: Page, target: Locator, limit = 40) => {
  for (let i = 0; i < limit; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return
    await page.keyboard.press('Tab')
  }
  throw new Error(`${limit} Tab presses did not reach the control`)
}
const typeInto = async (field: Locator, text: string) => {
  await field.focus()
  await field.press('Control+A')
  await field.pressSequentially(text)
}

test('a location is played from boot to Move on by keyboard alone, with no pointer event', async ({ page }) => {
  await recordPointer(page)
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  // Boot: the game draws, the stand has focus, and the game clock runs.
  await expect(grillMaster(page)).toBeFocused()
  await expect(page.getByRole('progressbar', { name: /market share/i })).toBeVisible()
  await expect.poll(async () => (await probe(page)).time, POLL).toBeGreaterThan(0.5)

  // Click: Enter and Space on the focused stand.
  const before = await probe(page)
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await probe(page)).clicks, POLL).toBe(before.clicks + 1)
  // The click bucket refills in real time, so Space is pressed until it counts rather than after a fixed wait.
  await expect
    .poll(async () => {
      await page.keyboard.press('Space')
      return (await probe(page)).clicks
    }, POLL)
    .toBeGreaterThanOrEqual(before.clicks + 2)

  // Cash for a purchase: Amount, Tab to Grant, Enter.
  await typeInto(page.getByLabel('Amount'), '1e6')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(panel(page).getByRole('status')).toContainText('Granted 1e6 Cash.')

  // Buy: the digit of the second row, pressed with focus back in the play area.
  await grillMaster(page).focus()
  await page.keyboard.press('2')
  await expect(page.locator('[data-region="play-messages"]')).toHaveText('Bought Bun Tray. Now level 1.')

  // Win: levels set from the panel's Level field with Enter, until the location is won. The select takes its item by typing.
  for (const item of ['Bun Tray', 'Condiment Station', 'Second Griddle', 'Tea Urn']) {
    const select = page.getByLabel('Item')
    await select.focus()
    await select.pressSequentially(item)
    await expect(select.locator('option:checked')).toHaveText(item)
    await typeInto(page.getByLabel('Level'), '3000')
    await page.keyboard.press('Enter')
    await expect(panel(page).getByRole('status')).toHaveText(`Set ${item} to level 3000.`)
    if ((await probe(page)).win) break
  }
  await expect.poll(async () => (await probe(page)).win, POLL).toBe(true)

  // Move on: reached by Tab from the stand, pressed with Enter. Nothing advances until it is.
  const moveOn = page.getByRole('button', { name: /^Move on/ })
  await expect(moveOn).toBeVisible()
  expect((await probe(page)).location).toBe(0)
  await grillMaster(page).focus()
  await tabTo(page, moveOn)
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await probe(page)).location, POLL).toBe(1)
  const status = page.getByRole('region', { name: 'Location status' })
  await expect(status.locator('[role="status"]')).toContainText('You have moved on to ')
  await expect(status).toBeFocused()

  expect(await pointerSeen(page)).toEqual([])
})

// The recorder is only worth trusting if it fires: a pointer click must be seen by it.
test('the pointer recorder sees a mouse click', async ({ page }) => {
  await recordPointer(page)
  await page.goto('/')
  await expect(grillMaster(page)).toBeVisible()
  await grillMaster(page).click()
  expect((await pointerSeen(page)).length).toBeGreaterThan(0)
})
