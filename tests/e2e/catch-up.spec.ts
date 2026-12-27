import { test, expect } from '@playwright/test'
import { format } from '../../src/ui/format/index.ts'
import { judgeCatchUp } from '../perf/frame-stats.ts'
import { awaySummary, saveAway, seedSave, watchWelcomeBack } from './support/absence.ts'

// Story 10.8, AC 3: an 8 hour absence settled in the browser, within the catch-up target (GDD D14, architecture 7.4: under 1 s).
// The wall clock is fixed and the save was last seen 8 hours before it, as in welcome-back.spec.ts, so the page settles exactly
// 8 hours on boot. The core's own cost is pinned in src/sim/offline-benchmark.test.ts (Story 6.1); this is the whole page: the
// scripts, the boot, the settle and the first draw of the Welcome back dialog. `npm run perf` repeats it under 4x CPU throttle.
const NOW = Date.UTC(2026, 11, 27, 12, 0, 0)
const HOUR = 3600

test('an 8 hour absence is settled and the Welcome back dialog is up within a second of the page starting', async ({
  page,
}) => {
  const away = awaySummary(8 * HOUR, NOW)
  await page.clock.setFixedTime(new Date(NOW))
  await page.addInitScript(seedSave, saveAway(8 * HOUR, NOW))
  await page.addInitScript(watchWelcomeBack)
  await page.goto('/')
  const welcome = page.getByRole('dialog', { name: 'Welcome back' })
  await expect(welcome).toBeVisible()

  const items = welcome.getByRole('listitem')
  await expect(items.nth(0)).toHaveText('You were away 8 hours.')
  await expect(items.nth(1)).toHaveText('Time credited: 8 hours.')
  await expect(items.nth(3)).toHaveText(`Cash earned: ${format(away.cashEarned, { numberFormat: 'named' })}.`)
  expect(away.creditedSeconds).toBe(8 * HOUR)

  await page.waitForFunction(() => window.__welcomeShownAt !== undefined)
  const shownAt = await page.evaluate(() => window.__welcomeShownAt)
  expect(shownAt, 'the observer never saw the dialog').toBeDefined()
  expect(shownAt!).toBeGreaterThan(0)
  test.info().annotations.push({ type: 'dialog shown at (ms from navigation start)', description: shownAt!.toFixed(0) })
  expect(judgeCatchUp(shownAt!).pass, `${shownAt!.toFixed(0)} ms`).toBe(true)
})
