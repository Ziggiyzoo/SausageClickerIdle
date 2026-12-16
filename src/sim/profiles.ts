// Play styles the bot imitates (architecture 13.4). `mixed` and `longAbsence` arrive with the
// stories that give them something to measure.
export type Profile = {
  readonly name: string
  readonly clicksPerSecond: number
  // Seconds the bot waits at a win before moving on. Nothing reads it until the location stories (Epic 4) land.
  readonly moveOnDelaySeconds: number
}

export const PROFILES: Readonly<Record<string, Profile>> = {
  idle: { name: 'idle', clicksPerSecond: 0, moveOnDelaySeconds: 0 },
  active: { name: 'active', clicksPerSecond: 8, moveOnDelaySeconds: 0 },
  // The non-paying, ad-free profile: `active` with no ads and no entitlements, so today identical
  // to it. It exists so CI can name it (NFR9); it uses the active targets.
  baseline: { name: 'baseline', clicksPerSecond: 8, moveOnDelaySeconds: 0 },
  // `active` that moves on at the win threshold through every available location, up to
  // --max-sim-days. No later location exists to move to yet, so its one stage,
  // milestone-1000-reachable, is not-yet-available.
  longRun: { name: 'longRun', clicksPerSecond: 8, moveOnDelaySeconds: 0 },
}

export const findProfile = (name: string): Profile | undefined =>
  Object.hasOwn(PROFILES, name) ? PROFILES[name] : undefined
