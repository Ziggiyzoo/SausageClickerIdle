import { expect, test } from '@playwright/test'
import type { Browser, BrowserContext, Page } from '@playwright/test'

// Story 10.1 in a real browser: the portrait-first shell (UX-DR1, UX-DR2), 320 px reflow (1.4.10), the tablist pattern
// (4.1.2), focus and target size (2.4.7, 2.4.13, 2.5.5), reduced motion (7.6) and the art-slot placeholders (OD6).
const SETTINGS = 'sc:settings'

const open = async (page: Page, width = 375) => {
  await page.setViewportSize({ width, height: 700 })
  await page.goto('/')
  await expect(page.getByRole('tablist')).toBeVisible()
}

test('reflows at 320 px with no horizontal scrolling, on every tab', async ({ page }) => {
  await open(page, 320)
  for (const name of ['Map', 'Upgrades', 'Shares', 'Achievements', 'Settings']) {
    await page.getByRole('tab', { name }).click()
    const { scroll, client } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }))
    expect(scroll, `${name} tab`).toBeLessThanOrEqual(client)
  }
})

test('lays out the share bar, the stand facing the rival and the item list', async ({ page }) => {
  await open(page, 1280)
  const bar = await page.getByRole('progressbar').boundingBox()
  const stand = await page.locator('[data-art-slot="stand-1"]').boundingBox()
  const rival = await page.locator('[data-art-slot="rival-shop-1"]').boundingBox()
  const items = await page.getByRole('list', { name: 'Equipment' }).boundingBox()
  expect(bar && stand && rival && items).toBeTruthy()
  expect(bar!.y + bar!.height).toBeLessThanOrEqual(stand!.y)
  expect(Math.abs(stand!.y - rival!.y)).toBeLessThan(4)
  expect(stand!.x + stand!.width).toBeLessThanOrEqual(rival!.x)
  expect(items!.y).toBeGreaterThanOrEqual(stand!.y + stand!.height)
  // Scaled up: the shell does not stretch edge to edge.
  expect(items!.width).toBeLessThan(1280)
})

test('keeps the stand and the rival side by side at 320 px', async ({ page }) => {
  await open(page, 320)
  const stand = (await page.locator('[data-art-slot="stand-1"]').boundingBox())!
  const rival = (await page.locator('[data-art-slot="rival-shop-1"]').boundingBox())!
  expect(Math.abs(stand.y - rival.y)).toBeLessThan(4)
  expect(rival.x + rival.width).toBeLessThanOrEqual(320)
})

test('has the five Phase 1 tabs and no Dimension or Arcade tab', async ({ page }) => {
  await open(page)
  const names = await page.getByRole('tab').allInnerTexts()
  expect(names).toEqual(['Map', 'Upgrades', 'Shares', 'Achievements', 'Settings'])
  await expect(page.getByRole('tab', { name: /Dimension|Arcade/ })).toHaveCount(0)
  await expect(page.getByText(/Dimension|Arcade/)).toHaveCount(0)
})

test('moves between tabs with the arrow keys, Home and End, and leaves the tablist with Tab', async ({ page }) => {
  await open(page)
  const tab = (name: string) => page.getByRole('tab', { name })
  await tab('Map').focus()
  await page.keyboard.press('ArrowRight')
  await expect(tab('Upgrades')).toBeFocused()
  await expect(tab('Upgrades')).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('tabpanel')).toHaveAccessibleName('Upgrades')
  await page.keyboard.press('End')
  await expect(tab('Settings')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(tab('Map')).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(tab('Settings')).toBeFocused()
  await page.keyboard.press('Home')
  await expect(tab('Map')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('tab').and(page.locator(':focus'))).toHaveCount(0)
})

test('shows a plain text-label placeholder card for each Phase 1 art slot', async ({ page }) => {
  await open(page)
  for (const id of ['stand-1', 'rival-shop-1', 'customer-food-critic', 'customer-bulk-order']) {
    const card = page.locator(`[data-art-slot="${id}"]`)
    await expect(card).toBeVisible()
    expect((await card.innerText()).trim().length).toBeGreaterThan(0)
  }
  expect(await page.locator('[data-art-slot] img, main img').count()).toBe(0)
  await page.getByRole('tab', { name: 'Map' }).click()
  await expect(page.locator('[data-art-slot^="map-tile-"]')).toHaveCount(4)
  await expect(page.locator('[data-art-slot="stand-2"]')).toHaveCount(0)
})

// Name of a control as the browser would compute it, close enough for a native control: aria-label, a label, or its text.
const NAME = `(el) => {
  const text = (n) => (n && n.textContent ? n.textContent.trim() : '')
  const aria = el.getAttribute('aria-label')
  if (aria) return aria
  const by = el.getAttribute('aria-labelledby')
  if (by) return by.split(' ').map((id) => text(document.getElementById(id))).join(' ').trim()
  if (el.labels && el.labels.length) return text(el.labels[0])
  return text(el) || el.getAttribute('title') || ''
}`

test('every control is native, named, at least 44 px and shows a focus indicator', async ({ page }) => {
  await open(page)
  // Open what a player can open, so the controls inside are present too: the Settings tab holds the most (Story 10.3).
  await page.getByRole('tab', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: /Show save text/ }).click()
  const controls = await page.evaluate(`(() => {
    const name = ${NAME}
    return [...document.querySelectorAll('main button, main input, main select, main textarea, main [role="tab"], main a[href]')]
      .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden')
      .map((el) => {
        // A checkbox is operated through its label row, which is the target.
        const target = el.type === 'checkbox' || el.type === 'radio' ? el.closest('label') ?? el : el
        const box = target.getBoundingClientRect()
        return {
          tag: el.tagName.toLowerCase(),
          role: el.getAttribute('role'),
          name: name(el),
          width: box.width,
          height: box.height,
        }
      })
  })()`)
  expect((controls as unknown[]).length).toBeGreaterThan(8)
  for (const c of controls as { tag: string; role: string | null; name: string; width: number; height: number }[]) {
    const label = `${c.tag} "${c.name}"`
    expect(['button', 'input', 'select', 'textarea', 'a'], label).toContain(c.tag)
    expect(c.name.length, `${label} has an accessible name`).toBeGreaterThan(0)
    expect(c.width, `${label} width`).toBeGreaterThanOrEqual(44)
    expect(c.height, `${label} height`).toBeGreaterThanOrEqual(44)
  }

  // Walk the page by keyboard: every stop inside the shell has an outline of at least 2 px or a box shadow.
  await page
    .locator('main')
    .first()
    .evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  const seen = new Set<string>()
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab')
    const stop = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null
      if (el === null || !el.closest('main')) return null
      const style = getComputedStyle(el)
      return {
        id: `${el.tagName}:${el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 30) ?? ''}:${el.id}`,
        outline: style.outlineStyle !== 'none' ? parseFloat(style.outlineWidth) : 0,
        shadow: style.boxShadow !== 'none',
      }
    })
    if (stop === null) continue
    expect(stop.outline >= 2 || stop.shadow, `focus indicator on ${stop.id}`).toBe(true)
    seen.add(stop.id)
  }
  expect(seen.size).toBeGreaterThan(8)
})

test('removes animation under the device setting and the in-game setting, and has some otherwise', async ({
  browser,
}) => {
  const fill = (p: Page) => p.locator('.share-bar-fill')
  const duration = (p: Page) => fill(p).evaluate((el) => getComputedStyle(el).transitionDuration)
  const contexts: BrowserContext[] = []
  const pageIn = async (options?: Parameters<Browser['newContext']>[0]) => {
    const context = await browser.newContext(options)
    contexts.push(context)
    return context.newPage()
  }
  try {
    const plain = await pageIn()
    await open(plain)
    expect(await duration(plain)).not.toBe('0s')

    const media = await pageIn({ reducedMotion: 'reduce' })
    await open(media)
    expect(await duration(media)).toBe('0s')

    const setting = await pageIn()
    await setting.addInitScript(
      (key) =>
        localStorage.setItem(
          key,
          JSON.stringify({
            version: 1,
            numberFormat: 'named',
            reducedMotion: true,
            sound: true,
            relaxedTiming: false,
            keyboardShortcuts: true,
            buyAmount: 1,
          }),
        ),
      SETTINGS,
    )
    await open(setting)
    expect(await duration(setting)).toBe('0s')
  } finally {
    await Promise.all(contexts.map((context) => context.close()))
  }
})

test('shows a boot failure as a plain alert with Reload and Copy diagnostics, not a blank page', async ({ page }) => {
  // The seed is read from the clock once storage has loaded, before any screen is drawn.
  await page.addInitScript(() => {
    Date.now = () => {
      throw new Error('clock broken')
    }
  })
  await page.goto('/')
  await expect(page.getByRole('alert').filter({ hasText: 'could not start' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Copy diagnostics' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Sausage Clicker Idle' })).toBeVisible()
})
