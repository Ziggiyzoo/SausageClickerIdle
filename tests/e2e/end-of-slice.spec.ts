import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { fromNumber } from '../../src/core/big/index.ts'
import { createCore } from '../../src/core/index.ts'
import type { GameState } from '../../src/core/index.ts'
import { config } from '../../src/data/index.ts'
import { axeViolations } from './support/axe.ts'

// Win the last location through the debug panel, then exercise the terminal dialog in the live game and after reload.
type Probe = {
  time: number
  cash: number
  clicks: number
  location: number
  win: boolean
  endOfSlice: boolean
}
const POLL = { timeout: 15_000 }
const probe = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sausageProbe: () => Probe }).__sausageProbe())

const regionIndex = config.dimensionUnlockRegion - 1
const region = config.regions[regionIndex]!
const last = region.locations.length - 1
const lastName = region.locations[last]!.name
const fete = config.achievements.find((a) => a.unlock === 'bulk-buy')!
const equipment = region.itemIds.map((id) => config.items.find((item) => item.id === id)!.name)
const record = (region: number, location: number) => ({
  region,
  location,
  peakShare: 0.9,
  secondsHeld: 60,
  dominance: 0.5,
  startDividendPct: 0.04,
  dominanceBonus: 0.1,
})
const beforeWin = {
  region: regionIndex,
  location: last,
  conquered: config.regions
    .slice(0, regionIndex + 1)
    .flatMap(({ locations }, i) =>
      locations.slice(0, i === regionIndex ? last : locations.length).map((_, j) => record(i, j)),
    ),
  achievements: [fete.id],
  cash: fromNumber(1e9),
}
const finished: Partial<GameState> = {
  ...beforeWin,
  win: { heldSince: 0, peakShare: 0.97 },
  endOfSlice: true,
  conquered: [...beforeWin.conquered, record(regionIndex, last)],
  owned: { [region.itemIds[0]!]: 50 },
}
const seedSave = (page: Page, patch: Partial<GameState>) => {
  const core = createCore(config)
  const now = Date.now()
  const save = core.save.encode(
    { ...core.initialState(1), ...patch },
    { gameVersion: '0.0.0', savedAt: now, highWater: now },
  )
  return page.addInitScript((text: string) => {
    if (sessionStorage.getItem('sc-e2e-seeded') !== null) return
    sessionStorage.setItem('sc-e2e-seeded', '1')
    localStorage.setItem('sc:save:current', text)
  }, save)
}
const open = async (page: Page) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  await expect(page.getByRole('button', { name: 'Click Grill Master' })).toBeVisible()
}
const setLevel = async (page: Page, item: string, level: number) => {
  await page.getByLabel('Item').selectOption({ label: item })
  await page.getByLabel('Level').fill(String(level))
  await page.getByRole('button', { name: 'Set level' }).click()
  await expect(page.locator('[data-sc-debug-panel]').getByRole('status')).toHaveText(`Set ${item} to level ${level}.`)
}
// Levels far past the rival's income at arrival: the win check runs on the change, so the location is won at once.
const winLast = async (page: Page) => {
  // Stops at the first level that wins, so nothing else touches the page after the dialog has taken focus.
  for (const item of equipment) {
    await setLevel(page, item, 3000)
    if ((await probe(page)).endOfSlice) break
  }
  await expect.poll(async () => (await probe(page)).endOfSlice, POLL).toBe(true)
}
const dialog = (page: Page) => page.getByRole('dialog', { name: 'End of this slice' })
const grillMaster = (page: Page) => page.getByRole('button', { name: 'Click Grill Master' })
const hide = (page: Page) =>
  page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })

test.describe('winning the terminal location (AC 5)', () => {
  test('the terminal win opens the dialog and announces the slice ending', async ({ page }) => {
    await seedSave(page, beforeWin)
    await open(page)
    await expect(dialog(page)).toHaveCount(0)
    expect((await probe(page)).endOfSlice).toBe(false)
    await winLast(page)
    await expect(dialog(page)).toBeVisible()
    await expect(dialog(page).getByRole('heading', { name: 'End of this slice', level: 2 })).toBeVisible()
    await expect(dialog(page)).toContainText(`You have won ${lastName}, the last location of ${region.name}.`)
    await expect(dialog(page)).not.toContainText('Bulk-buy')
    await expect(dialog(page)).toContainText('every system keeps running')
    const status = page.getByRole('region', { name: 'Location status' }).getByRole('status')
    await expect(status).toContainText('End of this slice.')
    await expect(page.getByRole('button', { name: /^Move on/ })).toHaveCount(0)
    await expect(dialog(page)).toBeFocused()
  })

  test('Keep playing closes it by keyboard, focus goes to Click Grill Master, and every system keeps running', async ({
    page,
  }) => {
    await seedSave(page, finished)
    await open(page)
    await expect(dialog(page)).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(dialog(page).getByRole('button', { name: `Keep playing ${lastName}` })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(dialog(page)).toHaveCount(0)
    await expect(grillMaster(page)).toBeFocused()
    const before = await probe(page)
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await probe(page)).clicks, POLL).toBe(before.clicks + 1)
    // Income still runs, Shares still accrue, and the location is still the last one.
    await expect.poll(async () => (await probe(page)).cash, POLL).toBeGreaterThan(before.cash)
    expect((await probe(page)).location).toBe(last)
    expect((await probe(page)).endOfSlice).toBe(true)
    await expect(page.getByRole('button', { name: /^Move on/ })).toHaveCount(0)
  })

  // The guard for a field the player is typing in (`focusIsFree`): the welcome-back dialog has its case in accessibility.spec.ts. Enter
  // in the debug panel's Level field wins the location and leaves focus in that field, so the dialog opens over a text box.
  test('does not take focus from a text field the player is typing in', async ({ page }) => {
    await seedSave(page, beforeWin)
    await open(page)
    const level = page.getByLabel('Level')
    for (const item of equipment) {
      await page.getByLabel('Item').selectOption({ label: item })
      await level.focus()
      await page.keyboard.press('Control+A')
      await page.keyboard.type('3000')
      await page.keyboard.press('Enter')
      await expect(page.locator('[data-sc-debug-panel]').getByRole('status')).toHaveText(`Set ${item} to level 3000.`)
      if ((await probe(page)).endOfSlice) break
    }
    await expect(dialog(page)).toBeVisible(POLL)
    await expect(level).toBeFocused()
  })

  test('has no focus trap: Tab and Shift+Tab leave it, and the digits belong to the game, not the dialog', async ({
    page,
  }) => {
    await seedSave(page, { ...finished, cash: fromNumber(1e9) })
    await open(page)
    await expect(dialog(page)).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(grillMaster(page)).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    expect(await page.evaluate(() => document.activeElement?.closest('[role="dialog"]') === null)).toBe(true)
    // With focus inside the dialog, a digit buys nothing: the dialog is outside the play area.
    await dialog(page).focus()
    await page.keyboard.press('2')
    await expect(page.locator('[data-region="play-messages"]')).toHaveText('')
    await expect(dialog(page)).toBeVisible()
  })

  test('reflows at 320 CSS px with no horizontal scroll, and Keep playing stays on screen (WCAG 1.4.10)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await seedSave(page, finished)
    await open(page)
    await expect(dialog(page)).toBeVisible()
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
    const box = (await dialog(page)
      .getByRole('button', { name: `Keep playing ${lastName}` })
      .boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(320)
  })

  test('axe reports no violations with the dialog open', async ({ page }) => {
    await seedSave(page, finished)
    await open(page)
    await expect(dialog(page)).toBeVisible()
    expect(await axeViolations(page)).toEqual([])
  })
})

test.describe('a reload (AC 5)', () => {
  test('reopens the terminal dialog and preserves exactly one Fête unlock on reload', async ({ page }) => {
    const readSave = () =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem('sc:save:current')!) as {
            savedAt: number
            payload: { endOfSlice: boolean; achievements: string[] }
          },
      )
    await seedSave(page, beforeWin)
    await open(page)
    await winLast(page)
    await expect(dialog(page)).toBeVisible()
    await page.getByRole('button', { name: `Keep playing ${lastName}` }).click()
    await expect(dialog(page)).toHaveCount(0)
    // The page hides for the save, as it does when the player leaves; then the same game loads again.
    await hide(page)
    await expect.poll(async () => (await readSave()).payload.endOfSlice, POLL).toBe(true)
    const terminalSave = await readSave()
    expect(terminalSave.payload.achievements.filter((id) => id === fete.id)).toHaveLength(1)
    await page.reload()
    await expect(grillMaster(page)).toBeVisible()
    await expect(dialog(page)).toBeVisible()
    await expect(dialog(page)).not.toContainText('Achievement unlocked')
    await expect(page.getByRole('region', { name: 'Location status' }).getByRole('status')).toBeEmpty()
    const again = await probe(page)
    expect(again.endOfSlice).toBe(true)
    await hide(page)
    await expect.poll(async () => (await readSave()).savedAt, POLL).toBeGreaterThan(terminalSave.savedAt)
    const reloadedSave = await readSave()
    expect(reloadedSave.payload.achievements.filter((id) => id === fete.id)).toHaveLength(1)
    await page.getByRole('tab', { name: 'Achievements', exact: true }).click()
    const list = page.getByRole('list', { name: 'Achievements' })
    await expect(list).toContainText(`${fete.name}: unlocked`)
    expect(await list.getByText(fete.name).count()).toBe(1)
  })
})
