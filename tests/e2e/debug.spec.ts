import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

// The e2e build is a debug build (vite --mode e2e, __DEBUG__ true), so the panel is present.
// The production build's absence is checked by scripts/check-release-bundle.mjs in `make lint`.
type Probe = { time: number; debugUsed: boolean; grillMaster: number; cash: number }
const probe = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sausageProbe: () => Probe }).__sausageProbe())
const POLL = { timeout: 15_000 }

test('a debug build shows the strip and the panel with its controls named', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('DEBUG BUILD')).toBeVisible(POLL)
  const panel = page.getByRole('region', { name: 'Debug panel' })
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Skip', exact: true })).toBeEnabled()
  await expect(panel.getByRole('button', { name: 'Grant' })).toBeEnabled()
  await expect(panel.getByRole('button', { name: 'Claim' })).toBeEnabled()
  await expect(panel.getByRole('button', { name: 'Set level' })).toBeEnabled()
  // The sentinel is what scripts/check-release-bundle.mjs looks for: prove a debug build emits it,
  // or that check could pass for the wrong reason.
  await expect(page.locator('[data-sc-debug-panel="__SC_DEBUG_PANEL__"]')).toHaveCount(1)
  await expect(panel.getByRole('radio', { name: 'Offline' })).toBeEnabled()
  await expect(panel.getByRole('button', { name: 'Reset highWater' })).toBeEnabled()
  await expect(panel.getByRole('button', { name: 'Reset highWater' })).toHaveAccessibleDescription(
    /saved with the game/,
  )
})

test('Reset highWater re-anchors to now and marks the run as debug-used (Story 7.2)', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  expect((await probe(page)).debugUsed).toBe(false)
  await page.getByRole('button', { name: 'Reset highWater' }).click()
  await expect(page.getByRole('status')).toContainText('Reset highWater to the current time')
  expect((await probe(page)).debugUsed).toBe(true)
})

test('skipping time moves the game clock and marks the run as debug-used', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  const before = await probe(page)
  expect(before.debugUsed).toBe(false)
  await page.getByLabel('Seconds').fill('3600')
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page.getByRole('status')).toHaveText('Skipped 3600 seconds.')
  const after = await probe(page)
  expect(after.time).toBeGreaterThanOrEqual(before.time + 3600)
  expect(after.debugUsed).toBe(true)
  await expect(page.getByText('debugUsed: yes')).toBeVisible()
})

test('the offline skip option goes through settleOffline: Cash rises at the offline rate and game time does not move', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  await page.getByLabel('Item').selectOption({ label: 'Bun Tray' })
  await page.getByLabel('Level').fill('10')
  await page.getByRole('button', { name: 'Set level' }).click()
  await expect(page.getByRole('status')).toHaveText('Set Bun Tray to level 10.')
  const before = await probe(page)
  await page.getByRole('radio', { name: 'Offline' }).check()
  await page.getByLabel('Seconds').fill('3600')
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page.getByRole('status')).toHaveText('Skipped 3600 seconds offline.')
  const after = await probe(page)
  // A full-rate skip would add 3600 s of game time; a settle moves Cash and the rival clock but not `time`.
  expect(after.time).toBeLessThan(before.time + 60)
  expect(after.cash).toBeGreaterThan(before.cash + 100)
  expect(after.debugUsed).toBe(true)
  // Full rate again: the choice is a real radio group, not a one-way switch.
  await page.getByRole('radio', { name: 'Full rate' }).check()
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page.getByRole('status')).toHaveText('Skipped 3600 seconds.')
  expect((await probe(page)).time).toBeGreaterThanOrEqual(after.time + 3600)
})

test('an offline skip past the cap says what the cap credited, not that the whole skip paid', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  await page.getByRole('radio', { name: 'Offline' }).check()
  await page.getByLabel('Seconds').fill('100000')
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Skipped 100000 seconds offline; the cap credited')
})

test('the welcome-back x2 is claimed with a band the panel supplies, once, and a second claim says why not', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  await page.getByRole('button', { name: 'Claim' }).click()
  await expect(page.getByRole('status')).toHaveText('Not done: Cannot claim: no welcome-back offer is pending')
  expect((await probe(page)).debugUsed).toBe(false)
  await page.getByLabel('Item').selectOption({ label: 'Bun Tray' })
  await page.getByLabel('Level').fill('10')
  await page.getByRole('button', { name: 'Set level' }).click()
  await expect(page.getByRole('status')).toHaveText('Set Bun Tray to level 10.')
  await page.getByRole('radio', { name: 'Offline' }).check()
  const beforeSkip = await probe(page)
  await page.getByLabel('Seconds').fill('3600')
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page.getByRole('status')).toHaveText('Skipped 3600 seconds offline.')
  const before = await probe(page)
  await page.getByLabel('Band').selectOption('perfect')
  await page.getByRole('button', { name: 'Claim' }).click()
  await expect(page.getByRole('status')).toHaveText('Claimed the welcome-back x2 with the perfect band.')
  // The skip's Cash is the offer's cashEarned; the perfect band pays MINIGAME_REWARD_CAP (0.8) of it. A lower band
  // would pay 0.32 to 0.64, so the ratio tells the bands apart; the margin covers live income between probes.
  const earned = before.cash - beforeSkip.cash
  const ratio = ((await probe(page)).cash - before.cash) / earned
  expect(ratio).toBeGreaterThan(0.76)
  expect(ratio).toBeLessThan(0.84)
  await page.getByRole('button', { name: 'Claim' }).click()
  await expect(page.getByRole('status')).toContainText('already claimed')
})

test('the before-you-go boost is claimed with a panel band, once, and the next absence uses it and clears it', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  await expect(page.getByRole('button', { name: 'Boost' })).toHaveAccessibleDescription(/next absence/)
  await expect(page.getByRole('button', { name: 'Claim', exact: true })).toHaveAccessibleDescription(/welcome-back x2/)
  await page.getByLabel('Band').selectOption('perfect')
  await page.getByRole('button', { name: 'Boost' }).click()
  await expect(page.getByRole('status')).toHaveText('Claimed the before-you-go boost with the perfect band.')
  expect((await probe(page)).debugUsed).toBe(true)
  await page.getByRole('button', { name: 'Boost' }).click()
  await expect(page.getByRole('status')).toContainText(
    'Not done: Cannot claim: a before-you-go boost is already waiting',
  )
  await page.getByRole('radio', { name: 'Offline' }).check()
  await page.getByLabel('Seconds').fill('100000')
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page.getByRole('status')).toHaveText('Skipped 100000 seconds offline; the cap credited 40320 seconds.')
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page.getByRole('status')).toHaveText('Skipped 100000 seconds offline; the cap credited 28800 seconds.')
})

test('a refused action says what is wrong and changes nothing', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  await page.getByLabel('Amount').fill('lots')
  await page.getByRole('button', { name: 'Grant' }).click()
  await expect(page.getByRole('status')).toContainText('Not done: enter a number')
  expect((await probe(page)).debugUsed).toBe(false)
})

test('granting Cash says what was granted, echoing the typed amount trimmed', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  const before = await probe(page)
  await page.getByLabel('Amount').fill('  5e3 ')
  await page.getByRole('button', { name: 'Grant' }).click()
  await expect(page.getByRole('status')).toContainText('Granted')
  // textContent, because toHaveText collapses the whitespace this checks.
  expect(await page.getByRole('status').evaluate((el) => el.textContent)).toBe('Granted 5e3 Cash.')
  const after = await probe(page)
  expect(after.debugUsed).toBe(true)
  // The status text alone would pass a handler that granted nothing. The slack covers income
  // earned between the two reads.
  expect(after.cash).toBeGreaterThanOrEqual(before.cash + 5000)
  expect(after.cash).toBeLessThan(before.cash + 5000 + 1000)
})

test('an empty seconds field is refused, not run as zero', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  await page.getByLabel('Seconds').fill('')
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Not done: enter seconds')
  expect((await probe(page)).debugUsed).toBe(false)
})

test('the panel works by keyboard alone', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  await page.getByLabel('Level').focus()
  await page.keyboard.press('Control+A')
  await page.keyboard.type('5')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status')).toContainText('Grill Master to level 5')
  const after = await probe(page)
  expect(after.debugUsed).toBe(true)
  expect(after.grillMaster).toBe(5)
  // Tab order follows the page, and each stop shows a focus indicator of at least 2 CSS px
  // (WCAG 2.4.3, 2.4.7, 2.4.13).
  await page.getByLabel('Seconds').focus()
  const focused = () =>
    page.evaluate(() => {
      const el = document.activeElement as HTMLInputElement | HTMLButtonElement
      const style = getComputedStyle(el)
      return {
        label: el.labels?.[0]?.textContent?.trim() ?? el.textContent?.trim(),
        outlineStyle: style.outlineStyle,
        outlineWidth: parseFloat(style.outlineWidth),
      }
    })
  for (const expected of [
    'Full rate',
    'Skip',
    'Amount',
    'Grant',
    'Item',
    'Level',
    'Set level',
    'Band',
    'Claim',
    'Boost',
    'Reset highWater',
  ]) {
    await page.keyboard.press('Tab')
    const now = await focused()
    expect(now.label, expected).toContain(expected)
    expect(now.outlineStyle, expected).not.toBe('none')
    expect(now.outlineWidth, expected).toBeGreaterThanOrEqual(2)
  }
  // Reset highWater is the last stop; the next Tab leaves the panel.
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => document.activeElement?.closest('[data-sc-debug-panel]') ?? null)).toBeNull()
})

test('out-of-range and fractional input is refused by the panel, not by the browser form check', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  await page.getByLabel('Seconds').fill('-1')
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Not done:')
  await page.getByLabel('Level').fill('1.5')
  await page.getByRole('button', { name: 'Set level' }).click()
  await expect(page.getByRole('status')).toContainText('Not done:')
  expect((await probe(page)).debugUsed).toBe(false)
})

test('text a number field cannot read is reported as not a valid number', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  await page.getByLabel('Level').focus()
  await page.keyboard.press('Control+A')
  await page.keyboard.type('1e')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status')).toContainText('not a valid number')
})

test('a repeated identical action is announced again, and success names the item', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  await page.getByLabel('Item').selectOption({ label: 'Grill Master' })
  await page.getByLabel('Level').fill(' 7 ')
  await page.getByRole('button', { name: 'Set level' }).click()
  const status = page.getByRole('status')
  await expect(status).toHaveText('Set Grill Master to level 7.')
  const first = await status.locator('span').elementHandle()
  await page.getByRole('button', { name: 'Set level' }).click()
  await expect(status).toHaveText('Set Grill Master to level 7.')
  // A live region only announces what is added, so the text must be a new node each time.
  expect(await first?.evaluate((el) => el.isConnected)).toBe(false)
})

test('the skip mode radios are a named group with 44 px targets', async ({ page }) => {
  await page.goto('/')
  const group = page.getByRole('radiogroup', { name: 'Skip mode' })
  await expect(group).toBeVisible(POLL)
  await expect(group.getByRole('radio', { name: 'Full rate' })).toBeChecked()
  for (const label of await group.locator('label').all()) {
    expect((await label.boundingBox())?.height).toBeGreaterThanOrEqual(44)
  }
})

test('a debug panel that fails to load says so on the page', async ({ page }) => {
  await page.route(/\/assets\/debug-.*\.js/, (route) => route.abort())
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('DEBUG PANEL FAILED', POLL)
})

test('text spacing set by the user (WCAG 1.4.12) neither clips text nor scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  await page.addStyleTag({
    content:
      '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important }' +
      ' p { margin-bottom: 2em !important }',
  })
  const result = await page.evaluate(() => {
    const clipped = [...document.querySelectorAll('[data-sc-debug-panel] *')]
      .filter((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
      .filter((el) => el.clientWidth > 0 && !(el instanceof HTMLSelectElement) && !(el instanceof HTMLInputElement))
      .map((el) => `${el.tagName} ${el.textContent?.slice(0, 20)}`)
    return { clipped, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }
  })
  expect(result.clipped).toEqual([])
  expect(result.overflow).toBeLessThanOrEqual(0)
})

test('the panel reflows at 320 CSS px without horizontal scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
})
