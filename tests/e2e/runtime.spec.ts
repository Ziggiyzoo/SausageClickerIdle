import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

// The hook exists only in the e2e build (`vite build --mode e2e`, see playwright.config.ts).
type Probe = { time: number; revision: number; attention: boolean }
declare global {
  interface Window {
    __sausageProbe?: () => Probe
  }
}

const probe = (page: Page) => page.evaluate(() => window.__sausageProbe?.())

test('runtime state advances in the browser', async ({ page }) => {
  await page.goto('/')
  await expect.poll(() => probe(page)).toBeDefined()
  const first = (await probe(page)) as Probe
  await expect.poll(async () => ((await probe(page)) as Probe).time).toBeGreaterThan(first.time)
  const later = (await probe(page)) as Probe
  expect(later.revision).toBeGreaterThanOrEqual(first.revision)
})

test('hiding the page clears attention and showing restores it', async ({ page }) => {
  await page.goto('/')
  await expect.poll(async () => (await probe(page))?.attention).toBe(true)
  const setVisibility = (state: 'hidden' | 'visible') =>
    page.evaluate((s) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s })
      document.dispatchEvent(new Event('visibilitychange'))
    }, state)
  await setVisibility('hidden')
  await expect.poll(async () => (await probe(page))?.attention).toBe(false)
  await setVisibility('visible')
  await expect.poll(async () => (await probe(page))?.attention).toBe(true)
})
