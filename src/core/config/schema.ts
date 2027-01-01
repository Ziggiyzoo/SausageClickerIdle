import * as v from 'valibot'
import { SECONDS_PER_HOUR } from '../state/time-units.ts'

// Plain numbers, not Big: every tunable fits a double, and the core converts at the point of
// use. Keeping config JSON-clean is what makes the canonical hash and the overrides simple.
const num = v.pipe(v.number(), v.finite())
const nonNeg = v.pipe(num, v.minValue(0))
const positive = v.pipe(num, v.minValue(Number.MIN_VALUE))
// (0, 1]: positive and no larger than 1.
const unitInterval = v.pipe(num, v.minValue(Number.MIN_VALUE), v.maxValue(1))
const count = v.pipe(num, v.integer(), v.minValue(1))
const prob = v.pipe(num, v.minValue(0), v.maxValue(1))
// (0, 1) exclusive. 0 would win a location on the first share, and 1 divides by zero in dominance
// ((peakShare - 1) / (1 - 1)), which scores a perfect win as no dominance.
const openUnit = v.pipe(num, v.gtValue(0), v.ltValue(1))
// Grill Master is bought through the item purchase action under this id, so no item may take it.
export const GRILL_MASTER_ID = 'grill-master'
// The balance harness counts dividend, Franchise and Night Shift purchases under these keys, beside item ids, so no item may
// take them.
export const DIVIDEND_PURCHASE_KEY = 'dividend'
export const FRANCHISE_PURCHASE_KEY = 'franchise'
export const NIGHT_SHIFT_PURCHASE_KEY = 'night-shift'
const RESERVED_ITEM_IDS: Readonly<Record<string, string>> = {
  [GRILL_MASTER_ID]: 'Grill Master',
  [DIVIDEND_PURCHASE_KEY]: 'dividend purchases',
  [FRANCHISE_PURCHASE_KEY]: 'Franchise purchases',
  [NIGHT_SHIFT_PURCHASE_KEY]: 'Night Shift purchases',
}
const id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(-[a-z0-9]+)*$/))

// Which schema each balance key uses is the only place a range rule lives. Keys not named
// as probabilities or counts are non-negative rates, costs or multipliers.
const MAX_CLOCK_JUMP_DAYS = 36_500

const BALANCE_SPEC = {
  // Loop (architecture 6.3)
  TICK_MS: count,
  MAX_STEPS_PER_FRAME: count,
  PUBLISH_MS: count,
  BACKGROUND_MAX_GAP_SECONDS: count,
  // Wake-up and clock guard
  WELCOME_BACK_MIN_SECONDS: nonNeg,
  CLOCK_JUMP_MAX_DAYS: positive,
  MAX_BOUNDARIES_PER_STEP: count,
  // Clicks and items
  CLICK_CAP: positive,
  // A click spends a whole token, so a burst under 1 would block every click.
  CLICK_BURST: v.pipe(num, v.minValue(1)),
  CLICK_FLAT: nonNeg,
  CLICK_FLAT_PER_LEVEL: nonNeg,
  CLICK_INCOME_SHARE: prob,
  ITEM_COST_GROWTH: positive,
  GRILL_MASTER_BASE_COST: nonNeg,
  MILESTONE_SMALL: positive,
  MILESTONE_BIG: positive,
  MILESTONE_BIG_GLOBAL: positive,
  SIG_BUN_GLOBAL: positive,
  COUNTER_STRENGTH_BASE: positive,
  SIG_GM_COUNTER: positive,
  SIG_GRIDDLE_SHARE: positive,
  // Shrinking effects: above 1 they would lengthen the interval or event instead.
  SIG_CONDIMENT_INTERVAL: unitInterval,
  SIG_URN_EVENT: unitInterval,
  AUTO_COUNTER_RATE: nonNeg,
  // Dividends, shares, dimensions
  // A price of 0 seconds is a free upgrade the core refuses, and growth under 1 would make later upgrades cheaper.
  DIVIDEND_UPGRADE_SECONDS: positive,
  DIVIDEND_UPGRADE_GROWTH: v.pipe(num, v.minValue(1)),
  DIVIDEND_STEP: prob,
  DIVIDEND_CAP: prob,
  DIVIDEND_MIN: prob,
  DIVIDEND_MAX: prob,
  SHARES_BASE: nonNeg,
  SHARES_TIER_GROWTH: positive,
  SHARES_DOMINANCE_MAX: nonNeg,
  DIM_SCALE: nonNeg,
  DIM_REFERENCE: positive,
  DIM_EXPONENT: positive,
  // Rival and winning
  WIN_THRESHOLD: openUnit,
  DOMINANCE_TIME_CAP: positive,
  DOMINANCE_SHARE_WEIGHT: prob,
  DOMINANCE_TIME_WEIGHT: prob,
  RIVAL_REGION_BASE: nonNeg,
  RIVAL_REGION_STEP: positive,
  RIVAL_LOCATION_STEP: positive,
  RIVAL_GROWTH: nonNeg,
  RIVAL_LIMIT_RATIO: v.pipe(num, v.minValue(1)),
  RIVAL_OFFLINE_RATE: prob,
  LOCATION_MAX_SECONDS: positive,
  // Events, customers, mini-games
  EVENT_INTERVAL: positive,
  CUSTOMER_INTERVAL: positive,
  CUSTOMER_STAY_SECONDS: positive,
  CUSTOMER_WEIGHT_CRITIC: nonNeg,
  CUSTOMER_WEIGHT_BULK: nonNeg,
  // A factor of 1 would be no reward, so it must be above 1.
  CUSTOMER_CRITIC_FREE_MULTIPLIER: v.pipe(num, v.gtValue(1)),
  CUSTOMER_CRITIC_FREE_SECONDS: positive,
  CUSTOMER_BULK_FREE_SECONDS: positive,
  CUSTOMER_CRITIC_BIG_MULTIPLIER: v.pipe(num, v.gtValue(1)),
  CUSTOMER_CRITIC_BIG_SECONDS: positive,
  CUSTOMER_BULK_BIG_SECONDS: positive,
  // Relaxed timing only ever gives more time (WCAG 2.2.1), and the debug skip bound relies on it.
  RELAXED_TIME_SCALE: v.pipe(num, v.minValue(1)),
  MINIGAME_COOLDOWN: nonNeg,
  MINIGAME_REWARD_CAP: prob,
  SC_SPAWN_INTERVAL: positive,
  SC_BURNT_SHARE: prob,
  SC_POINTS: nonNeg,
  SC_BURNT_PENALTY: nonNeg,
  // Offline
  OFFLINE_RATE: prob,
  OFFLINE_CAP_HOURS: nonNeg,
  BEFORE_YOU_GO_CAP_HOURS: nonNeg,
  BEFORE_YOU_GO_RATE: nonNeg,
  NIGHT_SHIFT_MAX_LEVEL: v.pipe(num, v.integer(), v.minValue(0)),
  NIGHT_SHIFT_BASE_HOURS: nonNeg,
  NIGHT_SHIFT_GROWTH: positive,
  NIGHT_SHIFT_RATE_STEP: nonNeg,
  NIGHT_SHIFT_CAP_STEP_HOURS: nonNeg,
  // Achievements, generation, harness
  ACHIEVEMENT_BONUS: nonNeg,
  FAMILY_BASE: positive,
  FAMILY_STEP: v.pipe(num, v.minValue(1)),
  GENERATED_BASE: positive,
  START_CASH: nonNeg,
  INCOME_CURVE_HORIZON_S: positive,
  INCOME_CURVE_FIRST_PURCHASE_S: positive,
  // Longest bot jump, in seconds, while boundaries (customers, events) are pending.
  HARNESS_MAX_JUMP: positive,
  // How many levels ahead the bot looks for a milestone when judging a purchase.
  MILESTONE_LOOKAHEAD: count,
  // A stage may take at most this many times the previous comparable stage (stall detection).
  STALL_RATIO: v.pipe(num, v.gtValue(1)),
} as const

export const BALANCE_KEYS = Object.keys(BALANCE_SPEC) as (keyof typeof BALANCE_SPEC)[]

const BalanceSchema = v.strictObject(BALANCE_SPEC)

const ItemSchema = v.strictObject({ id, name: v.string(), baseCost: positive, baseOutput: nonNeg })

const LocationSchema = v.strictObject({
  id,
  name: v.string(),
  // The rival's branch at this location (GDD "Locations and rival names").
  rivalName: v.pipe(v.string(), v.trim(), v.minLength(1)),
  // Scales RIVAL_GROWTH per location: 1.0 to 1.5 in the GDD.
  rivalGrowthScale: v.pipe(num, v.minValue(Number.MIN_VALUE)),
})

const RegionSchema = v.strictObject({
  id,
  name: v.string(),
  tierLabel: v.pipe(v.string(), v.trim(), v.minLength(1)),
  itemIds: v.array(id),
  locations: v.pipe(v.array(LocationSchema), v.minLength(1)),
})

// Signature effects look these items up by id (core/state/signature.ts), so a missing one would
// silently disable its effect. The one list: the schema, the effects and the harness's probes share it.
export const SIGNATURE_ITEMS = {
  bun: 'bun-tray',
  condiment: 'condiment-station',
  griddle: 'second-griddle',
  urn: 'tea-urn',
} as const
export const SIGNATURE_ITEM_IDS: readonly string[] = Object.values(SIGNATURE_ITEMS)

// A rival event (GDD "Rival events"): while active it scales the player's income or the rival's.
// `multiplier` is the full-strength effect; the Tea Urn signature moves it towards 1 at the start.
// `counterFactor` is what countering reads, stored with the active event.
const EventSchema = v.strictObject({
  id,
  name: v.string(),
  target: v.picklist(['yours', 'rival']),
  multiplier: positive,
  durationSeconds: positive,
  counterFactor: positive,
})

// The Franchise tree's four upgrades (GDD Upgrade Trees). Each has its own meaning for `effect`, fixed by
// the id and checked below: Sharper Tongs adds it to the counter strength per level, Open Late multiplies the
// customer interval by it, Float in the Till adds that many minutes of previous income, Handbook multiplies income.
export const FRANCHISE_IDS = {
  tongs: 'sharper-tongs',
  openLate: 'open-late',
  float: 'float-in-the-till',
  handbook: 'franchise-handbook',
} as const
const FRANCHISE_ID_LIST: readonly string[] = Object.values(FRANCHISE_IDS)

const FranchiseSchema = v.strictObject({
  id: v.picklist(Object.values(FRANCHISE_IDS)),
  name: v.string(),
  maxLevel: count,
  baseCost: positive,
  costGrowth: v.pipe(num, v.minValue(1)),
  effect: num,
})

// Reward bands of a mini-game score (GDD "Mini-games"), lowest first. A claim names a band, so the four ids are fixed.
export const BAND_IDS = ['bad', 'ok', 'good', 'perfect'] as const

const BandSchema = v.strictObject({ id: v.picklist(BAND_IDS), minScore: nonNeg, bandFraction: unitInterval })

// When a game is available (GDD "Mini-games"): from the start, or from a dimension (Order Memory, Phase 3).
const UnlockSchema = v.variant('kind', [
  v.strictObject({ kind: v.literal('start') }),
  v.strictObject({ kind: v.literal('dimension'), dimension: v.pipe(num, v.integer(), v.minValue(2)) }),
])
export type UnlockRule = v.InferOutput<typeof UnlockSchema>

// A claim names a band and no game, so every game must agree on a band's fraction.
const MinigameSchema = v.strictObject({
  id,
  name: v.string(),
  unlock: UnlockSchema,
  bands: v.pipe(v.array(BandSchema), v.length(BAND_IDS.length)),
})

// The counters an achievement may name (Story 8.1), read by `core/achievements`. Shares counters read `sharesEarned`, never
// `shares` (owner decision OD6). `highestIncomePerSecond` is the best total income before rival events.
export const COUNTER_NAMES = [
  'clicks',
  'eventsCountered',
  'customersServed',
  'locationsConquered',
  'cashEarned',
  'sharesEarned',
  'highestIncomePerSecond',
  'grillMasterLevel',
] as const
export type CounterName = (typeof COUNTER_NAMES)[number]
// The counters Move on resets with the item levels, so one can be read beside an item level of the same location run
// (`counterWithoutItem`): the others are for the whole game.
const LOCATION_RUN_COUNTERS = ['grillMasterLevel'] as const satisfies readonly CounterName[]

// Every core event an achievement may wait for; `achievementUnlocked` is left out so an achievement cannot depend on itself.
export const ACHIEVEMENT_EVENT_TYPES = [
  'click',
  'buy',
  'milestone',
  'win',
  'customerArrived',
  'regionComplete',
  'eventStart',
  'eventCountered',
  'eventExpired',
  'toast',
  'beforeMoveOn',
] as const
// Only these three carry an `id` (the rival event's config id), so only they may be matched by one.
const EVENTS_WITH_ID: readonly string[] = ['eventStart', 'eventCountered', 'eventExpired']

// The quality-of-life features an achievement can unlock (GDD Meta-Progression); Story 8.5 reads them.
export const ACHIEVEMENT_UNLOCKS = ['bulk-buy', 'auto-counter'] as const

// The counters that count whole things: a threshold of 0 would unlock at the start and a fraction could never be met
// exactly. A record keyed by every counter name, so a counter added later has to say which kind it is.
const WHOLE_COUNTERS: Readonly<Record<CounterName, boolean>> = {
  clicks: true,
  eventsCountered: true,
  customersServed: true,
  locationsConquered: true,
  grillMasterLevel: true,
  cashEarned: false,
  sharesEarned: false,
  highestIncomePerSecond: false,
}

// State conditions read saved state, so they hold on a load. Region numbers are one-based, like `dimensionUnlockRegion`.
// `event` reads the unsaved outbox and `absence` the length of the absence a settle reports, so neither is retroactive.
const ConditionSchema = v.variant('kind', [
  v.strictObject({ kind: v.literal('counter'), counter: v.picklist(COUNTER_NAMES), threshold: positive }),
  v.strictObject({ kind: v.literal('itemLevel'), item: id, threshold: count }),
  v.strictObject({ kind: v.literal('endOfSlice') }),
  v.strictObject({ kind: v.literal('regionComplete'), region: count }),
  v.strictObject({ kind: v.literal('winWithoutClicks') }),
  v.strictObject({
    kind: v.literal('counterWithoutItem'),
    counter: v.picklist(LOCATION_RUN_COUNTERS),
    threshold: positive,
    item: id,
  }),
  v.strictObject({ kind: v.literal('absence'), seconds: positive }),
  v.strictObject({ kind: v.literal('event'), event: v.picklist(ACHIEVEMENT_EVENT_TYPES), id: v.optional(id) }),
])
// At most 64 characters, the longest id a save will hold (`payload.ts`), so a config can never write a save that will not load.
const AchievementSchema = v.strictObject({
  id: v.pipe(id, v.maxLength(64)),
  name: v.string(),
  condition: ConditionSchema,
  unlock: v.optional(v.picklist(ACHIEVEMENT_UNLOCKS)),
  // A hidden achievement's name is withheld by `core.achievements.list` until it unlocks (Story 8.3, 10.3).
  hidden: v.optional(v.boolean()),
})

// The counters a generated family may follow (Story 8.4): the whole-game ones. Grill Master level is the location run's
// and Move on resets it, so a family on it could lose progress.
export const FAMILY_COUNTER_NAMES = [
  'clicks',
  'eventsCountered',
  'customersServed',
  'locationsConquered',
  'cashEarned',
  'sharesEarned',
  'highestIncomePerSecond',
] as const satisfies readonly CounterName[]

// A generated family (Story 8.4): threshold `n` (from 0) is `base * step^n`. A step of 1 or less would cross every
// threshold at once, and one barely above 1 would make `crossedBy`'s logarithm estimate miss by many thresholds on a
// huge counter, so 1.01 is the floor. Generated ids are events only: they never enter a save.
const FAMILY_MIN_STEP = 1.01
const text = v.pipe(v.string(), v.minLength(1))
// A family id keys the stored counts record, and `counts['constructor']` reads the prototype's function, not a missing 0.
const familyId = v.pipe(
  id,
  v.check((x) => !(x in Object.prototype), 'must not be a name every object already has'),
)
const FamilySchema = v.strictObject({
  id: familyId,
  name: text,
  counter: v.picklist(FAMILY_COUNTER_NAMES),
  base: positive,
  step: v.pipe(num, v.minValue(FAMILY_MIN_STEP)),
  names: v.pipe(v.array(text), v.minLength(1)),
})

const TierSchema = v.strictObject({ id, every: v.pipe(num, v.integer(), v.minValue(1)) })

type Step = { key: string | number; value: unknown }

// Trap: valibot gives no public way to build issue paths in a custom check, so these items are
// hand-made. A test pins the dotted paths; revisit on any valibot major upgrade.
// valibot wants full path items to build a dotted path; this makes them from (key, value) steps.
const pathOf = (steps: Step[]) =>
  steps.map(({ key, value }) => ({
    type: typeof key === 'number' ? 'array' : 'object',
    origin: 'value',
    input: undefined,
    key,
    value,
  })) as unknown as [never, ...never[]]

export const ConfigSchema = v.pipe(
  v.strictObject({
    balance: BalanceSchema,
    milestoneTiers: v.pipe(v.array(TierSchema), v.minLength(1)),
    items: v.pipe(v.array(ItemSchema), v.minLength(1)),
    regions: v.pipe(v.array(RegionSchema), v.minLength(1)),
    dimensionUnlockRegion: count,
    events: v.pipe(v.array(EventSchema), v.minLength(1)),
    franchise: v.pipe(v.array(FranchiseSchema), v.length(FRANCHISE_ID_LIST.length)),
    minigames: v.pipe(v.array(MinigameSchema), v.minLength(1)),
    achievements: v.array(AchievementSchema),
    families: v.array(FamilySchema),
  }),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return
    const { milestoneTiers, items, regions, events, franchise, minigames, achievements, families } = dataset.value
    const { dimensionUnlockRegion } = dataset.value
    if (dimensionUnlockRegion > regions.length) {
      addIssue({
        message: 'must be at most the number of regions',
        path: pathOf([{ key: 'dimensionUnlockRegion', value: dimensionUnlockRegion }]),
      })
    }
    milestoneTiers.forEach((tier, i) => {
      const prev = milestoneTiers[i - 1]
      if (prev !== undefined && (tier.every <= prev.every || tier.every % prev.every !== 0)) {
        addIssue({
          message: `tier "${tier.id}" must be a larger multiple of the one before it`,
          path: pathOf([
            { key: 'milestoneTiers', value: milestoneTiers },
            { key: i, value: tier },
            { key: 'every', value: tier.every },
          ]),
        })
      }
    })
    const lists: (readonly [string, { id: string }[]])[] = [
      ['items', items],
      ['regions', regions],
      ['milestoneTiers', milestoneTiers],
      ['events', events],
      ['franchise', franchise],
      ['minigames', minigames],
      ['achievements', achievements],
      ['families', families],
      ...regions.map((r, i) => [`regions.${i}.locations`, r.locations] as const),
    ]
    for (const [kind, list] of lists) {
      const seen = new Set<string>()
      list.forEach((entry, i) => {
        if (seen.has(entry.id)) {
          addIssue({
            message: `duplicate id "${entry.id}"`,
            path: pathOf([
              ...kind.split('.').map((part) => ({ key: /^\d+$/.test(part) ? Number(part) : part, value: list })),
              { key: i, value: entry },
              { key: 'id', value: entry.id },
            ]),
          })
        }
        seen.add(entry.id)
      })
    }
    // Tier ids are fixed by the GDD; milestone.ts looks them up by name.
    const tierIds = ['small', 'big', 'huge']
    const tierKey = (i: number, value: unknown) => [
      { key: 'milestoneTiers', value: milestoneTiers },
      ...(milestoneTiers[i] === undefined
        ? []
        : [
            { key: i, value: milestoneTiers[i] },
            { key: 'id', value },
          ]),
    ]
    if (milestoneTiers.length !== tierIds.length) {
      addIssue({
        message: `milestoneTiers must be exactly ${tierIds.join(', ')}`,
        path: pathOf(tierKey(-1, undefined)),
      })
    } else {
      milestoneTiers.forEach((tier, i) => {
        if (tier.id === tierIds[i]) return
        addIssue({ message: `milestone tier ${i} must be "${tierIds[i]}"`, path: pathOf(tierKey(i, tier.id)) })
      })
    }
    items.forEach((item, i) => {
      if (!Object.hasOwn(RESERVED_ITEM_IDS, item.id)) return
      addIssue({
        message: `id "${item.id}" is reserved for ${RESERVED_ITEM_IDS[item.id]}`,
        path: pathOf([
          { key: 'items', value: items },
          { key: i, value: item },
          { key: 'id', value: item.id },
        ]),
      })
    })
    const present = new Set(items.map((item) => item.id))
    for (const sigId of SIGNATURE_ITEM_IDS) {
      if (present.has(sigId)) continue
      addIssue({
        message: `missing signature item "${sigId}"`,
        path: pathOf([{ key: 'items', value: items }]),
      })
    }
    // `v.length` and the id picklist with the duplicate check above leave each id exactly once; the effect's
    // range depends on which upgrade it is.
    const effectRange: Record<string, readonly [(x: number) => boolean, string]> = {
      [FRANCHISE_IDS.tongs]: [(x) => x >= 0, 'must be 0 or more (counter strength added per level)'],
      [FRANCHISE_IDS.openLate]: [(x) => x > 0 && x <= 1, 'must be above 0 and at most 1 (it shortens the interval)'],
      [FRANCHISE_IDS.float]: [(x) => x >= 0, 'must be 0 or more (minutes of previous income per level)'],
      [FRANCHISE_IDS.handbook]: [(x) => x >= 1, 'must be at least 1 (an income multiplier per level)'],
    }
    franchise.forEach((entry, i) => {
      const at = (key: 'effect' | 'costGrowth') =>
        pathOf([
          { key: 'franchise', value: franchise },
          { key: i, value: entry },
          { key, value: entry[key] },
        ])
      const range = effectRange[entry.id]
      if (range !== undefined && !range[0](entry.effect)) addIssue({ message: range[1], path: at('effect') })
      // At the level limit nothing may overflow: a huge effect or limit would reach derive as Infinity or 0.
      // Tongs and Float add `effect` per level, so their total is linear; Open Late and the Handbook compound it.
      // Float's total is then scaled to seconds (x60) and by income.
      const additive = entry.id === FRANCHISE_IDS.tongs || entry.id === FRANCHISE_IDS.float
      const top = additive
        ? entry.effect * entry.maxLevel * (entry.id === FRANCHISE_IDS.float ? 60 : 1)
        : entry.effect ** entry.maxLevel
      if (!Number.isFinite(top))
        addIssue({ message: 'is too large at maxLevel: the effect would overflow', path: at('effect') })
      if (!Number.isFinite(entry.baseCost * entry.costGrowth ** entry.maxLevel))
        addIssue({ message: 'is too large at maxLevel: the cost would overflow', path: at('costGrowth') })
      if (entry.id === FRANCHISE_IDS.openLate && entry.effect ** entry.maxLevel === 0)
        addIssue({ message: 'is too small at maxLevel: the interval factor would reach 0', path: at('effect') })
    })
    // A threshold the game cannot meet, or an item or event that is not in the config, would make an achievement
    // unreachable without a word, so each is refused with its path.
    const locationCount = regions.reduce((n, region) => n + region.locations.length, 0)
    achievements.forEach((entry, i) => {
      const c = entry.condition
      const where = (key: string, value: unknown) =>
        pathOf([
          { key: 'achievements', value: achievements },
          { key: i, value: entry },
          { key: 'condition', value: c },
          { key, value },
        ])
      if (c.kind === 'counter' || c.kind === 'counterWithoutItem') {
        if (WHOLE_COUNTERS[c.counter] && !Number.isInteger(c.threshold))
          addIssue({
            message: `${c.counter} counts whole things, so the threshold must be a whole number`,
            path: where('threshold', c.threshold),
          })
        if (c.counter === 'locationsConquered' && c.threshold > locationCount)
          addIssue({
            message: `the config has only ${locationCount} locations to conquer`,
            path: where('threshold', c.threshold),
          })
      }
      if ((c.kind === 'itemLevel' || c.kind === 'counterWithoutItem') && !items.some((item) => item.id === c.item))
        addIssue({ message: `unknown item "${c.item}"`, path: where('item', c.item) })
      if (c.kind === 'regionComplete' && c.region > regions.length)
        addIssue({ message: `the config has only ${regions.length} regions`, path: where('region', c.region) })
      if (c.kind !== 'event' || c.id === undefined) return
      const at = pathOf([
        { key: 'achievements', value: achievements },
        { key: i, value: entry },
        { key: 'condition', value: c },
        { key: 'id', value: c.id },
      ])
      if (!EVENTS_WITH_ID.includes(c.event))
        addIssue({ message: `a "${c.event}" event carries no id to match`, path: at })
      else if (!events.some((e) => e.id === c.id)) addIssue({ message: `unknown rival event "${c.id}"`, path: at })
    })
    families.forEach((entry, i) => {
      if (WHOLE_COUNTERS[entry.counter] && !Number.isInteger(entry.base))
        addIssue({
          message: `${entry.counter} counts whole things, so the base must be a whole number`,
          path: pathOf([
            { key: 'families', value: families },
            { key: i, value: entry },
            { key: 'base', value: entry.base },
          ]),
        })
    })
    // A claim names a band and no game, so a band must mean the same fraction in every game.
    minigames.forEach((game, g) => {
      const at = (i: number, key: 'id' | 'minScore' | 'bandFraction') =>
        pathOf([
          { key: 'minigames', value: minigames },
          { key: g, value: game },
          { key: 'bands', value: game.bands },
          { key: i, value: game.bands[i] },
          { key, value: game.bands[i]![key] },
        ])
      game.bands.forEach((band, i) => {
        const prev = game.bands[i - 1]
        if (band.id !== BAND_IDS[i]) addIssue({ message: `band ${i} must be "${BAND_IDS[i]}"`, path: at(i, 'id') })
        if (i === 0 && band.minScore !== 0)
          addIssue({ message: 'the lowest band must start at 0, so it is always paid', path: at(i, 'minScore') })
        if (prev !== undefined && band.minScore <= prev.minScore)
          addIssue({ message: 'must be above the band before it', path: at(i, 'minScore') })
        if (prev !== undefined && band.bandFraction < prev.bandFraction)
          addIssue({ message: 'must not be below the band before it', path: at(i, 'bandFraction') })
        const first = minigames[0]!.bands[i]
        if (g > 0 && first !== undefined && band.bandFraction !== first.bandFraction)
          addIssue({
            message: `must equal the fraction of the first game's ${band.id} band`,
            path: at(i, 'bandFraction'),
          })
      })
    })
    const known = new Set(items.map((item) => item.id))
    const listed = new Set(regions.flatMap((r) => r.itemIds))
    items.forEach((item, i) => {
      if (listed.has(item.id)) return
      addIssue({
        message: `item "${item.id}" is in no region`,
        path: pathOf([
          { key: 'items', value: items },
          { key: i, value: item },
          { key: 'id', value: item.id },
        ]),
      })
    })
    regions.forEach((region, r) => {
      const seen = new Set<string>()
      region.itemIds.forEach((itemId, i) => {
        if (seen.has(itemId)) {
          addIssue({
            message: `item "${itemId}" listed twice`,
            path: pathOf([
              { key: 'regions', value: regions },
              { key: r, value: region },
              { key: 'itemIds', value: region.itemIds },
              { key: i, value: itemId },
            ]),
          })
        }
        seen.add(itemId)
      })
    })
    const b = dataset.value.balance
    const relation = (ok: boolean, key: keyof typeof b, message: string) => {
      if (!ok)
        addIssue({
          message,
          path: pathOf([
            { key: 'balance', value: b },
            { key, value: b[key] },
          ]),
        })
    }
    relation(b.DIVIDEND_MIN <= b.DIVIDEND_MAX, 'DIVIDEND_MIN', 'must not exceed DIVIDEND_MAX')
    relation(b.DIVIDEND_MAX <= b.DIVIDEND_CAP, 'DIVIDEND_MAX', 'must not exceed DIVIDEND_CAP')
    relation(b.DIVIDEND_STEP <= b.DIVIDEND_CAP, 'DIVIDEND_STEP', 'must not exceed DIVIDEND_CAP')
    relation(
      Math.abs(b.DOMINANCE_SHARE_WEIGHT + b.DOMINANCE_TIME_WEIGHT - 1) < 1e-9,
      'DOMINANCE_TIME_WEIGHT',
      'must sum with DOMINANCE_SHARE_WEIGHT to 1',
    )
    relation(
      b.CUSTOMER_WEIGHT_CRITIC + b.CUSTOMER_WEIGHT_BULK > 0,
      'CUSTOMER_WEIGHT_CRITIC',
      'customer weights must not both be 0',
    )
    relation(
      b.CLICK_INCOME_SHARE * b.SIG_GRIDDLE_SHARE <= 1,
      'SIG_GRIDDLE_SHARE',
      'times CLICK_INCOME_SHARE must not exceed 1, or a click would out-earn a second of income',
    )
    // The ceiling on passive absence income (Story 6.5), a schema rule rather than a clamp in derive: the base rate, the
    // best before-you-go boost (a perfect band, fraction 1) and every Night Shift level together stay within 1, so
    // passive income while away never passes playing. The welcome-back claim (the GDD's x2) is a separate, active reward and
    // is outside it. The shipped values reach 0.95.
    relation(
      b.OFFLINE_RATE +
        b.BEFORE_YOU_GO_RATE * b.MINIGAME_REWARD_CAP +
        b.NIGHT_SHIFT_MAX_LEVEL * b.NIGHT_SHIFT_RATE_STEP <=
        1 + 1e-9,
      'OFFLINE_RATE',
      'plus the best before-you-go boost and every Night Shift level must not exceed 1, or passive absence income would out-earn playing (the welcome-back claim, called x2 in the GDD, is a separate, active reward and is not counted here)',
    )
    // Boosts and Night Shift only raise the cap, so the base cap is the least a capped absence credits. The minimum must
    // sit strictly below it (owner decision Q8): a minimum above the cap offers no absence a welcome-back, and a cap of
    // 0 hours is refused for every minimum. The base cap is judged on purpose, ignoring any boost.
    relation(
      b.WELCOME_BACK_MIN_SECONDS < b.OFFLINE_CAP_HOURS * SECONDS_PER_HOUR,
      'WELCOME_BACK_MIN_SECONDS',
      'must be strictly below the base cap (OFFLINE_CAP_HOURS converted to seconds), so that a capped absence always credits more than the minimum',
    )
    // A free level would be refused forever (a price of 0 is never sold), so the config could not mean it.
    relation(
      b.NIGHT_SHIFT_MAX_LEVEL === 0 || b.NIGHT_SHIFT_BASE_HOURS > 0,
      'NIGHT_SHIFT_BASE_HOURS',
      'must be above 0 while NIGHT_SHIFT_MAX_LEVEL is, or no level could be bought',
    )
    // Derive prices a maxed line too, at GROWTH^MAX_LEVEL, one power beyond the last purchasable level; the bound is that.
    relation(
      Number.isFinite(b.NIGHT_SHIFT_BASE_HOURS * SECONDS_PER_HOUR * b.NIGHT_SHIFT_GROWTH ** b.NIGHT_SHIFT_MAX_LEVEL),
      'NIGHT_SHIFT_GROWTH',
      'is too large at NIGHT_SHIFT_MAX_LEVEL: the price would overflow',
    )
    relation(
      b.INCOME_CURVE_FIRST_PURCHASE_S <= b.INCOME_CURVE_HORIZON_S,
      'INCOME_CURVE_FIRST_PURCHASE_S',
      'must not exceed INCOME_CURVE_HORIZON_S',
    )
    relation(
      b.CLOCK_JUMP_MAX_DAYS * 86_400 > b.BACKGROUND_MAX_GAP_SECONDS,
      'CLOCK_JUMP_MAX_DAYS',
      'must be longer than BACKGROUND_MAX_GAP_SECONDS, or every absence would read as a bad clock',
    )
    // A century is the bound on a bound: a huge value would let any clock edit through (architecture 8.3).
    relation(b.CLOCK_JUMP_MAX_DAYS <= MAX_CLOCK_JUMP_DAYS, 'CLOCK_JUMP_MAX_DAYS', 'must not exceed 36500 days')
    regions.forEach((region, r) => {
      region.itemIds.forEach((itemId, i) => {
        if (known.has(itemId)) return
        addIssue({
          message: `unknown item "${itemId}"`,
          path: pathOf([
            { key: 'regions', value: regions },
            { key: r, value: region },
            { key: 'itemIds', value: region.itemIds },
            { key: i, value: itemId },
          ]),
        })
      })
    })
  }),
)

export type GameConfig = v.InferOutput<typeof ConfigSchema>
export type BalanceConfig = GameConfig['balance']
