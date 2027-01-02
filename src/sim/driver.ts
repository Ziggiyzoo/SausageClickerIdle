import { encodeBig } from '../core/big/index.ts'
import type { Action, Core, GameState, Rng } from '../core/index.ts'
import { PHASE_1, phaseWinCheck } from './phases.ts'
import type { Live, Recorder } from './recorder.ts'
import type { Profile } from './profiles.ts'
import type { AbsenceRecord } from './types.ts'

// One batch is at most MAX_BATCH clicks (core/state/apply.ts); a sub-step keeps well under it.
const MAX_CLICKS_PER_BATCH = 500_000
// While a clicking profile can meet or counter a rival event the clock moves in steps of at most this,
// and a step ends where an event starts. A click batch is dated at the end of its step, so the
// seconds-to-counter figure is late by at most this and not by a whole harness hop (up to
// HARNESS_MAX_JUMP). Without it a figure of 10 s read 1 to 2.5 s long, as much as the retune it measures.
export const EVENT_SLICE_SECONDS = 0.25
// A start closer than this to now is taken as now, so float rounding cannot make a step of a few ulps.
const START_EPSILON = 1e-9
// The runtime's limit on finishing carried time before an action (MAX_PENDING_PASSES in runtime/step-loop.ts):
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
  // Standalone callers default to Phase 1. Later-phase callers must pass their phase's predicate.
  phaseWin = phaseWinCheck(core, PHASE_1),
  stopAtPhaseWin = false,
) => {
  let clickCarry = 0
  let refusedClicks = 0
  // Whether the core refused Move on because there is no destination.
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
    return core.apply(live.state, action, rng)
  }
  const applyResult = (action: Action) => {
    settle()
    return core.applyResult(live.state, action, rng)
  }

  // The scripted band of a profile is a score: the lowest score that reaches it. The harness never plays the mini-game
  // (architecture 13.4), so it opens a session and hands the core that score, as a shell hands it the host's.
  const game = core.config.minigames[0]!
  const scoreOf = (id: string, name: string): number => {
    const band = game.bands.find((b) => b.id === id)
    if (band === undefined) throw new Error(`profile ${name}: ${game.id} has no band "${id}"`)
    return band.minScore
  }
  const scriptedScore = profile.miniGameBand === undefined ? null : scoreOf(profile.miniGameBand, profile.name)
  const boostScore = profile.beforeYouGoBand === undefined ? null : scoreOf(profile.beforeYouGoBand, profile.name)

  // One session on one of the offline routes, played to the end at once; a refusal at either step leaves nothing open.
  const claimOffline = (route: 'welcomeBack' | 'beforeYouGo', score: number): boolean => {
    const started = applyResult({ type: 'startOfflineGame', route, gameId: game.id })
    if (started.result !== 'ok') return false
    live.state = started.state
    const claimed = applyResult({ type: 'claimOfflineGame', gameId: game.id, score })
    if (claimed.result !== 'ok') {
      live.state = apply({ type: 'endOfflineGame' })
      return false
    }
    live.state = claimed.state
    return true
  }

  // The customer route and the offline claims share one cooldown (Story 9.6). A bot that will leave at a time it knows takes a
  // customer's free reward when the bigger one's cooldown would still be running as it goes, so the claim it leaves with is
  // not refused. A profile that leaves at its first win cannot foresee that moment, so it takes free rewards until it has left.
  // The end of the window is no departure: holding rewards back before it moved `active` region 1 by up to 156 s, which its
  // knife-edge targets (owner decision OD16) cannot take, so a full run's end-of-run claim is left to the cooldown.
  const bigRewardAllowed = (): boolean => {
    if (scriptedScore === null || live.state.time < live.state.minigameReadyAt) return false
    if (absence === undefined) return true
    if (absence.atFirstWin === true && records.length === 0) return false
    return live.state.time + core.config.balance.MINIGAME_COOLDOWN <= nextAbsenceAt()
  }

  // The core refuses a start inside the cooldown, so a refused start falls back to the free reward and nothing is lost.
  const serveCustomer = () => {
    if (bigRewardAllowed()) {
      const started = apply({ type: 'startCustomerGame', gameId: game.id })
      if (started !== live.state) {
        live.state = started
        const claimed = apply({ type: 'claimCustomerGame', gameId: game.id, score: scriptedScore! })
        if (claimed !== live.state) {
          live.state = claimed
          return
        }
        // A refused claim must not leave the customer held, or every later serve would be refused too.
        live.state = apply({ type: 'endCustomerGame' })
      }
    }
    live.state = apply({ type: 'serveCustomer' })
  }

  // Held time counts the seconds credited while away (A-6): the settle moves `heldSince` back by them, so after an absence
  // credited at least the delay Move on is due at once. That is the game's rule for dominance, not a skew of the harness clock.
  // `force`: a wait cut short to land on the due time may be a hair early through float rounding.
  const moveOnAt = (): number | null => {
    const state = live.state
    return state.win === null || stayed || state.endOfSlice || phaseWin(state) !== null || departureHeld()
      ? null
      : state.win.heldSince + moveOnDelay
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

  const absence = profile.absence
  // A profile that leaves at its first win holds Move on until it has left: Move on clears the win, and share is 0 at the
  // next location, so leaving after it would measure nothing. Reads `records`, declared below, only when called.
  const departureHeld = (): boolean => absence?.atFirstWin === true && records.length === 0 && live.state.win !== null
  if (absence !== undefined) {
    if (!Number.isFinite(absence.awaySeconds) || absence.awaySeconds <= 0)
      throw new Error(
        `profile ${profile.name}: an absence needs a finite time away above 0 (got ${absence.awaySeconds})`,
      )
    if (!Number.isFinite(absence.sessionSeconds) || absence.sessionSeconds < 0)
      throw new Error(
        `profile ${profile.name}: a session needs a finite length of 0 or more (got ${absence.sessionSeconds})`,
      )
    if (absence.atFirstWin === true && absence.repeat)
      throw new Error(`profile ${profile.name}: an absence at the first win happens once, so it cannot repeat`)
    if (absence.repeat && absence.sessionSeconds <= 0)
      throw new Error(`profile ${profile.name}: an absence that repeats needs a session above 0, or it never ends`)
  }
  const records: AbsenceRecord[] = []
  let sessionStart = live.state.time

  // A refusal leaves the offer pending. The bonus is attributed to the absence it followed.
  let claims = 0
  const claimWelcomeBack = (): void => {
    const offer = live.state.welcomeBack
    if (scriptedScore === null || offer === null || offer.claimed) return
    if (!claimOffline('welcomeBack', scriptedScore)) return
    claims++
    const last = records.at(-1)
    const bonus = live.state.welcomeBack?.bonus
    if (last !== undefined && last.welcomeBonus === null && bonus !== undefined && bonus !== null)
      records[records.length - 1] = { ...last, welcomeBonus: encodeBig(bonus) }
  }

  // The player leaves: a refusal (a boost already waiting, or the cooldown) just means no claim.
  let boosts = 0
  const claimBeforeYouGo = (): void => {
    if (boostScore === null || live.state.beforeYouGo !== null) return
    if (claimOffline('beforeYouGo', boostScore)) boosts++
  }

  const nextAbsenceAt = (): number =>
    absence === undefined || (records.length > 0 && !absence.repeat)
      ? Infinity
      : absence.atFirstWin === true
        ? departureHeld()
          ? live.state.time
          : Infinity
        : sessionStart + absence.sessionSeconds
  const absenceDue = (): boolean => live.state.time >= nextAbsenceAt()

  // A settle that wins a location breaks A-1 (nothing is won while away), and no later check would see it.
  const wonWhileAway = (before: GameState, after: GameState): string | null =>
    after.region !== before.region ||
    after.location !== before.location ||
    after.conquered.length !== before.conquered.length ||
    after.endOfSlice !== before.endOfSlice ||
    (after.win === null) !== (before.win === null)
      ? `the offline settle changed the place or the win while away (region ${before.region + 1}, location ${before.location + 1}); it must never move, win or clear one`
      : null

  // Returns a fault message, or null.
  const takeAbsence = (): string | null => {
    if (absence === undefined) return null
    settle()
    // Every figure about the place the player is in is read before the settle moves `heldSince` and `arrivedAt`.
    recorder.track()
    const boostedBefore = boosts
    claimBeforeYouGo()
    const boostBand = boosts > boostedBefore ? (profile.beforeYouGoBand ?? null) : null
    const leftAtSec = recorder.wallNow()
    const hidden = core.apply(live.state, { type: 'setAttention', on: false })
    const { state, summary } = core.settleOffline(hidden, absence.awaySeconds)
    const fault = wonWhileAway(hidden, state)
    if (fault !== null) return fault
    live.state = core.apply(state, { type: 'setAttention', on: true })
    recorder.noteAway(absence.awaySeconds)
    records.push({
      leftAtSec,
      awaySeconds: summary.awaySeconds,
      creditedSeconds: summary.creditedSeconds,
      capped: summary.capped,
      cashEarned: encodeBig(summary.cashEarned),
      sharesEarned: encodeBig(summary.sharesEarned),
      boostBand,
      boostCashEarned: encodeBig(summary.boostCashEarned),
      welcomeBonus: null,
      shareBefore: summary.shareBefore,
      shareAfter: summary.shareAfter,
      shareLost: summary.shareBefore - summary.shareAfter,
    })
    sessionStart = live.state.time
    // A session below the clock's resolution at this time would be due at once, again and again.
    if (absence.repeat && nextAbsenceAt() <= sessionStart)
      return `profile ${profile.name}: a session of ${absence.sessionSeconds} s is too short for the clock to move at time ${sessionStart}`
    return null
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

  // Step up to dt and dispatch clicks through the real bucket after each slice. Splitting long waits keeps
  // batches below the payload bound and lets a departure or a phase win interrupt the hop.
  const advance = (dt: number) => {
    let left = dt
    const slice = profile.clicksPerSecond > 0 ? MAX_CLICKS_PER_BATCH / profile.clicksPerSecond : Infinity
    while (left > 0) {
      const part = Math.min(left, slice, eventLimit())
      live.state = core.step(live.state, part, rng)
      settle()
      // Served as soon as the step ends: a customer's stay is short, and a bot that waited would let some expire.
      if (profile.takesFreeCustomers === true && live.state.customer !== null) serveCustomer()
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
      if (departureHeld() || (stopAtPhaseWin && phaseWin(live.state) !== null)) break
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
    absenceDue,
    nextAbsenceAt,
    takeAbsence,
    absences: (): readonly AbsenceRecord[] => records,
    claims: () => claims,
    boosts: () => boosts,
    refusedClicks: () => refusedClicks,
  }
}
export type Driver = ReturnType<typeof createDriver>
