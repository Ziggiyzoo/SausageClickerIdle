import * as v from 'valibot'
import { BigDecodeError, ZERO, add, decodeBig, fromNumber, gte, isFinite, mul, pow, lte } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import { FRANCHISE_IDS } from '../config/index.ts'
import type { GameConfig } from '../config/index.ts'
import { READERS } from '../achievements/counters.ts'
import { crossedBy } from '../achievements/families.ts'
import { STREAM_NAMES } from '../rng/index.ts'
import type { RngSnapshot } from '../rng/index.ts'
import { createDividends } from '../state/dividend.ts'
import { UNSAVED_BOUNDARY_KINDS, dividendKey } from '../state/state.ts'
import type { BeforeYouGo, Boundary, Conquered, GameState, Win } from '../state/types.ts'
import { SaveError } from './error.ts'
import { describeIssue } from './refusal.ts'

// The payload of the current schema version (architecture 9.1), read from untrusted text (ASVS 2.2.1). Two layers: strict valibot
// schemas for shape, type and range, then the rules that need the config or span fields. Nothing is defaulted here:
// a field a save lacks is a refusal, and defaults for new fields are set by a migration (architecture 9.3).

const num = v.pipe(v.number(), v.finite())
const nonNeg = v.pipe(num, v.minValue(0))
// Seconds of simulation time: bounded so `time + pending` and a settle's shifts stay finite (a hand-edited 1e308 would
// otherwise load and then throw in every step).
const seconds = v.pipe(num, v.minValue(-Number.MAX_SAFE_INTEGER), v.maxValue(Number.MAX_SAFE_INTEGER))
const unit = v.pipe(num, v.minValue(0), v.maxValue(1))
const whole = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(Number.MAX_SAFE_INTEGER))
// A level is capped after the read, so a huge whole number is an integer here, not a refusal.
const level = v.pipe(v.number(), v.integer(), v.minValue(0))
const word = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(2 ** 32 - 1))

// `decodeBig` is the one reader of Big text. The checks name what is wrong, and a Big must be finite and not negative
// wherever the state holds one.
const bigText = v.pipe(
  v.string(),
  v.check((text) => {
    try {
      decodeBig(text)
      return true
    } catch (error) {
      if (error instanceof BigDecodeError) return false
      throw error
    }
  }, 'is not a valid number string'),
  v.transform(decodeBig),
  v.check((x) => isFinite(x) && gte(x, ZERO), 'must not be negative'),
)

const isPlain = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

// A record whose keys are checked on the raw input first: valibot's record schema skips the keys that would pollute
// a prototype, and an own key that is not in the allowed set is a refusal, never a quiet drop.
const keyed = <S extends v.GenericSchema>(allowed: (key: string) => boolean, value: S) =>
  v.pipe(
    v.custom<Record<string, unknown>>(
      (x) => isPlain(x) && Object.keys(x).every(allowed),
      'has a key that is not allowed',
    ),
    v.record(v.string(), value),
  )

const conqueredSchema = v.strictObject({
  region: whole,
  location: whole,
  peakShare: unit,
  secondsHeld: v.pipe(nonNeg, v.maxValue(Number.MAX_SAFE_INTEGER)),
  dominance: unit,
  startDividendPct: unit,
  dominanceBonus: nonNeg,
})

const streamSchema = v.tuple([word, word, word, word])
const rngSchema = v.strictObject(
  Object.fromEntries(STREAM_NAMES.map((n) => [n, streamSchema])) as Record<
    (typeof STREAM_NAMES)[number],
    typeof streamSchema
  >,
)

export type SavedState = Omit<
  GameState,
  | 'revision'
  | 'clickTokens'
  | 'clickTokenAt'
  | 'welcomeBack'
  | 'activeEvent'
  | 'customer'
  | 'offlineSession'
  | 'customerBoost'
  | 'attention'
  | 'outbox'
>

const MAX_RECORDS = 10_000
// Spent Shares are rebuilt by subtraction while earned Shares are accumulated, so the two agree to Big's precision only.
const SPENT_SLACK = 1e-9
const BIG_COUNTERS: readonly string[] = ['cashEarned', 'sharesEarned', 'highestIncomePerSecond']

const refuse = (text: string): never => {
  throw new SaveError('invalid', `This save failed a check: ${text}.`)
}

const issue = (path: string, message: string): never => {
  throw new SaveError('invalid', `This save failed a check at ${path}: ${message}.`)
}

// Reads a parsed payload into the saved part of a GameState. `boundaryKinds` are the non-event boundary kinds a
// handler exists for, so a save cannot schedule a boundary `step` would throw on.
export const createPayloadReader = (config: GameConfig, boundaryKinds: readonly string[]) => {
  const itemIds = new Set(config.items.map((i) => i.id))
  const achievementIds = new Set(config.achievements.map((a) => a.id))
  const familyIds = new Set(config.families.map((f) => f.id))
  const franchiseIds = new Set<string>(Object.values(FRANCHISE_IDS))
  const franchiseById = new Map<string, GameConfig['franchise'][number]>(config.franchise.map((f) => [f.id, f]))
  const topLevel = createDividends(config).topLevel
  const { SHARES_DOMINANCE_MAX } = config.balance
  const placeCount = config.regions.reduce((n, r) => n + r.locations.length, 0)
  const placeKey = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/

  const schema = v.strictObject({
    seed: word,
    time: v.pipe(seconds, v.minValue(0)),
    pending: v.pipe(seconds, v.minValue(0)),
    cash: bigText,
    shares: bigText,
    sharesEarned: bigText,
    owned: keyed((k) => itemIds.has(k), whole),
    grillMaster: whole,
    clicks: whole,
    locationClicks: whole,
    eventsCountered: whole,
    customersServed: whole,
    cashEarned: bigText,
    highestIncome: bigText,
    achievements: v.pipe(v.array(v.pipe(v.string(), v.maxLength(64))), v.maxLength(achievementIds.size)),
    familyCounts: keyed((k) => familyIds.has(k), whole),
    region: whole,
    location: whole,
    arrivedAt: seconds,
    win: v.nullable(v.strictObject({ heldSince: seconds, peakShare: unit })),
    conquered: v.pipe(v.array(conqueredSchema), v.maxLength(placeCount)),
    endOfSlice: v.boolean(),
    dividendLevels: keyed((k) => placeKey.test(k), level),
    franchiseLevels: keyed((k) => franchiseIds.has(k), level),
    dimensionScope: v.strictObject({ nightShift: whole }),
    minigameReadyAt: seconds,
    beforeYouGo: v.nullable(v.strictObject({ band: v.pipe(v.string(), v.maxLength(32)), fraction: num })),
    boundaries: v.pipe(
      v.array(v.strictObject({ at: seconds, kind: v.pipe(v.string(), v.maxLength(64)) })),
      v.maxLength(MAX_RECORDS),
    ),
    rng: rngSchema,
    debugUsed: v.boolean(),
  })

  const placeExists = (region: number, location: number): boolean =>
    config.regions[region]?.locations[location] !== undefined

  return (raw: unknown): SavedState => {
    const parsed = v.safeParse(schema, raw, { abortEarly: true })
    if (!parsed.success) {
      const first = parsed.issues[0]!
      return refuse(describeIssue(first, ['payload']))
    }
    const p = parsed.output

    if (p.locationClicks > p.clicks) issue('payload.locationClicks', 'the location holds more clicks than were counted')

    // Both stamps are set at or before the present: Move on and a win stamp `time`, and a settle only moves them back.
    if (p.arrivedAt > p.time) issue('payload.arrivedAt', 'the arrival is later than the save time')
    if (p.win !== null && p.win.heldSince > p.time) issue('payload.win', 'the win is later than the save time')
    if (config.regions[p.region] === undefined) issue('payload.region', 'the region is not in this game')
    if (!placeExists(p.region, p.location)) issue('payload.location', 'the location is not in this game')

    const seen = new Set<string>()
    const conquered: Conquered[] = p.conquered.map((c, i) => {
      const at = `payload.conquered[${i}]`
      if (!placeExists(c.region, c.location)) return issue(at, 'the place is not in this game')
      const key = dividendKey(c.region, c.location)
      // Records are made on leaving a place, or at the win of a region's last one: never ahead of the player.
      const ahead =
        c.region > p.region ||
        (c.region === p.region && (c.location > p.location || (c.location === p.location && !p.endOfSlice)))
      if (ahead) return issue(at, 'the place has not been reached')
      if (seen.has(key)) return issue(at, 'two records for one place')
      seen.add(key)
      return { ...c, dominanceBonus: Math.min(c.dominanceBonus, SHARES_DOMINANCE_MAX) }
    })
    // Ids of the config, each once: an unknown id is a save from another game or a hand edit, and a repeat would count twice
    // in the bonus. A retune that removes an achievement ships a migration (architecture 9.3), as for the Franchise.
    const unlocked = new Set<string>()
    for (const id of p.achievements) {
      if (!achievementIds.has(id)) issue('payload.achievements', 'an id is not an achievement of this game')
      if (unlocked.has(id)) issue('payload.achievements', 'an achievement is listed twice')
      unlocked.add(id)
    }
    // A count is what the saved counters have earned and no more: a save cannot be given the bonus of a threshold its
    // counter has not reached. Only a Big counter gets the slack (the relative 1e-9 shared with the Shares check, far wider than a one-ulp rounding on purpose); a whole count is exact.
    for (const family of config.families) {
      const have = p.familyCounts[family.id] ?? 0
      if (have === 0) continue
      const read = READERS[family.counter]({ ...p, conquered })
      const value = BIG_COUNTERS.includes(family.counter) ? mul(read, fromNumber(1 + SPENT_SLACK)) : read
      if (have > crossedBy(family, value))
        issue('payload.familyCounts', `a count is above the thresholds its counter has reached (${family.id})`)
    }
    const dividendLevels: Record<string, number> = {}
    for (const [key, level] of Object.entries(p.dividendLevels)) {
      const [region, location] = key.split('.').map(Number) as [number, number]
      if (!placeExists(region, location))
        issue('payload.dividendLevels', 'a level names a place that is not in this game')
      if (!seen.has(key)) issue('payload.dividendLevels', 'a level has no conquered record for its place')
      // A retune can lower the top level; the player paid for what they hold, so the level is capped, not refused.
      dividendLevels[key] = Math.min(level, topLevel)
    }

    // The live game sets the win, the end of the slice and the record in one transition (`createWinCheck`), so the
    // three agree both ways. A location added after a finished region's last one is a migration's job (architecture 9.3).
    const lastLocation = config.regions[p.region]!.locations.length - 1
    if (!p.endOfSlice && p.win !== null && p.location === lastLocation)
      issue('payload.endOfSlice', "a win in a region's last location ends the slice")
    if (p.endOfSlice) {
      if (p.win === null) issue('payload.endOfSlice', 'the slice has ended but no win is recorded')
      if (p.location !== lastLocation) issue('payload.endOfSlice', "the slice can only end in a region's last location")
      if (!seen.has(dividendKey(p.region, p.location)))
        issue('payload.endOfSlice', 'the slice has ended but the place has no conquered record')
    }

    // The price repeats `createFranchise`'s formula; the multi-level spent tests in save.test.ts keep the two in step.
    let spent: Big = ZERO
    for (const [id, level] of Object.entries(p.franchiseLevels)) {
      const entry = franchiseById.get(id)!
      if (level > entry.maxLevel) issue('payload.franchiseLevels', `a level is above its maximum of ${entry.maxLevel}`)
      for (let l = 0; l < level; l++) {
        spent = add(spent, mul(fromNumber(entry.baseCost), pow(fromNumber(entry.costGrowth), l)))
      }
    }
    // Held can equal earned, and normalizing a written Big can move it by an ulp, so this has the same slack as below.
    if (!lte(p.shares, mul(p.sharesEarned, fromNumber(1 + SPENT_SLACK))))
      issue('payload.shares', 'held Shares are above the Shares ever earned')
    if (!lte(add(p.shares, spent), mul(p.sharesEarned, fromNumber(1 + SPENT_SLACK)))) {
      issue('payload.franchiseLevels', 'more Shares were spent than were ever earned')
    }

    // Event and customer boundaries are never saved (the next step schedules a fresh gap); any other kind needs a handler.
    const boundaries: Boundary[] = []
    let last = -Infinity
    for (const b of p.boundaries) {
      if (b.at < last) issue('payload.boundaries', 'boundaries are not in time order')
      last = b.at
      if (UNSAVED_BOUNDARY_KINDS.includes(b.kind)) continue
      if (!boundaryKinds.includes(b.kind)) issue('payload.boundaries', 'a boundary has a kind this game does not know')
      boundaries.push({ at: b.at, kind: b.kind })
    }

    const win: Win | null = p.win === null ? null : { heldSince: p.win.heldSince, peakShare: p.win.peakShare }
    const beforeYouGo: BeforeYouGo | null =
      p.beforeYouGo === null ? null : { band: p.beforeYouGo.band, fraction: p.beforeYouGo.fraction }
    const rng = Object.fromEntries(STREAM_NAMES.map((n) => [n, [...p.rng[n]] as const])) as unknown as RngSnapshot

    return {
      seed: p.seed,
      time: p.time,
      pending: p.pending,
      cash: p.cash,
      shares: p.shares,
      sharesEarned: p.sharesEarned,
      owned: { ...p.owned },
      grillMaster: p.grillMaster,
      clicks: p.clicks,
      locationClicks: p.locationClicks,
      eventsCountered: p.eventsCountered,
      customersServed: p.customersServed,
      cashEarned: p.cashEarned,
      highestIncome: p.highestIncome,
      achievements: [...p.achievements],
      familyCounts: { ...p.familyCounts },
      region: p.region,
      location: p.location,
      arrivedAt: p.arrivedAt,
      win,
      conquered,
      endOfSlice: p.endOfSlice,
      dividendLevels,
      franchiseLevels: { ...p.franchiseLevels },
      dimensionScope: { nightShift: p.dimensionScope.nightShift },
      minigameReadyAt: p.minigameReadyAt,
      beforeYouGo,
      boundaries,
      rng,
      debugUsed: p.debugUsed,
    }
  }
}
