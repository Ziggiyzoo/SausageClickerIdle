import { mkdirSync, writeFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import type { Browser, BrowserContext, Page } from '@playwright/test'
import { awaySummary, saveAway, seedSave, watchWelcomeBack } from '../e2e/support/absence.ts'
import { installDriver } from './driver.ts'
import type { DriverResult } from './driver.ts'
import {
  CATCH_UP_LIMIT_MS,
  frameStats,
  intervalsOf,
  judgeFrames,
  judgeLoads,
  renderReport,
  reportPasses,
  splitByWindows,
  worstFrames,
} from './frame-stats.ts'
import type { Report } from './frame-stats.ts'
import { CPU_THROTTLE_RATE, SLOW_4G } from './profile.ts'

// Story 10.8 / architecture 7.4 / GDD D14: the production build under 4x CPU and Slow 4G, in desktop Chromium as the proxy for
// the owner's iPhone SE. Run it with `npm run perf`; PERF_SESSION_SECONDS shortens the session for a smoke run.
const SESSION_MS = Number(process.env.PERF_SESSION_SECONDS ?? 600) * 1000
const FULL_MS = 600_000
const LOADS = 3
const REPORT_DIR = 'reports'

const throttle = async (context: BrowserContext, page: Page, network: boolean) => {
  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE_RATE })
  if (network) {
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', { ...SLOW_4G })
  }
}

// The first load is complete when the page's `load` event has finished and the Click Grill Master button is in the DOM: the
// game can be played. Measured in the page, from the start of the navigation (`performance.now()`), so it includes the network.
const loadedAt = async (page: Page): Promise<number> => {
  await page.waitForFunction(() => window.__perf?.readyAt() != null && window.__perf?.loadEnd() != null, null, {
    timeout: 60_000,
  })
  return page.evaluate(() => Math.max(window.__perf!.readyAt()!, window.__perf!.loadEnd()!))
}

// A new context is a cold start: no cache, no storage, and the server sends no-store.
const coldLoad = async (browser: Browser): Promise<number> => {
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    await throttle(context, page, true)
    await page.addInitScript(installDriver)
    await page.goto('/')
    const ms = await loadedAt(page)
    await expectProduction(page)
    return ms
  } finally {
    await context.close()
  }
}

// ASVS 13.4.2 and 15.2.3: what is measured is the production build, with no debug panel, strip or probe in it. A debug build
// does carry all three: debug.spec.ts and runtime.spec.ts (the e2e build) assert each, so these absences are not vacuous.
const expectProduction = async (page: Page) => {
  expect(await page.evaluate(() => typeof (window as unknown as { __sausageProbe?: unknown }).__sausageProbe)).toBe(
    'undefined',
  )
  await expect(page.getByText('DEBUG BUILD')).toHaveCount(0)
  await expect(page.locator('[data-sc-debug-panel]')).toHaveCount(0)
}

const catchUp = async (browser: Browser): Promise<number> => {
  const now = Date.UTC(2026, 11, 27, 12, 0, 0)
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    // CPU only: the Welcome back dialog is the settle and the first draw, and the network is the load test's concern.
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE_RATE })
    expect(awaySummary(8 * 3600, now).creditedSeconds).toBe(8 * 3600)
    await page.clock.setFixedTime(new Date(now))
    await page.addInitScript(seedSave, saveAway(8 * 3600, now))
    await page.addInitScript(watchWelcomeBack)
    await page.goto('/')
    await expect(page.getByRole('dialog', { name: 'Welcome back' })).toBeVisible()
    const shownAt = await page.evaluate(() => window.__welcomeShownAt)
    expect(shownAt, 'the observer never saw the dialog').toBeDefined()
    return shownAt!
  } finally {
    await context.close()
  }
}

test('the production build holds 60 fps for the session and loads in 3 s under 4x CPU and Slow 4G', async ({
  browser,
}) => {
  const notes: string[] = [
    `Chromium ${browser.version()}; 375 x 667 at 2x, touch; ${CPU_THROTTLE_RATE}x CPU; Slow 4G (${SLOW_4G.downloadThroughput} B/s down, ${SLOW_4G.uploadThroughput} B/s up, ${SLOW_4G.latency} ms latency); served gzip-compressed with no cache.`,
  ]
  const loadsMs: number[] = []
  let result: DriverResult | undefined
  let frames: Report['frames'] | undefined
  let miniGameFrames: Report['miniGameFrames']
  let catchUpMs: number | null = null
  let measuredMs = 0
  let failure: unknown
  let sessionContext: BrowserContext | undefined

  try {
    for (let i = 0; i < LOADS; i++) loadsMs.push(await coldLoad(browser))
    console.log(`first loads: ${loadsMs.map((ms) => ms.toFixed(0)).join(', ')} ms`)

    catchUpMs = await catchUp(browser)
    console.log(`8 hour catch-up under ${CPU_THROTTLE_RATE}x CPU: ${catchUpMs.toFixed(0)} ms`)

    // The session: a returning player two hours after leaving, so the Welcome back offer and Sausage Catch are in it.
    const context = (sessionContext = await browser.newContext())
    const page = await context.newPage()
    await throttle(context, page, true)
    await page.addInitScript(seedSave, saveAway(2 * 3600, Date.now()))
    await page.addInitScript(installDriver)
    await page.goto('/')
    loadsMs.push(await loadedAt(page))
    await expectProduction(page)
    await page.evaluate(() => window.__perf!.start())
    const started = Date.now()
    while (Date.now() - started < SESSION_MS) {
      await page.waitForTimeout(Math.min(30_000, SESSION_MS - (Date.now() - started)))
      const beat = await page.evaluate(() => window.__perf!.heartbeat())
      console.log(
        `${Math.round((Date.now() - started) / 1000)} s: ${beat.frames} frames, ${JSON.stringify(beat.stats)}`,
      )
    }
    const durationMs = Date.now() - started
    measuredMs = durationMs
    result = await page.evaluate(() => window.__perf!.stop())
    await context.close()
    sessionContext = undefined

    frames = judgeFrames(intervalsOf(result.timestamps), { durationMs })
    const split = splitByWindows(result.timestamps, result.miniGameWindows)
    if (split.inside.length > 0) miniGameFrames = frameStats(split.inside)
    notes.push(
      `Player: ${JSON.stringify(result.stats)} (${result.stats.ticks} driver ticks ran of ${Math.round(durationMs / 100)} a 100 ms timer would give, so a throttled page that fell behind shows here); the page showed "${result.screen.cash}" at the end; page visibility ${result.visibility}.`,
      `Long tasks (50 ms or more): ${result.longTasks.count}, longest ${result.longTasks.maxMs.toFixed(0)} ms, ${result.longTasks.totalMs.toFixed(0)} ms in all.`,
      // Seconds into the page, and what the driver had just done: autosave, a rival event or a purchase show up here.
      `Worst long tasks (s into the page, ms, driver actions within the second before): ${result.longTasks.worst
        .map((w) => {
          const near = [
            ...new Set(
              result!.events.filter((e) => e.t <= w.startMs + w.ms && e.t >= w.startMs - 1000).map((e) => e.kind),
            ),
          ]
          return `${(w.startMs / 1000).toFixed(1)} s ${w.ms.toFixed(0)} ms [${near.join(', ') || 'none'}]`
        })
        .join('; ')}.`,
      `Worst frames (s into the page, ms): ${worstFrames(result.timestamps, 8)
        .map((w) => `${(w.atMs / 1000).toFixed(1)} s ${w.ms.toFixed(0)} ms`)
        .join('; ')}.`,
    )
    expect(result.visibility).toBe('visible')
    // The driver must have played for most of the session (half the ticks, a tenth of a second each, a click or a key), or a page
    // that stopped answering would pass the frame share by sitting still.
    const played = result.stats.clicks + result.stats.sausageCatchKeys
    expect(played, 'the driver played for under half the session').toBeGreaterThanOrEqual(durationMs / 100 / 2)
    expect(result.stats.idleTicks, 'the driver was stuck on a dialog or mini-game').toBeLessThanOrEqual(
      result.stats.ticks / 10,
    )
  } catch (error) {
    failure = error
    // The throttled session page would otherwise keep playing while the report is written.
    await sessionContext?.close().catch(() => undefined)
  }

  {
    const loads = judgeLoads(loadsMs)
    const report: Report = {
      full: SESSION_MS >= FULL_MS,
      durationMs: measuredMs,
      frames: frames ?? { pass: false, reasons: ['the session did not finish'], stats: frameStats([]) },
      ...(miniGameFrames === undefined ? {} : { miniGameFrames }),
      loads,
      catchUp: catchUpMs === null ? null : { ms: catchUpMs, pass: catchUpMs < CATCH_UP_LIMIT_MS },
      notes: failure === undefined ? notes : [...notes, `The run stopped early: ${String(failure)}`],
    }
    mkdirSync(REPORT_DIR, { recursive: true })
    writeFileSync(`${REPORT_DIR}/perf.json`, JSON.stringify(report, null, 2) + '\n')
    writeFileSync(`${REPORT_DIR}/perf.md`, renderReport(report))
    console.log(renderReport(report))
    if (failure !== undefined) throw failure
    expect(reportPasses(report), 'see reports/perf.md').toBe(true)
  }
})
