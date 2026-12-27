import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

// Story 9.1 in a real browser: a customer arrives as a native button reachable by keyboard, is announced through a polite
// live region and can be dismissed; Relaxed timing stretches the stay. The e2e build is a debug build, so the panel's Skip
// moves the game to just after the next arrival (the probe says when it is due).
type Probe = {
  time: number
  customer: { type: string; stay: number; held: boolean } | null
  nextCustomerAt: number | null
  customersServed: number
  minigameReadyAt: number
  boost: { multiplier: number; endsAt: number } | null
}
const POLL = { timeout: 15_000 }
const probe = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sausageProbe: () => Probe }).__sausageProbe())
const seedSettings = (page: Page, relaxedTiming: boolean) =>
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
      keyboardShortcuts: true,
    }),
  )

// Skips to a second or two past the next arrival, well inside the 15 s stay.
const visit = async (page: Page) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  await expect.poll(async () => (await probe(page)).nextCustomerAt, POLL).not.toBeNull()
  const { time, nextCustomerAt } = await probe(page)
  const seconds = Math.ceil(nextCustomerAt! - time) + 1
  await page.getByLabel('Seconds').fill(String(seconds))
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page.locator('[data-sc-debug-panel]').getByRole('status')).toHaveText(`Skipped ${seconds} seconds.`)
}

test('a customer is a keyboard-reachable button, announced politely, that opens and can be dismissed', async ({
  page,
}) => {
  await visit(page)
  const region = page.getByRole('region', { name: 'Customer' })
  const customer = region.getByRole('button').first()
  await expect(customer).toHaveText(/^(Food critic|Bulk order)$/, POLL)
  await expect(region.locator('[role="status"]')).toHaveText(/^An? (Food critic|Bulk order) has arrived\.$/)

  await customer.focus()
  await expect(customer).toBeFocused()
  await expect(customer).toHaveAttribute('aria-expanded', 'false')
  await page.keyboard.press('Enter')
  await expect(customer).toHaveAttribute('aria-expanded', 'true')

  await page.keyboard.press('Tab')
  await expect(region.getByRole('button', { name: 'Take the free reward' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(region.getByRole('button', { name: 'Play Sausage Catch for a bigger reward' })).toBeFocused()
  await page.keyboard.press('Tab')
  const dismiss = region.getByRole('button', { name: /^Dismiss / })
  await expect(dismiss).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(region.getByRole('button')).toHaveCount(0)
  // The button that held focus is gone, so focus goes to the region, not to the page (WCAG 2.4.3).
  await expect(region).toBeFocused()
  await expect(region.locator('[role="status"]')).toHaveText(/has left\.$/)
  expect((await probe(page)).customer).toBeNull()
})

test('taking the free reward from the keyboard pays it, announces it and returns focus to the region (Story 9.2)', async ({
  page,
}) => {
  await visit(page)
  const region = page.getByRole('region', { name: 'Customer' })
  const customer = region.getByRole('button').first()
  const name = (await customer.textContent())!
  const before = await probe(page)
  await customer.focus()
  await page.keyboard.press('Enter')
  const take = region.getByRole('button', { name: 'Take the free reward' })
  await expect(region.locator('#customer-offer')).toContainText(
    name === 'Food critic' ? 'Income x2 for 30 seconds.' : 'Cash worth 60 seconds of your income.',
  )
  await page.keyboard.press('Tab')
  await expect(take).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(region.getByRole('button')).toHaveCount(0)
  await expect(region).toBeFocused()
  await expect(region.locator('[role="status"]')).toHaveText(new RegExp(`^${name} served: `))
  const after = await probe(page)
  expect(after.customer).toBeNull()
  expect(after.customersServed).toBe(before.customersServed + 1)
  if (name === 'Food critic') expect(after.boost).toMatchObject({ multiplier: 2 })
  else expect(after.boost).toBeNull()
})

test('the stay is 15 s by default', async ({ page }) => {
  await visit(page)
  expect((await probe(page)).customer?.stay).toBe(15)
})

test('Relaxed timing doubles the stay', async ({ page }) => {
  await seedSettings(page, true)
  await visit(page)
  expect((await probe(page)).customer?.stay).toBe(30)
})

// Story 9.5: the bigger reward. The stay stops while Sausage Catch is open (OD6), closing it unfinished pays nothing and starts
// no cooldown, and a finished game claims the band's reward, announced politely and with a cooldown after it.
const openOffer = async (page: Page) => {
  await visit(page)
  const region = page.getByRole('region', { name: 'Customer' })
  const customer = region.getByRole('button').first()
  await expect(customer).toHaveText(/^(Food critic|Bulk order)$/, POLL)
  const name = (await customer.textContent())!
  await customer.focus()
  await page.keyboard.press('Enter')
  const play = region.getByRole('button', { name: 'Play Sausage Catch for a bigger reward' })
  await expect(play).toBeVisible()
  return { region, play, name }
}

test('Sausage Catch is a native button choice that opens the game, holds the stay and pays nothing when closed (Story 9.5)', async ({
  page,
}) => {
  const { region, play } = await openOffer(page)
  const before = await probe(page)
  await expect(region.locator('#customer-big-offer')).toContainText('Play Sausage Catch for up to')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(play).toBeFocused()
  await page.keyboard.press('Enter')
  const host = page.getByRole('region', { name: 'Mini-game', exact: true })
  await expect(host).toBeVisible()
  await expect(host.getByRole('group', { name: /^Play area/ })).toBeFocused()
  expect((await probe(page)).customer?.held).toBe(true)
  // The stay (15 s) would have run out: the debug skip moves the game on 30 s while the session is open.
  await page.getByLabel('Seconds').fill('30')
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page.locator('[data-sc-debug-panel]').getByRole('status')).toHaveText('Skipped 30 seconds.')
  expect((await probe(page)).customer).not.toBeNull()

  await host.getByRole('button', { name: 'Close mini-game' }).click()
  await expect(host).toHaveCount(0)
  // Focus returns to the customer (WCAG 2.4.3), who is still there with the rest of the stay and nothing paid.
  await expect(region).toBeFocused()
  const after = await probe(page)
  expect(after.customer?.held).toBe(false)
  expect(after.customersServed).toBe(before.customersServed)
  expect(after.minigameReadyAt).toBe(before.minigameReadyAt)
  expect(after.boost).toBeNull()
  await expect(region.locator('[role="status"]')).toHaveText(
    /^Sausage Catch closed\. Nothing was paid, and the .* is still waiting\.$/,
  )
})

test('a finished Sausage Catch claims the bigger reward, announced politely, and starts the cooldown (Story 9.5)', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const { region, play, name } = await openOffer(page)
  const before = await probe(page)
  await play.click()
  const host = page.getByRole('region', { name: 'Mini-game', exact: true })
  const result = host.getByRole('group', { name: 'Result' })
  await expect(result).toContainText(/Your score: \d+/, { timeout: 40_000 })
  await host.getByRole('button', { name: 'Claim reward' }).click()
  await expect(host).toHaveCount(0)
  await expect(region).toBeFocused()
  await expect(region.locator('[role="status"]')).toHaveText(
    new RegExp(`^${name} served with Sausage Catch \\(\\w+, score \\d+\\): `),
  )
  const after = await probe(page)
  expect(after.customer).toBeNull()
  expect(after.customersServed).toBe(before.customersServed + 1)
  expect(after.minigameReadyAt).toBeGreaterThan(after.time)
  // Each band's multiplier is max(free x2, 1 + (3.5 - 1) * cap 0.8 * band fraction), for 60 s against the free 30 s, so every
  // band pays more value (multiplier x seconds) than the free reward even where the multiplier floors at x2.
  if (name === 'Food critic') {
    const announced = (await region.locator('[role="status"]').textContent()) ?? ''
    const band = /\((\w+), score \d+\)/.exec(announced)?.[1] ?? ''
    const fraction: Record<string, number> = { bad: 0.4, ok: 0.6, good: 0.8, perfect: 1 }
    expect(Object.keys(fraction), announced).toContain(band)
    const multiplier = Math.max(2, 1 + 2.5 * 0.8 * fraction[band]!)
    expect(after.boost!.multiplier).toBeCloseTo(multiplier, 9)
    const seconds = after.boost!.endsAt - after.time
    expect(seconds).toBeGreaterThan(30)
    expect(after.boost!.multiplier * seconds).toBeGreaterThan(2 * 30)
  } else expect(after.boost).toBeNull()
})
