import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
// @ts-expect-error plain .mjs script with no type declarations
import { previewHeaders } from '../../scripts/pages-headers.mjs'

// The site is served with public/_headers (Cloudflare Pages reads it from dist/), and vite preview mirrors its `/*` rule on every
// path and its `/` rule on the page alone, so every e2e flow runs under the production CSP (ASVS 5.0.0 3.4.3). This spec drives
// the flows that set styles from script (the debug panel, Sausage Catch's falling items, the mini-game host paused and finished,
// export and the failed-load screen) and fails on any violation report.
const SHIPPED = readFileSync('public/_headers', 'utf8')
const { wildcard, root } = previewHeaders(SHIPPED) as {
  wildcard: Record<string, string>
  root: Record<string, string>
}
const WILDCARD_HEADERS = Object.fromEntries(Object.entries(wildcard).map(([key, value]) => [key.toLowerCase(), value]))
const PAGE_CACHE_CONTROL = root['Cache-Control']!
const POLL = { timeout: 15_000 }
type Violation = { directive: string; blocked: string; sample: string }

const watch = (page: Page) =>
  page.addInitScript(() => {
    const seen: Violation[] = []
    ;(window as unknown as { __cspViolations: Violation[] }).__cspViolations = seen
    document.addEventListener(
      'securitypolicyviolation',
      (e) => seen.push({ directive: e.violatedDirective, blocked: e.blockedURI, sample: e.sample }),
      true,
    )
  })
// The browser reports a violation from a queued task, so a read waits a frame and a task for any the last action caused.
const violations = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Violation[]>((resolve) =>
        requestAnimationFrame(() =>
          setTimeout(() => resolve((window as unknown as { __cspViolations: Violation[] }).__cspViolations), 0),
        ),
      ),
  )

test('serves the production headers on the page and on its assets', async ({ page }) => {
  const response = await page.goto('/')
  expect(response!.status()).toBe(200)
  expect(response!.headers()).toMatchObject({ ...WILDCARD_HEADERS, 'cache-control': PAGE_CACHE_CONTROL })
  const query = await page.request.get('/?preview=headers')
  expect(query.headers()['cache-control']).toBe(PAGE_CACHE_CONTROL)
  const script = await page.locator('script[type="module"][src]').first().getAttribute('src')
  const asset = await page.request.get(script!)
  expect(asset.status()).toBe(200)
  expect(asset.headers()).toMatchObject(WILDCARD_HEADERS)
  expect(asset.headers()['cache-control'] ?? '').not.toMatch(/no-transform/i)
  // Pages answers /index.html with a 308 to /, so it is not the page; preview must not hand it the root rule's policy either.
  const indexHtml = await page.request.get('/index.html')
  expect(indexHtml.headers()).toMatchObject(WILDCARD_HEADERS)
  expect(indexHtml.headers()['cache-control'] ?? '').not.toMatch(/no-transform/i)
  const fallback = await page.request.get('/unknown-preview-path', { headers: { accept: 'text/html' } })
  expect(fallback.status()).toBe(200)
  expect(fallback.headers()).toMatchObject(WILDCARD_HEADERS)
  expect(fallback.headers()['cache-control'] ?? '').not.toMatch(/no-transform/i)
})

test('ships the headers file in the build, unchanged', () => {
  expect(readFileSync('dist-e2e/_headers', 'utf8')).toBe(SHIPPED)
})

test('raises no CSP violation across play, the tabs, a purchase, export, settings and the mini-games', async ({
  page,
}) => {
  await watch(page)
  await page.goto('/')
  const grill = page.getByRole('button', { name: 'Click Grill Master' })
  await expect(grill).toBeVisible(POLL)
  await grill.click()
  await page.getByLabel('Amount').fill('1e6')
  await page.getByRole('button', { name: 'Grant' }).click()
  await expect(page.locator('[data-sc-debug-panel]').getByRole('status')).toContainText('Granted')
  await page
    .getByRole('button', { name: /^Buy Bun Tray/ })
    .first()
    .click()
  const tabs = page.getByRole('tablist').getByRole('tab')
  for (const tab of await tabs.all()) {
    await tab.click()
    await expect(tab).toHaveAttribute('aria-selected', 'true')
  }
  await page.getByRole('tab', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Show save text' }).click()
  await expect(page.getByLabel('Save text')).not.toHaveValue('')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download save file' }).click()
  await download
  await page.getByRole('checkbox', { name: /Reduced motion/ }).click()
  await page.getByRole('button', { name: 'Open Sausage Catch (rewards off)', exact: true }).click()
  const host = page.getByRole('region', { name: 'Mini-game', exact: true })
  const area = host.getByRole('group', { name: 'Play area: Sausage Catch' })
  await expect(area).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(area.locator('[data-kind="sausage"], [data-kind="burnt"]').first()).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect(host.getByRole('group', { name: 'Paused' })).toBeVisible()
  await host.getByRole('button', { name: 'Resume' }).click()
  await host.getByRole('button', { name: 'Close mini-game' }).click()
  await expect(host).toHaveCount(0)
  await page.getByRole('button', { name: 'Open test mini-game (rewards off)', exact: true }).click()
  await expect(host.getByRole('group', { name: 'Result' })).toBeVisible(POLL)
  await host.getByRole('button', { name: 'Close mini-game' }).click()
  await expect(host).toHaveCount(0)
  expect(await violations(page)).toEqual([])
})

test('raises no CSP violation on the failed-load screen and a new game from it', async ({ page }) => {
  await watch(page)
  await page.addInitScript(() => {
    if (sessionStorage.getItem('sc-e2e-seeded') !== null) return
    sessionStorage.setItem('sc-e2e-seeded', '1')
    localStorage.setItem('sc:save:current', 'not a save')
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Your saved game could not be loaded' })).toBeVisible(POLL)
  await page.getByRole('button', { name: 'Start a new game' }).click()
  await page.getByRole('button', { name: 'Yes, start a new game' }).click()
  await expect(page.getByRole('button', { name: 'Click Grill Master' })).toBeVisible()
  expect(await violations(page)).toEqual([])
})

// Without this control a watcher that never fires, or a policy that never arrives, would pass the two tests above.
test('reports a violation for an inline script, so the watcher and the policy are both live', async ({ page }) => {
  await watch(page)
  await page.goto('/')
  await page.evaluate(() => {
    const script = document.createElement('script')
    script.textContent = 'window.__inlineRan = true'
    document.body.append(script)
  })
  await expect
    .poll(async () => (await violations(page)).map((v) => v.directive), POLL)
    .toContainEqual(expect.stringMatching(/^script-src/))
  expect(await page.evaluate(() => (window as unknown as { __inlineRan?: boolean }).__inlineRan)).toBeUndefined()
})
