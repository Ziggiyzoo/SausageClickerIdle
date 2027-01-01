import AxeBuilder from '@axe-core/playwright'
import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { fromNumber } from '../../src/core/big/index.ts'
import { createCore } from '../../src/core/index.ts'
import type { GameState } from '../../src/core/index.ts'
import { config } from '../../src/data/index.ts'
import { format } from '../../src/ui/format/index.ts'

// Story 10.3 in a real browser: the five tabs of a game with two locations behind the player, Cash, Shares, an unlocked
// hidden achievement and two locked ones. The state comes from a save built by the real core, so no tab depends on a random
// arrival. The hidden names are read from the config, so a rename cannot leave a stale string in the checks.
type Probe = { time: number; cash: number }
const POLL = { timeout: 15_000 }
const probe = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sausageProbe: () => Probe }).__sausageProbe())

const places = config.regions[0]!.locations.map((l) => l.name)
const HIDDEN = config.achievements.filter((a) => a.hidden === true)
const UNLOCKED_HIDDEN = HIDDEN[0]!
const LOCKED_HIDDEN = HIDDEN.slice(1)
const record = (location: number, startDividendPct: number) => ({
  region: 0,
  location,
  peakShare: 0.9,
  secondsHeld: 60,
  dominance: 0.5,
  startDividendPct,
  dominanceBonus: 0.1,
})
const populated: Partial<GameState> = {
  location: 2,
  owned: { [config.regions[0]!.itemIds[0]!]: 20 },
  conquered: [record(0, 0.04), record(1, 0.06)],
  cash: fromNumber(1e9),
  shares: fromNumber(500),
  sharesEarned: fromNumber(500),
  achievements: ['hot-off-the-grill', UNLOCKED_HIDDEN.id],
}
const seed = (page: Page, patch: Partial<GameState>) => {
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
const start = async (page: Page, patch: Partial<GameState> = populated) => {
  await seed(page, patch)
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Click Grill Master' })).toBeVisible()
  await expect.poll(async () => (await probe(page)).time, POLL).toBeGreaterThan(0.5)
}
const openTab = async (page: Page, name: string) => {
  await page.getByRole('tab', { name, exact: true }).click()
  const panel = page.getByRole('tabpanel', { name, exact: true })
  await expect(panel).toBeVisible()
  return panel
}
const named = (n: number) => format(fromNumber(n), { numberFormat: 'named' })
// Purchases in the tabs are spoken through the play region above the tabs, which is in the page whichever tab is open (Story 10.6).
const live = (page: Page) => page.locator('[data-region="play-messages"]')

test('each tab has a heading and takes its name from its tab (AC 6)', async ({ page }) => {
  await start(page)
  for (const name of ['Map', 'Upgrades', 'Shares', 'Achievements', 'Settings']) {
    const panel = await openTab(page, name)
    await expect(panel.getByRole('heading', { name, level: 2, exact: true })).toBeVisible()
    await expect(panel.getByRole('heading', { level: 3 }).first()).toBeVisible()
  }
})

test('every button and control in every tab is named and at least 44 px (WCAG 2.5.5)', async ({ page }) => {
  await start(page)
  for (const name of ['Map', 'Upgrades', 'Shares', 'Achievements', 'Settings']) {
    const panel = await openTab(page, name)
    const controls = await panel.locator('button, input, select, textarea').evaluateAll((els) =>
      els
        .filter((el) => el.getClientRects().length > 0)
        .map((el) => {
          const kind = (el as HTMLInputElement).type
          const target = kind === 'checkbox' || kind === 'radio' ? (el.closest('label') ?? el) : el
          const box = target.getBoundingClientRect()
          const labels = (el as HTMLInputElement).labels
          const label = (el.getAttribute('aria-label') ?? labels?.[0]?.textContent ?? el.textContent ?? '').trim()
          return { label, width: box.width, height: box.height }
        }),
    )
    // A tab that has buttons must have been found to have them: an empty list would pass every check below.
    const expected: Record<string, boolean> = {
      Map: false,
      Upgrades: true,
      Shares: true,
      Achievements: false,
      Settings: true,
    }
    expect(controls.length > 0, `${name}: has controls`).toBe(expected[name])
    for (const c of controls) {
      expect(c.label.length, `${name}: a control has a name`).toBeGreaterThan(0)
      expect(c.width, `${name}: ${c.label} width`).toBeGreaterThanOrEqual(44)
      expect(c.height, `${name}: ${c.label} height`).toBeGreaterThanOrEqual(44)
    }
  }
})

test('the Map tab lists the locations as Won, Current and Locked in text (AC 1)', async ({ page }) => {
  await start(page)
  const list = (await openTab(page, 'Map')).getByRole('list', { name: 'Locations' })
  await expect(list.getByRole('listitem')).toHaveText([
    `${places[0]}: Won`,
    `${places[1]}: Won`,
    `${places[2]}: Current`,
    `${places[3]}: Locked`,
  ])
})

test.describe('the Upgrades tab (AC 2)', () => {
  test('shows a dividend line per conquered location, priced in seconds of the best income', async ({ page }) => {
    await start(page)
    const panel = await openTab(page, 'Upgrades')
    const dividends = panel.getByRole('region', { name: 'Dividends' })
    await expect(dividends).toContainText(new RegExp(`${places[0]}: £[\\d.,]+[^/]*/s`))
    await expect(dividends).toContainText(new RegExp(`${places[1]}: £[\\d.,]+[^/]*/s`))
    await expect(dividends).not.toContainText(`${places[2]}: £`)
    await expect(dividends).toContainText(`${config.balance.DIVIDEND_UPGRADE_SECONDS} seconds of your best income`)
    await expect(panel.getByRole('region', { name: 'Night Shift' })).toContainText(
      `${config.balance.NIGHT_SHIFT_BASE_HOURS} hours of your best income`,
    )
  })

  test('an upgrade spends Cash and says what it did, and a Night Shift level too', async ({ page }) => {
    await start(page)
    const panel = await openTab(page, 'Upgrades')
    const before = await probe(page)
    await panel.getByRole('button', { name: `Upgrade ${places[0]} dividend to 6%` }).click()
    await expect(live(page)).toHaveText(`The ${places[0]} dividend is now 6%.`)
    expect((await probe(page)).cash).toBeLessThan(before.cash)
    const night = panel.getByRole('region', { name: 'Night Shift' })
    await expect(night).toContainText('level 0 of')
    await night.getByRole('button', { name: 'Buy Night Shift level 1' }).click()
    await expect(live(page)).toHaveText('Night Shift is now level 1.')
    await expect(night).toContainText('level 1 of')
  })

  // Issue #133 through a real save: the new location earns little after a move, and the upgrade stays priced on the best
  // income the save recorded, so Cash that the income now would have covered falls short. The save is built as the state
  // a move leaves (a later location, few items, a best income far above the income now); play.spec.ts presses Move on itself.
  test('prices an upgrade on the best income in a save made after a move, and refuses Cash short of it (issue #133)', async ({
    page,
  }) => {
    const best = 1e9
    const seconds = config.balance.DIVIDEND_UPGRADE_SECONDS
    await start(page, { ...populated, highestIncome: fromNumber(best) })
    const panel = await openTab(page, 'Upgrades')
    await expect(panel.getByRole('region', { name: 'Dividends' })).toContainText(
      `Costs £${named(seconds * best)}, ${seconds} seconds of your best income`,
    )
    const before = await probe(page)
    await panel.getByRole('button', { name: `Upgrade ${places[0]} dividend to 6%` }).click()
    await expect(live(page)).toHaveText(`Not enough Cash to upgrade the ${places[0]} dividend.`)
    expect((await probe(page)).cash).toBeGreaterThanOrEqual(before.cash)
    await expect(panel.getByRole('button', { name: `Upgrade ${places[0]} dividend to 6%` })).toBeVisible()
  })

  // Issue #143: the line and the Night Shift price read the best income the save recorded, not the income now.
  test('shows the best income and prices Night Shift on it (issue #143)', async ({ page }) => {
    const best = 1e9
    await start(page, { ...populated, highestIncome: fromNumber(best) })
    const panel = await openTab(page, 'Upgrades')
    const dividends = panel.getByRole('region', { name: 'Dividends' })
    await expect(dividends).toContainText(`Best income: £${named(best)}/s`)
    const hours = config.balance.NIGHT_SHIFT_BASE_HOURS
    await expect(panel.getByRole('region', { name: 'Night Shift' })).toContainText(
      `Costs £${named(hours * 3600 * best)}, ${hours} hours of your best income`,
    )
  })

  test('says when the Cash is short, and changes nothing', async ({ page }) => {
    await start(page, { ...populated, cash: fromNumber(0) })
    const panel = await openTab(page, 'Upgrades')
    await panel.getByRole('button', { name: 'Buy Night Shift level 1' }).click()
    await expect(live(page)).toHaveText('Not enough Cash to buy Night Shift.')
    await expect(panel.getByRole('region', { name: 'Night Shift' })).toContainText('level 0 of')
  })

  test('has a Before you go panel with the offer to claim the boost', async ({ page }) => {
    await start(page)
    const panel = await openTab(page, 'Upgrades')
    const before = panel.getByRole('region', { name: 'Before you go' })
    await expect(before).toBeVisible()
    await expect(before.getByRole('button', { name: 'Play Sausage Catch for a before-you-go boost' })).toBeVisible()
  })

  test('says there are no dividends yet in a fresh game', async ({ page }) => {
    await start(page, {})
    const panel = await openTab(page, 'Upgrades')
    await expect(panel.getByRole('region', { name: 'Dividends' })).toContainText('No dividends yet')
  })
})

test.describe('the Shares tab (AC 3)', () => {
  test('shows the balance, the rate and the four Franchise upgrades with level, cost and effect', async ({ page }) => {
    await start(page)
    const panel = await openTab(page, 'Shares')
    await expect(panel.getByText(/^Shares: 500(?![\d,])/)).toHaveCount(1)
    await expect(panel).toContainText(/Shares per second/)
    const rows = panel.getByRole('region', { name: 'Franchise upgrades' }).getByRole('listitem')
    await expect(rows).toHaveCount(4)
    for (const f of config.franchise) {
      const row = rows.filter({ hasText: f.name })
      await expect(row.getByText(`Level 0 of ${f.maxLevel}`, { exact: true })).toHaveCount(1)
      await expect(row.getByText(`Costs ${named(f.baseCost)} Shares`, { exact: true })).toHaveCount(1)
    }
  })

  test('buys a Franchise upgrade with Shares, and says when there are too few', async ({ page }) => {
    await start(page)
    const panel = await openTab(page, 'Shares')
    const tongs = config.franchise.find((f) => f.id === 'sharper-tongs')!
    await panel.getByRole('button', { name: 'Buy Sharper Tongs' }).click()
    await expect(live(page)).toHaveText('Bought Sharper Tongs. Now level 1.')
    await expect(panel.getByText(new RegExp(`^Shares: ${500 - tongs.baseCost}(?![\\d,])`))).toHaveCount(1)
  })

  test('says Shares fall short in words', async ({ page }) => {
    await start(page, { ...populated, shares: fromNumber(0) })
    const panel = await openTab(page, 'Shares')
    await panel.getByRole('button', { name: 'Buy Open Late' }).click()
    await expect(live(page)).toHaveText('Not enough Shares to buy Open Late.')
  })
})

test.describe('the Achievements tab (AC 4)', () => {
  test('lists unlocked and locked achievements and the bonus total', async ({ page }) => {
    await start(page)
    const panel = await openTab(page, 'Achievements')
    const list = panel.getByRole('list', { name: 'Achievements' })
    await expect(list.getByRole('listitem')).toHaveCount(config.achievements.length)
    await expect(list).toContainText('Hot Off the Grill: unlocked')
    await expect(list).toContainText('Mustard Keen: locked')
    const bonus = Math.round(2 * config.balance.ACHIEVEMENT_BONUS * 100)
    await expect(panel).toContainText(`Achievement bonus: +${bonus}% income from 2 achievements`)
  })

  test('a locked hidden achievement is "Hidden achievement" and its name is nowhere, an unlocked one is named', async ({
    page,
  }) => {
    await start(page)
    const panel = await openTab(page, 'Achievements')
    await expect(panel).toContainText(`${UNLOCKED_HIDDEN.name}: unlocked`)
    await expect(panel.getByText('Hidden achievement: locked')).toHaveCount(LOCKED_HIDDEN.length)
    const html = await page.content()
    const tree = await page.locator('body').ariaSnapshot()
    expect(LOCKED_HIDDEN.length).toBeGreaterThan(0)
    // The id is the name in kebab case and the core still returns it, so it must not reach the page or the aria tree either.
    for (const { name, id } of LOCKED_HIDDEN) {
      await expect(page.getByText(name)).toHaveCount(0)
      await expect(page.getByLabel(name)).toHaveCount(0)
      await expect(page.getByTitle(name)).toHaveCount(0)
      for (const secret of [name, id]) {
        expect(html).not.toContain(secret)
        expect(tree).not.toContain(secret)
      }
    }
  })
})

test.describe('the Settings tab (AC 5)', () => {
  test('holds the settings, export, import and Copy diagnostics, which are not on the Map tab', async ({ page }) => {
    await start(page)
    await expect(page.getByLabel('Number format')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Copy diagnostics' })).toHaveCount(0)
    const panel = await openTab(page, 'Settings')
    await expect(panel.getByLabel('Number format')).toBeVisible()
    for (const name of [/Reduced motion/, /Sound/, /Keyboard shortcuts/])
      await expect(panel.getByRole('checkbox', { name })).toBeVisible()
    await expect(panel.getByRole('group', { name: 'Timing' }).getByRole('radio')).toHaveCount(3)
    await expect(panel.getByRole('button', { name: 'Show save text' })).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Check this save' })).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Copy diagnostics' })).toBeVisible()
  })
})

test('reflows at 320 px on every tab of a populated game, with its long rows', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await start(page)
  for (const name of ['Map', 'Upgrades', 'Shares', 'Achievements', 'Settings']) {
    await openTab(page, name)
    const { scroll, client } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }))
    expect(scroll, `${name} tab`).toBeLessThanOrEqual(client)
  }
})

test.describe('accessibility (axe; WCAG 1.3.1, 2.4.6, 2.4.10, 1.4.6)', () => {
  // The same scan as tests/e2e/play.spec.ts: A and AA tags and the enhanced contrast rule, and an undecided contrast check
  // is not a pass.
  const axe = async (page: Page) => {
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
    const scan = () => new AxeBuilder({ page }).include('.play-screen')
    const tagged = await scan().withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    const enhanced = await scan().withRules(['color-contrast-enhanced']).analyze()
    const undecided = [...tagged.incomplete, ...enhanced.incomplete].filter((i) => i.id.startsWith('color-contrast'))
    expect(tagged.passes.length).toBeGreaterThan(10)
    return [...tagged.violations, ...enhanced.violations, ...undecided].map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
    )
  }

  for (const name of ['Map', 'Upgrades', 'Shares', 'Achievements', 'Settings']) {
    test(`axe reports no violations on the ${name} tab of a populated game`, async ({ page }) => {
      await start(page)
      await openTab(page, name)
      expect(await axe(page)).toEqual([])
    })
  }

  test('axe reports no violations with an upgrade message, a refused one and a maxed line showing', async ({
    page,
  }) => {
    await start(page, {
      ...populated,
      dividendLevels: { '0.0': 6 },
      dimensionScope: { nightShift: 5 },
      shares: fromNumber(0),
    })
    const upgrades = await openTab(page, 'Upgrades')
    await expect(upgrades.getByRole('region', { name: 'Dividends' })).toContainText(
      `The ${places[0]} dividend is at its cap.`,
    )
    await expect(upgrades.getByRole('region', { name: 'Night Shift' })).toContainText(
      'Night Shift is at its top level.',
    )
    await upgrades.getByRole('button', { name: `Upgrade ${places[1]} dividend to 8%` }).click()
    await expect(live(page)).not.toBeEmpty()
    expect(await axe(page)).toEqual([])
    await openTab(page, 'Shares')
    await page.getByRole('button', { name: 'Buy Open Late' }).click()
    await expect(live(page)).not.toBeEmpty()
    expect(await axe(page)).toEqual([])
  })
})
