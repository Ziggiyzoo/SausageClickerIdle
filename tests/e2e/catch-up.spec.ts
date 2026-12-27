import { test, expect } from '@playwright/test'
import { createCore } from '../../src/core/index.ts'
import type { GameState } from '../../src/core/index.ts'
import { config } from '../../src/data/index.ts'
import { format } from '../../src/ui/format/index.ts'

// Story 10.8, AC 3: an 8 hour absence settled in the browser, within the catch-up target (GDD D14, architecture 7.4: under 1 s).
// The wall clock is fixed and the save was last seen 8 hours before it, as in welcome-back.spec.ts, so the page settles exactly
// 8 hours on boot. The core's own cost is pinned in src/sim/offline-benchmark.test.ts (Story 6.1); this is the whole page: the
// scripts, the boot, the settle and the first draw of the Welcome back dialog.
const NOW = Date.UTC(2026, 11, 27, 12, 0, 0)
const HOUR = 3600
const CATCH_UP_LIMIT_MS = 1000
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
// A mid-game save, so the settle has income, shares and a rival to work through.
const midGame: Partial<GameState> = { owned: { [bun]: 40 }, conquered: [record(0), record(1)], location: 2 }
const saveOf = (patch: Partial<GameState>, seconds: number) =>
  core.save.encode(
    { ...core.initialState(1), ...patch },
    { gameVersion: '0.0.0', savedAt: NOW - seconds * 1000, highWater: NOW - seconds * 1000 },
  )

declare global {
  interface Window {
    __welcomeShownAt?: number
  }
}

test('an 8 hour absence is settled and the Welcome back dialog is up within a second of the page starting', async ({
  page,
}) => {
  const away = core.settleOffline(core.save.decode(saveOf(midGame, 8 * HOUR)).state, 8 * HOUR).summary
  await page.clock.setFixedTime(new Date(NOW))
  await page.addInitScript(
    (text: string) => {
      if (sessionStorage.getItem('sc-e2e-seeded') !== null) return
      sessionStorage.setItem('sc-e2e-seeded', '1')
      localStorage.setItem('sc:save:current', text)
    },
    saveOf(midGame, 8 * HOUR),
  )
  // `performance.now()` counts from the start of the navigation, so the time at which the dialog first exists is the whole cost
  // of getting there. The page is watched from the first script, before anything draws.
  await page.addInitScript(() => {
    const seen = () => {
      if (window.__welcomeShownAt !== undefined) return
      const dialog = document.querySelector('[role="dialog"]')
      if (dialog !== null && /Welcome back/.test(dialog.textContent ?? '')) window.__welcomeShownAt = performance.now()
    }
    new MutationObserver(seen).observe(document, { childList: true, subtree: true })
  })
  await page.goto('/')
  const welcome = page.getByRole('dialog', { name: 'Welcome back' })
  await expect(welcome).toBeVisible()

  const items = welcome.getByRole('listitem')
  await expect(items.nth(0)).toHaveText('You were away 8 hours.')
  await expect(items.nth(1)).toHaveText('Time credited: 8 hours.')
  await expect(items.nth(3)).toHaveText(`Cash earned: ${format(away.cashEarned, { numberFormat: 'named' })}.`)
  expect(away.creditedSeconds).toBe(8 * HOUR)

  const shownAt = await page.evaluate(() => window.__welcomeShownAt)
  expect(shownAt, 'the observer never saw the dialog').toBeDefined()
  expect(shownAt!).toBeGreaterThan(0)
  test.info().annotations.push({ type: 'dialog shown at (ms from navigation start)', description: shownAt!.toFixed(0) })
  expect(shownAt!).toBeLessThan(CATCH_UP_LIMIT_MS)
})
