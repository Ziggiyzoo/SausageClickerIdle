import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

// Story 9.3 in a real browser: the host runs a test game (the e2e build is a debug build, and the debug panel's "Mini-game
// host check" opens it; no game is in the release registry). Checks the keyboard-only run, the Paused overlay on blur and on
// hiding with no time lost, the limit (stretched by Relaxed timing), the claim and none modes, and a reload mid-game.
type Probe = { customersServed: number; minigameReadyAt: number }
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

type Opener =
  | 'Open test mini-game (rewards off)'
  | 'Open test mini-game (rewards on)'
  | 'Open Sausage Catch (rewards off)'
  | 'Open Sausage Catch (rewards on)'
const open = async (page: Page, name: Opener) => {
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

test('the session ends at its limit with no input', async ({ page }) => {
  const host = await open(page, 'Open test mini-game (rewards off)')
  expect(await secondsLeft(host)).toBeLessThanOrEqual(3)
  await expect(host.getByRole('group', { name: 'Result' })).toContainText('Your score: 0', { timeout: 6000 })
})

test('Relaxed timing doubles the limit', async ({ page }) => {
  await seedSettings(page, true)
  const host = await open(page, 'Open test mini-game (rewards off)')
  expect(await secondsLeft(host)).toBeGreaterThanOrEqual(5)
  expect(await secondsLeft(host)).toBeLessThanOrEqual(6)
})

// A reload loads a fresh save, so the cooldown and customer count are zero whether or not a session was saved: only the
// missing session is asserted here, and "nothing was paid" is the none and claim tests above.
test('a reloaded page mid-game has no session', async ({ page }) => {
  const host = await open(page, 'Open test mini-game (rewards on)')
  await page.keyboard.press('Space')
  await page.reload()
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  await expect(host).toHaveCount(0)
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

// Story 9.4: Sausage Catch itself, opened from the same debug-build check with a fixed seed. The game is also in the release
// registry; the debug build is the only way to reach it until Story 9.5 lets a customer offer it.
const AREA = 'Play area: Sausage Catch'
const laneOf = async (host: ReturnType<Page['getByRole']>) =>
  Number(/Catcher in lane (\d) of 5/.exec((await host.getByRole('group', { name: AREA }).textContent()) ?? '')![1])

test('Sausage Catch shows its hint, a catcher and falling sausages, and the keyboard moves the catcher', async ({
  page,
}) => {
  const host = await open(page, 'Open Sausage Catch (rewards off)')
  const area = host.getByRole('group', { name: AREA })
  await expect(area).toBeFocused()
  await expect(host).toContainText('Catch the falling sausages')
  await expect(host).toContainText('arrow keys')
  expect(await laneOf(host)).toBe(3)
  await page.keyboard.press('ArrowLeft')
  await expect.poll(() => laneOf(host)).toBe(2)
  await page.keyboard.press('a')
  await expect.poll(() => laneOf(host)).toBe(1)
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => laneOf(host)).toBe(2)
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Space')
  await expect.poll(() => laneOf(host)).toBe(3)
  await expect(area.locator('[data-kind="sausage"], [data-kind="burnt"]').first()).toBeVisible()
  await expect(area.locator('[data-kind="catcher"]')).toContainText('Catcher')
})

test('a press and a drag in the play area move the catcher, and the buttons keep the keys working', async ({
  page,
}) => {
  const host = await open(page, 'Open Sausage Catch (rewards off)')
  const area = host.getByRole('group', { name: AREA })
  const box = (await area.boundingBox())!
  await area.click({ position: { x: 4, y: box.height / 2 } })
  await expect.poll(() => laneOf(host)).toBe(1)
  await area.click({ position: { x: box.width - 4, y: box.height / 2 } })
  await expect.poll(() => laneOf(host)).toBe(5)
  // A drag: press at the left edge, move to the right edge, and the catcher follows to the last lane.
  const at = await area.boundingBox()
  await page.mouse.move(at!.x + 4, at!.y + at!.height / 2)
  await page.mouse.down()
  await expect.poll(() => laneOf(host)).toBe(1)
  await page.mouse.move(at!.x + at!.width - 4, at!.y + at!.height / 2, { steps: 5 })
  await expect.poll(() => laneOf(host)).toBe(5)
  await page.mouse.move(at!.x + at!.width + 200, at!.y + at!.height / 2)
  await page.mouse.up()
  await expect.poll(() => laneOf(host)).toBe(5)
  const left = host.getByRole('button', { name: 'Left', exact: true })
  await left.click()
  await expect.poll(() => laneOf(host)).toBe(4)
  // A pointer click on a button hands focus back, so the arrow keys carry on.
  await expect(area).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect.poll(() => laneOf(host)).toBe(3)
  await host.getByRole('button', { name: 'Right', exact: true }).click()
  await expect.poll(() => laneOf(host)).toBe(4)
  await host.getByRole('button', { name: 'Action', exact: true }).click()
  await expect.poll(() => laneOf(host)).toBe(3)
})

test('a burnt sausage is marked by shape and word, not only by color (WCAG 1.4.1)', async ({ page }) => {
  const host = await open(page, 'Open Sausage Catch (rewards off)')
  const burnt = host.locator('[data-kind="burnt"]').first()
  await expect(burnt).toBeVisible({ timeout: 20_000 })
  await expect(burnt).toContainText('Burnt')
  await expect(burnt).toContainText('\u2715')
  expect(await burnt.evaluate((el) => getComputedStyle(el).borderRadius)).toBe('0px')
  const plain = host.locator('[data-kind="sausage"]').first()
  await expect(plain).toBeVisible()
  await expect(plain).toContainText('Sausage')
  expect(await plain.evaluate((el) => getComputedStyle(el).borderRadius)).not.toBe('0px')
})

test('reduced motion draws the fall in steps of a fifth', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('sc-e2e-seeded') !== null) return
    sessionStorage.setItem('sc-e2e-seeded', '1')
    localStorage.setItem(
      'sc:settings',
      JSON.stringify({
        version: 1,
        numberFormat: 'named',
        buyAmount: 1,
        reducedMotion: true,
        sound: true,
        relaxedTiming: false,
        keyboardShortcuts: true,
      }),
    )
  })
  const host = await open(page, 'Open Sausage Catch (rewards off)')
  const sausage = host.locator('[data-kind="sausage"], [data-kind="burnt"]').first()
  await expect(sausage).toBeVisible()
  const seen = new Set<number>()
  for (let i = 0; i < 10; i++) {
    const tops = await host
      .locator('[data-kind="sausage"], [data-kind="burnt"]')
      .evaluateAll((els) => els.map((el) => parseFloat((el as HTMLElement).style.top)))
    for (const percent of tops) {
      expect(Math.abs(percent / 20 - Math.round(percent / 20))).toBeLessThan(0.001)
      seen.add(Math.round(percent))
    }
    await page.waitForTimeout(150)
  }
  // Over 1.5 s a sausage falls through more than one row, so a glide would show non-multiples above and a stuck view one value.
  expect(seen.size).toBeGreaterThanOrEqual(2)
})

test('a keyboard-only run of the whole game ends with a score, offers no claim in none mode and pays nothing', async ({
  page,
}) => {
  await page.clock.install()
  const host = await open(page, 'Open Sausage Catch (rewards off)')
  const before = await probe(page)
  for (let second = 0; second < 32; second++) {
    await page.keyboard.press(second % 2 === 0 ? 'ArrowLeft' : 'ArrowRight')
    await page.clock.runFor(1000)
  }
  const result = host.getByRole('group', { name: 'Result' })
  await expect(result).toContainText(/Your score: \d+/)
  await expect(result).toBeFocused()
  await expect(host.getByRole('button', { name: /claim/i })).toHaveCount(0)
  const after = await probe(page)
  expect(after.minigameReadyAt).toBe(before.minigameReadyAt)
  expect(after.customersServed).toBe(before.customersServed)
})

test('in claim mode the finished game hands its score over once and pays nothing', async ({ page }) => {
  await page.clock.install()
  const host = await open(page, 'Open Sausage Catch (rewards on)')
  const before = await probe(page)
  await page.clock.runFor(31_000)
  const shown = /Your score: (\d+)/.exec((await host.getByRole('group', { name: 'Result' }).textContent()) ?? '')![1]
  await host.getByRole('button', { name: 'Claim reward' }).click()
  await expect(host).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Mini-game host check' }).locator('[aria-live="polite"]')).toHaveText(
    `Claim handed over: sausage-catch, score ${shown}. The host paid nothing.`,
  )
  const after = await probe(page)
  expect(after.minigameReadyAt).toBe(before.minigameReadyAt)
})

test('Relaxed timing stretches Sausage Catch to a minute', async ({ page }) => {
  await seedSettings(page, true)
  const host = await open(page, 'Open Sausage Catch (rewards off)')
  expect(await secondsLeft(host)).toBeGreaterThanOrEqual(59)
  expect(await secondsLeft(host)).toBeLessThanOrEqual(60)
})
