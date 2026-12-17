// Play styles the bot imitates. Phase 1 ships `idle` and `active` (architecture 13.4); `mixed`,
// `longAbsence` and `longRun` arrive with the stories that give them something to measure.
export type Profile = { readonly name: string; readonly clicksPerSecond: number }

export const PROFILES: Readonly<Record<string, Profile>> = {
  idle: { name: 'idle', clicksPerSecond: 0 },
  active: { name: 'active', clicksPerSecond: 8 },
}

export const findProfile = (name: string): Profile | undefined =>
  Object.hasOwn(PROFILES, name) ? PROFILES[name] : undefined
