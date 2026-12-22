import type { BandId } from '../core/index.ts'

// Play styles the bot imitates (architecture 13.4). `mixed` and `longAbsence` arrive with the
// stories that give them something to measure.
export type Profile = {
  readonly name: string
  readonly clicksPerSecond: number
  // Seconds after a win, or `dominanceCap` for DOMINANCE_TIME_CAP read from the config, so the
  // held run follows the constant when `--set` overrides it.
  readonly moveOnDelaySeconds: number | 'dominanceCap'
  // The profile whose run, on the same seed, this one is compared with for the move-on ratio (Story 5.2).
  readonly pairedWith?: string
  // The reward band this profile claims a welcome-back x2 with (architecture 13.4: the harness does not play the
  // mini-games, so the band is scripted). Absent: it never claims. `mixed` gets one in Story 6.6.
  readonly miniGameBand?: BandId
  // The band this profile claims the before-you-go boost with as it leaves, which for a run is the end of its window
  // (Story 6.4). Absent: it never claims. No harness run has an absence yet, so the boost earns nothing in a report
  // until `mixed` and `longAbsence` (Story 6.6) leave and return.
  readonly beforeYouGoBand?: BandId
  // Present: the bot buys Night Shift levels by payback (Story 6.5), valuing a level as the Cash the extra rate and cap
  // add to one absence of `awayHours` that follows each `sessionHours` of play. No harness run has an absence yet,
  // so this is how the bot judges a purchase it cannot see paying back; Story 6.6's `mixed` replaces these lengths with
  // its own. Absent: it never buys one.
  readonly nightShift?: { readonly sessionHours: number; readonly awayHours: number }
}

export const PROFILES: Readonly<Record<string, Profile>> = {
  idle: { name: 'idle', clicksPerSecond: 0, moveOnDelaySeconds: 0 },
  active: { name: 'active', clicksPerSecond: 8, moveOnDelaySeconds: 0, miniGameBand: 'good', beforeYouGoBand: 'good' },
  // `active` that waits the full dominance time cap at each win: the other end of the delay test
  // (architecture 13.4). Its Move on is late, so the run reaches fewer locations in the same horizon.
  activeHeld: { name: 'activeHeld', clicksPerSecond: 8, moveOnDelaySeconds: 'dominanceCap', pairedWith: 'active' },
  // The non-paying, ad-free profile (NFR9): `active` plus a Night Shift pattern. It matches `active` only because the
  // shipped price buys no level in region 1; it uses the active targets.
  baseline: {
    name: 'baseline',
    clicksPerSecond: 8,
    moveOnDelaySeconds: 0,
    nightShift: { sessionHours: 1, awayHours: 12 },
  },
  // `active` with no targets today. It is for later regions: no later location exists yet, so
  // the milestone-1000-reachable row (on idle and active) is not-yet-available.
  longRun: { name: 'longRun', clicksPerSecond: 8, moveOnDelaySeconds: 0 },
}

export const findProfile = (name: string): Profile | undefined =>
  Object.hasOwn(PROFILES, name) ? PROFILES[name] : undefined
