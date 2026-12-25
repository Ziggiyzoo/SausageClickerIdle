import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

// Story 9.3 in a real browser: the host runs a test game (the e2e build is a debug build, and the debug panel's "Mini-game
// host check" opens it; no game is in the release registry). Checks the keyboard-only run, the Paused overlay on blur and on
// hiding with no time lost, the limit (stretched by Relaxed timing), the claim and none modes, and a reload mid-game.
type Probe = { cash: number; customersServed: number; minigameReadyAt: number }
const POLL = { timeout: 15_000 }
const probe = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sausageProbe: () => Probe }).__sausageProbe())
const seedSettings = (page: Page, relaxedTiming: boolean, keyboardShortcuts = true) =>
  page.addInitScript(
    (value: string) => {
      if (sessionStorage.getItem('sc-e2e-seeded') !== null) return
      sessionStorage.setItem('sc-e2e-seeded', '1')
      localStorage.setItem('sc:settings', value)
    },
    JSON.stringify({
      version: 1,
      numberFormat: 'named',
      buyAmount: 1,
      reducedMotion: false,
      sound: true,
      relaxedTiming,
      keyboardShortcuts,
    }),
  )

const open = async (page: Page, name: 'Open test mini-game (rewards off)' | 'Open test mini-game (rewards on)') => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Mini-game host check' })).toBeVisible(POLL)
  const button = page.getByRole('button', { name, exact: true })
  await button.focus()
  await page.keyboard.press('Enter')
  const host = page.getByRole('region', { name: 'Mini-game', exact: true })
  await expect(host).toBeVisible()
  return host
}
const secondsLeft = async (host: ReturnType<Page['getByRole']>) =>
  Number(/Time left: (\d+) seconds/.exec((await host.textContent()) ?? '')![1])

test('a keyboard-only run completes the game, offers no claim and pays nothing (none mode)', async ({ page }) => {
  const host = await open(page, 'Open test mini-game (rewards off)')
  const before = await probe(page)
  const area = host.getByRole('group', { name: 'Play area: Tap test' })
  await expect(area).toBeFocused()
  await expect(host).toContainText('Tap as fast as you can')
  for (let i = 0; i < 5; i++) await page.keyboard.press('Space')
  const result = host.getByRole('group', { name: 'Result' })
  await expect(result).toContainText('Your score: 5')
  await expect(result).toBeFocused()
  await expect(host.locator('[aria-live="polite"]')).toHaveText('Finished. Your score is 5.')
  await expect(host.getByRole('button', { name: /claim/i })).toHaveCount(0)
  const after = await probe(page)
  expect(after.minigameReadyAt).toBe(before.minigameReadyAt)
  expect(after.customersServed).toBe(before.customersServed)
  expect(after.cash).toBeGreaterThanOrEqual(before.cash)
  await host.getByRole('button', { name: 'Close mini-game' }).click()
  await expect(host).toHaveCount(0)
})

test('on-screen buttons and a pointer press reach the game too', async ({ page }) => {
  const host = await open(page, 'Open test mini-game (rewards off)')
  const action = host.getByRole('button', { name: 'Action', exact: true })
  for (let i = 0; i < 4; i++) await action.click()
  await expect(host).toContainText('Score: 4')
  await host.getByRole('group', { name: 'Play area: Tap test' }).click()
  await expect(host.getByRole('group', { name: 'Result' })).toContainText('Your score: 5')
})

test('the claim mode hands the score over and the host pays nothing', async ({ page }) => {
  const host = await open(page, 'Open test mini-game (rewards on)')
  const before = await probe(page)
  for (let i = 0; i < 5; i++) await page.keyboard.press('Space')
  await host.getByRole('button', { name: 'Claim reward' }).click()
  await expect(host).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Mini-game host check' }).locator('[aria-live="polite"]')).toHaveText(
    'Claim handed over: tap-test, score 5. The host paid nothing.',
  )
  const after = await probe(page)
  expect(after.minigameReadyAt).toBe(before.minigameReadyAt)
  expect(after.customersServed).toBe(before.customersServed)
})

test('blur pauses behind a Paused overlay and Resume carries on with no time lost', async ({ page }) => {
  const host = await open(page, 'Open test mini-game (rewards off)')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  const overlay = host.getByRole('group', { name: 'Paused' })
  await expect(overlay).toBeVisible()
  await expect(host.locator('[aria-live="polite"]')).toHaveText('Paused. Choose Resume to carry on.')
  const left = await secondsLeft(host)
  // Longer than the whole 3 s limit: a running session would have finished.
  await page.waitForTimeout(3500)
  await expect(overlay).toBeVisible()
  expect(await secondsLeft(host)).toBe(left)
  const resume = overlay.getByRole('button', { name: 'Resume' })
  // A blur sends no visibility event, so the overlay itself has to move focus to Resume.
  await expect(resume).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(overlay).toHaveCount(0)
  await expect(host.getByRole('group', { name: 'Play area: Tap test' })).toBeFocused()
  await expect(host.getByRole('group', { name: 'Result' })).toBeVisible(POLL)
})

test('hiding the page pauses it too, and the page coming back waits for Resume', async ({ page }) => {
  const host = await open(page, 'Open test mini-game (rewards off)')
  const hide = (state: 'hidden' | 'visible') =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value })
      document.dispatchEvent(new Event('visibilitychange'))
    }, state)
  await hide('hidden')
  const overlay = host.getByRole('group', { name: 'Paused' })
  await expect(overlay).toBeVisible()
  await hide('visible')
  await expect(overlay).toBeVisible()
  await expect(overlay.getByRole('button', { name: 'Resume' })).toBeFocused()
})

test('the session ends at its limit with no input, which Relaxed timing stretches', async ({ page }) => {
  const host = await open(page, 'Open test mini-game (rewards off)')
  expect(await secondsLeft(host)).toBeLessThanOrEqual(3)
  await expect(host.getByRole('group', { name: 'Result' })).toContainText('Your score: 0', { timeout: 6000 })
})

test('Relaxed timing doubles the limit', async ({ page }) => {
  await seedSettings(page, true)
  const host = await open(page, 'Open test mini-game (rewards off)')
  expect(await secondsLeft(host)).toBeGreaterThan(3)
  expect(await secondsLeft(host)).toBeLessThanOrEqual(6)
})

test('a reloaded page mid-game has no session, and nothing was paid or cooled down', async ({ page }) => {
  const host = await open(page, 'Open test mini-game (rewards on)')
  const before = await probe(page)
  await page.keyboard.press('Space')
  await page.reload()
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  await expect(host).toHaveCount(0)
  const after = await probe(page)
  expect(after.minigameReadyAt).toBe(before.minigameReadyAt)
  expect(after.customersServed).toBe(before.customersServed)
})

test('with Keyboard shortcuts off, letters and digits do not play and Space still does (WCAG 2.1.4)', async ({
  page,
}) => {
  await seedSettings(page, false, false)
  const host = await open(page, 'Open test mini-game (rewards off)')
  await page.keyboard.press('1')
  await page.keyboard.press('a')
  await expect(host).toContainText('Score: 0')
  await page.keyboard.press('Space')
  await expect(host).toContainText('Score: 1')
})
