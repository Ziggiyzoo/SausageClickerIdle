import { createCore } from '../../../src/core/index.ts'
import type { GameState } from '../../../src/core/index.ts'
import { config } from '../../../src/data/index.ts'

// A mid-game save last seen `seconds` before `now`, for the browser cases that return after an absence (Story 10.8: the 8 hour
// catch-up in tests/e2e/catch-up.spec.ts, and the same case under CPU throttle and the active session in tests/perf).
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
// Income, shares and a rival to work through, so the settle does real work.
export const MID_GAME: Partial<GameState> = { owned: { [bun]: 40 }, conquered: [record(0), record(1)], location: 2 }

export const saveAway = (seconds: number, now: number, patch: Partial<GameState> = MID_GAME): string =>
  core.save.encode(
    { ...core.initialState(1), ...patch },
    { gameVersion: '0.0.0', savedAt: now - seconds * 1000, highWater: now - seconds * 1000 },
  )

// What the core says an absence of `seconds` credits, which the Welcome back dialog must repeat.
export const awaySummary = (seconds: number, now: number, patch: Partial<GameState> = MID_GAME) =>
  core.settleOffline(core.save.decode(saveAway(seconds, now, patch)).state, seconds).summary

declare global {
  interface Window {
    __welcomeShownAt?: number
  }
}

// Serialized into the page by `addInitScript`: `performance.now()` counts from the start of the navigation, so the time of the
// frame after the Welcome back dialog first exists is the whole cost of getting there. The page is watched from the first
// script, before anything draws.
export function watchWelcomeBack(): void {
  let queued = false
  const seen = () => {
    if (window.__welcomeShownAt !== undefined || queued) return
    // Any dialog: the end-of-slice one can sit before it in the page.
    for (const dialog of document.querySelectorAll('[role="dialog"]')) {
      if (!/Welcome back/.test(dialog.textContent ?? '')) continue
      // The stamp is taken in the next frame, so it is the time of a draw and not of the insertion.
      queued = true
      requestAnimationFrame(() => {
        window.__welcomeShownAt = performance.now()
      })
      return
    }
  }
  new MutationObserver(seen).observe(document, { childList: true, subtree: true, characterData: true })
}

// Serialized into the page by `addInitScript`: stores the save once per tab, so a reload keeps the game it made.
export function seedSave(text: string): void {
  if (sessionStorage.getItem('sc-e2e-seeded') !== null) return
  sessionStorage.setItem('sc-e2e-seeded', '1')
  localStorage.setItem('sc:save:current', text)
}
