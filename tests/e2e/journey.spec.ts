import { test, expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

// Story 10.7 (AR14, NFR4; WCAG 2.1.1): a location played from boot to Move on with the keyboard alone. The page records every
// pointer event it sees from before its own scripts run, and the test fails if there was one, so "no pointer" is checked
// rather than promised: a Playwright `click()` or `page.mouse` call would show up as a pointer or a click with a position, and a
// click a script fires as an untrusted one. Only the walk from the stand to Move on is a real Tab walk; the other steps move focus
// with `focus()` and then press keys.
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
    const types = [
      'pointerdown',
      'pointerup',
      'pointermove',
      'pointerover',
      'mousedown',
      'mouseup',
      'mousemove',
      'mouseover',
      'touchstart',
      'touchend',
      'dblclick',
      'auxclick',
      'contextmenu',
      'wheel',
    ]
    for (const type of types) window.addEventListener(type, () => seen.push(type), true)
    // A key press makes a trusted click with no position; a script's `click()` or `dispatchEvent` makes an untrusted one.
    window.addEventListener(
      'click',
      (event) => {
        if (!event.isTrusted) seen.push('untrusted click')
        else if (event.detail !== 0 || (event as PointerEvent).pointerType) seen.push('click with a position')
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
  await expect(grillMaster(page)).toBeFocused()
  await expect(page.getByRole('progressbar', { name: /market share/i })).toBeVisible()
  await expect.poll(async () => (await probe(page)).time, POLL).toBeGreaterThan(0.5)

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

  await typeInto(page.getByLabel('Amount'), '1e6')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(panel(page).getByRole('status')).toContainText('Granted 1e6 Cash.')

  await grillMaster(page).focus()
  await page.keyboard.press('2')
  await expect(page.locator('[data-region="play-messages"]')).toHaveText('Bought Bun Tray. Now level 1.')

  // The select takes its item by typing, as a keyboard user's does.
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

  // Nothing advances until Move on is pressed.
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

// The recorder is only worth trusting if it fires: each kind of pointer input, and a click a script fires, must be seen by it
// under its own name, so a recorder that drops one is caught.
test.describe('the pointer recorder', () => {
  const stand = async (page: Page) => {
    await recordPointer(page)
    await page.goto('/')
    await expect(grillMaster(page)).toBeVisible()
  }

  test('sees a mouse click as its pointer, mouse and click events', async ({ page }) => {
    await stand(page)
    await grillMaster(page).click()
    expect(await pointerSeen(page)).toEqual(
      expect.arrayContaining(['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click with a position']),
    )
  })

  test('sees a click a script fires, by click() and by dispatchEvent', async ({ page }) => {
    await stand(page)
    await grillMaster(page).evaluate((el) => (el as HTMLElement).click())
    expect(await pointerSeen(page)).toContain('untrusted click')
    await page.evaluate(() => (window as unknown as { __pointerSeen: string[] }).__pointerSeen.splice(0))
    await grillMaster(page).dispatchEvent('click')
    expect(await pointerSeen(page)).toContain('untrusted click')
  })

  test('sees a key press as no pointer event', async ({ page }) => {
    await stand(page)
    await grillMaster(page).focus()
    await page.keyboard.press('Enter')
    expect(await pointerSeen(page)).toEqual([])
  })

  const inputs: [string, string, (page: Page) => Promise<void>][] = [
    ['pointermove', 'a mouse move', (page) => page.mouse.move(120, 120)],
    [
      'wheel',
      'a wheel turn',
      async (page) => {
        await page.mouse.move(120, 120)
        await page.mouse.wheel(0, 40)
      },
    ],
    ['dblclick', 'a double click', (page) => page.mouse.dblclick(120, 120)],
    ['contextmenu', 'a right click', (page) => page.mouse.click(120, 120, { button: 'right' })],
    // A real middle click starts autoscroll on Windows and sends no `auxclick` there, so the event is dispatched: what is under test
    // is that the recorder listens for it.
    [
      'auxclick',
      'an auxclick event',
      async (page) => {
        await page.evaluate(() => window.dispatchEvent(new MouseEvent('auxclick', { button: 1 })))
      },
    ],
  ]
  for (const [seen, label, act] of inputs)
    test(`sees ${label} as ${seen}`, async ({ page }) => {
      await stand(page)
      await act(page)
      await expect.poll(() => pointerSeen(page), POLL).toContain(seen)
    })
})
