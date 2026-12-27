import { crc32 } from 'node:zlib'
import { test, expect } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

// Story 7.4 in a real browser: export as text and as a file, import through a preview and a confirmation, every invalid
// input refused with the game untouched, the import control on the all-keys-failed screen, and the settings key never
// touched. The e2e build exposes the read-only probe (see playwright.config.ts).
type Probe = { time: number; revision: number; cash: number }
const POLL = { timeout: 15_000 }
const BASE_URL = 'http://127.0.0.1:4173'
const CURRENT = 'sc:save:current'
const BACKUP_1 = 'sc:save:backup:1'
const SETTINGS = 'sc:settings'
// Real settings (Story 7.6), written the way no program would, so a rewrite shows as a byte difference.
const SETTINGS_RAW =
  '{"version":1,  "numberFormat":"scientific","buyAmount":1,"reducedMotion":true,"sound":false,"relaxedTiming":true,"keyboardShortcuts":true}\n'
const TEXT_BOX = 'Save code or save file text'

// Export and import are in the Settings tab (Story 10.3), which is closed after every load. Tests on a screen with no
// running game have no tab.
const openSettings = (page: Page) => page.getByRole('tab', { name: 'Settings', exact: true }).click()
const probe = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sausageProbe?: () => Probe }).__sausageProbe?.())
const stored = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key)
// For polls that can straddle a reload: a confirmed import ends in one, and `page.evaluate` then throws "Execution context
// was destroyed", which `expect.poll` does not retry. The value a poll treats as "not yet" is returned instead (`undefined`
// for a missing probe, `null` for a missing key), so the poll retries and its assertion is unchanged.
const navigating = (error: unknown): boolean =>
  /Execution context was destroyed|Cannot find context with specified id/.test(String(error))
const tolerant = <T>(read: () => Promise<T>, notYet: T): Promise<T> =>
  read().catch((error: unknown) => {
    if (!navigating(error)) throw error
    return notYet
  })
const pollProbe = (page: Page) => tolerant(() => probe(page), undefined)
const pollStored = (page: Page, key: string) => tolerant(() => stored(page, key), null)
const seed = (page: Page, entries: Record<string, string>) =>
  page.addInitScript((items: Record<string, string>) => {
    if (sessionStorage.getItem('sc-e2e-seeded') !== null) return
    sessionStorage.setItem('sc-e2e-seeded', '1')
    for (const [key, value] of Object.entries(items)) localStorage.setItem(key, value)
  }, entries)

// Plays for a moment in a throwaway browser context and returns the SC1 text the Export control shows.
const exportFromGame = async (browser: Browser): Promise<string> => {
  const context = await browser.newContext({ baseURL: BASE_URL })
  try {
    const page = await context.newPage()
    await page.goto('/')
    await openSettings(page)
    await expect.poll(async () => (await pollProbe(page))?.time ?? 0, POLL).toBeGreaterThan(1.2)
    await page.getByRole('button', { name: 'Show save text' }).click()
    return await page.getByLabel('Save text').inputValue()
  } finally {
    await context.close()
  }
}
const decoded = (code: string) =>
  JSON.parse(Buffer.from(code.slice(4), 'base64url').toString('utf8')) as Record<string, unknown>
const sorted = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sorted)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, x]) => [k, sorted(x)]),
    )
  }
  return value
}
const checksumOf = (payload: unknown) =>
  `crc32:${crc32(Buffer.from(JSON.stringify(sorted(payload))))
    .toString(16)
    .padStart(8, '0')}`
const check = async (page: Page, text: string) => {
  await page.getByLabel(TEXT_BOX).fill(text)
  await page.getByRole('button', { name: 'Check this save' }).click()
}

test('export as text gives SC1: and the base64url of the envelope', async ({ page }) => {
  await page.goto('/')
  await openSettings(page)
  await expect.poll(async () => (await pollProbe(page))?.time ?? 0, POLL).toBeGreaterThan(0.5)
  await page.getByRole('button', { name: 'Show save text' }).click()
  const code = await page.getByLabel('Save text').inputValue()
  expect(code).toMatch(/^SC1:[A-Za-z0-9_-]+$/)
  const envelope = decoded(code)
  expect(envelope.format).toBe('sausage-clicker-save')
  expect(envelope.checksum).toMatch(/^crc32:[0-9a-f]{8}$/)
})

test('copying the text says so', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  await openSettings(page)
  await page.getByRole('button', { name: 'Show save text' }).click()
  await page.getByRole('button', { name: 'Copy save text' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^SC1:/)
})

test('export as a file downloads sausage-clicker-<date>.json with the same envelope', async ({ page }) => {
  await page.goto('/')
  await openSettings(page)
  await expect.poll(async () => (await pollProbe(page))?.time ?? 0, POLL).toBeGreaterThan(0.5)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download save file' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^sausage-clicker-\d{4}-\d{2}-\d{2}\.json$/)
  const path = await file.path()
  const { readFileSync } = await import('node:fs')
  const envelope = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
  expect(envelope.format).toBe('sausage-clicker-save')
  await page.getByRole('button', { name: 'Show save text' }).click()
  const code = decoded(await page.getByLabel('Save text').inputValue())
  expect(Object.keys(envelope).sort()).toEqual(Object.keys(code).sort())
})

// The page's own timer is held, not waited for: 10 real seconds would only slow the suite, and the check is that the URL is
// kept until the timer fires and revoked when it does (Story 7.4 deferred entry, closed in Story 10.3).
test("the export's Blob URL is revoked 10 seconds after the download starts, not before", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __revoked: string[]; __held: (() => void)[] }
    w.__revoked = []
    w.__held = []
    const revoke = URL.revokeObjectURL.bind(URL)
    URL.revokeObjectURL = (url: string) => {
      w.__revoked.push(url)
      revoke(url)
    }
    const set = window.setTimeout.bind(window)
    window.setTimeout = ((fn: () => void, ms?: number, ...args: unknown[]) => {
      if (ms !== 10_000) return set(fn, ms, ...args)
      w.__held.push(fn)
      return 0
    }) as typeof window.setTimeout
  })
  await page.goto('/')
  await openSettings(page)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download save file' }).click()
  await download
  const state = () =>
    page.evaluate(() => {
      const w = window as unknown as { __revoked: string[]; __held: (() => void)[] }
      return { revoked: w.__revoked.length, held: w.__held.length }
    })
  expect(await state()).toEqual({ revoked: 0, held: 1 })
  await page.evaluate(() => (window as unknown as { __held: (() => void)[] }).__held.forEach((fn) => fn()))
  expect(await state()).toEqual({ revoked: 1, held: 1 })
})

test('an import shows a preview, changes nothing until confirmed, then replaces the game and keeps the old one in backup 1', async ({
  page,
  browser,
}) => {
  const code = await exportFromGame(browser)
  const savedTime = (decoded(code).payload as { time: number }).time
  await seed(page, { [SETTINGS]: SETTINGS_RAW })
  await page.goto('/')
  await openSettings(page)
  await expect.poll(async () => (await pollProbe(page))?.time ?? 0, POLL).toBeGreaterThan(0.5)
  const before = { current: await stored(page, CURRENT), backup: await stored(page, BACKUP_1) }

  await check(page, code)
  const preview = page.getByRole('heading', { name: /Replace your current game/ })
  await expect(preview).toBeVisible()
  await expect(preview).toBeFocused()
  const section = page.getByRole('region', { name: /Replace your current game/ })
  await expect(section).toContainText('Dimension')
  await expect(section).toContainText('Location')
  await expect(section).toContainText('Saved')
  expect(await stored(page, CURRENT)).toBe(before.current)
  expect(await stored(page, BACKUP_1)).toBe(before.backup)

  await page.getByRole('button', { name: 'No, keep my game' }).click()
  await expect(page.getByLabel(TEXT_BOX)).toBeVisible()
  expect(await stored(page, CURRENT)).toBe(before.current)

  await check(page, code)
  const liveTime = (await probe(page))!.time
  await page.getByRole('button', { name: 'Replace my game with this save' }).click()
  await expect.poll(() => pollStored(page, BACKUP_1), POLL).not.toBeNull()
  await expect.poll(async () => (await pollProbe(page))?.time ?? 0, POLL).toBeGreaterThanOrEqual(savedTime)
  expect((await probe(page))!.time).toBeLessThan(savedTime + 60)
  expect(await stored(page, SETTINGS)).toBe(SETTINGS_RAW)
  // The imported game still plays under my own settings (Story 7.6, owner decision OD3b).
  await openSettings(page)
  await expect(page.getByRole('checkbox', { name: /Reduced motion/ })).toBeChecked()
  await expect(page.getByLabel('Number format')).toHaveValue('scientific')
  // Backup 1 is the game that was replaced, not the imported one: a different seed (each game draws its own) and a time
  // no earlier than the moment before the confirmation.
  type Stored = { payload: { time: number; seed: number } }
  const backup = JSON.parse((await stored(page, BACKUP_1))!) as Stored
  const imported = decoded(code) as unknown as Stored
  expect(backup.payload.seed).not.toBe(imported.payload.seed)
  expect(backup.payload.time).toBeGreaterThanOrEqual(liveTime)
})

test('a file import goes through the same preview', async ({ page, browser }) => {
  const code = await exportFromGame(browser)
  await page.goto('/')
  await openSettings(page)
  await page.getByLabel('Or choose a save file').setInputFiles({
    name: 'save.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(decoded(code))),
  })
  await expect(page.getByRole('heading', { name: /Replace your current game/ })).toBeVisible()
})

const REFUSED: [name: string, text: () => string, message: RegExp][] = [
  ['oversized', () => 'SC1:' + 'A'.repeat(1_048_576), /1,048,576/],
  ['malformed base64', () => 'SC1:!!not base64!!', /copied|damaged|whole/i],
  ['a prototype-pollution key', () => '{"format":"sausage-clicker-save","__proto__":{"x":1}}', /not allowed/],
  ['a wrong format', () => '{"format":"other-game"}', /not a Sausage Clicker save/],
]
for (const [name, text, message] of REFUSED) {
  test(`${name} is refused with a message and the game is untouched`, async ({ page }) => {
    await seed(page, { [SETTINGS]: SETTINGS_RAW })
    await page.goto('/')
    await openSettings(page)
    await expect.poll(async () => (await pollProbe(page))?.time ?? 0, POLL).toBeGreaterThan(0.5)
    await check(page, text())
    const alert = page.getByRole('alert')
    await expect(alert).toContainText(message)
    await expect(alert).toContainText(/not been changed/i)
    await expect(page.getByLabel(TEXT_BOX)).toHaveAttribute('aria-invalid', 'true')
    expect(await stored(page, CURRENT)).toBeNull()
    expect(await stored(page, SETTINGS)).toBe(SETTINGS_RAW)
    expect((await probe(page))!.time).toBeGreaterThan(0)
  })
}

test('an unknown item and a negative Cash value are refused with the field named', async ({ page, browser }) => {
  const code = await exportFromGame(browser)
  await page.goto('/')
  await openSettings(page)
  for (const [edit, field] of [
    [(p: Record<string, unknown>) => (p.owned = { 'no-such-item': 1 }), /owned/],
    [(p: Record<string, unknown>) => (p.cash = '-1'), /cash/],
  ] as const) {
    const envelope = decoded(code) as { payload: Record<string, unknown>; checksum: string }
    edit(envelope.payload)
    envelope.checksum = checksumOf(envelope.payload)
    await check(page, JSON.stringify(envelope))
    await expect(page.getByRole('alert')).toContainText(field)
  }
  expect(await stored(page, CURRENT)).toBeNull()
})

test('imported markup is shown as text and never runs', async ({ page, browser }) => {
  const code = await exportFromGame(browser)
  const envelope = decoded(code)
  envelope.gameVersion = '<img src=x onerror="window.__pwned=1">'
  await page.goto('/')
  await openSettings(page)
  await check(page, JSON.stringify(envelope))
  await expect(page.getByRole('alert')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined()
  await expect(page.locator('img')).toHaveCount(0)
})

test('the all-keys-failed screen carries the import control, and importing from it starts the imported game', async ({
  page,
  browser,
}) => {
  const code = await exportFromGame(browser)
  const savedTime = (decoded(code).payload as { time: number }).time
  await seed(page, { [CURRENT]: 'not a save', [SETTINGS]: SETTINGS_RAW })
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Your saved game could not be loaded' })).toContainText(
    'could not be loaded',
    POLL,
  )
  expect(await probe(page)).toBeUndefined()
  await check(page, 'SC1:!!!')
  await expect(page.locator('#import-error')).toContainText(/not been changed/i)
  expect(await stored(page, CURRENT)).toBe('not a save')
  await check(page, code)
  await expect(page.getByText('This replaces the saves listed above')).toBeVisible()
  expect(await stored(page, CURRENT)).toBe('not a save')
  await page.getByRole('button', { name: 'Replace my game with this save' }).click()
  await expect.poll(async () => (await pollProbe(page))?.time ?? -1, POLL).toBeGreaterThanOrEqual(savedTime)
  expect(await stored(page, SETTINGS)).toBe(SETTINGS_RAW)
})

// Retro D6: the guards in `show-failure.ts` (`controller.leave` in `onNewGame`). `commitImport` settles in microtasks, so the
// page cannot be paused while the import is written; both buttons are pressed in one task instead, so the commit cannot
// finish between them and the second press arrives while the import is still being written. A game started then would
// autosave over the import. The evaluate is not wrapped: nothing navigates until the import is committed, after both presses.
test('starting a new game while the import is being written does nothing, and the imported game wins', async ({
  page,
  browser,
}) => {
  const code = await exportFromGame(browser)
  const savedTime = (decoded(code).payload as { time: number }).time
  await seed(page, { [CURRENT]: 'not a save', [SETTINGS]: SETTINGS_RAW })
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Your saved game could not be loaded' })).toContainText(
    'could not be loaded',
    POLL,
  )
  await page.getByRole('button', { name: 'Start a new game' }).click()
  await expect(page.getByRole('button', { name: 'Yes, start a new game' })).toBeVisible()
  await check(page, code)
  await expect(page.getByRole('button', { name: 'Replace my game with this save' })).toBeVisible()
  const gameStarted = await page.evaluate(() => {
    const press = (name: string) =>
      [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)!.click()
    press('Replace my game with this save')
    press('Yes, start a new game')
    return (window as unknown as { __sausageProbe?: () => unknown }).__sausageProbe !== undefined
  })
  expect(gameStarted).toBe(false)
  // The imported game, not a new one: its clock starts at the saved time, a new game's at 0. The poll reads through the
  // import's reload, so one reading is never taken by a plain evaluate that could meet it.
  await expect.poll(async () => (await pollProbe(page))?.time ?? -1, POLL).toBeGreaterThanOrEqual(savedTime)
  await expect.poll(async () => (await pollProbe(page))?.time ?? Infinity, POLL).toBeLessThan(savedTime + 60)
})

// A reload mid-poll must be retried and any other error must still fail the test (the wrappers above). The reload is
// forced inside an evaluate that never returns, so the navigation error is certain, not a matter of timing.
test('a poll that meets a reload retries, and any other error still throws', async ({ page }) => {
  await page.goto('/')
  const reloadAndHang = () =>
    page.evaluate(() => {
      location.reload()
      return new Promise<never>(() => undefined)
    })
  expect(await tolerant(reloadAndHang, 'not yet')).toBe('not yet')
  await expect(tolerant(() => Promise.reject(new Error('boom')), 'not yet')).rejects.toThrow('boom')
  await expect.poll(() => pollProbe(page), POLL).toBeDefined()
})

test('the controls are reachable by keyboard in reading order, and labeled', async ({ page }) => {
  await page.goto('/')
  await openSettings(page)
  await page.getByLabel(TEXT_BOX).focus()
  await page.keyboard.type('hello')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Check this save' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByLabel('Or choose a save file')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(page.getByLabel(TEXT_BOX)).toBeFocused()
  // Enter in the form's button checks the text, so the form works without a pointer.
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.locator('#import-error')).toContainText(/not a Sausage Clicker save/)
})

test('the controls reflow at 320 CSS px without horizontal scrolling (WCAG 1.4.10)', async ({ page, browser }) => {
  const code = await exportFromGame(browser)
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  await openSettings(page)
  await page.getByRole('button', { name: 'Show save text' }).click()
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(await overflow()).toBeLessThanOrEqual(0)
  await check(page, code)
  await expect(page.getByRole('heading', { name: /Replace your current game/ })).toBeVisible()
  expect(await overflow()).toBeLessThanOrEqual(0)
})

test('pressing another button while the preview is open does not pull focus back to it', async ({ page, browser }) => {
  const code = await exportFromGame(browser)
  await page.goto('/')
  await openSettings(page)
  await check(page, code)
  await expect(page.getByRole('heading', { name: /Replace your current game/ })).toBeFocused()
  const show = page.getByRole('button', { name: 'Show save text' })
  await show.click()
  await expect(page.getByLabel('Save text')).toBeVisible()
  await expect(show).toBeFocused()
})
