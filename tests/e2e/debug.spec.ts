import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

// The e2e build is a debug build (vite --mode e2e, __DEBUG__ true), so the panel is present.
// The production build's absence is checked by scripts/check-release-bundle.sh in `make lint`.
type Probe = { time: number; debugUsed: boolean }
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
  await expect(panel.getByRole('button', { name: 'Set level' })).toBeEnabled()
  // The sentinel is what scripts/check-release-bundle.sh looks for: prove a debug build emits it,
  // or that check could pass for the wrong reason.
  await expect(page.locator('[data-sc-debug-panel="__SC_DEBUG_PANEL__"]')).toHaveCount(1)
  await expect(panel.getByRole('radio', { name: /Offline/ })).toBeDisabled()
  await expect(panel.getByRole('button', { name: 'Reset highWater' })).toBeDisabled()
  await expect(panel.getByRole('button', { name: 'Reset highWater' })).toHaveAccessibleDescription(/Unavailable until/)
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

test('a refused action says what is wrong and changes nothing', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  await page.getByLabel('Amount').fill('lots')
  await page.getByRole('button', { name: 'Grant' }).click()
  await expect(page.getByRole('status')).toContainText('Not done: enter a number')
  expect((await probe(page)).debugUsed).toBe(false)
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
  await expect(page.getByRole('status')).toContainText('level 5')
  expect((await probe(page)).debugUsed).toBe(true)
  // Tab order follows the page, and each stop shows a focus indicator (WCAG 2.4.3, 2.4.7).
  await page.getByLabel('Seconds').focus()
  const focused = () =>
    page.evaluate(() => {
      const el = document.activeElement as HTMLInputElement | HTMLButtonElement
      const style = getComputedStyle(el)
      return {
        label: el.labels?.[0]?.textContent?.trim() ?? el.textContent?.trim(),
        outline: `${style.outlineStyle}:${style.outlineWidth}`,
      }
    })
  for (const expected of ['Full rate', 'Skip', 'Amount', 'Grant']) {
    await page.keyboard.press('Tab')
    const now = await focused()
    expect(now.label).toContain(expected)
    expect(now.outline, expected).not.toMatch(/^none:|:0px$/)
  }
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
