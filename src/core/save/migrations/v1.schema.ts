import * as v from 'valibot'

// The shape of a version 1 payload, as the game wrote it before Story 8.1 (architecture 9.1 as built in Story 7.1). It is
// the input of `migrations[1]` and stays as it is, whatever the current schema does later. Strict at the top, so a stray
// key is refused and a field the version did not have is not read as one; nested values are left to the current reader,
// which checks the migrated payload in full.
const whole = v.pipe(v.number(), v.integer(), v.minValue(0))
export const v1PayloadSchema = v.strictObject({
  seed: whole,
  time: v.number(),
  pending: v.number(),
  cash: v.string(),
  shares: v.string(),
  sharesEarned: v.string(),
  owned: v.record(v.string(), v.unknown()),
  grillMaster: whole,
  clicks: whole,
  eventsCountered: whole,
  region: whole,
  location: whole,
  arrivedAt: v.number(),
  win: v.nullable(v.record(v.string(), v.unknown())),
  conquered: v.array(v.record(v.string(), v.unknown())),
  endOfSlice: v.boolean(),
  dividendLevels: v.record(v.string(), v.unknown()),
  franchiseLevels: v.record(v.string(), v.unknown()),
  dimensionScope: v.record(v.string(), v.unknown()),
  minigameReadyAt: v.number(),
  beforeYouGo: v.nullable(v.record(v.string(), v.unknown())),
  boundaries: v.array(v.record(v.string(), v.unknown())),
  rng: v.record(v.string(), v.unknown()),
  debugUsed: v.boolean(),
})
