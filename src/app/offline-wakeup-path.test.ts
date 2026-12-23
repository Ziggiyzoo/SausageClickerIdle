// Epic 6 retro item 46: the nightly `longAbsence` profile takes its absence through the harness driver (a direct
// `settleOffline`), while a player's absence goes through the runtime's wake-up (hidden stamp, wall gap, welcome-back
// queue). This drives the same absence down both routes on the shipped config and requires the same result. Lives in
// app/ for the same reason as runtime.test.ts: runtime may not import platform.
import { describe, expect, it, vi } from 'vitest'
import { createCore } from '../core/index.ts'
import type { Core, GameState, OfflineSummary } from '../core/index.ts'
import { config } from '../data/index.ts'
import { createMemoryPlatform } from '../platform/index.ts'
import { createRuntime } from '../runtime/index.ts'
import { PROFILES } from '../sim/profiles.ts'
import { runOne } from '../sim/run.ts'

vi.setConfig({ testTimeout: 60_000 })

const T0 = 1_765_470_000_000
const SECOND = 1000
const profile = PROFILES.longAbsence!
const awaySeconds = profile.absence!.awaySeconds
const band = profile.miniGameBand!

type Direct = {
  // The state the driver held just before it claimed the boost and left: the wake-up route starts here.
  readonly before: GameState
  readonly summary: OfflineSummary
  // The state after the Move on and the x2 claim that followed the return, in the order the harness takes them.
  readonly after: GameState
}

class Captured extends Error {}

// Runs `longAbsence` seed 1 on the harness driver and records what crossed the core's boundary, then stops the run at
// the x2 claim that follows the return so the rest of the region is not played.
const driveDirect = (): Direct => {
  const real = createCore(config)
  let before: GameState | undefined
  let summary: OfflineSummary | undefined
  let returned = false
  let moved = false
  let after: GameState | undefined
  const spy: Core = {
    ...real,
    applyResult: (state, action) => {
      if (action.type === 'claimBeforeYouGo' && before === undefined) before = state
      const out = real.applyResult(state, action)
      if (action.type === 'moveOn' && returned && out.result === 'ok') moved = true
      if (action.type === 'claimWelcomeBack' && moved && out.result === 'ok') {
        after = out.state
        throw new Captured()
      }
      return out
    },
    settleOffline: (state, seconds) => {
      const settled = real.settleOffline(state, seconds)
      summary = settled.summary
      returned = true
      return settled
    },
  }
  try {
    runOne(spy, profile, 1)
  } catch (error) {
    if (!(error instanceof Captured)) throw error
  }
  if (before === undefined || summary === undefined || after === undefined) throw new Error('the run never left')
  return { before, summary, after }
}

// `revision` counts applies, which differ by the runtime's own setAttention applies, and the runtime drains the outbox
// into events as it goes while the harness leaves it queued.
const game = (s: GameState) => ({ ...s, revision: 0, outbox: [] })

describe('one longAbsence absence through the runtime wake-up', () => {
  const direct = driveDirect()

  it('credits the same summary and leaves the same state as the harness driver', () => {
    const core = createCore(config)
    const platform = createMemoryPlatform()
    platform.clock.setWall(T0)
    const reportError = vi.fn()
    const runtime = createRuntime({ core, platform, seed: 1, state: direct.before, highWater: T0, reportError })
    const offered: OfflineSummary[] = []
    runtime.onWelcomeBack((summary) => offered.push(summary))
    runtime.start()

    // The player claims the boost, hides the tab, and comes back after the absence.
    runtime.dispatch({ type: 'claimBeforeYouGo', band: profile.beforeYouGoBand! })
    platform.lifecycle.hide()
    platform.clock.advance(awaySeconds * SECOND)
    platform.lifecycle.show()
    platform.frames.tick(platform.clock.monotonicNow())

    expect(reportError).not.toHaveBeenCalled()
    expect(offered).toHaveLength(1)
    const via = offered[0]!
    expect(via.awaySeconds).toBe(direct.summary.awaySeconds)
    expect(via.creditedSeconds).toBe(direct.summary.creditedSeconds)
    expect(via.capped).toBe(direct.summary.capped)
    expect(via.cashEarned).toEqual(direct.summary.cashEarned)
    expect(via.boostCashEarned).toEqual(direct.summary.boostCashEarned)
    expect(via.shareBefore).toBe(direct.summary.shareBefore)
    expect(via.shareAfter).toBe(direct.summary.shareAfter)
    // The absence is long enough to be capped and the boost is in it, or the comparison would be vacuous.
    expect(via.capped).toBe(true)
    expect(via.boostCashEarned.m).toBeGreaterThan(0)

    runtime.dispatch({ type: 'moveOn' })
    runtime.dispatch({ type: 'claimWelcomeBack', band })
    expect(reportError).not.toHaveBeenCalled()
    expect(game(runtime.getSnapshot().state)).toEqual(game(direct.after))
  })
})
