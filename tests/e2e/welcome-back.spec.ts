import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { fromNumber, toNumber } from '../../src/core/big/index.ts'
import { createCore } from '../../src/core/index.ts'
import type { GameState } from '../../src/core/index.ts'
import { config } from '../../src/data/index.ts'
import { axeViolations } from './support/axe.ts'
import { format } from '../../src/ui/format/index.ts'

// Story 10.5 in a real browser: the dialog a returning player gets. The wall clock is fixed, and the save's high-water mark is
// set that long before it, so the absence is exact and the core's own settle gives the figures the dialog must show.
type Probe = {
  time: number
  cash: number
  shares: number
  welcomeBack: { claimed: boolean } | null
  beforeYouGo: string | null
  minigameReadyAt: number
  offlineHeld: boolean
  nextEventAt: number | null
  activeEvent: { id: string; endsAt: number } | null
}
const probe = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sausageProbe: () => Probe }).__sausageProbe())
const NOW = Date.UTC(2026, 11, 27, 12, 0, 0)
const HOUR = 3600
const core = createCore(config)
const bun = config.regions[0]!.itemIds[0]!
const record = (location: number) => ({
  region: 0,
  location,
  peakShare: 0.9,
  secondsHeld: 60,
  dominance: 0.5,
  startDividendPct: 0.04,
  dominanceBonus: 0.1,
})
const earning: Partial<GameState> = { owned: { [bun]: 10 }, conquered: [record(0), record(1)], location: 2 }
const named = (value: Parameters<typeof format>[0]) => format(value, { numberFormat: 'named' })

const saveOf = (patch: Partial<GameState>, seconds: number) =>
  core.save.encode(
    { ...core.initialState(1), ...patch },
    { gameVersion: '0.0.0', savedAt: NOW - seconds * 1000, highWater: NOW - seconds * 1000 },
  )
// The core settles the state the page loads for the same time the page will, so its summary is what the dialog must say.
const awayFor = (patch: Partial<GameState>, seconds: number) =>
  core.settleOffline(core.save.decode(saveOf(patch, seconds)).state, seconds).summary

const seed = async (page: Page, patch: Partial<GameState>, seconds: number) => {
  await page.clock.setFixedTime(new Date(NOW))
  const save = saveOf(patch, seconds)
  await page.addInitScript((text: string) => {
    if (sessionStorage.getItem('sc-e2e-seeded') !== null) return
    sessionStorage.setItem('sc-e2e-seeded', '1')
    localStorage.setItem('sc:save:current', text)
  }, save)
}
const returned = async (page: Page, patch: Partial<GameState> = earning, seconds = HOUR) => {
  await seed(page, patch, seconds)
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Click Grill Master' })).toBeVisible()
  return page.getByRole('dialog', { name: 'Welcome back' })
}
// The shell draws an arrival notice two frames after the first screen (main.ts), so an assertion that nothing shows waits past them.
const framesPassed = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
      ),
  )
const grillMaster = (page: Page) => page.getByRole('button', { name: 'Click Grill Master' })
const WELCOME = 'Play Sausage Catch to claim the welcome-back bonus'
const BOOST = 'Play Sausage Catch for a before-you-go boost'
const host = (page: Page) => page.getByRole('region', { name: 'Mini-game', exact: true })
const offers = (page: Page) => page.getByRole('region', { name: 'Offline offers' })
const status = (page: Page) => offers(page).getByRole('status')
const SPEND = 'Spend your Shares on Franchise upgrades in the Shares tab.'

test.describe('what it says (AC 1)', () => {
  test('opens when the game starts, takes focus, and names time away, credited time, the cap, Cash, Shares and the share', async ({
    page,
  }) => {
    const welcome = await returned(page)
    const summary = awayFor(earning, HOUR)
    await expect(welcome).toBeVisible()
    await expect(welcome).toBeFocused()
    await expect(welcome.getByRole('heading', { name: 'Welcome back', level: 2 })).toBeVisible()
    const items = welcome.getByRole('listitem')
    await expect(items.nth(0)).toHaveText('You were away 1 hour.')
    await expect(items.nth(1)).toHaveText('Time credited: 1 hour.')
    await expect(items.nth(2)).toHaveText('The offline cap was not hit.')
    await expect(items.nth(3)).toHaveText(`Cash earned: ${named(summary.cashEarned)}.`)
    await expect(items.nth(4)).toHaveText(`Shares earned: ${named(summary.sharesEarned)}.`)
    await expect(items.nth(5)).toContainText(
      /^Your market share was [\d.]+% when you left and is [\d.]+% now, so the rival pulled ahead by [\d.]+ points?\./,
    )
    expect(summary.shareAfter).toBeLessThan(summary.shareBefore)
    expect((await probe(page)).welcomeBack).toEqual({ claimed: false })
    expect(named(fromNumber((await probe(page)).shares))).not.toBe('0')
    await expect.soft(items.filter({ hasText: SPEND })).toHaveCount(1)
    await expect(status(page)).toContainText(SPEND)
  })

  test('names the running rival event on a live return', async ({ page }) => {
    await seed(page, earning, 0)
    await page.goto('/')
    const debug = page.getByRole('region', { name: 'Debug panel' })
    await expect(debug).toBeVisible({ timeout: 15_000 })
    await expect.poll(async () => (await probe(page)).nextEventAt, { timeout: 15_000 }).not.toBeNull()
    const { time, nextEventAt } = await probe(page)
    const seconds = Math.ceil(nextEventAt! - time) + 1
    const skip = debug.getByRole('button', { name: 'Skip', exact: true })
    await debug.getByRole('radio', { name: 'Full rate' }).check()
    await debug.getByLabel('Seconds').fill(String(seconds))
    await skip.click()
    await expect(debug.getByRole('status')).toHaveText(`Skipped ${seconds} seconds.`)
    await expect(page.getByRole('region', { name: 'Rival event' })).toBeVisible()

    await debug.getByRole('radio', { name: 'Offline' }).check()
    await debug.getByLabel('Seconds').fill(String(HOUR))
    const departure = await probe(page)
    expect(departure.activeEvent).not.toBeNull()
    expect(departure.activeEvent!.endsAt).toBeGreaterThan(departure.time)
    const event = config.events.find((entry) => entry.id === departure.activeEvent!.id)!
    const sign = (event.target === 'yours' ? event.multiplier > 1 : event.multiplier < 1) ? '+' : '−'
    await skip.click()
    await expect(debug.getByRole('status')).toHaveText(`Skipped ${HOUR} seconds offline.`)

    const welcome = page.getByRole('dialog', { name: 'Welcome back' })
    await expect(welcome).toBeFocused()
    const line = welcome.getByRole('listitem').filter({ hasText: 'Rival event when you left:' })
    const name = `Rival event when you left: ${event.name}, which ended while you were away.`
    await expect.soft(line).toContainText(name)
    await expect.soft(line).toContainText(`Market share when you left: ${sign}`)
    await expect.soft(status(page)).toContainText(name)
    await expect(status(page)).toContainText(`Market share when you left: ${sign}`)
    await expect(status(page)).toContainText((await line.textContent())!)
    await page.keyboard.press('Escape')
    await expect(welcome).toHaveCount(0)
    await expect(grillMaster(page)).toBeFocused()
  })

  test('says the cap was hit, and how much counted, for an absence past it', async ({ page }) => {
    const welcome = await returned(page, earning, 20 * HOUR)
    await expect(welcome.getByRole('listitem').nth(0)).toHaveText('You were away 20 hours.')
    await expect(welcome.getByRole('listitem').nth(1)).toHaveText(
      `Time credited: ${awayFor(earning, 20 * HOUR).creditedSeconds / HOUR} hours.`,
    )
    await expect(welcome.getByRole('listitem').nth(2)).toHaveText(
      'The offline cap was hit, so only the first 8 hours counted.',
    )
  })

  test('says what a waiting before-you-go boost added, in Cash and in Shares', async ({ page }) => {
    const boosted: Partial<GameState> = { ...earning, beforeYouGo: { band: 'perfect', fraction: 1 } }
    const welcome = await returned(page, boosted)
    const summary = awayFor(boosted, HOUR)
    await expect(welcome).toContainText(
      `Your before-you-go boost added ${named(summary.boostCashEarned)} Cash and ${named(summary.boostSharesEarned)} Shares.`,
    )
  })

  test('says Sausage Catch is resting while the shared cooldown still runs', async ({ page }) => {
    // Time away counts toward the cooldown, so it still runs only after an absence shorter than what is left of it.
    const welcome = await returned(page, { ...earning, minigameReadyAt: 180 }, 100)
    // Before (Story 10.5): a sentence in the offer, "If Sausage Catch is still resting, a press is refused and says how long to wait."
    // Now (Story 10.6): the wait itself, as text the Play button is described by.
    await expect(welcome).toContainText(/Sausage Catch is resting\. Try again in \d+ seconds?\./)
    await expect(welcome.getByRole('button', { name: WELCOME })).toHaveAccessibleDescription(
      /Sausage Catch is resting\. Try again in \d+ seconds?\./,
    )
  })

  test('is not shown for an absence too short to welcome the player back', async ({ page }) => {
    const welcome = await returned(page, earning, 30)
    await expect(welcome).toHaveCount(0)
    await expect(grillMaster(page)).toBeFocused()
  })

  test('reflows at 320 CSS px with no horizontal scroll, and every button stays on screen (WCAG 1.4.10)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    const welcome = await returned(page)
    await expect(welcome).toBeVisible()
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
    for (const name of [WELCOME, BOOST, 'Close']) {
      const box = (await welcome.getByRole('button', { name }).boundingBox())!
      expect(box.x, name).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width, name).toBeLessThanOrEqual(320)
    }
  })

  test('says that closing gives up the x2, in the text the button is described by', async ({ page }) => {
    const welcome = await returned(page)
    await expect(welcome.getByRole('button', { name: WELCOME })).toHaveAccessibleDescription(
      /Closing this window gives it up\./,
    )
  })

  test('axe reports no violations with the dialog open', async ({ page }) => {
    const welcome = await returned(page)
    await expect(welcome).toBeVisible()
    expect(await axeViolations(page)).toEqual([])
  })
})

test.describe('by keyboard, with no trap (AC 2)', () => {
  test('Close by Enter dismisses the record and puts focus on Click Grill Master', async ({ page }) => {
    const welcome = await returned(page)
    await welcome.getByRole('button', { name: 'Close' }).focus()
    await page.keyboard.press('Enter')
    await expect(welcome).toHaveCount(0)
    await expect(grillMaster(page)).toBeFocused()
    expect((await probe(page)).welcomeBack).toBeNull()
    // The arrival announcement quoted an offer that is gone, so the region must stop reading it.
    await expect(offers(page)).not.toContainText('Welcome back.')
  })

  test('Escape closes it from anywhere inside', async ({ page }) => {
    const welcome = await returned(page)
    await welcome.getByRole('button', { name: WELCOME }).focus()
    await page.keyboard.press('Escape')
    await expect(welcome).toHaveCount(0)
    await expect(grillMaster(page)).toBeFocused()
  })

  test('Tab goes through the dialog and on into the game, Shift+Tab goes back out, and no key holds focus', async ({
    page,
  }) => {
    const welcome = await returned(page)
    await expect(welcome).toBeFocused()
    const reached: string[] = []
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab')
      reached.push(await page.evaluate(() => document.activeElement?.textContent?.trim() ?? ''))
    }
    expect(reached.slice(0, 3)).toEqual([WELCOME, BOOST, 'Close'])
    expect(reached[3]).toBe('Click Grill Master')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(welcome.getByRole('button', { name: 'Close' })).toBeFocused()
    // Leaving backwards works too: focus goes out of the dialog to what comes before it.
    for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+Tab')
    expect(await page.evaluate(() => document.activeElement?.closest('[role="dialog"]') ?? null)).toBeNull()
  })

  test('a digit pressed inside the dialog buys nothing, because the dialog is outside the play area', async ({
    page,
  }) => {
    const welcome = await returned(page, { ...earning, cash: fromNumber(1e9) })
    await welcome.focus()
    await page.keyboard.press('2')
    await page.keyboard.press('b')
    await expect(page.locator('[data-region="play-messages"]')).toHaveText('')
    await expect(welcome).toBeVisible()
  })

  test('opens the before-you-go game with Enter, closes it unfinished with Enter, and focus returns to the dialog', async ({
    page,
  }) => {
    const welcome = await returned(page)
    await welcome.getByRole('button', { name: BOOST }).focus()
    await page.keyboard.press('Enter')
    await expect(host(page)).toBeVisible()
    await expect(welcome.getByRole('button')).toHaveCount(0)
    await expect(welcome).toContainText('Sausage Catch is open')
    await host(page).getByRole('button', { name: 'Close mini-game' }).focus()
    await page.keyboard.press('Enter')
    await expect(host(page)).toHaveCount(0)
    await expect(welcome).toBeFocused()
    await expect(welcome.getByRole('button', { name: BOOST })).toBeVisible()
    await expect(offers(page).locator('[role="status"]')).toHaveText('Sausage Catch closed. Nothing was paid.')
    const after = await probe(page)
    expect(after.beforeYouGo).toBeNull()
    expect(after.welcomeBack).toEqual({ claimed: false })
  })

  test('plays the x2 to the end by keyboard, shows what was claimed, and Close still works', async ({ page }) => {
    test.setTimeout(90_000)
    const welcome = await returned(page)
    const before = await probe(page)
    await welcome.getByRole('button', { name: WELCOME }).focus()
    await page.keyboard.press('Enter')
    await expect(host(page)).toBeVisible()
    const result = host(page).getByRole('group', { name: 'Result' })
    await expect(result).toContainText(/Your score: \d+/, { timeout: 40_000 })
    await host(page).getByRole('button', { name: 'Claim reward' }).focus()
    await page.keyboard.press('Enter')
    await expect(host(page)).toHaveCount(0)
    await expect(welcome).toBeFocused()
    await expect(welcome).toContainText(/You claimed [\d.,a-zA-Z ]+ more Cash with Sausage Catch\./)
    await expect(welcome.getByRole('button', { name: WELCOME })).toHaveCount(0)
    expect((await probe(page)).cash).toBeGreaterThan(before.cash)
    expect((await probe(page)).welcomeBack).toEqual({ claimed: true })
    // The claimed record stays on screen until it is closed.
    await welcome.getByRole('button', { name: 'Close' }).focus()
    await page.keyboard.press('Enter')
    await expect(welcome).toHaveCount(0)
    await expect(grillMaster(page)).toBeFocused()
  })
})

test.describe('with the slice already ended (Story 11.1, AC 5)', () => {
  const region = config.dimensionUnlockRegion - 1
  const last = config.regions[region]!.locations.length - 1
  const ended: Partial<GameState> = {
    ...earning,
    region,
    location: last,
    win: { heldSince: 0, peakShare: 0.97 },
    endOfSlice: true,
    conquered: config.regions
      .slice(0, region + 1)
      .flatMap(({ locations }, i) => locations.map((_, j) => ({ ...record(j), region: i }))),
    achievements: [config.achievements.find((a) => a.unlock === 'bulk-buy')!.id],
  }

  test('the welcome-back dialog comes first, and the end-of-slice dialog follows it and keeps focus', async ({
    page,
  }) => {
    const welcome = await returned(page, ended)
    const end = page.getByRole('dialog', { name: 'End of this slice' })
    await expect(welcome).toBeFocused()
    await expect(end).toHaveCount(0)
    await welcome.getByRole('button', { name: 'Close' }).focus()
    await page.keyboard.press('Enter')
    await expect(welcome).toHaveCount(0)
    await expect(end).toBeVisible()
    // Closing the first must not pull focus past the second, which has just opened.
    await expect(end).toBeFocused()
  })
})

// Issue 152 (OD6): a player who moved on with an empty cart holds conquered locations, so a 2 hour absence earns Shares and no Cash.
// There is no record and no x2, so the same dialog only reports it. The core's own settle gives the figure it must repeat.
test.describe('a Shares-only return (issue 152; AC 5, 6, 7)', () => {
  const sharesOnly: Partial<GameState> = { conquered: [record(0), record(1)], location: 2 }

  test('shows an informational notice, operable by keyboard', async ({ page }) => {
    const notice = await returned(page, sharesOnly, 2 * HOUR)
    const summary = awayFor(sharesOnly, 2 * HOUR)
    expect(toNumber(summary.cashEarned)).toBe(0)
    expect(toNumber(summary.sharesEarned)).toBeGreaterThan(0)
    await expect(notice).toBeVisible()
    await expect(notice).toBeFocused()
    await expect(notice.getByRole('heading', { name: 'Welcome back', level: 2 })).toBeVisible()
    await expect(notice.getByRole('listitem').nth(0)).toHaveText('You were away 2 hours.')
    await expect(notice.getByRole('listitem').nth(1)).toHaveText('Time credited: 2 hours.')
    await expect(notice.getByRole('listitem').nth(2)).toHaveText('The offline cap was not hit.')
    // Owner decision 2027-01-01 (PR #164): no "Cash earned: 0." line; the no-x2 line below already says it.
    await expect(notice.getByRole('listitem').nth(3)).toHaveText(`Shares earned: ${named(summary.sharesEarned)}.`)
    await expect(notice.getByRole('listitem').filter({ hasText: /^Cash earned/ })).toHaveCount(0)
    await expect(notice).toContainText(SPEND)
    await expect(notice).toContainText('You earned no Cash, so there is no x2 to claim.')
    // No Play button: only Close. It is announced politely, once, in the offers region.
    await expect(notice.getByRole('button')).toHaveText(['Close'])
    await expect(notice).not.toContainText('Play Sausage Catch')
    await expect(offers(page)).toContainText(SPEND)
    expect((await probe(page)).welcomeBack).toBeNull()
    expect(await axeViolations(page)).toEqual([])
    await page.keyboard.press('Escape')
    await expect(notice).toHaveCount(0)
    await expect(grillMaster(page)).toBeFocused()
    await expect(offers(page)).not.toContainText(SPEND)
  })

  test('Tab reaches Close, and Enter closes it with focus on Click Grill Master', async ({ page }) => {
    const notice = await returned(page, sharesOnly, 2 * HOUR)
    await expect(notice).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(notice.getByRole('button', { name: 'Close' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(notice).toHaveCount(0)
    await expect(grillMaster(page)).toBeFocused()
  })

  test('a reload shows no second notice and credits the absence no second time', async ({ page }) => {
    const notice = await returned(page, sharesOnly, 2 * HOUR)
    const earned = awayFor(sharesOnly, 2 * HOUR).sharesEarned
    await expect(notice).toBeVisible()
    const first = (await probe(page)).shares
    expect(first).toBeGreaterThan(0)
    await page.reload()
    await expect(grillMaster(page)).toBeVisible()
    await framesPassed(page)
    await expect(page.getByRole('dialog', { name: 'Welcome back' })).toHaveCount(0)
    const second = (await probe(page)).shares
    // A second settlement would add `earned` again. The fixed clock lets the page earn only a tick or two in the moment between the
    // reload and this read, so a tenth of `earned` is a new bound (not a changed one), with about tenfold room either side.
    expect(second).toBeGreaterThanOrEqual(first)
    expect(second - first).toBeLessThan(toNumber(earned) / 10)
  })

  test('a 59 second absence shows nothing', async ({ page }) => {
    const notice = await returned(page, sharesOnly, 59)
    // The absence was settled (it credited Shares) and the frames the notice would need have passed.
    expect((await probe(page)).shares).toBeGreaterThan(0)
    await framesPassed(page)
    await expect(notice).toHaveCount(0)
    await expect(grillMaster(page)).toBeFocused()
  })
})
