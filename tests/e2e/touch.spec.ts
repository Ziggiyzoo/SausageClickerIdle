import { test, expect } from '@playwright/test'
import type { CDPSession, Page } from '@playwright/test'
import { config } from '../../src/data/index.ts'

// Issue #131 in a real browser: taps on Click Grill Master, sent as raw touches through the DevTools protocol so two fingers
// can overlap. A browser sends no `click` for a tap that overlaps another finger, so the button counts a touch on its own
// lift. Playwright's `tap()` cannot hold one finger down while another lands, hence the protocol, which only Chromium has.
type Probe = { clicks: number }
type Point = { x: number; y: number; id: number }
const POLL = { timeout: 15_000 }
const NAME = 'Click Grill Master'
// Lifts this far apart stay under CLICK_CAP (15 a second), so every one of them is owed a count.
const GAP_MS = 1000 / config.balance.CLICK_CAP + 40

const clicks = async (page: Page) =>
  (await page.evaluate(() => (window as unknown as { __sausageProbe: () => Probe }).__sausageProbe())).clicks

const setUp = async (page: Page) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Debug panel' })).toBeVisible(POLL)
  const button = page.getByRole('button', { name: NAME })
  await expect(button).toBeVisible()
  const box = (await button.boundingBox())!
  const y = box.y + box.height / 2
  const left: Point = { x: box.x + box.width * 0.25, y, id: 1 }
  const right: Point = { x: box.x + box.width * 0.75, y, id: 2 }
  const bottom = box.y + box.height
  const edge: Point = { x: box.x + box.width / 2, y: bottom - 3, id: 1 }
  const offEdge: Point = { ...edge, y: bottom + 6 }
  const cdp = await page.context().newCDPSession(page)
  return { cdp, button, left, right, edge, offEdge }
}

const touch = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', points: Point[]) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })

// Alternating thumbs, each landing before the other lifts: `lifts` taps in all, `gapMs` between lifts. With `spread`, the two
// thumbs move that far apart while both are down, as a pinch's fingers do.
const alternate = async (
  page: Page,
  cdp: CDPSession,
  left: Point,
  right: Point,
  lifts: number,
  gapMs: number,
  spread = 0,
) => {
  await touch(cdp, 'touchStart', [left])
  let down = left
  let other = right
  for (let i = 0; i < lifts - 1; i++) {
    await touch(cdp, 'touchStart', [down, other])
    const away = Math.sign(other.x - down.x) * (spread / 2)
    const landed = { ...other, x: other.x + away }
    if (spread > 0) await touch(cdp, 'touchMove', [{ ...down, x: down.x - away }, landed])
    await touch(cdp, 'touchEnd', [landed])
    if (gapMs > 0) await page.waitForTimeout(gapMs)
    ;[down, other] = [landed, down.id === left.id ? left : right]
  }
  await touch(cdp, 'touchEnd', [])
}

// Replays, with synthetic events, sequences the protocol cannot send: a stylus, or touches from a browser with touch events
// off. Each event goes to the button in the order a browser sends them, and the `click` is left out when the `touchend` before
// it was cancelled, as a browser does.
type Step = 'pointerdown' | 'pointerup' | 'touchstart' | 'touchend' | 'click'
const replay = (page: Page, pointerType: 'touch' | 'pen', steps: Step[]) =>
  page.getByRole('button', { name: NAME }).evaluate(
    (button, { pointerType, steps }) => {
      const box = button.getBoundingClientRect()
      const at = {
        clientX: box.left + box.width / 2,
        clientY: box.top + box.height / 2,
        bubbles: true,
        cancelable: true,
      }
      let clickCancelled = false
      for (const step of steps) {
        if (step === 'pointerdown' || step === 'pointerup')
          button.dispatchEvent(new PointerEvent(step, { ...at, pointerType, pointerId: 7, isPrimary: true }))
        else if (step === 'touchstart' || step === 'touchend') {
          const event = new TouchEvent(step, { bubbles: true, cancelable: true })
          button.dispatchEvent(event)
          if (step === 'touchend') clickCancelled = event.defaultPrevented
        } else if (!clickCancelled) button.dispatchEvent(new MouseEvent('click', { ...at, detail: 1 }))
      }
    },
    { pointerType, steps },
  )

test.describe('touch taps on Click Grill Master (issue #131)', () => {
  test.skip(
    ({ hasTouch, browserName }) => !hasTouch || browserName !== 'chromium',
    'raw touches need a touch screen and the DevTools protocol: the portrait-phone project',
  )

  test('overlapping two-thumb taps each count', async ({ page }) => {
    const { cdp, left, right } = await setUp(page)
    const before = await clicks(page)
    await alternate(page, cdp, left, right, 10, GAP_MS)
    await expect.poll(() => clicks(page), POLL).toBe(before + 10)
  })

  // Two thumbs that move apart while both are down are a pinch, which cancels both touches if the button allows it.
  test('overlapping taps whose thumbs spread apart each count, and are never a pinch', async ({ page }) => {
    const { cdp, left, right } = await setUp(page)
    const before = await clicks(page)
    await alternate(page, cdp, left, right, 10, GAP_MS, 30)
    await expect.poll(() => clicks(page), POLL).toBe(before + 10)
  })

  // Five fingers lift in one protocol message, so the five lifts are handled in one task, with no time for the bucket to
  // refill: only its CLICK_BURST tokens can pay, and the last lift is refused. Alternating taps are paced by the protocol's
  // round trips instead, so a slow runner could keep them under the cap.
  test('taps over the cap still meet the core cap and say so', async ({ page }) => {
    const { cdp, left, right } = await setUp(page)
    const fingers = [0.1, 0.3, 0.5, 0.7, 0.9].map((f, i): Point => ({
      x: left.x + (right.x - left.x) * f,
      y: left.y,
      id: i + 1,
    }))
    const before = await clicks(page)
    await touch(cdp, 'touchStart', fingers)
    await touch(cdp, 'touchEnd', [])
    await expect(page.getByText('Too fast: that click did not count.')).toBeVisible()
    expect((await clicks(page)) - before).toBe(config.balance.CLICK_BURST)
  })

  test('a lone tap counts once, not again through the click that follows it', async ({ page }) => {
    const { cdp, left } = await setUp(page)
    const before = await clicks(page)
    await touch(cdp, 'touchStart', [left])
    await touch(cdp, 'touchEnd', [])
    await expect.poll(() => clicks(page), POLL).toBe(before + 1)
    await page.waitForTimeout(500)
    expect(await clicks(page)).toBe(before + 1)
  })

  test('a lone tap moves focus to the button, as any tap on a button does', async ({ page }) => {
    const { cdp, button } = await setUp(page)
    const tapOn = async (target: typeof button) => {
      await target.scrollIntoViewIfNeeded()
      const box = (await target.boundingBox())!
      await touch(cdp, 'touchStart', [{ x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 }])
      await touch(cdp, 'touchEnd', [])
    }
    const field = page.getByLabel('Seconds')
    await tapOn(field)
    await expect(field).toBeFocused()
    await tapOn(button)
    await expect(button).toBeFocused()
  })

  // The slide stays inside the browser's touch slop: a longer one starts a pan, and a slide this short still earns the native
  // `click`, which must not count either.
  test('a touch that slides off the button before it lifts counts nothing (WCAG 2.5.2)', async ({ page }) => {
    const { cdp, edge, offEdge } = await setUp(page)
    const before = await clicks(page)
    await touch(cdp, 'touchStart', [edge])
    await touch(cdp, 'touchMove', [offEdge])
    await touch(cdp, 'touchEnd', [])
    await page.waitForTimeout(500)
    expect(await clicks(page)).toBe(before)
  })

  test('a touch that pans along the button counts nothing, though it lifts over it', async ({ page }) => {
    const { cdp, left, right } = await setUp(page)
    const before = await clicks(page)
    await touch(cdp, 'touchStart', [left])
    await touch(cdp, 'touchMove', [{ ...right, id: left.id }])
    await touch(cdp, 'touchEnd', [])
    await page.waitForTimeout(500)
    expect(await clicks(page)).toBe(before)
  })

  test('a touch the system cancels counts nothing', async ({ page }) => {
    const { cdp, left } = await setUp(page)
    const before = await clicks(page)
    await touch(cdp, 'touchStart', [left])
    await touch(cdp, 'touchCancel', [])
    await page.waitForTimeout(500)
    expect(await clicks(page)).toBe(before)
  })

  // Overlapping taps earn no `click`, so the last of them is still the button's latest press when the key comes.
  test('a key press after overlapping taps still counts', async ({ page }) => {
    const { cdp, button, left, right } = await setUp(page)
    await alternate(page, cdp, left, right, 2, GAP_MS)
    await expect(button).toBeFocused()
    await page.waitForTimeout(GAP_MS)
    const before = await clicks(page)
    await page.keyboard.press('Enter')
    await expect.poll(() => clicks(page), POLL).toBe(before + 1)
  })

  test('a pen tap counts once, through its click', async ({ page }) => {
    const { cdp, left } = await setUp(page)
    const before = await clicks(page)
    const pen = { x: left.x, y: left.y, button: 'left', clickCount: 1, pointerType: 'pen' } as const
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...pen })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...pen })
    await expect.poll(() => clicks(page), POLL).toBe(before + 1)
    await page.waitForTimeout(500)
    expect(await clicks(page)).toBe(before + 1)
  })

  test('a stylus that also sends touch events (iPad, Android) counts once', async ({ page }) => {
    await setUp(page)
    const before = await clicks(page)
    await replay(page, 'pen', ['pointerdown', 'touchstart', 'pointerup', 'touchend', 'click'])
    expect(await clicks(page)).toBe(before + 1)
  })

  test('a touch tap in a browser with touch events off counts once', async ({ page }) => {
    await setUp(page)
    const before = await clicks(page)
    await replay(page, 'touch', ['pointerdown', 'pointerup', 'click'])
    expect(await clicks(page)).toBe(before + 1)
  })

  // Chromium never double-tap-zooms this page, whatever the value, so the computed value is the check that can fail.
  test('the button is never read as a double-tap zoom or a pinch', async ({ page }) => {
    const { button } = await setUp(page)
    expect(await button.evaluate((element) => getComputedStyle(element).touchAction)).toBe('pan-x pan-y')
  })
})
