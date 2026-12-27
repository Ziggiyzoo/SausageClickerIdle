import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

// Story 9.6 in a real browser: the welcome-back x2 and the before-you-go boost are played through Sausage Catch, as a
// customer's bigger reward is (customers.spec.ts). The e2e build is a debug build, so the panel's offline Skip makes the
// absence that leaves a welcome-back offer. Closing the game unfinished pays nothing and starts no cooldown; a finished game
// pays by its band; the three routes share one cooldown. The panel has no claim of its own: no band is chosen by the client.
// Story 10.5 moved the welcome-back offer into the welcome-back dialog (the boost is offered there too, and still in the Upgrades
// tab); the announcements stay in the Offline offers region.
type Probe = {
  time: number
  cash: number
  minigameReadyAt: number
  welcomeBack: { claimed: boolean } | null
  beforeYouGo: string | null
  offlineHeld: boolean
}
const POLL = { timeout: 15_000 }
const probe = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sausageProbe: () => Probe }).__sausageProbe())

// Ten Bun Trays earn something to be paid for being away, then an absence of an hour.
const returned = async (page: Page) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  await page.getByLabel('Item').selectOption({ label: 'Bun Tray' })
  await page.getByLabel('Level').fill('10')
  await page.getByRole('button', { name: 'Set level' }).click()
  await expect(page.locator('[data-sc-debug-panel]').getByRole('status')).toHaveText('Set Bun Tray to level 10.')
  await page.getByRole('radio', { name: 'Offline' }).check()
  await page.getByLabel('Seconds').fill('3600')
  const beforeSkip = await probe(page)
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page.locator('[data-sc-debug-panel]').getByRole('status')).toHaveText('Skipped 3600 seconds offline.')
  const earned = (await probe(page)).cash - beforeSkip.cash
  // The before-you-go offer is in the Upgrades tab (Story 10.3); the welcome-back offer and the announcements stay in the
  // offers region.
  await page.getByRole('tab', { name: 'Upgrades', exact: true }).click()
  return {
    region: page.getByRole('region', { name: 'Offline offers' }),
    welcome: page.getByRole('dialog', { name: 'Welcome back' }),
    boostPanel: page.getByRole('region', { name: 'Before you go' }),
    earned,
  }
}
// What a band pays, as the game's config has it: the fraction of the reward cap (0.8) each band takes.
const FRACTION: Record<string, number> = { bad: 0.4, ok: 0.6, good: 0.8, perfect: 1 }
const bandOf = (announcement: string) => announcement.match(/^Sausage Catch \((\w+),/)![1]!
const WELCOME = 'Play Sausage Catch to claim the welcome-back bonus'
const BOOST = 'Play Sausage Catch for a before-you-go boost'
const host = (page: Page) => page.getByRole('region', { name: 'Mini-game', exact: true })
const finish = async (page: Page) => {
  const result = host(page).getByRole('group', { name: 'Result' })
  await expect(result).toContainText(/Your score: \d+/, { timeout: 40_000 })
  await host(page).getByRole('button', { name: 'Claim reward' }).click()
  await expect(host(page)).toHaveCount(0)
}

test('the panel supplies no band: it has no claim controls, and the offers are in the page instead (Story 9.6)', async ({
  page,
}) => {
  const { region, welcome, boostPanel } = await returned(page)
  const panel = page.getByRole('region', { name: 'Debug panel' })
  await expect(panel.getByRole('button', { name: 'Claim', exact: true })).toHaveCount(0)
  await expect(panel.getByRole('button', { name: 'Boost' })).toHaveCount(0)
  await expect(panel.getByLabel('Band')).toHaveCount(0)
  await expect(welcome.getByRole('button', { name: WELCOME })).toBeVisible()
  await expect(boostPanel.getByRole('button', { name: BOOST })).toBeVisible()
  // In the dialog and the Upgrades tab (Story 10.5), and not also in the offers section (Story 10.3).
  await expect(region.getByRole('button', { name: BOOST })).toHaveCount(0)
  await expect(region.getByRole('button', { name: WELCOME })).toHaveCount(0)
  await expect(welcome.getByRole('button', { name: BOOST })).toHaveCount(1)
  await expect(page.getByRole('button', { name: BOOST })).toHaveCount(2)
})

test('the welcome-back offer is text and a native button, and closing the game unfinished pays nothing (Story 9.6)', async ({
  page,
}) => {
  const { region, welcome } = await returned(page)
  await expect(welcome).toContainText('You were away 1 hour.')
  const play = welcome.getByRole('button', { name: WELCOME })
  await expect(play).toHaveAccessibleDescription(/Play Sausage Catch to claim up to .* more Cash\./)
  const before = await probe(page)
  expect(before.welcomeBack).toEqual({ claimed: false })
  await play.focus()
  await page.keyboard.press('Enter')
  await expect(host(page)).toBeVisible()
  await expect(host(page).getByRole('group', { name: /^Play area/ })).toBeFocused()
  expect((await probe(page)).offlineHeld).toBe(true)
  await host(page).getByRole('button', { name: 'Close mini-game' }).click()
  await expect(host(page)).toHaveCount(0)
  // Focus returns to the dialog that offered it (WCAG 2.4.3), the offer is still there, and nothing was paid or started.
  await expect(welcome).toBeFocused()
  await expect(region.locator('[role="status"]')).toHaveText('Sausage Catch closed. Nothing was paid.')
  const after = await probe(page)
  expect(after.offlineHeld).toBe(false)
  expect(after.welcomeBack).toEqual({ claimed: false })
  expect(after.minigameReadyAt).toBe(before.minigameReadyAt)
})

test('a finished game pays the welcome-back by its band, announces it, and starts the cooldown the boost then shares (Story 9.6)', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const { region, welcome, boostPanel, earned } = await returned(page)
  const before = await probe(page)
  await welcome.getByRole('button', { name: WELCOME }).click()
  await finish(page)
  await expect(welcome).toBeFocused()
  await expect(region.locator('[role="status"]')).toHaveText(
    /^Sausage Catch \(\w+, score \d+\): you claimed [\d.,a-zA-Z ]+ more Cash from your welcome-back\.$/,
  )
  const after = await probe(page)
  expect(after.welcomeBack).toEqual({ claimed: true })
  expect(after.minigameReadyAt).toBeGreaterThan(after.time)
  // The skip's Cash is the offer's cashEarned and the game pays MINIGAME_REWARD_CAP (0.8) of it by the band it reached, which
  // the announcement names; the margin covers the income earned while the game ran.
  const band = bandOf((await region.locator('[role="status"]').textContent())!)
  const ratio = (after.cash - before.cash) / earned
  expect(ratio).toBeGreaterThan(0.8 * FRACTION[band]! - 0.01)
  expect(ratio).toBeLessThan(0.8 * FRACTION[band]! + 0.04)
  await expect(welcome).toContainText('You claimed')
  await expect(welcome.getByRole('button', { name: WELCOME })).toHaveCount(0)
  // The cooldown is shared, so the boost is refused and the reason is said, politely.
  await boostPanel.getByRole('button', { name: BOOST }).click()
  await expect(host(page)).toHaveCount(0)
  await expect(region.locator('[role="status"]')).toHaveText(/^Sausage Catch is resting\. Try again in \d+ seconds?\.$/)
  expect((await probe(page)).beforeYouGo).toBeNull()
})

test('a finished game stores the before-you-go boost, and the next absence uses it once (Story 9.6)', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const { region, boostPanel } = await returned(page)
  await boostPanel.getByRole('button', { name: BOOST }).click()
  await finish(page)
  await expect(region.locator('[role="status"]')).toHaveText(
    /^Sausage Catch \(\w+, score \d+\): your next absence will earn [\d.]+% of your income for up to [\d.]+ hours\.$/,
  )
  const after = await probe(page)
  const band = bandOf((await region.locator('[role="status"]').textContent())!)
  expect(after.beforeYouGo).toBe(band)
  // Focus went back to the panel of the offer that was played (WCAG 2.4.3).
  await expect(boostPanel).toBeFocused()
  await expect(boostPanel.getByRole('button', { name: BOOST })).toHaveCount(0)
  await expect(boostPanel).toContainText('Your before-you-go boost is waiting')
  await page.getByLabel('Seconds').fill('100000')
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  // The boost lifts the cap from 8 hours by 4 hours x 0.8 x the band's fraction, and is spent by this absence.
  const credited = Math.round((8 + 4 * 0.8 * FRACTION[band]!) * 3600)
  await expect(page.locator('[data-sc-debug-panel]').getByRole('status')).toContainText(
    'Skipped 100000 seconds offline; the cap credited',
  )
  const said = (await page.locator('[data-sc-debug-panel]').getByRole('status').textContent())!.match(
    /credited ([\d.]+) seconds/,
  )![1]!
  expect(Number(said)).toBeCloseTo(credited, 3)
  expect((await probe(page)).beforeYouGo).toBeNull()
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page.locator('[data-sc-debug-panel]').getByRole('status')).toHaveText(
    'Skipped 100000 seconds offline; the cap credited 28800 seconds.',
  )
  await expect(boostPanel.getByRole('button', { name: BOOST })).toBeVisible()
})
