import type { Action, Core, Rng } from '../core/index.ts'
import type { Live, Recorder } from './recorder.ts'
import type { Profile } from './profiles.ts'

// One batch is at most MAX_BATCH clicks (core/state/apply.ts); a sub-step keeps well under it.
const MAX_CLICKS_PER_BATCH = 500_000
// While a clicking profile can meet or counter a rival event the clock moves in steps of at most this,
// and a step ends where an event starts. A click batch is dated at the end of its step, so the
// seconds-to-counter figure is late by at most this and not by a whole harness hop (up to
// HARNESS_MAX_JUMP). Without it a figure of 10 s read 1 to 2.5 s long, as much as the retune it measures.
export const EVENT_SLICE_SECONDS = 0.25
// A start closer than this to now is taken as now, so float rounding cannot make a step of a few ulps.
const START_EPSILON = 1e-9
// The runtime's limit on finishing carried time before an action (MAX_PENDING_PASSES in runtime.ts):
// past it a boundary chain is a runaway handler, not work to finish. sim may not import runtime, so a
// test in app/ asserts the two agree.
export const MAX_PENDING_PASSES = 100

// Moves the run's clock and applies the profile's actions through the real core: time steps, click
// batches and Move on. Everything it changes is `live.state`.
export const createDriver = (
  core: Core,
  live: Live,
  rng: Rng,
  profile: Profile,
  recorder: Recorder,
  moveOnDelay: number,
) => {
  let clickCarry = 0
  let refusedClicks = 0
  // Whether Move on was refused there for good (the region's last).
  let stayed = false

  // What `apply` does before every action: finish time the step cap carried over, so an action
  // meets the state at the end of that time (architecture 7.1). Without it the harness would model
  // a different clock than the runtime once a boundary chain reaches the cap.
  const settle = () => {
    for (let pass = 0; live.state.pending > 0; pass++) {
      if (pass === MAX_PENDING_PASSES)
        throw new Error(`pending time did not clear after ${MAX_PENDING_PASSES} steps; no action applied`)
      live.state = core.step(live.state, 0, rng)
    }
  }
  const apply = (action: Action) => {
    settle()
    return core.apply(live.state, action)
  }

  // `force`: a wait cut short to land on the due time may be a hair early through float rounding.
  const moveOnAt = (): number | null => {
    const state = live.state
    return state.win === null || stayed || state.endOfSlice ? null : state.win.heldSince + moveOnDelay
  }
  const pressMoveOn = (force = false) => {
    const due = moveOnAt()
    if (due === null || (!force && live.state.time < due)) return
    settle()
    // A win made since the last `track` (a counter's click between two steps) gets its stage before the
    // location is left, or the stage would be lost.
    recorder.track()
    const moved = core.applyResult(live.state, { type: 'moveOn' })
    if (moved.result === 'noNext') stayed = true
    else if (moved.result === 'ok') {
      live.state = moved.state
      recorder.rebaseIncome()
      recorder.track()
    }
  }

  // A refusal leaves the offer pending.
  let claims = 0
  const claimWelcomeBack = (): void => {
    const offer = live.state.welcomeBack
    if (profile.miniGameBand === undefined || offer === null || offer.claimed) return
    settle()
    const claimed = core.applyResult(live.state, { type: 'claimWelcomeBack', band: profile.miniGameBand })
    if (claimed.result !== 'ok') return
    live.state = claimed.state
    claims++
  }

  // The player leaves: a refusal (a boost already waiting, or the cooldown) just means no claim.
  let boosts = 0
  const claimBeforeYouGo = (): void => {
    if (profile.beforeYouGoBand === undefined || live.state.beforeYouGo !== null) return
    settle()
    const claimed = core.applyResult(live.state, { type: 'claimBeforeYouGo', band: profile.beforeYouGoBand })
    if (claimed.result !== 'ok') return
    live.state = claimed.state
    boosts++
  }

  // How far the next step may go while clicks can counter an event; Infinity when they cannot.
  const eventLimit = (): number => {
    if (profile.clicksPerSecond <= 0) return Infinity
    const state = live.state
    if (state.activeEvent !== null) return EVENT_SLICE_SECONDS
    const start = state.boundaries.find((b) => b.kind === 'eventStart')
    const wait = start === undefined ? 0 : start.at - state.time
    return wait > START_EPSILON ? wait : Infinity
  }

  // Step exactly dt, then dispatch the clicks the profile makes in that window through the real
  // bucket. Long waits are split so one batch never nears the payload bound.
  const advance = (dt: number) => {
    let left = dt
    const slice = profile.clicksPerSecond > 0 ? MAX_CLICKS_PER_BATCH / profile.clicksPerSecond : Infinity
    while (left > 0) {
      const part = Math.min(left, slice, eventLimit())
      live.state = core.step(live.state, part, rng)
      settle()
      clickCarry += profile.clicksPerSecond * part
      const count = Math.floor(clickCarry)
      clickCarry -= count
      if (count > 0) {
        const next = apply({ type: 'clickBatch', count, window: part })
        if (next === live.state) refusedClicks++
        live.state = next
      }
      recorder.drain()
      left -= part
      // A win that a counter's click made between slices is pressed at once, not after the hop.
      if (left > 0) pressMoveOn()
    }
    recorder.track()
    recorder.sampleDue()
  }

  return {
    apply,
    advance,
    pressMoveOn,
    moveOnAt,
    claimWelcomeBack,
    claimBeforeYouGo,
    claims: () => claims,
    boosts: () => boosts,
    refusedClicks: () => refusedClicks,
  }
}
export type Driver = ReturnType<typeof createDriver>
