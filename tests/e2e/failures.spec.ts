import { test, expect } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'
import { createCore } from '../../src/core/index.ts'
import { config } from '../../src/data/index.ts'
import { axeViolations } from './support/axe.ts'

// Story 10.7 closes the failure paths no browser test reached (deferred-work.md, Story 10.1 and 10.2 reviews): a game that
// stops because the core throws, a store-driven re-render that throws, a boot that fails and is reloaded, a failed load, and
// an import whose commit rejects. Each fault is put in by replacing a built-in the failing code uses (after the game is up, except for the
// boot), so the real handlers run. The screens that stop the game or the boot say so in plain words, offer Reload and Copy
// diagnostics, and pass axe.
type Probe = { time: number }
const POLL = { timeout: 15_000 }
const probe = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sausageProbe?: () => Probe }).__sausageProbe?.())
const running = async (page: Page) => {
  await page.goto('/')
  await expect.poll(async () => (await probe(page))?.time ?? 0, POLL).toBeGreaterThan(0.5)
}
const diagnostics = async (page: Page, context: BrowserContext) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.getByRole('button', { name: 'Copy diagnostics' }).click()
  await expect(page.getByText('Copied.')).toBeVisible()
  return JSON.parse(await page.evaluate(() => navigator.clipboard.readText())) as { errors: string[] }
}
// A valid save in storage on the first load, so a diagnostics text that held the save would have one to hold.
const seedSave = async (page: Page) => {
  const core = createCore(config)
  const now = Date.now()
  const text = core.save.encode(core.initialState(1), { gameVersion: '0.0.0', savedAt: now, highWater: now })
  await page.addInitScript((save: string) => {
    if (sessionStorage.getItem('sc-e2e-seeded') !== null) return
    sessionStorage.setItem('sc-e2e-seeded', '1')
    localStorage.setItem('sc:save:current', save)
  }, text)
}
const stopped = (page: Page) => page.getByRole('alert').filter({ hasText: 'The game has stopped' })

test.describe('a game that stops', () => {
  // A clock that stops giving numbers is a core failure the runtime itself raises (`finiteNow`), before any state is published,
  // and no component reads the clock, so the runtime's failure route is what answers. A throw in a store-driven read would
  // reach the shell boundary instead, which has the next case.
  test('a core failure stops the game and says so, with the settings still on the page and nothing to import into', async ({
    page,
    context,
  }) => {
    await running(page)
    await page.evaluate(() => {
      performance.now = () => NaN
    })
    await expect(stopped(page)).toBeVisible(POLL)
    expect(await page.locator('body').innerText()).not.toContain('monotonicNow')
    await expect(page.getByRole('button', { name: 'Click Grill Master' })).toHaveCount(0)
    // With no tab to hold them, the settings, export and diagnostics sections are on the page; importing into a dead game is not.
    await expect(page.getByRole('heading', { name: 'Export your save' })).toBeVisible()
    await expect(page.getByRole('checkbox', { name: /Reduced motion/ })).toBeVisible()
    await expect(page.getByLabel('Save code or save file text')).toHaveCount(0)
    expect((await diagnostics(page, context)).errors.join('\n')).toContain('monotonicNow returned NaN')
    expect(await axeViolations(page)).toEqual([])
    await page.getByRole('button', { name: 'Reload' }).click()
    await expect(page.getByRole('button', { name: 'Click Grill Master' })).toBeVisible()
    await expect(stopped(page)).toHaveCount(0)
  })

  // Preact writes a changed text node through the `data` setter of CharacterData. Only a re-render reaches it, so the throw
  // is inside Preact's render of the shell, and the shell's boundary, not the core's failure route, is what answers.
  test('a re-render that throws stops the game and says so, and Reload brings it back', async ({ page, context }) => {
    await running(page)
    await page.evaluate(() => {
      const original = Object.getOwnPropertyDescriptor(CharacterData.prototype, 'data')!
      Object.defineProperty(CharacterData.prototype, 'data', {
        configurable: true,
        get: original.get,
        set(this: CharacterData, value: string) {
          // Inside the shell only: a throw elsewhere (the problems alerts) reaches the render guard's own message instead.
          if (this.parentElement?.closest('.play-screen')) throw new Error('render-detail-5')
          original.set!.call(this, value)
        },
      })
    })
    await page.getByRole('button', { name: 'Click Grill Master' }).click()
    await expect(stopped(page)).toBeVisible(POLL)
    expect(await page.locator('body').innerText()).not.toContain('render-detail-5')
    expect((await diagnostics(page, context)).errors.join('\n')).toContain('render-detail-5')
    await page.getByRole('button', { name: 'Reload' }).click()
    await expect.poll(async () => (await probe(page))?.time ?? 0, POLL).toBeGreaterThan(0.5)
    await expect(stopped(page)).toHaveCount(0)
  })
})

test.describe('a game that could not start', () => {
  // The fault is in only on the first load of the tab, so Reload gets a working game.
  const breakClockOnce = (page: Page) =>
    page.addInitScript(() => {
      if (sessionStorage.getItem('sc-e2e-clock-fault') !== null) return
      sessionStorage.setItem('sc-e2e-clock-fault', '1')
      Date.now = () => {
        throw new Error('clock-detail-2')
      }
    })

  test('a failed boot is a plain alert whose Copy diagnostics holds the cause and no save, and Reload starts the game', async ({
    page,
    context,
  }) => {
    await seedSave(page)
    await breakClockOnce(page)
    await page.goto('/')
    const alert = page.getByRole('alert').filter({ hasText: 'could not start' })
    await expect(alert).toBeVisible()
    expect(await page.locator('body').innerText()).not.toContain('clock-detail-2')
    const copied = await diagnostics(page, context)
    expect(copied.errors.join('\n')).toContain('clock-detail-2')
    // The full text carries the save under `saveExport` (src/app/diagnostics.ts); a failed boot's text has no key naming one.
    expect(Object.keys(copied).filter((key) => /save/i.test(key))).toEqual([])
    expect(Object.keys(copied)).toEqual(expect.arrayContaining(['gameVersion', 'schemaVersion', 'userAgent', 'errors']))
    expect(await axeViolations(page)).toEqual([])
    await page.getByRole('button', { name: 'Reload' }).click()
    await expect.poll(async () => (await probe(page))?.time ?? 0, POLL).toBeGreaterThan(0.5)
    await expect(alert).toHaveCount(0)
  })

  // The screen that takes the place of the game has no tab, so the settings and the import control sit on the page.
  test('a failed load keeps the settings working on the page, and passes axe', async ({ page }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('sc-e2e-seeded') !== null) return
      sessionStorage.setItem('sc-e2e-seeded', '1')
      localStorage.setItem('sc:save:current', 'not a save')
    })
    await page.goto('/')
    await expect(page.getByRole('region', { name: 'Your saved game could not be loaded' })).toBeVisible(POLL)
    await expect(page.getByRole('tab')).toHaveCount(0)
    const reduced = page.getByRole('checkbox', { name: /Reduced motion/ })
    await expect(reduced).toBeVisible()
    await reduced.check()
    expect(JSON.parse((await page.evaluate(() => localStorage.getItem('sc:settings')))!)).toMatchObject({
      reducedMotion: true,
    })
    await expect(page.getByLabel('Save code or save file text')).toBeVisible()
    expect(await axeViolations(page)).toEqual([])
  })
})

// `main.ts` hands one `reportError` to the transfer controller and to `commitToGame`; the unit tests pin the function and its
// callers, and only a browser shows the hand-over. The save's checksum encodes with `TextEncoder`, so a throw there is a
// backup that cannot be prepared: the commit rejects, nothing is imported, and the cause must reach Copy diagnostics.
test('an import whose commit rejects says nothing was imported, and the cause is in Copy diagnostics', async ({
  page,
  context,
}) => {
  await running(page)
  await page.getByRole('tab', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Show save text' }).click()
  const code = await page.getByLabel('Save text').inputValue()
  await page.getByLabel('Save code or save file text').fill(code)
  await page.getByRole('button', { name: 'Check this save' }).click()
  await expect(page.getByRole('heading', { name: /Replace your current game/ })).toBeVisible()
  // Armed and pressed in one script task, so a timer (the autosave encodes too) cannot take the fault first. It throws once, so
  // the autosave that follows finds a working encoder.
  await page.evaluate(() => {
    const encode = TextEncoder.prototype.encode
    TextEncoder.prototype.encode = function (this: TextEncoder) {
      TextEncoder.prototype.encode = encode
      throw new Error('commit-detail-4')
    }
    const replace = [...document.querySelectorAll('button')].find(
      (b) => b.textContent === 'Replace my game with this save',
    )
    replace!.click()
  })
  await expect(page.getByText(/nothing was imported/)).toBeVisible()
  expect(await page.locator('body').innerText()).not.toContain('commit-detail-4')
  expect((await diagnostics(page, context)).errors.join('\n')).toContain('commit-detail-4')
})

// The controller's own `reportError` (the other hand-over in `main.ts`): an export whose save cannot be encoded.
test('an export that cannot be prepared says so, and the cause is in Copy diagnostics', async ({ page, context }) => {
  await running(page)
  await page.getByRole('tab', { name: 'Settings', exact: true }).click()
  // Armed and pressed in one script task, so the autosave's own encoding cannot take the one fault first.
  await page.evaluate(() => {
    const encode = TextEncoder.prototype.encode
    TextEncoder.prototype.encode = function (this: TextEncoder) {
      TextEncoder.prototype.encode = encode
      throw new Error('export-detail-6')
    }
    const show = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Show save text')
    show!.click()
  })
  await expect(page.getByText('The save could not be prepared for export')).toBeVisible()
  expect(await page.locator('body').innerText()).not.toContain('export-detail-6')
  expect((await diagnostics(page, context)).errors.join('\n')).toContain('export-detail-6')
})
