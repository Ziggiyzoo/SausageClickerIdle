import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createCore } from '../../src/core/index.ts'
import { config } from '../../src/data/index.ts'
import { addStyle } from './support/user-style.ts'

// Story 7.6 in a real browser: settings that persist on the device in their own key, the reduced-motion class and CSS,
// the buy amount hidden until Fete Worse Than Death unlocks bulk-buy (Story 8.5), Copy diagnostics, the plain message
// for an unexpected error, a game that is not being saved, and untrusted `sc:settings` text.
type Probe = { time: number }
const POLL = { timeout: 15_000 }
const SETTINGS = 'sc:settings'
const probe = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sausageProbe?: () => Probe }).__sausageProbe?.())
const stored = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key)
const seed = (page: Page, entries: Record<string, string>) =>
  page.addInitScript((items: Record<string, string>) => {
    if (sessionStorage.getItem('sc-e2e-seeded') !== null) return
    sessionStorage.setItem('sc-e2e-seeded', '1')
    for (const [key, value] of Object.entries(items)) localStorage.setItem(key, value)
  }, entries)
// The settings are in the Settings tab (Story 10.3), which is closed after every load.
const openSettings = (page: Page) => page.getByRole('tab', { name: 'Settings', exact: true }).click()
const play = async (page: Page) => {
  await page.goto('/')
  await expect.poll(async () => (await probe(page))?.time ?? 0, POLL).toBeGreaterThan(0.5)
  await openSettings(page)
}
// A save that holds the achievement carrying `bulk-buy`, built by the real core, so the browser needs no unlock route.
const bulkBuySave = (): string => {
  const core = createCore(config)
  const now = Date.now()
  const state = { ...core.initialState(1), achievements: ['fete-worse-than-death'] }
  return core.save.encode(state, { gameVersion: '0.0.0', savedAt: now, highWater: now })
}
const reducedMotion = (page: Page) => page.getByRole('checkbox', { name: /Reduced motion/ })

test('the settings open with a labeled control for each, and no buy amount until bulk-buy is unlocked', async ({
  page,
}) => {
  await play(page)
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await expect(page.getByLabel('Number format')).toBeVisible()
  for (const name of [/Reduced motion/, /Sound/, /Keyboard shortcuts/])
    await expect(page.getByRole('checkbox', { name })).toBeVisible()
  // Story 10.6: the Relaxed timing checkbox became the Timing radio group. Before: a /Relaxed timing/ checkbox.
  await expect(page.getByRole('group', { name: 'Timing' }).getByRole('radio')).toHaveCount(3)
  await expect(page.getByLabel('Buy amount')).toHaveCount(0)
  await expect(page.getByText(/buy amount/i)).toHaveCount(0)
})

test('a change is stored in sc:settings with a version, survives a reload, and is not in an export', async ({
  page,
}) => {
  await play(page)
  expect(await stored(page, SETTINGS)).toBeNull()
  await page.getByLabel('Number format').selectOption('scientific')
  await reducedMotion(page).check()
  await expect.poll(() => stored(page, SETTINGS)).not.toBeNull()
  const saved = JSON.parse((await stored(page, SETTINGS))!) as Record<string, unknown>
  expect(saved).toMatchObject({ version: 2, numberFormat: 'scientific', reducedMotion: true, buyAmount: 1 })
  await page.getByRole('button', { name: 'Show save text' }).click()
  const code = await page.getByLabel('Save text').inputValue()
  const json = Buffer.from(code.slice(4), 'base64url').toString('utf8')
  for (const word of ['numberFormat', 'reducedMotion', 'sc:settings']) expect(json).not.toContain(word)
  await page.reload()
  await openSettings(page)
  await expect(reducedMotion(page)).toBeChecked()
  await expect(page.getByLabel('Number format')).toHaveValue('scientific')
})

test('the reduced-motion setting puts the class on the document root and CSS animation stops', async ({ page }) => {
  await play(page)
  // Story 10.6: the class is on <html>, so what sits outside <main> is covered. Before: on <main>.
  const root = page.locator('html')
  await expect(root).not.toHaveClass(/reduced-motion/)
  await addStyle(
    page,
    '@keyframes e2e-probe{from{opacity:0}to{opacity:1}} #animated-probe{animation:e2e-probe 1s infinite}',
  )
  const animationOf = () =>
    page.evaluate(() => {
      let probeEl = document.getElementById('animated-probe')
      if (probeEl === null) {
        probeEl = document.createElement('div')
        probeEl.id = 'animated-probe'
        document.querySelector('main')!.append(probeEl)
      }
      return getComputedStyle(probeEl).animationName
    })
  expect(await animationOf()).toBe('e2e-probe')
  await reducedMotion(page).check()
  await expect(root).toHaveClass(/reduced-motion/)
  expect(await animationOf()).toBe('none')
})

test('prefers-reduced-motion alone puts the class on the root', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await play(page)
  await expect(page.locator('html')).toHaveClass(/reduced-motion/)
  await expect(reducedMotion(page)).not.toBeChecked()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(page.locator('html')).not.toHaveClass(/reduced-motion/)
})

test('untrusted sc:settings text gives the defaults, never crashes and is left as it was', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const junk = '{"version":1,"__proto__":{"sound":false},"numberFormat":"roman"}  '
  await seed(page, { [SETTINGS]: junk })
  await play(page)
  await expect(page.getByLabel('Number format')).toHaveValue('named')
  await expect(page.getByRole('checkbox', { name: /Sound/ })).toBeChecked()
  expect(await stored(page, SETTINGS)).toBe(junk)
  expect(errors).toEqual([])
})

test('Copy diagnostics copies the fields and the save, and says the save is included', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await play(page)
  await expect(page.getByText(/includes your save/i)).toBeVisible()
  await page.getByRole('button', { name: 'Copy diagnostics' }).click()
  await expect(page.getByText('Copied.')).toBeVisible()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  const fields = JSON.parse(copied) as Record<string, unknown>
  expect(Object.keys(fields).sort()).toEqual(
    [
      'configHash',
      'debugUsed',
      'errors',
      'gameVersion',
      'highWater',
      'saveExport',
      'savedAt',
      'schemaVersion',
      'userAgent',
    ].sort(),
  )
  expect(fields.userAgent).toBe(await page.evaluate(() => navigator.userAgent))
  expect(String(fields.saveExport).startsWith('SC1:')).toBe(true)
  expect(fields.schemaVersion).toBe(5)
  expect(copied).not.toContain('numberFormat')
})

test('an unexpected error shows a plain message with no stack, and its text reaches the diagnostics', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await play(page)
  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error('boom-detail-7')
    })
  })
  const alert = page.getByRole('alert').filter({ hasText: /something unexpected went wrong/i })
  await expect(alert).toBeVisible()
  const shown = (await page.locator('main').innerText()) ?? ''
  expect(shown).not.toContain('boom-detail-7')
  expect(shown).not.toMatch(/\bat .*:\d+:\d+/)
  await page.getByRole('button', { name: 'Copy diagnostics' }).click()
  await expect(page.getByText('Copied.')).toBeVisible()
  const fields = JSON.parse(await page.evaluate(() => navigator.clipboard.readText())) as { errors: string[] }
  expect(fields.errors.join('\n')).toContain('boom-detail-7')
  expect(fields.errors.join('\n')).not.toMatch(/\bat .*:\d+:\d+/)
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await expect(alert).toHaveCount(0)
})

test('a game that cannot be saved says so, and stops saying so when a save stores', async ({ page }) => {
  await play(page)
  await page.evaluate(() => {
    const original = Storage.prototype.setItem
    ;(window as unknown as { __restoreStorage: () => void }).__restoreStorage = () => {
      Storage.prototype.setItem = original
    }
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith('sc:save')) throw new DOMException('full', 'QuotaExceededError')
      return original.call(this, key, value)
    }
    window.dispatchEvent(new Event('pagehide'))
  })
  const alert = page.getByRole('alert').filter({ hasText: /could not be saved on this device/i })
  await expect(alert).toBeVisible()
  await page.evaluate(() => {
    ;(window as unknown as { __restoreStorage: () => void }).__restoreStorage()
    window.dispatchEvent(new Event('pagehide'))
  })
  await expect(alert).toHaveCount(0)
})

test('browser noise raises no alert: an error event without an error object, and a rejection without a reason', async ({
  page,
}) => {
  await play(page)
  // The sentinel listener is added after the app's own, so its event arrives after the app has handled the rejection.
  const handled = page.evaluate(
    () =>
      new Promise<void>((resolve) => window.addEventListener('unhandledrejection', () => resolve(), { once: true })),
  )
  await page.evaluate(() => {
    window.dispatchEvent(
      new ErrorEvent('error', { message: 'ResizeObserver loop completed with undelivered notifications.' }),
    )
    void Promise.reject(undefined)
  })
  await handled
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('an unhandled promise rejection is recorded and shown the same way', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await play(page)
  await page.evaluate(() => {
    void Promise.reject(new Error('rejected-detail-9'))
  })
  await expect(page.getByRole('alert').filter({ hasText: /something unexpected went wrong/i })).toBeVisible()
  await page.getByRole('button', { name: 'Copy diagnostics' }).click()
  await expect(page.getByText('Copied.')).toBeVisible()
  const fields = JSON.parse(await page.evaluate(() => navigator.clipboard.readText())) as { errors: string[] }
  expect(fields.errors.join('\n')).toContain('rejected-detail-9')
})

test('a render that throws replaces the page with a plain message and no stack, and does not loop', async ({
  page,
}) => {
  await play(page)
  await page.evaluate(() => {
    // Story 10.6: the root class is set from `classList` inside the guard's draw, so that is where the fault goes. A throw inside a
    // component is caught by the shell's own boundary and says the game has stopped (src/ui/shell-failure.test.ts); this is the
    // guard's message. Before: `setAttribute('class', ...)` and `className` threw, which the old <main> class change reached.
    DOMTokenList.prototype.toggle = () => {
      throw new Error('render-detail-3')
    }
  })
  // `click`, not `check`: the page is replaced by the fault, so there is no checkbox left to verify.
  await reducedMotion(page).click()
  const message = page.getByRole('alert').filter({ hasText: /something unexpected went wrong/i })
  await expect(message).toBeVisible()
  const shown = await page.locator('body').innerText()
  expect(shown).not.toContain('render-detail-3')
  expect(shown).not.toMatch(/\bat .*:\d+:\d+/)
  expect(shown).toContain('Reload the page')
})

test('winning the Village Fête announces bulk-buy and reveals Buy amount before departure', async ({ page }) => {
  const core = createCore(config)
  const region = config.regions[0]!
  const location = region.locations.length - 1
  const now = Date.now()
  const state = { ...core.initialState(1), location }
  const save = core.save.encode(state, { gameVersion: '0.0.0', savedAt: now, highWater: now })
  await seed(page, { 'sc:save:current': save })
  await play(page)
  const amount = page.getByRole('combobox', { name: 'Buy amount' })
  await expect(amount).toHaveCount(0)
  await page.getByLabel('Item').selectOption({ label: 'Bun Tray' })
  await page.getByLabel('Level').fill('3000')
  await page.getByRole('button', { name: 'Set level' }).click()
  await expect(page.getByText(/Bulk-buy is unlocked: choose a Buy amount in the Settings tab\./)).toBeVisible()
  await expect(amount).toBeVisible()
  await expect(page.getByRole('button', { name: 'Move on to Market Square' })).toBeVisible()
})

test('the buy amount shows once Fete Worse Than Death has unlocked bulk-buy, and works by keyboard', async ({
  page,
}) => {
  await seed(page, { 'sc:save:current': bulkBuySave() })
  await play(page)
  const amount = page.getByRole('combobox', { name: 'Buy amount' })
  await expect(amount).toBeVisible()
  await expect(amount.getByRole('option')).toHaveText(['x1', 'x10', 'x100', 'Max'])
  await expect(amount).toHaveValue('1')
  await amount.focus()
  await expect(amount).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(amount).toHaveValue('10')
  await expect.poll(async () => JSON.parse((await stored(page, SETTINGS)) ?? '{}').buyAmount).toBe(10)
  await page.reload()
  await openSettings(page)
  await expect(page.getByRole('combobox', { name: 'Buy amount' })).toHaveValue('10')
})

test('the buy amount reflows at 320 CSS px without horizontal scrolling (WCAG 1.4.10)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await seed(page, { 'sc:save:current': bulkBuySave() })
  await play(page)
  const amount = page.getByRole('combobox', { name: 'Buy amount' })
  await expect(amount).toBeVisible()
  const box = await amount.boundingBox()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(320)
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
})
