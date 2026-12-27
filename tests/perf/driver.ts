// The page side of `npm run perf` (Story 10.8): samples `requestAnimationFrame` intervals, times the first load, and plays the
// game the way an active player does, through the screen's own controls (real click handlers, real key handlers), so the run
// measures the production build with no hook in it. `installDriver` is serialized into the page by `addInitScript`, so it uses
// nothing outside itself.
import type { Window as FrameWindow } from './frame-stats.ts'

export type DriverStats = {
  clicks: number
  buys: number
  moveOns: number
  freeRewardsTaken: number
  sausageCatchOpened: number
  sausageCatchKeys: number
  tabSwitches: number
  dialogsClosed: number
  // Ticks on which a dialog or a mini-game was open and the driver found nothing to press.
  idleTicks: number
  ticks: number
}

export type DriverResult = {
  timestamps: number[]
  miniGameWindows: FrameWindow[]
  stats: DriverStats
  longTasks: { count: number; maxMs: number; totalMs: number; worst: { startMs: number; ms: number }[] }
  // What the driver did that is not a plain click, with the time (performance.now()), to match a stall to an action.
  events: { t: number; kind: string }[]
  visibility: string
  // The page was not visible at some moment while sampling; the frames of a hidden page are not a measure.
  everHidden: boolean
  // More frames came than the buffer holds, so the later ones were dropped.
  overflowed: boolean
  // Cash as the page shows it, so the report says the session did play.
  screen: { cash: string }
}

export type PerfHandle = {
  readyAt: () => number | null
  loadEnd: () => number | null
  start: () => void
  heartbeat: () => { frames: number; stats: DriverStats }
  stop: () => DriverResult
}

declare global {
  interface Window {
    __perf?: PerfHandle
  }
}

export function installDriver(): void {
  const MAX_FRAMES = 1 << 20
  const frames = new Float64Array(MAX_FRAMES)
  let frameCount = 0
  let overflowed = false
  let everHidden = false
  let sampling = false
  let readyAt: number | null = null
  const windows: FrameWindow[] = []
  let open: { from: number; to: number } | null = null
  const stats: DriverStats = {
    clicks: 0,
    buys: 0,
    moveOns: 0,
    freeRewardsTaken: 0,
    sausageCatchOpened: 0,
    sausageCatchKeys: 0,
    tabSwitches: 0,
    dialogsClosed: 0,
    idleTicks: 0,
    ticks: 0,
  }
  const longTasks = { count: 0, maxMs: 0, totalMs: 0 }
  const longList: { startMs: number; ms: number }[] = []
  const events: { t: number; kind: string }[] = []
  const note = (kind: string) => {
    if (events.length < 5000) events.push({ t: performance.now(), kind })
  }
  try {
    new PerformanceObserver((list) => {
      if (!sampling) return
      for (const entry of list.getEntries()) {
        longTasks.count++
        longTasks.totalMs += entry.duration
        longTasks.maxMs = Math.max(longTasks.maxMs, entry.duration)
        if (longList.length < 5000) longList.push({ startMs: entry.startTime, ms: entry.duration })
      }
    }).observe({ type: 'longtask', buffered: false })
  } catch {
    // A browser without long task entries reports zero of them.
  }

  // Stamped in the frame after the button is seen in the DOM, so it is the time of a draw and not of an insertion.
  let readyQueued = false
  const watchReady = () => {
    if (readyAt !== null || readyQueued) return
    const found = [...document.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Click Grill Master')
    if (!found) return
    readyQueued = true
    requestAnimationFrame(() => {
      readyAt = performance.now()
    })
  }
  new MutationObserver(watchReady).observe(document, { childList: true, subtree: true, characterData: true })
  document.addEventListener('visibilitychange', () => {
    if (sampling && document.visibilityState !== 'visible') everHidden = true
  })

  const frame = (t: number) => {
    if (sampling) {
      if (frameCount < MAX_FRAMES) frames[frameCount++] = t
      else overflowed = true
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)

  const name = (b: Element) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim()
  const buttonIn = (root: ParentNode, pattern: RegExp) =>
    [...root.querySelectorAll('button')].find((b) => pattern.test(name(b)) && !b.disabled)
  let tick = 0
  let awaySince = -1
  let lastLook = 0
  let keyTurn = 0
  const KEYS = ['ArrowLeft', 'ArrowRight', ' ', 'ArrowRight', 'ArrowLeft']

  const play = () => {
    tick++
    stats.ticks++
    const now = performance.now()
    const game = document.querySelector('section[aria-label="Mini-game"]')
    if (game !== null) {
      if (open === null) {
        open = { from: now, to: now }
        stats.sausageCatchOpened++
        note('open Sausage Catch')
      }
      open.to = now
      const resume = buttonIn(game, /^Resume$/)
      const claim = buttonIn(game, /^Claim reward$/)
      const close = buttonIn(game, /^Close mini-game$/)
      const area = game.querySelector<HTMLElement>('[aria-label^="Play area"]')
      if (resume !== undefined) resume.click()
      else if (area !== null) {
        if (document.activeElement !== area) area.focus()
        area.dispatchEvent(
          new KeyboardEvent('keydown', { key: KEYS[keyTurn++ % KEYS.length]!, bubbles: true, cancelable: true }),
        )
        stats.sausageCatchKeys++
      } else if (claim !== undefined) claim.click()
      else if (close !== undefined) close.click()
      else stats.idleTicks++
      return
    }
    if (open !== null) {
      windows.push(open)
      open = null
    }

    const dialog = document.querySelector('[role="dialog"]')
    if (dialog !== null) {
      const sausageCatch = buttonIn(dialog, /^Play Sausage Catch/)
      const leave = buttonIn(dialog, /^(Close|Keep playing)/)
      // The first offer is played (the welcome-back bonus); one that is refused, or comes again, is closed.
      if (sausageCatch !== undefined && stats.sausageCatchOpened === 0) {
        note('open Sausage Catch offer')
        sausageCatch.click()
      } else if (leave !== undefined) {
        leave.click()
        stats.dialogsClosed++
      } else stats.idleTicks++
      return
    }

    const customer = document.querySelector('section[aria-label="Customer"]')
    if (customer !== null) {
      const big = buttonIn(customer, /^Play Sausage Catch for a bigger reward/)
      const blocked = customer.querySelector('#customer-cooldown') !== null
      const opener = [...customer.querySelectorAll('button')].find((b) => b.getAttribute('aria-expanded') === 'false')
      const take = buttonIn(customer, /^Take the free reward/)
      if (big !== undefined && !blocked) {
        note('open Sausage Catch for a customer')
        big.click()
      } else if (opener !== undefined && !blocked && tick % 2 === 0) {
        note('open a customer offer')
        opener.click()
      } else if (take !== undefined) {
        take.click()
        note('take free reward')
        stats.freeRewardsTaken++
      }
    }

    const moveOn = buttonIn(document, /^Move on/)
    if (moveOn !== undefined) {
      moveOn.click()
      note('move on')
      stats.moveOns++
    }

    const grill = document.querySelector<HTMLButtonElement>('.click-button')
    if (grill !== null && !grill.disabled) {
      grill.click()
      stats.clicks++
    }

    // A second apart: the last affordable Buy button in the page's order.
    if (tick % 10 === 0) {
      const affordable = [...document.querySelectorAll('button')].filter(
        (b) => /^Buy /.test(name(b)) && !(b.getAttribute('aria-describedby') ?? '').includes('short-'),
      )
      const dearest = affordable[affordable.length - 1]
      if (dearest !== undefined) {
        dearest.click()
        note('buy')
        stats.buys++
      }
    }

    // Every half minute a look at another tab for five seconds, then back to the Map, where the equipment is. Counted from the
    // switch, not from a fixed tick, because a tick that returned early (a dialog, a mini-game) must not leave the page away.
    const tabs = [...document.querySelectorAll<HTMLElement>('[role="tab"]')]
    if (tabs.length > 1) {
      if (awaySince >= 0 && tick - awaySince >= 50) {
        tabs[0]?.click()
        note('back to Map')
        awaySince = -1
      } else if (awaySince < 0 && tick - lastLook >= 300) {
        tabs[1 + (stats.tabSwitches % (tabs.length - 1))]?.click()
        note('open tab')
        stats.tabSwitches++
        awaySince = tick
        lastLook = tick
      }
    }
  }

  let timer: ReturnType<typeof setInterval> | undefined
  window.__perf = {
    readyAt: () => readyAt,
    loadEnd: () => {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
      return nav !== undefined && nav.loadEventEnd > 0 ? nav.loadEventEnd : null
    },
    start: () => {
      frameCount = 0
      everHidden = document.visibilityState !== 'visible'
      sampling = true
      timer = setInterval(play, 100)
    },
    heartbeat: () => ({ frames: frameCount, stats: { ...stats } }),
    stop: () => {
      sampling = false
      clearInterval(timer)
      if (open !== null) windows.push(open)
      return {
        timestamps: Array.from(frames.subarray(0, frameCount)),
        miniGameWindows: windows,
        stats: { ...stats },
        longTasks: { ...longTasks, worst: [...longList].sort((a, b) => b.ms - a.ms).slice(0, 8) },
        events,
        visibility: document.visibilityState,
        everHidden: everHidden || document.visibilityState !== 'visible',
        overflowed,
        screen: { cash: /Cash £[^\n]*/.exec(document.body.innerText)?.[0] ?? '' },
      }
    },
  }
}
