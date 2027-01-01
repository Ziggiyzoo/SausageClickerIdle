import type { Big } from '../big/index.ts'
import type { RngSnapshot } from '../rng/index.ts'

// A scheduled change at an absolute simulation time. `kind` selects the handler registered with
// createStep; stories that add a kind (customer spawn, boost end, ...) add its handler.
export type Boundary = { readonly at: number; readonly kind: string }

// The first six are the Phase 5 audio hooks, each raised by the story that owns it (click 2.2,
// buy 2.1, milestone 2.4, win 4.2, customerArrived 9.1, eventStart 4.5). Payloads are added by
// that story, so audio needs no core change. `regionComplete` is raised once, at the win of a
// region's last location; the end-of-slice screen and the achievements read it.
export type GameEvent =
  | {
      readonly type: 'click' | 'buy' | 'milestone' | 'win' | 'regionComplete'
      readonly at: number
    }
  // `id` is the customer's type, so the UI and audio can tell the two apart (Story 9.1).
  | { readonly type: 'customerArrived'; readonly at: number; readonly id: CustomerType }
  // `id` is the event's config id, so the UI and audio can tell the three apart.
  | { readonly type: 'eventStart'; readonly at: number; readonly id: string }
  // Raised when clicks end an event early (never by its natural end); `id` is as for eventStart.
  | { readonly type: 'eventCountered'; readonly at: number; readonly id: string }
  // Raised when a rival event runs to its natural end (Story 8.3); `id` is as for eventStart. Never by a counter, by Move on
  // or by a reload: those end an event without it.
  | { readonly type: 'eventExpired'; readonly at: number; readonly id: string }
  // Raised when an achievement unlocks (Story 8.1); `id` is its config id.
  | { readonly type: 'achievementUnlocked'; readonly at: number; readonly id: string }
  | { readonly type: 'toast'; readonly at: number; readonly message: string }
  // Raised by Move on for Epic 7's autosave. A hook, not audio; it carries no payload.
  | { readonly type: 'beforeMoveOn'; readonly at: number }

// Permanent until Move on, even if share falls back below the threshold (D15).
export type Win = { readonly heldSince: number; readonly peakShare: number }

// One per location the player has left, and one for a region's final location from its win.
// Plain data that Epic 5 pays dividends and Shares from: `startDividendPct` is the Cash dividend's
// starting percentage and `dominanceBonus` the fractional bonus to the Shares rate. `peakShare` and
// `secondsHeld` are the inputs that produced `dominance`, kept for the report.
export type Conquered = {
  readonly region: number
  readonly location: number
  readonly peakShare: number
  readonly secondsHeld: number
  readonly dominance: number
  readonly startDividendPct: number
  readonly dominanceBonus: number
}

// The rival event in progress. `multiplier` is the effect as it applies (the Tea Urn already
// applied) and `endsAt` the end already scaled, both fixed when the event starts. `counterFactor`
// is kept for countering, and `counter` is what counted clicks have added so far (clickValue x
// counterStrength each). Never saved: no event runs offline, and a load starts with none.
export type ActiveEvent = {
  readonly id: string
  readonly target: 'yours' | 'rival'
  readonly multiplier: number
  readonly counterFactor: number
  readonly counter: Big
  readonly startedAt: number
  readonly endsAt: number
}

// The customer types of Phase 1 (GDD "Customers"); the ids are what `customerArrived` carries.
export type CustomerType = 'food-critic' | 'bulk-order'

// The customer present, if any (Story 9.1). `leavesAt` is the arrival plus the stay, already stretched by the time scale of
// the moment it arrived, or Infinity under Customers wait (Story 10.6): a number that is never saved or serialised. Never
// saved: no customer appears offline, and a load starts with none.
export type ActiveCustomer = {
  readonly type: CustomerType
  readonly arrivedAt: number
  readonly leavesAt: number
  // Present while the customer's bigger reward is being played (Story 9.5, OD6). The stay stops: `customerLeave` is gone, and
  // `leavesAt` is stale until the session ends, which schedules it again `remaining` seconds on (not under Customers wait). The seed is the session's,
  // drawn from the `minigame` stream by the action that opened it. Never saved, like the customer.
  readonly session?: CustomerSession
}

export type CustomerSession = { readonly gameId: string; readonly seed: number; readonly remaining: number }

// Which offline reward a session is played for (Story 9.6): the welcome-back x2 or the before-you-go boost.
export type OfflineRoute = 'welcomeBack' | 'beforeYouGo'

// The mini-game session the core opened for one of the offline rewards, its seed drawn from the `minigame` stream by the
// action that opened it. At most one session is open across all three reward routes, which is what lets a claim never block
// the game that is open. Never saved, like a customer's session.
export type OfflineSession = { readonly route: OfflineRoute; readonly gameId: string; readonly seed: number }

// A Food critic's free reward: income x `multiplier` until `endsAt`, which a `customerBoostEnd` boundary ends. Never saved
// (D16 clears timed boosts at Move on; a load starts with none).
export type CustomerBoost = { readonly multiplier: number; readonly endsAt: number }

// What a settle returns for the welcome-back screen (architecture 8.1).
export type OfflineSummary = {
  readonly awaySeconds: number
  readonly creditedSeconds: number
  readonly cashEarned: Big
  readonly sharesEarned: Big
  readonly capped: boolean
  readonly rate: number
  readonly shareBefore: number
  readonly shareAfter: number
  readonly departureEvent: {
    readonly id: string
    readonly name: string
    // Share at departure (0 to 1) with the event in effect. The regular comparison ignores the event.
    readonly shareAtDeparture: number
    // Percentage change from event-free Cash credit. Null without a positive baseline or a reportable change.
    readonly cashPercent: number | null
  } | null
  // The Cash the before-you-go boost added to `cashEarned` (0 when none applied), so a screen and the harness can
  // show what it was worth.
  readonly boostCashEarned: Big
  readonly boostSharesEarned: Big
}

// The pending welcome-back record (Story 6.3): the last absence that credited enough, and earned Cash, to welcome the player back, and
// its one-time x2 offer. `bonus` is what the claim paid, null while unclaimed. Never saved: a load starts with none.
export type WelcomeBack = {
  readonly summary: OfflineSummary
  readonly claimed: boolean
  readonly bonus: Big | null
}

// Saved, because the player closes the tab to leave.
export type BeforeYouGo = { readonly band: string; readonly fraction: number }

// What a dimension reset (Phase 2) clears: the registry `DIMENSION_SCOPE_KEYS` in state.ts lists every key. Night
// Shift levels live here, so the reset is one replacement and a new scoped value cannot be forgotten.
export type DimensionScope = { readonly nightShift: number }

export type WinCheck = (state: GameState, ctx: DeriveContext) => GameState

// Plain data. Nothing derivable lives here (architecture 6.1): income and costs come from derive.
export type GameState = {
  readonly seed: number
  // Simulation seconds. Moves only in step.
  readonly time: number
  // Seconds of dt not yet consumed because the boundary cap stopped a call early.
  readonly pending: number
  // Bumped by anything that changes what derive returns; derive memoises on it.
  readonly revision: number
  readonly cash: Big
  // Shares held, and every Share ever earned. Both grow in step from the conquered locations' rate; the
  // Franchise (Story 5.4) spends from `shares` only, so `sharesEarned` is what achievements and the
  // dimension currency read.
  readonly shares: Big
  readonly sharesEarned: Big
  readonly owned: Readonly<Record<string, number>>
  // Grill Master level and counted clicks: plain counts, kept apart from `owned` so item income
  // and the location reset treat them separately.
  readonly grillMaster: number
  readonly clicks: number
  // Never above `clicks`.
  readonly locationClicks: number
  // Rival events ended by clicks (never by their natural end). Saved in the payload (architecture 9.1 `counters`); Epic 8's achievements read it.
  readonly eventsCountered: number
  // Achievement counters (Story 8.1, saved). Customers served is raised by Epic 9; until then only a test sets it.
  // `cashEarned` is every Cash credited by play: income, counted clicks, an offline settle and the welcome-back x2, never
  // the starting Cash, the Float in the Till gift or a debug grant. `highestIncome` is the best income before rival
  // events seen after any action or boundary, lifetime; an offline settle does not advance it, and dividend upgrades are
  // priced on it while it is above the income now (issue #133), and so is Night Shift (issue #143). Locations conquered is
  // `conquered.length`, and Shares earned is `sharesEarned`. All only grow, to Big's one-ulp rounding (OD6).
  readonly customersServed: number
  readonly cashEarned: Big
  readonly highestIncome: Big
  // Ids of the unlocked achievements, in the order they unlocked. Each gives `ACHIEVEMENT_BONUS` (additive) to income, so
  // derive reads it; Move on and a settle keep it, and only a dimension reset in Phase 2 may clear counters, never this.
  readonly achievements: readonly string[]
  // Generated families (Story 8.4, saved): unlocked thresholds by family id, each worth `ACHIEVEMENT_BONUS`. Only the count
  // is stored; ids, names and thresholds are recomputed.
  readonly familyCounts: Readonly<Record<string, number>>
  // Click token bucket (architecture 6.4): `clickTokens` as of simulation time `clickTokenAt`.
  // Refill is computed lazily from state.time, so step never touches it. Not saved; a loaded
  // state restarts with a full bucket (the save decode sets `clickTokenAt` to the loaded time).
  readonly clickTokens: number
  readonly clickTokenAt: number
  // The location being played, as 0-based indexes into config.regions and its locations, and the
  // simulation time of arrival. The rival's curve runs from `arrivedAt` (core.rival); Move on
  // sets `location` and `arrivedAt`, and `core.settleOffline` moves `arrivedAt` back to credit the rival's offline time.
  readonly region: number
  readonly location: number
  readonly arrivedAt: number
  // null until the location is won. The win is permanent until Move on, even if share falls back
  // below WIN_THRESHOLD (D15); Move on is offered while it is set.
  readonly win: Win | null
  // True from the win of a region's last location, for good: the slice has ended and the player
  // stays in that location (D17). Saved, so a loaded state keeps it and never raises the event again.
  readonly endOfSlice: boolean
  // Locations left behind in the order they were conquered, then a region's last location from its
  // win. Derive pays a dividend line from each (Story 5.1), so it is part of derive's memo key.
  readonly conquered: readonly Conquered[]
  // Dividend upgrades bought, by place (`dividendKey`). Kept apart from the append-only `conquered`
  // list (owner decision, Story 4.3): Move on keeps it, derive reads it (part of derive's memo key), and a
  // purchase bumps the revision. A place with no entry has level 0. Saved with the run.
  readonly dividendLevels: Readonly<Record<string, number>>
  // By id, bought with `shares`. Move on keeps them; only dimension prestige (not in Phase 1) wipes them.
  readonly franchiseLevels: Readonly<Record<string, number>>
  // Per-dimension purchases (Story 6.5), cleared by Phase 2's dimension reset. Part of derive's memo key.
  readonly dimensionScope: DimensionScope
  // null until a settle offers a welcome-back (it credited enough and earned Cash), and again after a load. Move on keeps it (D16). Not part of derive's
  // memo key.
  readonly welcomeBack: WelcomeBack | null
  // Simulation time at which the shared mini-game cooldown ends (one for the x2 claim and the before-you-go boost,
  // owner decision OD5). Time away counts towards it. Saved.
  readonly minigameReadyAt: number
  // Move on keeps it (D16). Saved, because the player closes the tab to leave.
  readonly beforeYouGo: BeforeYouGo | null
  // null when no rival event is running. Read by derive (your income) and core.rival (the rival's),
  // so it is part of derive's memo key. Not saved.
  readonly activeEvent: ActiveEvent | null
  // null when no customer is present. Not part of derive's memo key (no income reads it), and not saved.
  readonly customer: ActiveCustomer | null
  // null when no mini-game is open for the welcome-back or the before-you-go boost. Not part of derive's memo key. Not saved.
  readonly offlineSession: OfflineSession | null
  // null when no Food critic's boost runs. Part of derive's memo key. Not saved.
  readonly customerBoost: CustomerBoost | null
  // Sorted by `at`, then insertion order.
  readonly boundaries: readonly Boundary[]
  readonly rng: RngSnapshot
  // True once a dev-build debug action has touched the run, so playtest notes can be discounted
  // (architecture 10). Plain data: the actions that set it live in runtime, never in core.
  readonly debugUsed: boolean
  // Transient, set by the runtime from the lifecycle; never saved.
  readonly attention: boolean
  // Transient events for the outside world; never saved, drained by the runtime.
  readonly outbox: readonly GameEvent[]
}

export type DeriveContext = { readonly entitlements: ReadonlySet<string> }

// Before events, so a `yours` event does not scale it.
export type DividendLine = {
  readonly region: number
  readonly location: number
  // The stored start plus `level` steps, capped at DIVIDEND_CAP. A stored start above the cap is kept as it is.
  readonly pct: number
  readonly income: Big
  readonly level: number
  readonly maxed: boolean
  // What the next upgrade costs: DIVIDEND_UPGRADE_SECONDS x `Derived.bestIncome` (issue #133) x GROWTH^level.
  readonly upgradeCost: Big
}

// One conquered location's Shares per second, before events. Unlike a dividend line it includes the player's own
// location's record (the final one's, made at its win), since Shares feed nothing back into income.
export type ShareLine = {
  readonly region: number
  readonly location: number
  readonly perSecond: Big
}

export type FranchiseLine = {
  readonly id: string
  readonly level: number
  readonly maxLevel: number
  readonly maxed: boolean
  readonly cost: Big
}

export type NightShiftLine = {
  readonly level: number
  readonly maxLevel: number
  readonly maxed: boolean
  readonly cost: Big
}

export type Derived = {
  readonly incomePerSecond: Big
  // `incomePerSecond` without a Food critic's boost (Story 9.2): what market share reads, because a win is permanent and a
  // customer pays nothing permanent (GDD "Customers"). Equal to `incomePerSecond` when no boost runs.
  readonly incomeBeforeBoost: Big
  readonly clickValue: Big
  // `1 + n * ACHIEVEMENT_BONUS` for `n` unlocked achievements: additive, never multiplied. Already inside every income figure
  // below; kept apart for the UI and the harness.
  readonly achievementMultiplier: number
  // Total income without the active rival event's effect: what the harness's income-curve check reads,
  // so an event cutting income is not a fall.
  readonly incomeBeforeEvents: Big
  // The higher of `incomeBeforeEvents` and the saved `highestIncome`: what dividend upgrades and Night Shift are priced on,
  // and what the Upgrades tab shows. Before events and boosts, so neither moves it.
  readonly bestIncome: Big
  // The income of the location being played, before events and without any dividend line: the base
  // dividends are paid on (so they never feed themselves), and what a counter's goal scales from.
  readonly locationIncomeBeforeEvents: Big
  // Before events, so a `yours` event does not scale it.
  readonly dividends: readonly DividendLine[]
  readonly dividendIncome: Big
  // Before events, so no rival event scales them.
  readonly shares: readonly ShareLine[]
  readonly sharesPerSecond: Big
  // The four Franchise upgrades in config order, so the core, the UI and the harness agree on cost and limit.
  readonly franchise: readonly FranchiseLine[]
  readonly nightShift: NightShiftLine
  // Scales the bucket's refill rate; effects that raise the cap (later epics) change it.
  readonly clickCapMultiplier: number
  // Signature effects (Story 2.5): neutral 1 until level 1000. Customers (Epic 9), rival events
  // and counters (Epic 4) apply them to their own base values. The customer interval is also scaled by
  // Open Late's levels (Story 5.4); nothing reads it until the customers of Epic 9.
  readonly customerIntervalMultiplier: number
  readonly eventDurationMultiplier: number
  readonly eventImpactMultiplier: number
  readonly counterStrength: number
  // What `settleOffline` earns at and up to (architecture 8.1). Constant per config today; the permanent tree,
  // Night Shift (Story 6.5), the before-you-go boost and the twist fold into these two, so the settle never reads config itself.
  readonly offlineRate: number
  readonly offlineCapSeconds: number
  readonly itemCosts: Readonly<Record<string, Big>>
}
