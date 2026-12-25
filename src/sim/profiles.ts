import { SECONDS_PER_HOUR, SECONDS_PER_MINUTE } from '../core/index.ts'
import type { BandId } from '../core/index.ts'

// The player leaves after `sessionSeconds` of play and is away `awaySeconds` (Story 6.6). Both are placeholder lengths the
// owner accepted on 2026-12-22. A session counts game seconds, so absences never lengthen a run's window. Without `repeat` the
// player leaves once; with it, after every return. A repeating profile needs a session above 0, or it would leave forever
// without the clock moving.
// `atFirstWin` replaces the session with a trigger: the player leaves once, at the end of the step in which the first
// location's win is held and before Move on, because share is only worth measuring once it is high (owner decision
// 2026-12-22). `sessionSeconds` is validated but not used for timing.
export type Absence = {
  readonly sessionSeconds: number
  readonly awaySeconds: number
  readonly repeat: boolean
  readonly atFirstWin?: boolean
}

// Play styles the bot imitates (architecture 13.4).
export type Profile = {
  readonly name: string
  readonly clicksPerSecond: number
  // Seconds after a win, or `dominanceCap` for DOMINANCE_TIME_CAP read from the config, so the
  // held run follows the constant when `--set` overrides it.
  readonly moveOnDelaySeconds: number | 'dominanceCap'
  // The profile whose run, on the same seed, this one is compared with for the move-on ratio (Story 5.2).
  readonly pairedWith?: string
  // The reward band this profile claims a welcome-back x2 and a customer's bigger reward with (architecture 13.4: the harness
  // does not play the mini-games, so the band is scripted). A customer's bigger reward is taken when the cooldown allows it,
  // else the free one, unless the profile has an absence: the cooldown is shared with its offline claims (Story 9.6 decides
  // how they share it). Absent: it never claims, and takes only free rewards.
  readonly miniGameBand?: BandId
  // The band this profile claims the before-you-go boost with as it leaves: before each absence, and at the end of its
  // window (Story 6.4). Absent: it never claims.
  readonly beforeYouGoBand?: BandId
  // Takes the free reward of every customer that visits, as soon as a step ends and one is present (OD3). The harness
  // never plays the mini-game (architecture 13.4). `idle` and `longRun` leave customers alone.
  readonly takesFreeCustomers?: boolean
  readonly absence?: Absence
  // Present: the bot buys Night Shift levels by payback (Story 6.5), valuing a level as the Cash the extra rate and cap
  // add to one absence of `awayHours` that follows each `sessionHours` of play. `baseline` has no absence to run, so
  // this is how it judges a purchase it cannot see paying back; a profile that repeats an absence (`mixed`) is valued by
  // its own lengths instead (see `nightShiftPattern`). Absent: it never buys one.
  readonly nightShift?: { readonly sessionHours: number; readonly awayHours: number }
}

export const PROFILES: Readonly<Record<string, Profile>> = {
  idle: { name: 'idle', clicksPerSecond: 0, moveOnDelaySeconds: 0 },
  active: {
    name: 'active',
    clicksPerSecond: 8,
    moveOnDelaySeconds: 0,
    miniGameBand: 'good',
    beforeYouGoBand: 'good',
    takesFreeCustomers: true,
  },
  // `active` that waits the full dominance time cap at each win: the other end of the delay test
  // (architecture 13.4). Its Move on is late, so the run reaches fewer locations in the same horizon.
  activeHeld: {
    name: 'activeHeld',
    clicksPerSecond: 8,
    moveOnDelaySeconds: 'dominanceCap',
    pairedWith: 'active',
    miniGameBand: 'good',
    takesFreeCustomers: true,
  },
  // The non-paying, ad-free profile (NFR9): `active` plus a Night Shift pattern. It matches `active` only because the
  // shipped price buys no level in region 1; it uses the active targets.
  baseline: {
    name: 'baseline',
    clicksPerSecond: 8,
    moveOnDelaySeconds: 0,
    nightShift: { sessionHours: 1, awayHours: 12 },
    miniGameBand: 'good',
    takesFreeCustomers: true,
  },
  // The basis for the "1 to 2 days of mixed play" check (architecture 13.4).
  mixed: {
    name: 'mixed',
    clicksPerSecond: 8,
    moveOnDelaySeconds: 0,
    miniGameBand: 'good',
    beforeYouGoBand: 'good',
    takesFreeCustomers: true,
    absence: { sessionSeconds: 20 * SECONDS_PER_MINUTE, awaySeconds: 8 * SECONDS_PER_HOUR, repeat: true },
  },
  longAbsence: {
    name: 'longAbsence',
    clicksPerSecond: 8,
    moveOnDelaySeconds: 0,
    miniGameBand: 'good',
    beforeYouGoBand: 'good',
    takesFreeCustomers: true,
    absence: { sessionSeconds: 0, awaySeconds: 72 * SECONDS_PER_HOUR, repeat: false, atFirstWin: true },
  },
  // `active` with no targets today. It is for later regions: no later location exists yet, so
  // the milestone-1000-reachable row (on idle and active) is not-yet-available.
  longRun: { name: 'longRun', clicksPerSecond: 8, moveOnDelaySeconds: 0 },
}

// A profile that takes no bigger rewards (and makes no welcome-back claim), for the tests and the save-fixture recipe that
// need a run whose cooldown no customer started. Typed, unlike a cast, so a renamed field breaks the build.
export const withoutBand = (profile: Profile): Profile => {
  const { miniGameBand, ...rest } = profile
  void miniGameBand
  return rest
}

export const findProfile = (name: string): Profile | undefined =>
  Object.hasOwn(PROFILES, name) ? PROFILES[name] : undefined

// The play-then-away cycle a Night Shift level is valued over: the profile's own pattern, else the lengths of an absence it
// repeats. A single absence has no cycle to value a permanent purchase over.
export const nightShiftPattern = (profile: Profile): Profile['nightShift'] =>
  profile.nightShift ??
  (profile.absence?.repeat === true
    ? {
        sessionHours: profile.absence.sessionSeconds / SECONDS_PER_HOUR,
        awayHours: profile.absence.awaySeconds / SECONDS_PER_HOUR,
      }
    : undefined)
