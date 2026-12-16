import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

// The hook exists only in the e2e build (`vite build --mode e2e`, see playwright.config.ts).
type Probe = { time: number; revision: number; attention: boolean }
declare global {
  interface Window {
    __sausageProbe?: () => Probe
  }
}

const POLL = { timeout: 15_000 }

const probe = (page: Page) => page.evaluate(() => window.__sausageProbe?.())

test('runtime state advances in the browser', async ({ page }) => {
  await page.goto('/')
  await expect.poll(() => probe(page), POLL).toBeDefined()
  const first = (await probe(page)) as Probe
  await expect.poll(async () => ((await probe(page)) as Probe).time, POLL).toBeGreaterThan(first.time)
})

test('hiding the page clears attention and showing restores it', async ({ page }) => {
  await page.goto('/')
  await expect.poll(async () => (await probe(page))?.attention, POLL).toBe(true)
  const setVisibility = (state: 'hidden' | 'visible') =>
    page.evaluate((s) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s })
      document.dispatchEvent(new Event('visibilitychange'))
    }, state)
  try {
    await setVisibility('hidden')
    await expect.poll(async () => (await probe(page))?.attention, POLL).toBe(false)
    await setVisibility('visible')
    await expect.poll(async () => (await probe(page))?.attention, POLL).toBe(true)
  } finally {
    // Remove the stub so the page is left as the browser reports it.
    await page.evaluate(() => {
      Reflect.deleteProperty(document, 'visibilityState')
    })
  }
})
