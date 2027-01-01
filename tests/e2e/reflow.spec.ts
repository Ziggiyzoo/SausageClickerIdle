import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { fromNumber } from '../../src/core/big/index.ts'
import { createCore } from '../../src/core/index.ts'
import type { GameState } from '../../src/core/index.ts'
import { config } from '../../src/data/index.ts'
import { addStyle } from './support/user-style.ts'

// Story 10.6, AC 7 (WCAG 1.4.4, 1.4.10, 1.4.12): every Phase 1 screen at 320 CSS px, with the 1.4.12 text-spacing overrides and
// with text at 200%. Nothing scrolls sideways, no text is clipped by a box that cannot grow, and no two controls overlap. The
// Burnt label of Sausage Catch is on the list. The checks run in the page, so a layout is judged as drawn.
type Probe = { time: number; nextCustomerAt: number | null; nextEventAt: number | null }
const POLL = { timeout: 15_000 }
const probe = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sausageProbe: () => Probe }).__sausageProbe())
const core = createCore(config)
const NOW = Date.UTC(2026, 11, 27, 12, 0, 0)
const region = config.regions[0]!
const terminal = config.dimensionUnlockRegion - 1
const last = config.regions[terminal]!.locations.length - 1
const fete = config.achievements.find((a) => a.unlock === 'bulk-buy')!
const record = (location: number) => ({
  region: 0,
  location,
  peakShare: 0.9,
  secondsHeld: 60,
  dominance: 0.5,
  startDividendPct: 0.04,
  dominanceBonus: 0.1,
})
const populated: Partial<GameState> = {
  location: 2,
  owned: { [region.itemIds[0]!]: 20 },
  conquered: [record(0), record(1)],
  cash: fromNumber(1e9),
  shares: fromNumber(500),
  sharesEarned: fromNumber(500),
  // Held, so bulk-buy is unlocked and the Settings tab shows the Buy amount control (a Story 8.5 entry asked for its text spacing).
  achievements: ['hot-off-the-grill', fete.id],
}
const finished: Partial<GameState> = {
  region: terminal,
  location: last,
  win: { heldSince: 0, peakShare: 0.97 },
  endOfSlice: true,
  conquered: config.regions
    .slice(0, terminal + 1)
    .flatMap(({ locations }, i) => locations.map((_, j) => ({ ...record(j), region: i }))),
  achievements: [fete.id],
  owned: { [region.itemIds[0]!]: 50 },
}
const saveOf = (patch: Partial<GameState>, seconds = 0) =>
  core.save.encode(
    { ...core.initialState(1), ...patch },
    { gameVersion: '0.0.0', savedAt: NOW - seconds * 1000, highWater: NOW - seconds * 1000 },
  )
const seed = (page: Page, entries: Record<string, string>) =>
  page.addInitScript((items: Record<string, string>) => {
    if (sessionStorage.getItem('sc-e2e-seeded') !== null) return
    sessionStorage.setItem('sc-e2e-seeded', '1')
    for (const [key, value] of Object.entries(items)) localStorage.setItem(key, value)
  }, entries)

type Mode = 'narrow' | 'spacing' | 'zoom'
const MODES: readonly Mode[] = ['narrow', 'spacing', 'zoom']
// WCAG 1.4.12: line height 1.5, paragraph spacing 2, letter spacing 0.12 and word spacing 0.16, all times the font size.
const SPACING =
  '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important } p { margin-bottom: 2em !important }'
const ZOOM = 'html { font-size: 200% !important }'
const apply = async (page: Page, mode: Mode) => {
  await page.setViewportSize({ width: 320, height: 640 })
  if (mode === 'spacing') await addStyle(page, SPACING)
  if (mode === 'zoom') await addStyle(page, ZOOM)
}

type Problem = { kind: 'scroll' | 'clip' | 'overlap'; what: string }
// Judged in the page: sideways scroll, text a box that cannot grow has cut off, and two controls drawn on each other.
const problems = (page: Page): Promise<Problem[]> =>
  page.evaluate(() => {
    const out: { kind: 'scroll' | 'clip' | 'overlap'; what: string }[] = []
    const name = (el: Element) =>
      `${el.tagName.toLowerCase()}${el.getAttribute('aria-label') ? `[${el.getAttribute('aria-label')}]` : ''} "${(el.textContent ?? '').trim().slice(0, 30)}"`
    const root = document.documentElement
    if (root.scrollWidth > window.innerWidth)
      out.push({ kind: 'scroll', what: `page ${root.scrollWidth} > ${window.innerWidth}` })
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      return r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && style.display !== 'none'
    }
    // The page's own roots are judged too: `overflow-x: hidden` on html or body hides sideways overflow from the scroll test and
    // cuts the text off at the same time, which is the failure this check exists to find. A .visually-hidden twin clips by design.
    for (const el of document.querySelectorAll('html, body, body *')) {
      if (!visible(el) || el.closest('[data-sc-debug-panel], [data-sc-minigame-check], .visually-hidden')) continue
      const style = getComputedStyle(el)
      // Each axis on its own: a page that scrolls down has a scrollHeight above its clientHeight, which is no clipping.
      const cutsX = ['hidden', 'clip'].includes(style.overflowX)
      const cutsY = ['hidden', 'clip'].includes(style.overflowY)
      if ((cutsX || cutsY) && (el.textContent ?? '').trim() !== '' && el.tagName !== 'OPTION') {
        if ((cutsX && el.scrollWidth > el.clientWidth + 1) || (cutsY && el.scrollHeight > el.clientHeight + 1))
          out.push({
            kind: 'clip',
            what: `${name(el)} ${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight}`,
          })
      }
    }
    const controls = [...document.querySelectorAll('button, input, select, textarea, a[href], [role="tab"]')].filter(
      (el) => visible(el) && !el.closest('[data-sc-debug-panel], [data-sc-minigame-check], [aria-hidden="true"]'),
    )
    for (let i = 0; i < controls.length; i++)
      for (let j = i + 1; j < controls.length; j++) {
        const a = controls[i]!.getBoundingClientRect()
        const b = controls[j]!.getBoundingClientRect()
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left)
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
        if (w > 2 && h > 2) out.push({ kind: 'overlap', what: `${name(controls[i]!)} over ${name(controls[j]!)}` })
      }
    return out
  })

const expectFits = async (page: Page, mode: Mode, label: string) => {
  expect(await problems(page), `${label} (${mode})`).toEqual([])
}
const grillMaster = (page: Page) => page.getByRole('button', { name: 'Click Grill Master' })
const open = async (page: Page, entries: Record<string, string>) => {
  await page.clock.setFixedTime(new Date(NOW))
  await seed(page, entries)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Sausage Clicker Idle' })).toBeVisible()
}

for (const mode of MODES) {
  test.describe(`at ${mode === 'narrow' ? '320 px' : mode === 'spacing' ? '320 px with the 1.4.12 text-spacing overrides' : '320 px with text at 200%'}`, () => {
    for (const tab of ['Map', 'Upgrades', 'Shares', 'Achievements', 'Settings']) {
      test(`the ${tab} tab fits`, async ({ page }) => {
        await open(page, {
          'sc:save:current': saveOf(populated),
          'sc:settings': JSON.stringify({
            version: 2,
            numberFormat: 'named',
            buyAmount: 10,
            reducedMotion: false,
            sound: true,
            timing: 'standard',
            keyboardShortcuts: true,
          }),
        })
        await expect(grillMaster(page)).toBeVisible()
        await apply(page, mode)
        await page.getByRole('tab', { name: tab, exact: true }).click()
        // Without it, the check could pass over a tab that never drew its control.
        if (tab === 'Settings') await expect(page.getByLabel('Buy amount')).toBeVisible()
        await expectFits(page, mode, `${tab} tab`)
      })
    }

    test('a very large figure under Scientific fits in the Upgrades tab', async ({ page }) => {
      await open(page, {
        'sc:save:current': saveOf({ ...populated, cash: fromNumber(1e300) }),
        'sc:settings': JSON.stringify({
          version: 2,
          numberFormat: 'scientific',
          buyAmount: 1,
          reducedMotion: false,
          sound: true,
          timing: 'standard',
          keyboardShortcuts: true,
        }),
      })
      await expect(grillMaster(page)).toBeVisible()
      await apply(page, mode)
      await page.getByRole('tab', { name: 'Upgrades', exact: true }).click()
      await expect(page.getByText(/e300/).first()).toBeVisible()
      await expectFits(page, mode, 'Upgrades tab, Scientific')
    })

    test('the play screen with a customer fits, offer open', async ({ page }) => {
      await page.goto('/')
      await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
      await expect.poll(async () => (await probe(page)).nextCustomerAt, POLL).not.toBeNull()
      const { time, nextCustomerAt } = await probe(page)
      await page.getByLabel('Seconds').fill(String(Math.ceil(nextCustomerAt! - time) + 1))
      await page.getByRole('button', { name: 'Skip', exact: true }).click()
      const customer = page.getByRole('region', { name: 'Customer' })
      await expect(customer.getByRole('button').first()).toHaveText(/^(Food critic|Bulk order)$/, POLL)
      await customer.getByRole('button').first().click()
      await apply(page, mode)
      await expectFits(page, mode, 'customer')
    })

    test('the mini-game host and Sausage Catch fit, with the Burnt label', async ({ page }) => {
      await page.goto('/')
      await expect(page.getByRole('region', { name: 'Mini-game host check' })).toBeVisible(POLL)
      await apply(page, mode)
      await page.getByRole('button', { name: 'Open Sausage Catch (rewards on)' }).click()
      await expect(page.getByRole('region', { name: 'Mini-game', exact: true })).toBeVisible()
      // Long enough for a burnt sausage to fall into view in the field.
      await expect(page.locator('[data-kind="burnt"]').first()).toBeVisible({ timeout: 12_000 })
      await expectFits(page, mode, 'Sausage Catch')
    })

    test('the welcome-back dialog fits', async ({ page }) => {
      await open(page, { 'sc:save:current': saveOf({ ...populated, owned: { [region.itemIds[0]!]: 10 } }, 3600) })
      await expect(page.getByRole('dialog', { name: 'Welcome back' })).toBeVisible()
      await apply(page, mode)
      await expectFits(page, mode, 'welcome back')
    })

    test('the end-of-slice dialog fits', async ({ page }) => {
      await open(page, { 'sc:save:current': saveOf(finished) })
      await expect(page.getByRole('dialog', { name: 'End of this slice' })).toBeVisible()
      await apply(page, mode)
      await expectFits(page, mode, 'end of slice')
    })

    test('the load-failed screen fits, asking and confirming', async ({ page }) => {
      await open(page, { 'sc:save:current': 'not a save' })
      await expect(page.getByRole('heading', { name: 'Your saved game could not be loaded' })).toBeVisible()
      await apply(page, mode)
      await expectFits(page, mode, 'load failed')
      await page.getByRole('button', { name: /new game/i }).click()
      await expectFits(page, mode, 'load failed, confirming')
    })

    // Story 10.7 (a Story 10.6 review finding): the screens the first runs left out.
    test('Show save text, the import preview and the Problems alert fit', async ({ page }) => {
      await open(page, { 'sc:save:current': saveOf(populated) })
      await expect(grillMaster(page)).toBeVisible()
      await page.getByRole('tab', { name: 'Settings', exact: true }).click()
      await page.getByRole('button', { name: 'Show save text' }).click()
      const code = await page.getByLabel('Save text').inputValue()
      await page.getByLabel('Save code or save file text').fill(code)
      await page.getByRole('button', { name: 'Check this save' }).click()
      await expect(page.getByRole('heading', { name: /Replace your current game/ })).toBeVisible()
      await page.evaluate(() => setTimeout(() => void Promise.reject(new Error('reflow-detail-1'))))
      await expect(page.getByRole('alert').filter({ hasText: 'Something unexpected went wrong' })).toBeVisible()
      await apply(page, mode)
      await expectFits(page, mode, 'save text, import preview and problems alert')
    })

    test('Sausage Catch paused and a finished game fit', async ({ page }) => {
      await page.goto('/')
      await expect(page.getByRole('region', { name: 'Mini-game host check' })).toBeVisible(POLL)
      await apply(page, mode)
      await page.getByRole('button', { name: 'Open Sausage Catch (rewards off)' }).click()
      const host = page.getByRole('region', { name: 'Mini-game', exact: true })
      await expect(host).toBeVisible()
      await page.evaluate(() => window.dispatchEvent(new Event('blur')))
      await expect(host.getByRole('group', { name: 'Paused' })).toBeVisible()
      await expectFits(page, mode, 'Sausage Catch paused')
      await host.getByRole('button', { name: 'Resume' }).click()
      await host.getByRole('button', { name: 'Close mini-game' }).click()
      await expect(host).toHaveCount(0)
      await page.getByRole('button', { name: 'Open test mini-game (rewards off)' }).click()
      await expect(host.getByRole('group', { name: 'Result' })).toBeVisible(POLL)
      await expectFits(page, mode, 'a finished game')
    })

    test('a rival event and a Food critic boost fit', async ({ page }) => {
      await page.goto('/')
      await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
      const skip = async (seconds: number) => {
        await page.getByLabel('Seconds').fill(String(seconds))
        await page.getByRole('button', { name: 'Skip', exact: true }).click()
        await expect(page.locator('[data-sc-debug-panel]').getByRole('status')).toHaveText(
          `Skipped ${seconds} seconds.`,
        )
      }
      await page.getByLabel('Item').selectOption({ label: 'Bun Tray' })
      await page.getByLabel('Level').fill('10')
      await page.getByRole('button', { name: 'Set level' }).click()
      await expect.poll(async () => (await probe(page)).nextEventAt, POLL).not.toBeNull()
      const due = await probe(page)
      await skip(Math.ceil(due.nextEventAt! - due.time) + 1)
      await expect(page.getByRole('region', { name: 'Rival event' })).toContainText(/Counter: \d+%/)
      await apply(page, mode)
      await expectFits(page, mode, 'a rival event')
      // The boost's own screen: serve Food critics until one arrives (the draw is the game's), then take the reward.
      const customer = page.getByRole('region', { name: 'Customer' })
      let critic = false
      for (let visit = 0; visit < 14 && !critic; visit++) {
        const next = await probe(page)
        if (next.nextCustomerAt === null) throw new Error('no customer is scheduled')
        await skip(Math.ceil(next.nextCustomerAt - next.time) + 1)
        const arrived = customer.getByRole('button').first()
        await expect(arrived).toHaveText(/^(Food critic|Bulk order)$/, POLL)
        critic = (await arrived.textContent()) === 'Food critic'
        if (!critic) await customer.getByRole('button', { name: /^Dismiss / }).click()
      }
      expect(critic, 'no Food critic arrived in 14 visits').toBe(true)
      await customer.getByRole('button', { name: 'Food critic', exact: true }).click()
      await customer.getByRole('button', { name: 'Take the free reward' }).click()
      await expect(page.getByRole('region', { name: 'Food critic boost' })).toContainText(
        /Food critic boost: income x2/,
      )
      await expectFits(page, mode, 'a Food critic boost')
    })

    test('the restored notice fits', async ({ page }) => {
      await open(page, { 'sc:save:current': '{"format": "sausage-clicker-sa', 'sc:save:backup:1': saveOf(populated) })
      await expect(page.getByRole('region', { name: 'Restored from backup' })).toBeVisible()
      await apply(page, mode)
      await expectFits(page, mode, 'restored notice')
    })
  })
}
