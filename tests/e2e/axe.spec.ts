import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { fromNumber } from '../../src/core/big/index.ts'
import { createCore } from '../../src/core/index.ts'
import type { GameState } from '../../src/core/index.ts'
import { config } from '../../src/data/index.ts'
import { axeViolations } from './support/axe.ts'

// Story 10.7 (AR14, NFR4; WCAG 2.1.1, 4.1.2): axe over the whole page, not only the play screen the Story 10.2 and 10.3 scans
// include, on every tab and on the debug panel. The e2e build is a debug build, so the panel is in the page and a whole-page
// scan holds it too; it is scanned alone as well, so a failure names which of the two broke. One scan per state, the same rules
// and tags as the earlier scans (tests/e2e/support/axe.ts); none is disabled.
const POLL = { timeout: 15_000 }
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
  achievements: ['hot-off-the-grill'],
}
const start = async (page: Page, patch: Partial<GameState> = {}) => {
  const core = createCore(config)
  const now = Date.now()
  const save = core.save.encode(
    { ...core.initialState(1), ...populated, ...patch },
    { gameVersion: '0.0.0', savedAt: now, highWater: now },
  )
  await page.addInitScript((text: string) => {
    if (sessionStorage.getItem('sc-e2e-seeded') !== null) return
    sessionStorage.setItem('sc-e2e-seeded', '1')
    localStorage.setItem('sc:save:current', text)
  }, save)
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  await expect(page.getByRole('button', { name: 'Click Grill Master' })).toBeVisible()
}

test.describe('axe on the whole page (WCAG 4.1.2)', () => {
  for (const name of ['play screen', 'Upgrades tab']) {
    test(`reports no violations on the ${name} with unaffordable Cash buttons`, async ({ page }) => {
      await start(page, { cash: fromNumber(0) })
      if (name === 'Upgrades tab') await page.getByRole('tab', { name: 'Upgrades', exact: true }).click()
      const scope =
        name === 'Upgrades tab' ? page.getByRole('tabpanel', { name: 'Upgrades' }) : page.locator('.play-screen')
      const styled = scope.locator('button.buy-short')
      if (name === 'Upgrades tab') {
        await expect(styled.and(scope.getByRole('button', { name: /^Upgrade .* dividend to/ })).first()).toBeVisible()
        await expect(styled.and(scope.getByRole('button', { name: /^Buy Night Shift/ }))).toBeVisible()
      } else {
        await expect(styled.first()).toBeVisible()
      }
      expect(await axeViolations(page)).toEqual([])
    })
  }

  for (const name of ['Map', 'Upgrades', 'Shares', 'Achievements', 'Settings']) {
    test(`reports no violations on the ${name} tab, with the header, the tab bar and the debug panel in the scan`, async ({
      page,
    }) => {
      await start(page)
      await page.getByRole('tab', { name, exact: true }).click()
      await expect(page.getByRole('tabpanel', { name, exact: true })).toBeVisible()
      expect(await axeViolations(page)).toEqual([])
    })
  }

  // The states that put a region over the play screen: a rival event and a customer's open offer, each reached the way the
  // reflow cases reach them (the debug panel's Skip to just past the scheduled time).
  const skipTo = async (page: Page, key: 'nextEventAt' | 'nextCustomerAt') => {
    const read = () =>
      page.evaluate(
        (k) => (window as unknown as { __sausageProbe: () => Record<string, number | null> }).__sausageProbe()[k],
        key,
      )
    await expect.poll(read, POLL).not.toBeNull()
    const time = await page.evaluate(
      () => (window as unknown as { __sausageProbe: () => { time: number } }).__sausageProbe().time,
    )
    await page.getByLabel('Seconds').fill(String(Math.ceil((await read())! - time) + 1))
    await page.getByRole('button', { name: 'Skip', exact: true }).click()
  }

  test('reports no violations with a rival event showing', async ({ page }) => {
    await start(page)
    await page.getByLabel('Item').selectOption({ label: 'Bun Tray' })
    await page.getByLabel('Level').fill('10')
    await page.getByRole('button', { name: 'Set level' }).click()
    await skipTo(page, 'nextEventAt')
    await expect(page.getByRole('region', { name: 'Rival event' })).toContainText(/Counter: \d+%/)
    expect(await axeViolations(page)).toEqual([])
  })

  test('reports no violations with a customer offer open', async ({ page }) => {
    await start(page)
    await skipTo(page, 'nextCustomerAt')
    const customer = page.getByRole('region', { name: 'Customer' })
    await expect(customer.getByRole('button').first()).toHaveText(/^(Food critic|Bulk order)$/, POLL)
    await customer.getByRole('button').first().click()
    await expect(customer.getByRole('button', { name: 'Take the free reward' })).toBeVisible()
    expect(await axeViolations(page)).toEqual([])
  })

  test('reports no violations with the import preview open', async ({ page }) => {
    await start(page)
    await page.getByRole('tab', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Show save text' }).click()
    await page.getByLabel('Save code or save file text').fill(await page.getByLabel('Save text').inputValue())
    await page.getByRole('button', { name: 'Check this save' }).click()
    await expect(page.getByRole('heading', { name: /Replace your current game/ })).toBeVisible()
    expect(await axeViolations(page)).toEqual([])
  })

  test('reports no violations on the debug panel alone', async ({ page }) => {
    await start(page)
    expect(await axeViolations(page, '[data-sc-debug-panel]')).toEqual([])
  })

  // A scan that cannot fail proves nothing: an unnamed button put into the panel must be found, by the panel scan and by the
  // whole-page scan, so neither is passing for want of looking.
  test('finds a violation planted in the debug panel, in both scans', async ({ page }) => {
    await start(page)
    await page.evaluate(() => {
      const panel = document.querySelector('[data-sc-debug-panel]')!
      panel.append(document.createElement('button'))
    })
    expect(await axeViolations(page, '[data-sc-debug-panel]')).toContainEqual(expect.stringMatching(/^button-name: /))
    expect(await axeViolations(page)).toContainEqual(expect.stringMatching(/^button-name: /))
  })

  // The helper's own rules each need a case that fails without them: the contrast rule, the WCAG 2.2 target-size rule (only the
  // `wcag22aa` tag holds it), and an undecided contrast result, which axe files as incomplete rather than as a violation.
  test('finds low-contrast text planted in the page', async ({ page }) => {
    await start(page)
    await page.evaluate(() => {
      const p = document.createElement('p')
      p.id = 'planted-contrast'
      p.style.cssText = 'color:#bbb;background:#fff'
      p.textContent = 'Pale grey words on white'
      document.body.append(p)
    })
    expect(await axeViolations(page)).toContainEqual(expect.stringMatching(/^color-contrast.*#planted-contrast/))
  })

  test('finds two named buttons under 24 px side by side (WCAG 2.2 target size)', async ({ page }) => {
    await start(page)
    await page.evaluate(() => {
      const box = document.createElement('div')
      box.id = 'planted-targets'
      box.style.cssText = 'position:fixed;top:0;left:0;z-index:99;background:#fff'
      for (const label of ['Tiny one', 'Tiny two']) {
        const b = document.createElement('button')
        b.setAttribute('aria-label', label)
        b.style.cssText =
          'display:inline-block;width:10px;height:10px;min-width:0;padding:0;margin:0;border:1px solid #000'
        box.append(b)
      }
      document.body.append(box)
    })
    expect(await axeViolations(page)).toContainEqual(expect.stringMatching(/^target-size: .*Tiny one/))
  })

  test('counts a contrast result axe cannot decide as a failure, not a pass', async ({ page }) => {
    await start(page)
    await page.evaluate(() => {
      const p = document.createElement('p')
      p.id = 'planted-undecided'
      p.style.cssText = 'color:#000;background-image:linear-gradient(90deg,#000,#fff)'
      p.textContent = 'Words over a gradient'
      document.body.append(p)
    })
    expect(await axeViolations(page)).toContainEqual(expect.stringMatching(/^color-contrast.*#planted-undecided/))
  })

  // Scanned paused: while it plays the sausages move, and axe reads the color behind one where it is drawn, so a contrast
  // result would be about the frame, not the page. The pause is a state a player meets, with its own overlay.
  test('reports no violations with Sausage Catch paused', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('region', { name: 'Mini-game host check' })).toBeVisible(POLL)
    await page.getByRole('button', { name: 'Open Sausage Catch (rewards off)', exact: true }).focus()
    await page.keyboard.press('Enter')
    const host = page.getByRole('region', { name: 'Mini-game', exact: true })
    await expect(host).toBeVisible()
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await expect(host.getByRole('group', { name: 'Paused' })).toBeVisible()
    expect(await axeViolations(page)).toEqual([])
  })
})
