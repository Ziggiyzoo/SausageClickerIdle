---
title: Sausage Clicker - Game Design Document
game_type: idle-incremental
platforms: [web-desktop, web-mobile, capacitor-android-later, capacitor-ios-later]
created: 2026-12-11
updated: 2026-12-30
status: draft v0.5 (Phase 2 update, finalised 2026-12-30; synced with the PRD's answers and D55 to D58 indexed by the Phase 2 readiness check, 2026-12-31; share-tail decision D53 added by bmad-correct-course 2026-12-30; hosting decision D54 added 2026-12-30; v0.2 finalised and assumptions approved in principle by owner, 2026-12-11)
source_of_truth: docs/design/sausage-clicker-seed.md
phase_map: docs/design/sausage-clicker-phase-map.md
---

# Sausage Clicker - Game Design Document

**Author:** Owner (Ziggiyzoo), drafted with Claude
**Game Type:** Idle/Incremental
**Target Platform(s):** Browser first (desktop and mobile web); native mobile later through a Capacitor wrapper of the same codebase.

**Reading notes**
- Every decision in the seed is carried unchanged. A line starting *Traceability* cites the seed section that the part above it implements.
- Numbers marked `(placeholder)` are starting values for the balance config, tuned by the balance harness. They are not design commitments. Constants are written `SCREAMING_SNAKE_CASE` and live in the balance config, never in code.
- `[ASSUMPTION]` marks a proposal that fills a seed §12 item or a gap. Each is indexed at the end and logged in `decision-log.md`.
- **Permanent multipliers pay no currency.** Milestone multipliers, achievement bonuses and tree multipliers scale Cash income and pay nothing themselves. They are tagged "none (permanent multiplier)" once here and not per row.
- The seed (`docs/design/sausage-clicker-seed.md`) and phase map are the design record for settled decisions. This GDD restates what a reader needs and cites the rest.
- **Currency rule (seed §3.1):** every reward states the currency it pays: **Cash**, **Shares** or **Dimension currency**. A reward that pays none (a temporary multiplier) says "none (temporary rate boost)". No fourth currency exists.
- Prose is in UK English. Identifiers, config keys and strings are in American English.
- **Phase 2 update (v0.5, 2026-12-30):** the phase map's Phase 2 content is detailed where it was thin, by decisions D38 to D52 in `decision-log.md`. Each is the agent's recommendation, accepted under the owner's instruction to take recommended options, and a later change request overrides any of them.

---

## Executive Summary

### Core Concept

You run a hotdog business against a British fish and chip chain. Each location has a customer pool shared between you and the chain's local branch. You win it by out-earning the branch until your share of the pool passes the win threshold, then move on to the next location. You grow from a cart at a village fête to a nationwide franchise, then sell up and start again in a new dimension with a large permanent bonus.

*Traceability: seed §1.*

### Target Audience

Friends of the owner who play idle games. The first target is a functional test build for them. Release is a possible, not a committed, outcome. Players know the genre's conventions (prestige, offline gains, milestone multipliers) and expect them to be present and clear.

*Traceability: seed §1.*

### Unique Selling Points (USPs)

1. **A rival that keeps the goal visible.** The market-share bar between you and the chippy turns the usual open-ended number climb into a sequence of won fights.
2. **Three nested loops** (location, region tier-up, dimension prestige): the location and dimension loops have their own currencies and reset rules, and the region loop upgrades the business without a reset.
3. **Active play is rewarded but never required.** Clicks counter rival events and customers appear for about 15 seconds, and nothing punishes an absent player.
4. **Fair by construction.** Ads and mini-games never pay permanent progress, and the game is balanced for players who never pay.
5. **Grounded British tone** that escalates into absurdity only in generated regions and dimension twists.

*Traceability: seed §1 pillars and tone.*

---

## Goals and Context

### Project Goals

1. Ship a functional test build (Phase 1, then Phase 2 hosted) that tells the owner whether the loop is fun and whether it lasts to the first dimension.
2. Keep the whole economy modelled by a headless balance harness, so every balance change is checked before a human plays it.
3. Keep the option of a mobile release open (Phase 4) without a backend or telemetry.

*Traceability: seed §1, §11; phase map goals.*

### Background and Rationale

The design was agreed in an interview on 2026-12-11 and recorded in the seed. The build is split into six phases, each one BMAD epic set and one sprint plan, with friend playtests after Phases 1 and 2.

*Traceability: seed header; phase map.*

---

## Core Gameplay

### Game Pillars

1. **Exponential growth with layered prestige.**
2. **Always a visible goal: out-compete the chippy at this location.** The next milestone and the next region are secondary goals.
3. **Near-endless play.** Three prestige layers, generated regions, generated achievements and dimension twists keep content arriving after the hand-made game ends.
4. **Ads and mini-games are optional and never pay permanent progress.** The game is fully balanced for players who never pay.

*Traceability: seed §1 pillars.*

#### Pillar test for mechanics

A mechanic is in scope only if it serves a pillar. Examples: market share serves 2; additive dividends serve 1 and 3 (they cannot cause runaway income on the endless map); the customer rewards rule serves 4.

### Core Gameplay Loop

**Moment to moment (seconds):** click Grill Master and buy the best-value item. Clicks also counter rival events.

**Location (minutes to an hour):** grow income until your share of the location reaches `WIN_THRESHOLD`, press **Move on**. Dominance at departure sets the starting dividend % and share-rate bonus.

**Region (hours):** beat the region's final location, then the business tier upgrades (cart to stand, and so on) and 1 to 2 new item types unlock.

**Dimension (days):** finish the `dimensionUnlockRegion`, sell up: press **Ascend** and pick the next twist, then spend the Dimension currency it pays in the permanent tree, and repeat with a bigger multiplier.

The game loop is entirely player-paced. Nothing advances a location, region or dimension automatically.

*Traceability: seed §2, §2.2.*

### Win/Loss Conditions

- **Win a location:** `share >= WIN_THRESHOLD` (95%, placeholder). The rival leaves and can never win the location back. A win happens only while the game is running (owner decision 2026-12-11), never during an offline settle. **Move on** then waits for the player. The share bar marks `WIN_THRESHOLD` with a line, and its label names the target until the win **[D53, owner decision 2026-12-30]**.
- **Loss:** none. There is no fail state, and no soft-lock: the rival's ceiling is finite, so growing your income always wins the location (D23). Rival events only reduce share or income temporarily, and an absent player is never punished.
- **End of content:**
  - Phase 1: beating Village Fête's final location grants the region-complete achievement, then shows an end-of-slice screen. The location is recorded as conquered at that moment (dominance from the share and time held so far; at the win itself that is no time, so the record carries the share score alone, **[owner-confirmed 2026-12-18 for Phase 1: the record is not updated as the player keeps playing; Epic 5 decided on 2026-12-21 (OD2) that it is not refreshed: the current location never pays a dividend to itself, so this has no Phase 1 effect]**), so it pays dividends and Shares. The player stays in it with every system running, and Move on is unavailable **[ASSUMPTION D17]**. Bulk-buy unlocks at this point, so Phase 1 players only use it after the slice ends.
  - Phase 2: regions 1 and 2 end in a tier-up, not an end-of-slice screen (see Region tier-up). The final location of `dimensionUnlockRegion` (3.4) takes D17's place: it is conquered at the win, Move on is unavailable, the player may keep playing with every system running, and **Ascend** unlocks (see Ascend) **[ASSUMPTION D38, D40]**.
  - Full game: Nationwide's final boss is the chain's owner. After it, generated regions continue without end.

*Traceability: seed §2.1, §2.2; phase map Phases 1 to 3.*

---

## Game Mechanics

### Primary Mechanics

#### Market share and the rival

- `share = yourIncome / (yourIncome + rivalIncome)`.
- `rivalIncome(t) = RIVAL_BASE + (RIVAL_LIMIT - RIVAL_BASE) * (1 - exp(-RIVAL_GROWTH * t))`, where `t` is seconds since arriving at the location, `RIVAL_BASE` and `RIVAL_LIMIT` are for that location and `RIVAL_GROWTH` is its approach rate. The curve rises from its base and levels off at a **ceiling**. It is still a closed form, so offline progress is exact (seed §10). **[ASSUMPTION D23]**
- **Attainable ceiling:** `RIVAL_LIMIT = RIVAL_BASE * RIVAL_LIMIT_RATIO`, set per location in config (Story 4.1 computes it for each location from the one ratio; owner-confirmed 2026-12-18: one shared ratio, and a per-location ratio would be a new config field). Winning needs your income to reach `WIN_THRESHOLD / (1 - WIN_THRESHOLD)` times the ceiling (19x at 95%), and income is not time-limited, so every location can be won however long you take. Time away costs at most the gap to the ceiling: share can never fall below `income / (income + RIVAL_LIMIT)`. The harness checks that each location is won within `LOCATION_MAX_SECONDS` by the idle profile.
- `RIVAL_BASE(region, location) = RIVAL_REGION_BASE * RIVAL_REGION_STEP^(region-1) * RIVAL_LOCATION_STEP^(location-1)` (placeholder). The rival "scales with you" through the region and location steps.
- Win condition and **Move on** are described under Win/Loss Conditions above.
- **Dominance** (the single "stay longer" reward), measured at departure:
  - `shareScore = clamp((peakShare - WIN_THRESHOLD) / (1 - WIN_THRESHOLD), 0, 1)`
  - `timeScore = clamp(secondsHeldAfterWin / DOMINANCE_TIME_CAP, 0, 1)`
  - `dominance = DOMINANCE_SHARE_WEIGHT * shareScore + DOMINANCE_TIME_WEIGHT * timeScore`
  - `startDividendPct = DIVIDEND_MIN + dominance * (DIVIDEND_MAX - DIVIDEND_MIN)`
  - `dominanceBonus = dominance * SHARES_DOMINANCE_MAX` (adds to the shares rate)

  Pays: sets the starting dividend % (Cash line) and a bonus to Shares per second. Both are stored with the conquered-location record when the player leaves (Story 4.3); `secondsHeldAfterWin` is simulation time from the win to Move on.
- **After a win** **[ASSUMPTION D15]**: the win is permanent, and "the rival leaves" means it can never reopen the location. The rival's income keeps following its curve and share keeps being derived, so share can fall back below `WIN_THRESHOLD` without undoing the win. `peakShare` is the highest share seen from the win until Move on, and the time held runs from the win. This keeps both dominance terms meaningful: buying more raises `peakShare`, and waiting costs share.

| Constant | Value (placeholder) | Meaning |
|---|---|---|
| `WIN_THRESHOLD` | 0.95 | Share needed to win a location |
| `DOMINANCE_TIME_CAP` | 600 s | Time held after a win that earns the full time score |
| `DOMINANCE_SHARE_WEIGHT` | 0.5 | Weight of the share score |
| `DOMINANCE_TIME_WEIGHT` | 0.5 | Weight of the time score |
| `DIVIDEND_MIN` | 0.02 | Starting dividend % at zero dominance |
| `DIVIDEND_MAX` | 0.06 | Starting dividend % at full dominance |
| `SHARES_DOMINANCE_MAX` | 0.5 | Largest fractional bonus to shares per second (0.5 = +50%) |
| `RIVAL_REGION_BASE` | 45 (was 50, post-Epic-9 balance fix, D31, D34) | Rival income at region 1, location 1, t = 0 |
| `RIVAL_REGION_STEP` | 14 | Rival base growth per region |
| `RIVAL_LOCATION_STEP` | 2.45 (was 2.11, Story 9.5, D31; 2 before Story 9.2, D30) | Rival base growth per location within a region |
| `RIVAL_GROWTH` | 0.002 per s | Rate at which the rival approaches its ceiling (about 8 min per e-fold; varies by location in config) |
| `RIVAL_LIMIT_RATIO` | 10 | Ceiling over base; one ratio, the ceiling is computed per location |
| `LOCATION_MAX_SECONDS` | 5400 | Longest the idle profile may take to win one location (D23) |

*Traceability: seed §2.2, §10, §12.5.*

#### Rival events

Chippy-themed events temporarily reduce your income or share. They reward active play without punishing absent players, so none run offline.

- Each counted click adds `clickValue * counterStrength` to the event's counter. The event ends when the counter reaches `counterFactor * incomePerSecond`, read as your income before any event's effect and live at the click, so the effort needed scales with Grill Master value and with your income.
- Counter strength is `COUNTER_STRENGTH_BASE` times the Grill Master level-1000 factor `SIG_GM_COUNTER`, and is upgradeable in the Franchise tree (Sharper Tongs) **[D27; the base is owner-confirmed 2026-12-18, the Franchise hook is not]**. Auto-counter is a QoL unlock from an achievement (see Meta-Progression).

| Event | Effect while active | Duration | `counterFactor` (retuned 2026-12-18, agent-proposed, confirmed as shipped at PRD open question 5, 2026-12-30; was 0.25, 0.30, 0.15) |
|---|---|---|---|
| Fish Friday rush | Rival income x1.5 | 30 s | 170 |
| Free mushy peas promotion | Your income x0.7 | 40 s | 220 |
| Rain shower | Your income x0.5 (everyone wants hot chips) | 20 s | 58 |

The factors are large because a click is worth mostly its flat part (`CLICK_FLAT` and the Grill Master level), not the 1% income share, so a factor under 1 was beaten in a fraction of a second. At these values the `active` profile (8 clicks a second) counters about two thirds of the events it meets (94 of 142 over seeds 1 to 5). The values are agent-proposed from the owner's 2026-12-18 request for values a clicking player feels. The earlier test that a clicking player takes at least half of each event's duration to counter it is retired by owner decision (D29): the cost band below replaces it, and the seconds-to-counter figures stay in the harness report.

- Events start about every `EVENT_INTERVAL` (105 s, placeholder; was 120 in Story 9.4 and 240 before owner decision 2026-12-21, D29, D31), only while the game is open. The gap from one event's end to the next start is uniform in [0.5, 1.5] x `EVENT_INTERVAL`, drawn from the seeded `events` stream (owner decision OD4, 2026-12-18), so the mean gap is `EVENT_INTERVAL`. One event runs at a time and the three are equally likely. The first gap is drawn when the game is first open.
- **Cost band [D33, owner decision 2026-12-26; replaces D29's per-seed rule from the post-Epic-9 balance fix]:** events cost the `active` profile 0.5 to 1.5% of region 1 completion time on average over seeds 1 to 20, and no single seed more than 4%. A single seed's cost moves by about ±1.5 points when an unrelated constant changes (at the Story 9.5 values seeds 1 to 20 run from −0.92 to 6.80%, mean 1.27%), so it is reported but not bounded below. The post-Epic-9 balance fix built it: `src/sim/region-1-events-cost.test.ts` checks the mean and the 4% cap on seeds 1 to 20, and the per-seed test on seeds 1 to 5 is removed (at the fix's values the cost is 0.98% on average, from -0.13 to 3.37%). Cost is the `active` region-complete time with events, minus the same run with no event ever starting, over the latter. At `EVENT_INTERVAL` 120 (Story 9.4; 105 since Story 9.5, D31, which puts the cost at 0.61, 0.97, 1.07, 0.95 and 1.41%) with the multipliers (1.5, 0.7, 0.5), durations and `counterFactor` above unchanged, the cost is 0.90, 1.45, 0.82, 0.98 and 0.87% for seeds 1 to 5 (0.20, 0.33, 0.42, 0.47 and 0.68% at 240). The multipliers could not do it alone: Fish Friday's rival boost moves region 1 time by nothing measurable, and the two income cuts, even near zero, left seed 1 at 0.45% and put seed 5 at 1.68%. A unit test in `src/sim/region-1-events-cost.test.ts` pins the band.
- A start that falls due while the game is hidden is dropped, and a fresh gap is drawn when it is visible again; an event already running is not paused and ends at its time **[D26, owner-confirmed 2026-12-18]**. Move on clears the running event and the scheduled start (D16).
- An event scales your income (`incomePerSecond`; the click value is unchanged, owner-confirmed 2026-12-18) or the rival's income for its duration. Fish Friday can lift the rival above its ceiling while it runs; the ceiling bounds the curve, not the event, and the end of an event can win the location.
- The Tea Urn at level 1000 halves duration and impact. Impact is read as moving the multiplier towards 1 by `SIG_URN_EVENT`: `1 + (m - 1) x SIG_URN_EVENT`, so x0.5 becomes x0.75, x0.7 becomes x0.85 and x1.5 becomes x1.25. Both are fixed when the event starts **[D26, owner-confirmed 2026-12-18]**.
- Countering pays nothing and ends the event early; a counted click still pays its normal Cash. Counted clicks use the capped rate (see Grill Master), and a click the cap blocks adds nothing.
- **Phase 2:** the same three events run in every hand-made region; the goal already scales with income, so no per-region values are needed. A rival spy's bigger reward can end an event, which is not a counter (see Customers) **[ASSUMPTION D38, D48]**.

*Traceability: seed §2.2 rival events, §3.3; phase map Phase 2.*

#### Items (generators)

- `cost(item, level) = BASE_COST[item] * ITEM_COST_GROWTH^level * twistCost`, where `twistCost` is `TWIST_VEGAN_ITEM_COST` in a Vegan dimension (Grill Master included) and 1 otherwise **[ASSUMPTION D44]**, with `ITEM_COST_GROWTH = 1.0735` (placeholder; retuned from 1.07 in Story 8.2, owner OD3b). The growth must stay low enough for level-1000 milestones to be reachable late in a long location run. The harness checks this.
- `output(item, level) = BASE_OUTPUT[item] * level * milestoneMultiplier(item, level) * globalMultipliers`, in Cash per second.
- 4 items at the Cart, 1 to 2 added per hand-made region, 15 by Franchise, plus Grill Master (the full list is under Items by region). Generated regions add multipliers to existing items, not new items.
- All items and levels reset on location move. Items unlocked by a region's tier-up persist for the later locations of the dimension, and an Ascend returns the list to region 1's items **[ASSUMPTION D38]**.

#### Grill Master (click item)

- A levelled item with the same milestone rules as other items. Resets on location move.
- `clickValue = CLICK_FLAT * (1 + CLICK_FLAT_PER_LEVEL * level) * clickMultipliers + CLICK_INCOME_SHARE * incomePerSecond`
- Constants (placeholder): `CLICK_FLAT = 1`, `CLICK_FLAT_PER_LEVEL = 0.5`, `CLICK_INCOME_SHARE = 0.01` (the seed's "X%"), base cost 15.
- Counted clicks are capped at `CLICK_CAP = 15` per second (placeholder), **enforced in the core, not only the UI**, because auto-clickers would otherwise distort achievements and balance comparisons. The "click frenzy" customer reward lifts the cap temporarily. Pays: Cash.

*Traceability: seed §3.2, §3.3, §12.5.*

#### Milestones

Per item level, for every item and for Grill Master. **Only the highest tier applies at each level.**

| Level | Tier | Reward |
|---|---|---|
| Multiple of 1000 | Huge | The item's signature effect |
| Multiple of 100, not of 1000 | Big | Item multiplier `MILESTONE_BIG` (x3) and `MILESTONE_BIG_GLOBAL` (x1.02 all income) (placeholder) |
| Multiple of 10, not of 100 | Small | Item multiplier `MILESTONE_SMALL` (x1.25) (placeholder) |

Levels 10 to 90 are Small, 100 is Big (not Small), 1000 is Huge (not Big, not Small). `milestoneMultiplier(item, level) = MILESTONE_SMALL^nSmall * MILESTONE_BIG^nBig` over the milestones reached, with Huge effects applied as specified per item. The first time each item reaches its 1000 milestone grants a permanent achievement, so the rarest moments outlast the run.

Signature effects are multipliers or rate changes on existing numbers, so the harness can model them (see Items by region).

*Traceability: seed §3.4, §12.3.*

#### Dividends

- Each conquered location pays `dividendPct(location) * currentLocationIncome` as Cash. It appears as its own line (for example "Seaside: £X/s").
- Percentages across locations **add together and never multiply**.
- **Phase 2:** while the Loyalty Card Scheme is at level 1000, the summed dividend line is multiplied by `SIG_LOYALTY_DIVIDEND`; the percentages still add **[ASSUMPTION D39]**.
- Upgrade cost: `dividendUpgradeCost(location, k) = DIVIDEND_UPGRADE_SECONDS * max(currentIncomePerSecond, highestIncomePerSecond) * DIVIDEND_UPGRADE_GROWTH^k`, where `k` is the upgrades already bought there. Each upgrade adds `DIVIDEND_STEP` to that location's %, up to `DIVIDEND_CAP`. Costs are priced in seconds of the best income, so they stay relevant at any scale. Move on resets the location's items and so the current income; priced on that alone, every upgrade was nearly free just after a move (issue #133, fix of 2026-12-30, D58, owner to confirm). This replaces the earlier "seconds of current income" reading for dividends only: Night Shift moved to the same best income (D59, 2027-01-01, which reopened owner decision T14 of 2026-12-23), so the two upgrades share one price basis. The Upgrades tab reads "N seconds of your best income" and shows "Best income: £X/s" first in the Dividends section.
- Constants (placeholder): `DIVIDEND_UPGRADE_SECONDS = 3`, `DIVIDEND_UPGRADE_GROWTH = 2`, `DIVIDEND_STEP = 0.02`, `DIVIDEND_CAP = 0.15`. Story 5.2 retuned the first three from 120, 1.6 and 0.01 so that the dividend band holds (owner decision OD1; owner-confirmed 2026-12-21). `currentIncomePerSecond` is the player's total income before events, so a rival event does not reprice an upgrade; `highestIncomePerSecond` is the best of it reached so far (the Highest income achievement counter: lifetime, never lowered, and kept by an Ascend, so Phase 2 needs a peak of each dimension's own before it resets dividend levels and Night Shift levels, which are priced on it too, D59).
- Dividends survive location moves and are wiped by dimension prestige.

*Traceability: seed §3.5, §12.5.*

#### Shares

- Each conquered location yields a fixed Shares amount per second: `sharesPerSec(location) = SHARES_BASE * SHARES_TIER_GROWTH^(regionTier - 1) * (1 + dominanceBonus) * sharesMultipliers`, with `SHARES_BASE = 0.01` and `SHARES_TIER_GROWTH = 3` (placeholder) **[ASSUMPTION D6]**.
- `sharesMultipliers` (Phase 2) is `SIG_PIER_SHARES` while the Pier Pavilion Hatch is at level 1000 at the current location, times `TWIST_CUTTHROAT_SHARES` in a Cut-throat dimension, and 1 otherwise **[ASSUMPTION D39, D44]**.
- An investor's bigger reward also pays Shares (Customers). Those Shares are spent like any others but do not count towards `sharesEarnedThisDimension`, so no customer reward raises the Dimension currency payout (seed §4) **[ASSUMPTION D47, D52]**.
- Spent in the Franchise tree. Wiped by dimension prestige.

*Traceability: seed §3.1, §3.6, §4; phase map Phase 2.*

#### Customers

Appear every `CUSTOMER_INTERVAL` (about 180 s, placeholder) and stay about 15 s. Each has a free reward and a bigger reward. The bigger reward comes from a rewarded ad (mobile only, Phase 4) or a mini-game (web and mobile).

| Customer | Phase | Free reward | Pays | Bigger reward | Pays |
|---|---|---|---|---|---|
| Food critic | 1 | Income x2 for 30 s | none (temporary rate boost) | Income x3.5 for 60 s (x5 until the post-Epic-9 balance fix, D31) | none (temporary rate boost) |
| Bulk order | 1 | Cash lump of 60 s of income | Cash | Cash lump of 5 min of income (15 min until the post-Epic-9 balance fix, D31) | Cash |
| Investor | 2 | Cash lump of 2 min of income (`CUSTOMER_INVESTOR_FREE_SECONDS`) | Cash | 10 min of the current Shares rate (`CUSTOMER_INVESTOR_BIG_SECONDS`) | Shares |
| Rival spy | 2 | 30 s of income (`CUSTOMER_SPY_FREE_SECONDS`) | Cash | Ends the active rival event at once, plus 2 min of income (`CUSTOMER_SPY_BIG_SECONDS`) | Cash |
| Street performer (dimension 3 unlock) | 3 | Click cap x2 for 10 s | none (temporary rate boost) | Click cap lifted for 20 s ("click frenzy") | none (temporary rate boost) |

- The rival spy appears only while a rival event is active **[ASSUMPTION D9]**, so it appears on the event's schedule, not the customer interval.
- **Investor (Phase 2) [ASSUMPTION D47]:** joins the interval draw at `CUSTOMER_WEIGHT_INVESTOR` (25, against 50 and 50) only while the Shares rate is above 0, so it never offers a worthless bigger reward at a dimension's first location. The free reward is `CUSTOMER_INVESTOR_FREE_SECONDS` of current `incomePerSecond` (a running event or boost included, as the Bulk order's). The bigger reward pays `CUSTOMER_INVESTOR_BIG_SECONDS * MINIGAME_REWARD_CAP * bandFraction` seconds of the current Shares rate (192 to 480 s), twist and dominance included. D18's floor compares like with like, so it does not apply here: the free reward pays Cash and the bigger one Shares, and the choice between them is the point. The investor's Shares never count towards the Dimension currency payout (Shares, D52).
- **Rival spy (Phase 2) [ASSUMPTION D48]:** when a rival event starts and no customer is present, a spy appears with chance `RIVAL_SPY_CHANCE` (0.3, placeholder), drawn from the seeded customer randomness. It stays `CUSTOMER_STAY_SECONDS` or until its event ends, whichever is sooner; under the Customers wait timing level it stays until served or dismissed (D36). A regular customer due during its stay waits until it leaves, so one customer is present at a time. Free: `CUSTOMER_SPY_FREE_SECONDS` of current `incomePerSecond` (event included, as the Bulk order's) in Cash. Bigger: ends the event if it is still running at the claim, plus `CUSTOMER_SPY_BIG_SECONDS * MINIGAME_REWARD_CAP * bandFraction` seconds of income in Cash (38.4 to 96 s), never below the free reward; ending the event is not band-scaled. An event a spy ends is not countered: it does not count towards Not Today, Chippy, Fry Day Feeling or the countered family. Customer frequency changes (Open Late, the Condiment Station signature, the Vegan twist) do not change `RIVAL_SPY_CHANCE`.
- **Phase 2 customers appear in every region**, including region 1, because the seed gates customers only by dimension milestones. Region 1's Phase 1 targets are re-checked with them, and the investor and spy pay for their income from their own constants (D34).
- Serving any customer type counts one customer served (Regular Custom, the customers family).
- Mini-game route: has a cooldown (`MINIGAME_COOLDOWN`, 180 s, placeholder) and pays at most `MINIGAME_REWARD_CAP` (0.8) of the ad reward (placeholder). Ads have no cooldown.
- Customers never pay Dimension currency or anything permanent. None appear offline.
- **Free rewards as built (Story 9.2, D30):** taking a reward counts one customer served. The Food critic's boost multiplies `incomePerSecond` for its duration, is not saved, is cleared by Move on and by an offline settle, and a second critic during a boost refreshes it instead of stacking, unless the running boost is stronger: a new boost never replaces a stronger running one (OD17, D30). It does not count towards market share: a win is permanent and a customer pays nothing permanent. The Bulk order's Cash is `CUSTOMER_BULK_FREE_SECONDS` of the current `incomePerSecond` (a running event or boost included).

- **Bigger rewards as built (Story 9.5, D31):** the offer has a second choice, "Play Sausage Catch for a bigger reward". Choosing it opens the game and stops the customer's stay (the customer waits as long as the game is open; closing it unfinished, or finished and unclaimed, pays nothing, starts no cooldown and gives the customer back the rest of its stay). A finished game claims `adEquivalent * MINIGAME_REWARD_CAP * bandFraction`: the Food critic's boost becomes `1 + (3.5 - 1) * 0.8 * f` for 60 s (x5 and x2.28 to x4.2 at Story 9.5; x3.5 and up to x3 since the post-Epic-9 balance fix, with the free x2 as the floor), the Bulk order's Cash `300 * 0.8 * f` seconds of current income (900 and 288 to 720 s at Story 9.5; 96 to 240 s since the fix), never below the free reward. The claim starts `MINIGAME_COOLDOWN`; within it the choice is refused and says how long to wait. It pays no Shares or anything permanent, and a boost never counts towards market share (D30).
- **Offline claims as built (Story 9.6, D32):** the welcome-back summary and the before-you-go offer each have a "Play Sausage Catch" button. A finished game claims by its score's band (the welcome-back pays up to 80% of what the absence earned, the boost sets the next absence's rate and cap by D18); closing it unfinished pays nothing and starts no cooldown. The customer route and both offers share the one cooldown and one open game at a time, and a welcome-back that earned no Cash offers nothing to claim.
- **Welcome-back and end-of-slice screens as built (Story 10.5):** a returning player gets a dialog with the time away, the time credited, whether the cap was hit, the Cash and Shares earned (and what a spent before-you-go boost added), and the share before and after, with the points the rival gained; it holds the x2 and the before-you-go offers and a Close that forfeits an unclaimed x2. An absence that credited at least the minimum away time (`WELCOME_BACK_MIN_SECONDS`, a minute as shipped) and earned Shares which display as nonzero and no Cash gets the same dialog as an unsaved notice with no offers and a line explaining there is no x2. Both surfaces list and announce where to spend Shares when the current balance displays a nonzero amount. The regular share comparison excludes rival events. When settlement drops a running event, both surfaces list and announce its name, signed departure share effect in points, and signed Cash effect in percent if the event changed the credit (D60 and its OD10 follow-up, issue 152). After the region's last location is won, the region-complete achievement is followed by a dialog that says Phase 1 ends here, that bulk-buy is unlocked, and offers to keep playing the won location with every system running (D17); it shows again on a reload and the achievement is not raised again. Both are non-modal: Tab and Escape never trap focus. Owner to confirm: Close forfeiting the x2. In Phase 2 the region-complete dialog is replaced by the tier-up dialog, and the stay-put dialog moves to the final location of `dimensionUnlockRegion` as the dimension-complete dialog (D38, D40).

**Story 11.1 update.** The stay-put and bulk-buy dialog at 1.4 described above was the Phase 1 behaviour. The slice now ends on the final win of `dimensionUnlockRegion`. At earlier regional final wins, Move on offers the first location of the next region. Fête Worse Than Death still unlocks bulk-buy at 1.4.

*Traceability: seed §4, §12.4; phase map Phases 1 to 3 (Phase 2: investor, rival spy).*

### Mini-games

Shared format for every mini-game: 30 seconds or less; score maps to a reward band, and a bad score still earns the minimum band; randomness is seeded so tests can reproduce a run; play pauses when the tab loses focus; playable with mouse, touch or keyboard. All mini-games plug in through one shared interface.

| Mini-game | Skill | Availability (design) | Ships |
|---|---|---|---|
| Sausage Catch: catch falling sausages, avoid burnt ones | Reactions | From start | Phase 1 |
| Condiment Timing: stop the bar in the sweet spot | Timing | From start | Phase 2 (phase map) |
| Order Memory: repeat a customer's order | Memory | Unlocked at dimension 2 | Phase 3 |

- **Reward bands** (placeholder, for the customer bigger reward and the welcome-back and before-you-go boosts): bad = 40% of the reward cap, ok = 60%, good = 80%, perfect = 100% of `MINIGAME_REWARD_CAP` times the ad-equivalent reward. The minimum band is always paid. **[ASSUMPTION D9]**
- **Scaling** **[ASSUMPTION D18]**: the band fraction scales the size of the reward, not its duration. A Cash lump scales linearly. A timed multiplier `m` becomes `1 + (m - 1) * MINIGAME_REWARD_CAP * bandFraction` for the same duration. The before-you-go boost scales its cap and rate increases the same way. A mini-game reward never falls below the customer's free reward, except the investor's, whose two rewards are in different currencies (D47).
- Sausage Catch: 30 s; bands by score (sausages caught minus a penalty per burnt sausage, never below 0). Placeholder parameters: a sausage every `SC_SPAWN_INTERVAL` = 0.8 s, `SC_BURNT_SHARE` = 0.2 of them burnt, +1 per catch (`SC_POINTS`), −2 per burnt catch (`SC_BURNT_PENALTY`), band minimum scores 0 / 10 / 16 / 22 for bad / ok / good / perfect. Tuned by playtest, not by the harness. **[ASSUMPTION D19]**
- **Condiment Timing (Phase 2) [ASSUMPTION D45]:** a marker sweeps back and forth along a bar, one end to the other in `CT_SWEEP_SECONDS` (1.2 s); the player stops it with a click, a tap, Space or Enter. A session is `CT_ATTEMPTS` (5) attempts of up to `CT_ATTEMPT_SECONDS` (5 s) with `CT_GAP_SECONDS` (0.5 s) between them, at most 27 s in all. Each attempt's sweet spot is `CT_ZONE_WIDTH` (0.12) of the bar wide, its centre drawn uniformly from `CT_ZONE_CENTRE_RANGE` ([0.2, 0.8]) by the session seed. With `d` the distance from the stop to the centre, an attempt scores `CT_POINTS` (3, 2, 1) if `d <= CT_ZONE_WIDTH / 4`, `CT_ZONE_WIDTH / 2` or `CT_ZONE_WIDTH` respectively, and 0 otherwise or if not stopped in time. Score is the sum (0 to 15); `CT_BAND_MIN_SCORES` are 0 / 5 / 9 / 13 for bad / ok / good / perfect, and "perfect" is the band Perfect Condiment refers to. A key repeat never stops the marker: each stop needs a new press. Relaxed timing divides the sweep speed and multiplies the attempt time by `RELAXED_TIME_SCALE`, which keeps a session inside the mini-game time limit as Relaxed scales it (at most 52 s against 60 s at x2). Tuned by playtest, not by the harness (placeholders).
- **Choosing the game (Phase 2) [ASSUMPTION D46]:** each reward route (customer bigger reward, welcome-back x2, before-you-go boost) lists every unlocked mini-game and the player picks one. Rewards, bands, the shared `MINIGAME_COOLDOWN` and the one-open-session rule are the same whichever game is played.
- **Arcade tab:** any unlocked mini-game, any time, for fun. **No rewards.** Rewards come only through customers, the welcome-back x2 and the before-you-go boost.
  - **Phase 2 [ASSUMPTION D46]:** the tab is shown from the start. A session pays no currency, starts no cooldown, and counts towards no achievement or counter: an achievement's +1% is a permanent reward, so Perfect Condiment counts only from a reward-route session. The cooldown does not block the Arcade, and starting a reward session ends an open Arcade game. The game keeps running behind it, and a customer's stay is not stopped by it.
  - Order Memory is listed as locked ("Unlocks at dimension 2") and, from dimension 2 in the Phase 2 build, as "Coming in a later update" (D5).

*Traceability: seed §4, §6, §7; phase map Phases 1 to 3 (Phase 2: Condiment Timing, Arcade tab).*

### Controls and Input

- **Pointer and touch:** tap or click Grill Master to click, tap items to buy, tap a customer to open their offer.
- **Keyboard (full play without a pointer):** Grill Master is focused by default on the Map tab, and Space or Enter activates whichever control has focus, so clicking Grill Master is Space or Enter on it. Tab order follows the visual order. Number keys buy the first nine rows of the equipment list, in list order, and `B` cycles the buy amount once unlocked. Those single-key shortcuts are active only while the play area has focus and can be turned off in Settings, which meets WCAG 2.1.4 **[ASSUMPTION D12, D20]**.
- **Mini-games** are playable with mouse, touch or keyboard.
- **Phase 2:** region 3 has nine rows (Grill Master and items 1 to 8), so the digit keys 1 to 9 still reach every row. Ascend, the twist choice and the permanent tree are ordinary buttons in Tab order; the twist choice is a dialog with one button per twist.
- Holding a key or button counts only up to `CLICK_CAP` clicks per second.

*Traceability: seed §7, §9 accessibility; phase map Phase 2.*

---

## Idle/Incremental Game Specific Elements

### Core Click/Interaction

The click is the Grill Master action: `clickValue` in Cash, counted at up to `CLICK_CAP` per second, and the counter for rival events. The seed specifies no auto-click, so none is designed. The only click automation is the rival-event auto-counter (an achievement-unlocked QoL feature), which counters events but does not earn click income. Feedback (animation, sound) is placeholder in Phase 1 with audio event hooks only.

*Traceability: seed §3.3, §9.*

### Upgrade Trees

Two trees with no overlap.

**Franchise tree** (bought with Shares; wiped by dimension prestige). Business operations only; **no QoL unlocks** (losing auto-buy or bulk-buy on every dimension reset annoys players).

| Upgrade (Phase 1) | Effect | Levels | Cost (placeholder) |
|---|---|---|---|
| Sharper Tongs | Counter strength per click +20% per level | 10 | 10 x 2.2^level Shares |
| Open Late | Customer interval x0.95 per level | 10 | 15 x 2.4^level Shares |
| Float in the Till | Starting Cash after Move on +1 minute of previous income per level | 10 | 40 x 2.0^level Shares (was 20; owner-confirmed 2026-12-21) |
| Franchise Handbook | Global income x1.10 per level | 20 | 100 x 2.8^level Shares (was 50; owner-confirmed 2026-12-21) |

**Permanent tree** (bought with Dimension currency; never reset). Phase 2:

| Upgrade | Effect | Type | Levels (`PT_MAX_LEVEL`) | Cost of the next level, `PT_PRICE_BASE * PT_PRICE_GROWTH^level` (placeholder) **[ASSUMPTION D42]** |
|---|---|---|---|---|
| Brand Recognition | Global income x`PT_BRAND_MULTIPLIER` (1.5) per level, multiplied | Multiplier | 25 | 10 x 2^level Dimension currency |
| Sleeping Partner | Offline rate +`PT_SLEEPING_RATE_STEP` (0.05) per level | Offline | 10 | 5 x 1.8^level Dimension currency |
| Long Weekend | Offline cap +`PT_LONG_WEEKEND_HOURS` (1 h) per level | Offline | 16 | 5 x 1.8^level Dimension currency |
| Auto-buy | Buys the best-payback purchase when affordable | QoL | 1 | 25 Dimension currency |

`PT_MAX_LEVEL`, `PT_PRICE_BASE` and `PT_PRICE_GROWTH` are per-upgrade config values, as `BASE_COST[item]` is for items. `level` is the number of levels already bought. The prices are sized so a first Ascend of about 50 Dimension currency (the formula's output at about 25,000 Shares earned) buys Auto-buy and a few levels; the harness sets the real figure. Tree purchases pay none (permanent multiplier or rate change) and are never reset.

- **Offline rate ceiling [ASSUMPTION D42]:** the effective offline rate (base, Sleeping Partner, Night Shift, the before-you-go boost, the Deckchair Delivery signature and any twist) is clamped at `OFFLINE_RATE_MAX` (1.0), so offline never out-earns playing (seed §6). The clamp replaces Story 6.5's config rule that kept the sum at 1 or less, which cannot hold once the tree raises the rate. The Dimension tab shows the effective rate and says when a level would add nothing.
- **Auto-buy [ASSUMPTION D43]:** buys items, Grill Master levels and dividend upgrades, one at a time, choosing by the harness bot's payback rule, so the harness models it exactly. It never buys Night Shift, Franchise or permanent-tree levels. It is on when bought, with an on/off switch beside the buy amount (saved), and runs only while the game is running, never in an offline settle (architecture A-1).
- **QoL:** Auto-buy is the only Phase 2 QoL unlock; the phase map's "QoL unlocks" is met by it, and further unlocks come with the Phase 3 update (Out of Scope) **[ASSUMPTION D43]**.

**Dimension milestones** unlock content on reaching the dimension, without a purchase: dimension 2 unlocks the Order Memory mini-game (Phase 2 shows a placeholder until Phase 3), and dimension 3 unlocks a new customer type (the street performer, Phase 3). Further unlocks are decided in the Phase 3 update. In the Phase 2 build the Dimension tab lists both milestones, and each shows "Coming in a later update" once reached **[ASSUMPTION D46]**. A milestone is an unlock and pays no currency.

*Traceability: seed §3.6, §3.7; phase map Phase 2.*

### Automation Systems

- Items generate Cash without input. Rival events and customers need the player online and reward but never demand attention.
- **Offline:** 50% of normal income for up to 8 hours (`OFFLINE_RATE = 0.5`, `OFFLINE_CAP_HOURS = 8`, placeholder). The rival keeps growing on its curve while you are away, at 10% of normal speed for the whole absence (`RIVAL_OFFLINE_RATE = 0.1`), so your share can only fall and no location is won offline. The 8 hour ceiling and the "never out-earn playing" rule cover passive absence income only; the welcome-back x2 claim is a separate, active reward outside them (owner decision 2026-12-23). An open tab, focused or not, is not away and earns at full rate; customers and rival events pause while it is hidden. Customers and new rival events do not start offline. The portion of a running event left at departure can affect the credited Cash before settlement drops it. If the device clock has gone backwards, offline time counts as zero.
- On return, a "welcome back" summary offers a one-time x2 on the offline earnings (pays Cash) through an ad or a mini-game (mini-game cooldown applies). A qualifying absence that earns Shares which display as nonzero and earns no Cash shows the summary as a notice with no x2. Both return surfaces show and announce spend guidance for a displayed nonzero Shares balance, and report a dropped departure event and its effects when applicable (D60 and its OD10 follow-up).
- **Auto-buy (Phase 2)** is the only purchase automation, bought in the permanent tree; it never runs offline, and the effective offline rate is clamped at `OFFLINE_RATE_MAX` (see Upgrade Trees) **[ASSUMPTION D42, D43]**.

| Offline route | Effect (pays none: rate and cap changes) | Lasts until | Cost currency |
|---|---|---|---|
| Permanent tree | Raises rate and cap (main route) | Forever | Dimension currency |
| Night Shift purchase | Expensive extra rate and cap levels, priced as hours of the best income, `max(current income before events, highest income)` (D59; D58's dividend basis) | Dimension reset | Cash |
| Before-you-go boost | Next absence only: cap +4 h, rate +25% (placeholder; additive on the rate, scaled by D18; a brief absence below the welcome-back minimum does not use it, and Move on keeps it: both Story 6.4 readings, owner-accepted 2026-12-22; a tab hidden for 120 s or less (`BACKGROUND_MAX_GAP_SECONDS`) is played live, so it neither uses nor clears the boost: owner-accepted 2026-12-23) | Next return | Ad or mini-game (cooldown applies) |
| Real-money boost | Permanent offline boost; survives dimension resets | Forever | £, mobile only (Phase 4) |

*Traceability: seed §3.3, §6; phase map Phase 2.*

### Prestige and Reset Mechanics

| Layer | Trigger | Resets | Keeps | Grants |
|---|---|---|---|---|
| Location | Win, then **Move on** (player's choice) | Cash, items, item levels, Grill Master, active milestone effects | Dividends, Shares, Franchise tree, achievements, permanent tree, purchases | The location joins dividend and share income; dominance sets starting dividend % and share-rate bonus |
| Region (tier-up) | Beat the region's final location; the tier-up happens at the Move on that follows (D38) | Nothing beyond the location move | Everything | Business tier upgrade; 1 to 2 new item types (unlocks; no currency) |
| Dimension | Complete `dimensionUnlockRegion`, then **Ascend** (player's choice) **[ASSUMPTION D4]** | World map, dividends, Shares, Franchise tree, Cash, items | Dimension currency, permanent tree, achievements, real-money purchases | Dimension currency; choice of next twist |

- `dimensionUnlockRegion` is config: 8 in the full game, 3 in the Phase 2 build.
- **Move on and in-flight state** **[ASSUMPTION D16, owner-accepted]**: Move on clears the active rival event, the active customer, timed boosts and click tokens (the click-rate bucket is emptied, so Move on never grants a free burst; Story 4.2). It keeps counters, achievements, the mini-game cooldown, a waiting before-you-go boost (it lasts to the next return; Story 6.4 reading, owner-accepted 2026-12-22) and an unclaimed welcome-back record (the record is dropped on reload, as saved).
- **Dimension currency:** `dimCurrency = floor(DIM_SCALE * (sharesEarnedThisDimension / DIM_REFERENCE)^DIM_EXPONENT)`, where `sharesEarnedThisDimension` counts Shares from conquered locations only, never from a customer reward (D52), and `DIM_SCALE = 10`, `DIM_REFERENCE = 1000`, `DIM_EXPONENT = 0.5` (placeholder). It is based on progress within the dimension: total Shares earned over the run. **[ASSUMPTION D9]**
- **Twists:** at each Ascend the player picks the next dimension from 2 to 3 offered twists. Each is a set of multipliers on existing numbers and adds no mechanic, so the harness can model it.

| Twist | Phase | Effect (placeholder) |
|---|---|---|
| Vegan Dimension | 2 | Item costs (Grill Master included) x`TWIST_VEGAN_ITEM_COST` (2), customer frequency x`TWIST_VEGAN_CUSTOMER_FREQUENCY` (3, dividing `CUSTOMER_INTERVAL`) |
| Cut-throat Dimension | 2 | `RIVAL_GROWTH` x`TWIST_CUTTHROAT_RIVAL_GROWTH` (1.3), Shares per second x`TWIST_CUTTHROAT_SHARES` (1.5) |
| Night Market | 3 | Offline rate x1.5 |
| Bank Holiday Weekend | 3 | Customer rewards x2 (in each reward's own currency), rival event frequency x2 |
| Lunar Close (outline) | 3 | Dividends x1.5, Grill Master base cost x3 |

Beyond the hand-made list, combinations of two twists are generated. Challenge runs are deferred to Phase 6.

#### Region tier-up (Phase 2) **[ASSUMPTION D38]**

- Winning a region's final location works as any win: Move on appears and waits. The exception is the final location of `dimensionUnlockRegion`, which offers Ascend instead (below).
- Move on from a region's final location is the **tier-up**: the departure is recorded as for any location, the player arrives at the next region's first location, the business tier rises (Cart to Stand at region 2, Stand to Van at region 3) and the new region's items unlock. A tier-up dialog names the new tier and items and the Batterside branch the player now faces (Level Design Framework), carrying the rival chain's story a step on (seed §2.2); it replaces Phase 1's end-of-slice screen, and at region 1 it also says that bulk-buy is unlocked.
- The tier grants nothing beyond the seed's tier and items: there is no tier income multiplier. The region's power comes from the new items, and Shares from its locations grow by `SHARES_TIER_GROWTH`. The rival steps already make 2.1 about as hard as 1.4 (`RIVAL_REGION_STEP` 14 against `RIVAL_LOCATION_STEP`^3, about 14.7).
- Unlocked items follow the furthest region reached in the current dimension: after an Ascend only the Cart's items are available until region 2 is reached again.
- **Phase 1 saves:** a save that ended the slice at 1.4 loads with Move on available. That departure re-scores 1.4's record (peak share and time held since the win, as any departure) instead of adding a second record, so a player who kept playing keeps the time held. The story that builds this states the `SCHEMA_VERSION` decision.

#### Ascend (Phase 2) **[ASSUMPTION D4, D40]**

- Winning the final location of `dimensionUnlockRegion` records it as conquered at the win (it pays Shares; as the current location it pays itself no dividend, OD2), opens a dimension-complete dialog, and unlocks **Ascend** on the dialog and the Dimension tab. Move on is unavailable there. The player may keep playing with every system running.
- The dimension-complete dialog frames Ascend as the seed's premise: the business sells up and moves to a new dimension with a large bonus. The button stays **Ascend** (D4).
- The payout is live: Ascend shows the Dimension currency it would pay now, and Shares earned while staying raise it.
- Pressing Ascend opens a confirmation listing what resets, what is kept and the payout, and warning that an unclaimed welcome-back x2 will be lost (WCAG 3.3.4). Confirming opens the twist choice, and **picking a twist performs the Ascend**. Cancelling at either step changes nothing.
- Ascend is unavailable while a reward-route mini-game session is open; it ends an open Arcade game, which pays nothing (D52). The game saves before it (architecture 9.3).
- **Ascend resets** what the table lists, and also Night Shift levels, the conquered list, dividend levels, Shares earned this dimension and the twist. It clears what Move on clears (the active event, customer, timed boosts, click tokens) and keeps the mini-game cooldown and a waiting before-you-go boost (D16). Unlike Move on, it clears an unclaimed welcome-back record, whose x2 would pay the old dimension's Cash into the new one (D52). Settings and the Auto-buy switch are kept.
- **Achievement progress is lifetime:** counters and family counts (locations conquered, customers served, events countered and the rest) never fall at an Ascend, although the lists they were read from are cleared.
- The dimension number starts at 1 and rises by one at each Ascend. The Dimension tab appears at the first Ascend unlock and stays.
- **No dimension scaling of the rival in Phase 2 [ASSUMPTION D41]:** dimension 2 has the same rival curves, so the permanent tree is the "large bonus" the seed promises. Phase 3's balance pass over at least three dimensions decides whether a `RIVAL_DIMENSION_STEP` is needed.

#### Twist choice (Phase 2) **[ASSUMPTION D44]**

- Dimension 1 has no twist. At each Ascend the player must pick one of the offered twists; the Phase 2 build offers both hand-made twists, and the seed has no "no twist" option. A twist lasts one dimension, is shown on the Dimension tab, and is saved.
- Each twist card opens with a one-line premise and then states its multipliers in plain words with the numbers (for example "The whole country has gone vegan. Items cost x2; customers come 3x as often"). Twists are where the tone's absurdity starts to climb (seed §1).
- Vegan's cost multiplier covers items and Grill Master, not dividend upgrades or Night Shift, which are priced in seconds of income. Its customer frequency divides `CUSTOMER_INTERVAL` and does not change rival spies.

*Traceability: seed §2, §2.1, §3.7, §3.8, §12.5, §12.7; phase map Phase 2 (tier-up, dimension prestige, twists).*

### Number Balancing

- Cost growth `ITEM_COST_GROWTH = 1.0735` (retuned in Story 8.2, owner OD3b); milestones multiply output; dividends are additive. These together give exponential growth with a bounded per-layer boost.
- **Big numbers** require a big-number library (architecture decision). All number formats are a player setting:
  1. **Named (default):** million, billion, up to centillion, then `aa` to `zz`, then `Aa` to `Zz`, then scientific.
  2. **Scientific:** for example 1.23e45.
  3. **Logarithmic:** for example e45.08.
- **Balance targets (placeholder; finalised at test-design with the owner):**
  - first location win 5 to 15 min (active profile);
  - first region complete 1 to 3 h;
  - first dimension (Phase 2 config) 1 to 2 days of mixed play, measured as wall-clock time on the `mixed` profile from a new game to the Ascend unlock (86,400 to 172,800 s) **[ASSUMPTION D50]**;
  - no stage takes more than about 3x the previous comparable stage;
  - dividends 10 to 40% of total income in mid-game;
  - level-1000 milestones reachable on at least the cheapest items late in a long run;
  - the non-paying, ad-free profile meets every target.
- **Time gates:** the win threshold, the manual **Move on**, and the offline cap. **Wall breaking:** the shares-funded Franchise tree and the permanent tree.

*Traceability: seed §3.2, §9, §11; phase map Phase 2.*

### Balance harness

A headless CLI runs the real game core with a bot player and reports pacing. It runs after every balance change and for playtest comparison.

- **Bot policy:** buy the purchase with the best payback time; move on at the win threshold, with a configurable delay to test the dominance reward; configurable click rate.
- **Profiles:** idle (0 clicks/s), active (5 to 10 clicks/s), non-paying baseline, payer (Phase 4). The offline and held profiles are defined in `test-design-qa.md`: `activeHeld` (`active` with a delayed Move on), `mixed` (8 clicks/s, 20 min sessions with 8 h away, repeated) and `longAbsence` (one 72 h absence at the first win).
- **Clocks:** wall clock is simulated time including absences; game clock is time played. In the Phase 2 config a run lasts to the Ascend unlock, or through dimension 2's region 1 for the dimension-2 targets **[ASSUMPTION D50]**.
- **Report:** time to first purchase, each location win, each region and the first dimension; income share from dividends; currency totals over time.
- **Stall detection:** a stage fails if it takes more than 3x the previous comparable stage (comparable: location to location, region to region).
- **Dividend band:** dividends are 10 to 40% of total income at mid-game, where mid-game is every location of a region except its first and last (locations 2 and 3 of region 1's four) **[ASSUMPTION D21]**. With `DIVIDEND_CAP` 0.15, one conquered location can give at most a 13% share, so the band depends on dividend upgrades. If the harness shows it failing, the owner retunes `DIVIDEND_CAP` or `DIVIDEND_STEP`.
- Pass and fail targets are the Balance targets above, finalised at test-design with the owner. A pass that needs the 10% tolerance is flagged and needs an owner decision (D35, `test-design-qa.md`): the report shows it as `pass (tolerance)` (built by the post-Epic-9 balance fix), and `src/sim/region-1-idle.test.ts`, `region-1-active.test.ts` and `region-1-baseline.test.ts` hold `idle`, `active` and `baseline` to their nominal bounds on seeds 1 to 20. `mixed` and `longAbsence` have regression bands on region-1 game-clock time and end income per second (the seeds 1 to 5 range widened by 25%, owner placeholders; they catch movement and are not design targets), and `npm run sim:nightly` exits 1 outside them. **Phase 1 exit (Story 10.9, 2026-12-27):** on seeds 1 to 5 `idle`, `active` and `baseline` pass every target on nominal bounds, the dividend share measures 0.117 to 0.121, inside the band, `move-on-delay` passes and `src/sim/phase-1-exit.test.ts` holds the exit rules; the numbers are in `_bmad-output/implementation-artifacts/phase-1-exit-report.md`.
- **Phase 2 targets [ASSUMPTION D50] (placeholders; finalised at test-design with the owner, with `dimensionUnlockRegion` = 3):**
  - first dimension on `mixed`: 86,400 to 172,800 s of wall clock to the Ascend unlock, checked in the nightly run and at the Phase 2 exit (test design decides whether it joins the per-PR profiles). This is a design target, unlike `mixed`'s region-1 regression bands;
  - regions 2 and 3: no location or region breaks the stall rule (`STALL_RATIO` against the previous comparable stage), for `idle`, `active` and `baseline`;
  - every location of regions 2 and 3 is won by `idle` within `LOCATION_MAX_SECONDS`;
  - the dividend band (10 to 40%) holds in the middle locations of regions 2 and 3;
  - dimension 2's region 1 takes at most `DIM2_REGION1_RATIO` (0.5) of dimension 1's region-1 time for `active`, with an Ascend delay of 0 and measured for each twist, so the permanent tree is felt. [NOTE FOR DESIGNER] At the D42 prices a first Ascend of about 50 Dimension currency buys about x1.5 income, which is unlikely to halve region 1; P2-E3 tunes the tree's own constants (`PT_PRICE_*`, `PT_BRAND_MULTIPLIER`) to this target with numbers over seeds 1 to 20, and the rival knobs stay the owner's (D34);
  - each twist passes the stall rule through dimension 2's region 1;
  - Phase 1's region-1 targets still pass with the investor and rival spy in play (D34).
- **Phase 2 bot policy [ASSUMPTION D50]:** the bot Ascends at the unlock plus a configurable delay, buys permanent-tree levels by a configurable priority list (default: Auto-buy, then the cheapest Brand Recognition level, then Sleeping Partner and Long Weekend), takes a configurable twist, and plays reward-route mini-games at its configured band whichever game is offered, since a reward depends only on the band. With Auto-buy bought, the bot's own purchases continue unchanged, since Auto-buy follows the same rule.
- **Balance ownership [D34, owner decision 2026-12-26]:** a story that adds or enlarges income pays for it from its own constants first: the feature's reward sizes, durations, rates or cooldown. The rival and event knobs (`RIVAL_REGION_BASE`, `RIVAL_REGION_STEP`, `RIVAL_LOCATION_STEP`, `RIVAL_LIMIT_RATIO`, `RIVAL_GROWTH`, `EVENT_INTERVAL`, the event multipliers, durations and `counterFactor`s) and the economy-wide curve (`ITEM_COST_GROWTH`, milestone multipliers) change only by owner decision, proposed with before and after numbers over seeds 1 to 20. If the feature cannot fit at a size its GDD section still recognises, the story stops and asks the owner.

*Traceability: seed §11; phase map Phase 2 (harness targets including the first dimension).*

### Balance constants

All values are placeholders and live in the balance config. Constants defined in the tables of earlier sections are repeated here so the harness and epics have one list.

| Constant | Value | Meaning |
|---|---|---|
| `CLICK_CAP` | 15 per s | Counted clicks per second |
| `CLICK_FLAT` / `CLICK_FLAT_PER_LEVEL` / `CLICK_INCOME_SHARE` | 1 / 0.5 / 0.01 | Click value terms |
| `ITEM_COST_GROWTH` | 1.0735 | Item cost growth per level (retuned from 1.07 in Story 8.2, owner OD3b) |
| `MILESTONE_SMALL` / `MILESTONE_BIG` / `MILESTONE_BIG_GLOBAL` | 1.25 / 3 / 1.02 | Milestone multipliers |
| `SIG_BUN_GLOBAL` | 1.5 | Bun Tray signature, all income |
| `DIVIDEND_UPGRADE_SECONDS` / `DIVIDEND_UPGRADE_GROWTH` | 3 / 2 | Dividend upgrade price (Story 5.2 retune from 120 / 1.6, owner-confirmed 2026-12-21; the harness bot never bought at 120) |
| `DIVIDEND_STEP` / `DIVIDEND_CAP` | 0.02 / 0.15 | Per upgrade (Story 5.2 retune from 0.01, owner-confirmed 2026-12-21) and maximum dividend % (the cap is an addition: the seed sets none) |
| `SHARES_BASE` / `SHARES_TIER_GROWTH` | 0.01 / 3 | Shares per second formula |
| `DIM_SCALE` / `DIM_REFERENCE` / `DIM_EXPONENT` | 10 / 1000 / 0.5 | Dimension currency formula |
| `EVENT_INTERVAL` | 105 s (was 120, Story 9.5, D31; 240 before 2026-12-21, D29) | Mean gap from the end of one rival event to the start of the next (uniform in 0.5 to 1.5 x this, D26) |
| `CUSTOMER_INTERVAL` / customer stay | 180 s / 15 s | Customer timing |
| `MINIGAME_COOLDOWN` / `MINIGAME_REWARD_CAP` | 180 s / 0.8 | Mini-game route limits |
| `OFFLINE_RATE` / `OFFLINE_CAP_HOURS` | 0.5 / 8 | Base offline gains |
| Before-you-go boost | +4 h cap, +25% rate | Next absence only |
| `ACHIEVEMENT_BONUS` | 0.01 | Per achievement, additive |
| `FAMILY_BASE` / `FAMILY_STEP` | 1e6 / 1000 | Cash family thresholds; other families in config |
| `GENERATED_BASE` | 1.15 | Multiplier per generated region |
| `RIVAL_GROWTH` | 0.002 per s, scaled per location in config by a factor of 1.0 to 1.5 | Rival approach rate |
| `COUNTER_STRENGTH_BASE` | 1 | Base counter strength per counted click, before the Grill Master signature and the Franchise tree (placeholder, D27) |
| `SIG_GM_COUNTER` | 2 | Grill Master signature: counter strength multiplier (owner decision 2026-12-12, placeholder) |
| `SIG_GRIDDLE_SHARE` | 2 | Second Griddle signature: multiplier on `CLICK_INCOME_SHARE` |
| `SIG_CONDIMENT_INTERVAL` | 0.5 | Condiment Station signature: customer interval multiplier |
| `SIG_URN_EVENT` | 0.5 | Tea Urn signature: rival event duration and impact multiplier |
| `AUTO_COUNTER_RATE` | 2 equivalent clicks per s | Auto-counter progress, counted as `AUTO_COUNTER_RATE * clickValue * counterStrength` per second, bypassing the click bucket (placeholder) |
| `CUSTOMER_WEIGHT_CRITIC` / `CUSTOMER_WEIGHT_BULK` | 50 / 50 | Relative chance of each Phase 1 customer type (placeholder) |
| `CUSTOMER_CRITIC_FREE_MULTIPLIER` / `CUSTOMER_CRITIC_FREE_SECONDS` | 2 / 30 s | Food critic free reward: income multiplier and its duration (Story 9.2) |
| `CUSTOMER_BULK_FREE_SECONDS` | 60 s | Bulk order free reward: Cash of this many seconds of current income (Story 9.2) |
| `CUSTOMER_CRITIC_BIG_MULTIPLIER` / `CUSTOMER_CRITIC_BIG_SECONDS` | 3.5 (was 5, post-Epic-9 balance fix, D31) / 60 s | Food critic bigger (ad-equivalent) reward: income multiplier and its duration (Story 9.5) |
| `CUSTOMER_BULK_BIG_SECONDS` | 300 s (was 900, post-Epic-9 balance fix, D31) | Bulk order bigger (ad-equivalent) reward: Cash of this many seconds of current income (5 minutes, still 5x the free 60 s; Story 9.5) |
| `START_CASH` | 10 | Cash at the start of a game and of each location, enough for one Bun Tray so an idle player can start (D19) |
| `CUSTOMER_STAY_SECONDS` | 15 | How long a customer stays (D19) |
| `RELAXED_TIME_SCALE` | 2 | Multiplier on customer stay and mini-game time under Relaxed timing (D19) |
| `BEFORE_YOU_GO_CAP_HOURS` / `BEFORE_YOU_GO_RATE` | 4 / 0.25 | The before-you-go boost: cap and rate increase, before band scaling |
| `NIGHT_SHIFT_MAX_LEVEL` / `NIGHT_SHIFT_BASE_HOURS` / `NIGHT_SHIFT_GROWTH` | 5 / 2 / 2.5 | Night Shift level `k` costs `NIGHT_SHIFT_BASE_HOURS * 3600 * NIGHT_SHIFT_GROWTH^k * max(incomePerSecond, highestIncomePerSecond)` Cash (D19, D59). As built (Story 6.5, owner-accepted 2026-12-22): `k` is the number of levels already bought, so the first costs `NIGHT_SHIFT_BASE_HOURS` hours, and `incomePerSecond` was income before rival events. D59 (2027-01-01, reopening T14) prices it on `max(income before rival events, highestIncomePerSecond)`, the income dividends use (D58), so Move on no longer makes a level nearly free |
| `NIGHT_SHIFT_RATE_STEP` / `NIGHT_SHIFT_CAP_STEP_HOURS` | 0.05 / 1 | Offline rate and cap gained per Night Shift level (D19). The config must keep `OFFLINE_RATE` plus the best before-you-go rate raise plus `NIGHT_SHIFT_MAX_LEVEL * NIGHT_SHIFT_RATE_STEP` at 1 or less (shipped 0.95; Story 6.5, owner-accepted 2026-12-22 as a schema rule; replaced in Phase 2 by the `OFFLINE_RATE_MAX` clamp, D42) |
| `SC_SPAWN_INTERVAL` / `SC_BURNT_SHARE` / `SC_POINTS` / `SC_BURNT_PENALTY` | 0.8 s / 0.2 / 1 / 2 | Sausage Catch parameters (D19) |
| `INCOME_CURVE_HORIZON_S` / `INCOME_CURVE_FIRST_PURCHASE_S` | 3600 / 60 | Harness income-curve check (D22). A harness run lasts until the slice ends (region 1 complete) and at least this long, within `--max-sim-days`; Phase 2 runs end as Clocks says (D50) |
| `HARNESS_MAX_JUMP` | 5 s | Longest bot jump while customers or rival events are possible (Story 3.1) |
| `STALL_RATIO` | 3 | A stage may take at most this many times the previous comparable stage (Story 3.2) |
| `MILESTONE_LOOKAHEAD` | 10 levels | How near the next milestone must be for the bot to count it in a purchase's payback (Story 3.1, placeholder) |
| `SIG_ONION_SMALL` | 1.30 | Onion Fryer signature: replaces `MILESTONE_SMALL` for every item (Phase 2, D39) |
| `SIG_LOYALTY_DIVIDEND` | 1.25 | Loyalty Card Scheme signature: multiplier on the total dividend line (Phase 2, D39) |
| `SIG_DECKCHAIR_OFFLINE` | 0.10 | Deckchair Delivery signature: offline rate added for an absence that starts with the item at 1000 (Phase 2, D39) |
| `SIG_PIER_SHARES` | 1.5 | Pier Pavilion Hatch signature: multiplier on all Shares income while the item is at 1000 at the current location (Phase 2, D39) |
| `dimensionUnlockRegion` | 3 | Region whose final location unlocks Ascend (seed §12.7; Phase 2 config) |
| `PT_BRAND_MULTIPLIER` / `PT_SLEEPING_RATE_STEP` / `PT_LONG_WEEKEND_HOURS` | 1.5 / 0.05 / 1 h | Permanent tree effects per level: global income multiplier (multiplied), offline rate, offline cap (Phase 2, D42) |
| `PT_MAX_LEVEL` | Brand Recognition 25, Sleeping Partner 10, Long Weekend 16, Auto-buy 1 | Permanent tree levels (Phase 2, D42) |
| `PT_PRICE_BASE` / `PT_PRICE_GROWTH` | Brand Recognition 10 / 2, Sleeping Partner 5 / 1.8, Long Weekend 5 / 1.8, Auto-buy 25 / 1 | Permanent tree price `PT_PRICE_BASE * PT_PRICE_GROWTH^level` in Dimension currency (Phase 2, D42) |
| `OFFLINE_RATE_MAX` | 1.0 | Ceiling on the effective offline rate; replaces Story 6.5's sum rule (Phase 2, D42) |
| `TWIST_VEGAN_ITEM_COST` / `TWIST_VEGAN_CUSTOMER_FREQUENCY` | 2 / 3 | Vegan Dimension twist (Phase 2, D44) |
| `TWIST_CUTTHROAT_RIVAL_GROWTH` / `TWIST_CUTTHROAT_SHARES` | 1.3 / 1.5 | Cut-throat Dimension twist (Phase 2, D44) |
| `CT_SWEEP_SECONDS` / `CT_ATTEMPTS` / `CT_ATTEMPT_SECONDS` / `CT_GAP_SECONDS` / `CT_ZONE_WIDTH` | 1.2 s / 5 / 5 s / 0.5 s / 0.12 | Condiment Timing parameters (Phase 2, D45) |
| `CT_ZONE_CENTRE_RANGE` / `CT_POINTS` / `CT_BAND_MIN_SCORES` | [0.2, 0.8] / 3, 2, 1 / 0, 5, 9, 13 | Condiment Timing sweet-spot centre range, points by distance, band minimum scores (Phase 2, D45) |
| `CUSTOMER_WEIGHT_INVESTOR` | 25 | Investor's relative chance against the Phase 1 weights, only while the Shares rate is above 0 (Phase 2, D47) |
| `CUSTOMER_INVESTOR_FREE_SECONDS` / `CUSTOMER_INVESTOR_BIG_SECONDS` | 120 s / 600 s | Investor: free Cash of current income; bigger Shares of the current Shares rate (Phase 2, D47) |
| `RIVAL_SPY_CHANCE` | 0.3 | Chance a rival spy appears when a rival event starts with no customer present (Phase 2, D48) |
| `CUSTOMER_SPY_FREE_SECONDS` / `CUSTOMER_SPY_BIG_SECONDS` | 30 s / 120 s | Rival spy: free Cash; bigger ends the event plus Cash (Phase 2, D48) |
| `DIM2_REGION1_RATIO` | 0.5 | Harness target: dimension 2's region 1 time over dimension 1's for `active`, Ascend delay 0, each twist (Phase 2, D50) |
| `FAMILY_DIM_BASE` / `FAMILY_DIM_STEP` | 2 / 2 | Dimensions-completed family thresholds: 2, 4, 8 and so on (the first Ascend has its own achievement; Phase 2, D52) |

*Traceability: seed §3, §6, §11, §12.5; phase map Phase 2.*

### Meta-Progression

**Achievements** each give a permanent income bonus (none: permanent multiplier) of `ACHIEVEMENT_BONUS = 0.01` (+1%, additive, placeholder) and survive dimension resets. Some unlock QoL features. **No achievement rewards watching adverts.**

*Hand-made, Phase 1 (core set):*

| Achievement | Condition | Unlocks | Pays |
|---|---|---|---|
| Hot Off the Grill | Buy the first Bun Tray | | +1% income |
| Mustard Keen | Reach Grill Master level 25 | | +1% income |
| Fête Worse Than Death | Beat Village Fête's final location (region complete) | Bulk-buy x10 / x100 / max | +1% income |
| Not Today, Chippy | Counter 50 rival events | Rival-event auto-counter | +1% income |
| Dividend Day | Hold dividends from 3 locations | | +1% income |
| Back in Business | Return after an offline absence of 4 h or more | | +1% income |
| Regular Custom | Serve 25 customers | | +1% income |
| Thousand Island | Each item's first level-1000 milestone | | +1% income (once per item) |

*Hand-made, Phase 2 (regions 2 and 3):*

| Achievement | Condition | Unlocks | Pays |
|---|---|---|---|
| Stand Up Comic | Reach the Stand tier | | +1% income |
| By the Seaside | Reach the Van tier | | +1% income |
| Sell Up and Ship Out | First Ascend | | +1% income |
| Spy Who Loved Me | Serve 10 rival spies | | +1% income |
| Fry Day Feeling | Counter a Fish Friday rush within 5 s | | +1% income |
| Perfect Condiment | Score the top band in Condiment Timing in a reward session (Arcade sessions do not count) **[ASSUMPTION D46]** | | +1% income |

*Generated families (run forever):* threshold `n` is `FAMILY_BASE * FAMILY_STEP^n`, with each family choosing its own constants and +1% per achievement. Families: total Cash earned, highest income per second, total clicks, locations conquered, rival events countered, customers served, total Shares earned, and (from Phase 2) dimensions completed, whose thresholds are `FAMILY_DIM_BASE * FAMILY_DIM_STEP^n` (2, 4, 8 and so on, D52). `FAMILY_BASE = 1e6`, `FAMILY_STEP = 1000` for the Cash family; other families set their own values in config (placeholder).

*Hidden jokes (Phase 1):* Cod Almighty (win a location without ever clicking), Mushy Pea Soup (let a mushy peas promotion run its full length), Wrong Sauce (reach level 100 on Grill Master before buying a Condiment Station). Pays +1% income each.

Achievement progress is lifetime: counters and family counts never fall at an Ascend, although the lists they were read from (conquered locations, dividends) are cleared **[ASSUMPTION D40]**. Arcade sessions count towards no achievement or counter **[ASSUMPTION D46]**. A rival event ended by a rival spy's bigger reward is not a counter **[ASSUMPTION D48]**.

Dimension 3 and later: unlock-based achievements are added in the Phase 3 update.

*Traceability: seed §5, §12.6; phase map Phases 1 and 2.*

---

## Progression and Balance

### Player Progression

Location, region and dimension loops as in Prestige and Reset Mechanics. Content is detailed in full for regions 1 to 3 (Phases 1 and 2) and outlined for regions 4 to 8 (Phase 3).

*Traceability: seed §2; phase map.*

### Difficulty Curve

There is no failure. Difficulty appears as pacing: time to win each location, region and dimension. The curve is set by the rival's `RIVAL_REGION_STEP` and `RIVAL_LOCATION_STEP`, item cost growth, and milestone multipliers, and is tuned by the harness against the balance targets above.

*Traceability: seed §11.*

### Economy and Resources

| Currency | Source | Spent on | Horizon | Reset by |
|---|---|---|---|---|
| **Cash** (including dividends) | Items, clicks, conquered-location dividends, customer lumps | Items, Grill Master, dividend upgrades, Night Shift | Short | Location move (dividend % survives until dimension) |
| **Shares** | Each conquered location, fixed per second by region tier plus dominance; an investor's bigger reward (Phase 2; not counted towards Dimension currency, D52) | Franchise tree | Medium (one dimension) | Dimension |
| **Dimension currency** | Dimension prestige | Permanent tree | Long | Never |

No fourth currency exists without a design decision. Temporary multipliers and cap lifts pay none of the three.

*Traceability: seed §3.1, §4; phase map Phase 2.*

---

## Level Design Framework

Idle games have no levels. The world map takes that role.

### Level Types

**Regions** are hand-made areas, each with 3 to 5 **locations**. Each location is one match against one branch of the rival chain.

| # | Region | Your tier | Rival shop | Locations | Phase |
|---|---|---|---|---|---|
| 1 | Village Fête | Cart | Fête chip stall | 4 | 1 |
| 2 | High Street | Stand | High street chippy | 4 | 2 |
| 3 | Seaside Promenade | Van | Chip van | 4 | 2 |
| 4 | Music Festival | Stall | Festival chippy | 4 | 3 |
| 5 | Shopping Centre | Kiosk | Food-court chippy | 4 | 3 |
| 6 | Football Ground | Concession stand | Stadium chip kiosk | 4 | 3 |
| 7 | City Centre | Diner | Sit-down fish restaurant | 4 | 3 |
| 8 | Nationwide | Franchise | Chain HQ (final boss: the owner) | 5 | 3 |

Locations per region are config. **[ASSUMPTION D9]**

### Locations and rival names (regions 1 to 3, full)

One recurring chain gives the game a story arc for little extra cost: each location's rival is one of its branches, and Nationwide's boss is its owner. The rival is **Batterside**, owned by **Sir Reginald Batterby**. These are original working names. Pun names such as "The Codfather" and "Oh My Cod" are used by real shops, so **any name that is released needs a trademark check.** **[ASSUMPTION D8]**

| Location | Branch | Notes |
|---|---|---|
| 1.1 Parish Green | Batterside Tombola Stall | Tutorial pace |
| 1.2 Duck Pond Fair | Batterside Pond Stall | |
| 1.3 Scout Hut Jumble | Batterside Jumble Stall | |
| 1.4 Vicarage Garden Party | Batterside Marquee | Final location of region 1 |
| 2.1 Market Square | Batterside Market Hatch | |
| 2.2 Bus Station Parade | Batterside Bus Shelter Chippy | |
| 2.3 Bank Holiday Row | Batterside Bank Holiday Special | |
| 2.4 The Old Cinema Corner | Batterside Matinee Chippy | Final location of region 2 |
| 3.1 Beach Car Park | Batterside Beach Van | |
| 3.2 Crazy Golf Corner | Batterside Putting Green Chippy | |
| 3.3 The Pier Entrance | Batterside Pier Pavilion | |
| 3.4 Amusement Arcade | Batterside Arcade Fryer | Final location of region 3 and the Phase 2 dimension trigger |

### Regions 4 to 8 (outline)

Locations are named in the Phase 3 update. The chain's owner appears only at Nationwide 8.5. Each rival shop stays a branch of Batterside, and its sprite slot is listed in Asset Requirements.

### Generated regions (after Nationwide)

Generated regions add multipliers to existing items and no new items. `generatedMultiplier(n) = GENERATED_BASE^n` for the n-th generated region (placeholder).

Names are `{venue}` chosen with the seeded RNG from a pool for the current absurdity band, so absurdity escalates:

| Generated region | Absurdity band | Example venues |
|---|---|---|
| 1 to 5 | Plausible | Motorway Services, Retail Park, Ferry Terminal |
| 6 to 15 | Odd | Ring Road Roundabout, Channel Tunnel Kiosk, Airport Duty Free |
| 16 to 30 | Silly | Moon-Base Kiosk, Orbital Ring Diner |
| 31 and later | Absurd | Lunar Kiosk, Mars Colony Canteen, Black Hole Buffet |

The name pools live in data files. **[ASSUMPTION D9]**

*Traceability: seed §2.1, §2.2, §12.1, §12.8, §12.9.*

### Level Progression

A linear map. Within a region, locations are played in order. A location is won, then the player moves on. A region's final location is beaten, then the tier-up happens. The dimension trigger is the final location of `dimensionUnlockRegion`.

*Traceability: seed §2.*

### Items by region (full for regions 1 to 3)

Base cost in Cash, base output in Cash per second per level (placeholder). Each item's **signature effect** applies at level 1000, and it is a multiplier or rate change.

| # | Item | Region unlocked | Base cost | Base output / s | Signature effect (level 1000) | Pays |
|---|---|---|---|---|---|---|
| 1 | Bun Tray | 1 | 10 | 0.2 | All income x1.5 (`SIG_BUN_GLOBAL`) | Cash |
| 2 | Condiment Station | 1 | 120 | 1.5 | Customer interval x0.5 (customers appear twice as often) | Cash |
| 3 | Second Griddle | 1 | 1,400 | 12 | `CLICK_INCOME_SHARE` x2 | Cash |
| 4 | Tea Urn | 1 | 16,000 | 95 | Rival event duration and impact x0.5 | Cash |
| 5 | Onion Fryer | 2 | 190,000 | 750 | `MILESTONE_SMALL` x1.25 becomes `SIG_ONION_SMALL` (x1.30) for every item's Small milestones while this item is at 1000 **[ASSUMPTION D39]** | Cash |
| 6 | Loyalty Card Scheme | 2 | 2.3 million | 6,000 | Total dividend income x`SIG_LOYALTY_DIVIDEND` (1.25), applied to the summed dividend line so percentages stay additive **[ASSUMPTION D39]** | Cash |
| 7 | Deckchair Delivery | 3 | 28 million | 48,000 | Offline rate +`SIG_DECKCHAIR_OFFLINE` (0.10) for an absence that starts while this item is at 1000, inside `OFFLINE_RATE_MAX` **[ASSUMPTION D39]** | Cash |
| 8 | Pier Pavilion Hatch | 3 | 340 million | 380,000 | All Shares income x`SIG_PIER_SHARES` (1.5) while this item is at 1000 at the current location; like every milestone effect it ends at Move on (seed §2) **[ASSUMPTION D39]** | Cash (the effect raises Shares) |
| - | Grill Master (click) | 1 | 15 | click value | Counter strength x`SIG_GM_COUNTER` (owner decision 2026-12-12; was "every click counters active rival events") | Cash |

Item cost steps (about x12) and output steps (about x8) are the starting shape for the harness. They are not commitments.

Region 2 and 3 items unlock at that region's tier-up and stay unlocked for the rest of the dimension; after an Ascend only region 1's items are available until region 2 is reached again **[ASSUMPTION D38]**. Region 3 has 9 rows (8 items and Grill Master), so the digit keys 1 to 9 reach every row (Controls and Input).

*Outline, regions 4 to 8:*

| Region | New items (names only) |
|---|---|
| 4 Music Festival | Headliner Tie-in |
| 5 Shopping Centre | Food Court Pod, Trolley Delivery |
| 6 Football Ground | Half-Time Rush |
| 7 City Centre | Late-Night Menu |
| 8 Nationwide | National Supply Depot, Celebrity Endorsement |

That gives 15 items plus Grill Master by Franchise tier, inside the seed's "about 12 to 16" range. Costs, outputs and signature effects are set in the Phase 3 update.

*Traceability: seed §3.2, §3.4, §12.2, §12.3; phase map Phase 2 (regions 2 and 3).*

---

## Art and Audio Direction

### Art Style

Interface first, with placeholder art (cards, icons, CSS animation). Art direction is Phase 5. Fixed art slots exist now:

- one stand sprite per tier (8 hand-made tiers)
- one rival shop sprite per region (8)
- one customer sprite per type (5 defined)
- map tiles

**Layout:** portrait-phone first, scaling up to desktop. The main screen has your stand facing the rival chippy, the market-share bar across the top with a line at `WIN_THRESHOLD` (D53), and the item list below. **Tabs:** Map, Upgrades, Shares, Dimension, Achievements, Arcade, Settings. Phase 1 shows only the tabs it needs. Phase 2 adds the Arcade tab from the start and the Dimension tab from the first Ascend unlock **[ASSUMPTION D40, D46]**. The Dimension tab holds Ascend and its live payout, the dimension number and current twist, the permanent tree with the effective offline rate, and the dimension milestones. **Settings:** number format; buy amount x1/x10/x100/max (once unlocked); reduced motion; sound on/off; Timing (Standard, Relaxed, Customers wait, D36); keyboard shortcuts on or off (D20). The Auto-buy on/off switch sits beside the buy amount once Auto-buy is bought **[ASSUMPTION D43]**.

**Fixed art slots used in Phase 2:** the Stand and Van tier sprites, the rival shop sprites for regions 2 and 3, and the investor and rival spy customer sprites.

**Tone:** British and grounded with light puns. Absurdity is reserved for generated regions and twists, so it escalates rather than starting at maximum.

*Traceability: seed §1 tone, §9; phase map Phase 2.*

### Audio and Music

None in Phase 1. Event hooks only (click, buy, milestone, win, customer, event start). Audio against those hooks comes in Phase 5.

*Traceability: seed §9; phase map Phase 5.*

---

## Technical Specifications

### Performance Requirements

- **Targets (placeholder) [ASSUMPTION D14]:** the interface holds 60 frames per second during a 10-minute active session on a mid-range phone browser from 2020 or later; first load under 3 s on a 4G connection; an 8-hour offline catch-up completes in under 1 s. Measured in CI by a Playwright run on a throttled proxy (4x CPU and the Chrome "Slow 4G" profile, frame intervals sampled with `requestAnimationFrame`, at least 95% at 20 ms or less), and by hand on the owner's iPhone SE (3rd generation), as the architecture sets out.
- The balance harness runs the same core headless.
- Offline progress is calculated analytically where possible (closed-form rival curve), otherwise by a bounded stepped simulation.

*Traceability: seed §10.*

### Platform-Specific Details

- **Stack:** TypeScript (strict), Vite. **No game engine.** UI framework (Svelte, Preact or plain DOM) and the big-number library are chosen in the architecture, with rationale.
- **Core:** a framework-free, DOM-free module of pure state transitions `(state, dt, rng) -> state`, shared by the UI, tests and the harness.
- **Saves:** local only. Autosave every 30 s and when the tab is hidden. Versioned schema with automatic migrations. Export and import as text or file. 3 rolling backups.
- **Adapters:** interfaces for storage, clock, RNG, ad provider and entitlements. The web build has no ad provider and owns no entitlements.
- **Dev tooling:** a debug panel (time skip, grant currency, set levels) excluded from release builds by a build flag; a "Copy diagnostics" button (game version plus save data).
- **Hosting:** static build on Cloudflare Pages (owner, D54), no backend, no telemetry. **Mobile readiness:** avoid APIs that break inside a Capacitor WebView.
- **Hosted test build (Phase 2) [ASSUMPTION D49]:** the existing release deploy, merged to `main` and approved by the owner, serves the Phase 2 config: a release build with no debug panel, and the game version shown in Settings and in Copy diagnostics. A friend's save loads in every later build through migrations, and an older build refuses a newer save rather than downgrading it (architecture 9.3). Feedback is the Copy diagnostics text plus five questions (how far you got and how long it took, the slowest stretch, what was unclear, whether you would keep playing, and PRD M8's "Was it fun? If not, why not?", owner 2026-12-30), sent by friends through a channel the owner chooses. The game sends nothing.
- **Testing:** Vitest for core, Playwright for end-to-end, and the balance harness as a CLI in CI.
- **Monetisation (Phase 4):** rewarded ads only, behind one interface; real money mobile only, with the app store as the source of truth. Local saves are never the source of truth for paid unlocks. The app store holds the purchase record and handles restore, so no backend is needed. Phase 4 work: ad provider, UK GDPR consent for personalised ads, privacy policy, a check of current store billing rules, and tuning the mini-game cooldown against ad income.
- **Engine-specific sections:** N/A (no engine).
- The stack, core, saves and adapter bullets above are fixed constraints carried from seed §10 for the architecture. This GDD does not design them further. Code comments follow `AGENTS.md`.

*Traceability: seed §8, §10; phase map Phase 2 (hosted build).*

### Asset Requirements

Placeholder art and no audio in Phases 1 to 4; the fixed slots are listed under Art Style. Engine asset pipelines and import settings: N/A.

*Traceability: seed §9.*

### Accessibility and Security (non-functional) **[ASSUMPTION D11]**

- **Accessibility:** the browser build follows `docs/standards/accessibility-web.md` (WCAG 2.2 A and AA, plus the adopted-by-default criteria). The seed commits to keyboard play and "colour is never the only signal" (the share bar needs a numeric label or pattern). Reduced motion is a setting.
  - **Timing gap:** customers stay about 15 s and mini-games run 30 s or less, which brings WCAG 2.2.1 Timing Adjustable and the adopted 2.2.6 into play. The **Timing** setting has three levels: Standard, Relaxed (customer stay and mini-game time x `RELAXED_TIME_SCALE`) and Customers wait (a customer stays until served or dismissed; mini-games as Relaxed). Customers wait turns the customer's limit off, which meets 2.2.1; a mini-game's own clock is essential to the game (2.2.1 essential exception), and the free reward never needs it. **[ASSUMPTION D12; D36]**
  - **Non-visual play:** Sausage Catch is a visual game. It announces catches, burnt catches and misses, but a player who cannot see the screen cannot aim; this is recorded as a 1.1.1 exception, because the mini-game is optional and the free reward is always offered. Whether a keyboard-only player can reach the top band is judged in the Phase 1 playtest. **[D37]**
  - **Condiment Timing (Phase 2) [ASSUMPTION D45]:** played with one key or one tap, so keyboard play is complete. Each attempt's points and the final band are announced; the marker's position is visual only, so non-visual play is a recorded 1.1.1 exception on the same grounds as Sausage Catch. Relaxed timing slows the sweep. Reduced motion keeps the marker moving (it is the game) but drops decorative animation.
  - **Ascend (Phase 2) [ASSUMPTION D40]:** Ascend erases a dimension's progress, so it needs a confirmation that lists what resets, what is kept and the payout, and can be cancelled (WCAG 3.3.4). The twist choice is a modal dialog with focus moved into it and returned on cancel; each twist's effect is stated in text with its numbers, not by colour or icon alone.
  - **Tier-up and dimension-complete dialogs (Phase 2):** announced through the live region and reachable by keyboard, like Phase 1's end-of-slice screen.
- **Security:** OWASP ASVS 5.0.0 Level 2 per `docs/standards/security.md`. With no backend or accounts, most chapters are `n/a`, and the architecture records each with a reason. The chapters that apply: input validation (save import is untrusted input), secrets handling, and in Phase 4 ads, consent and purchases.
  - **Phase 2:** save import validates every new field against its rules (the dimension number, a known twist id, permanent-tree levels within their maximums, Dimension currency finite and not negative, the Auto-buy switch); a field that fails rejects the import as a whole. The hosted build ships no debug panel and no secrets.
- The seed's Phase 4 rule is that paid unlocks come only from the store entitlement.

*Traceability: seed §8, §9, §10; `docs/standards/`; phase map Phase 2.*

---

## Development Epics

One BMAD epic set per phase. Phase 1 detail is in `_bmad-output/planning-artifacts/epics.md`, which also holds the Phase 2 epics (Epics 11 to 16, for P2-E1 to P2-E6) and their stories.

| Phase | Epic set | Playtest |
|---|---|---|
| 1 | Core-loop slice: 10 epics (engine, items, harness, rival, prestige, offline, saves, achievements, customers and mini-game, UI) | Internal and harness |
| 2 | Through the first dimension: P2-E1 Regions 2 and 3; P2-E2 Dimension prestige (Ascend, `dimensionUnlockRegion` = 3); P2-E3 Permanent tree and Auto-buy; P2-E4 Twists and the choice screen; P2-E5 Condiment Timing, Arcade tab, investor and rival spy; P2-E6 Hosted build and playtest (proposed, D13). Each epic extends the harness for what it adds, and P2-E6 runs the Phase 2 exit **[ASSUMPTION D50]** | Friends, hosted build |
| 3 | Full hand-made game and endless content | Friends |
| 4 | Mobile, ads, real money | Closed mobile test |
| 5 | Art and audio direction | None |
| 6 | Challenge runs | None |

**Before Phase 2 stories [ASSUMPTION D51; met by D53]:** the owner's share-tail decision went through `bmad-correct-course` on 2026-12-30 (D53, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-30-share-tail.md`). The last stretch before a win felt slow from about 92%, and the owner judged that pace acceptable. `WIN_THRESHOLD` and the rival constants stay as shipped, so regions 2 and 3 are tuned on them, and a post-Phase-1 fix marks the win line on the share bar. Phase 2 stories no longer wait on it. Phase 2 balance work also revisits Night Shift reachability, the nightly band design (deferred work owned by `phase 2`) and whether Cut-throat's rival growth is felt at all, since it speeds the rival towards the same ceiling (owner's knob, D34). Fish Friday's missing effect (its rival boost moves region 1 time by nothing measurable, Rival events) stays as shipped in Phase 2 and is redesigned in Phase 3's rival balance pass (PRD open question 5, 2026-12-30).

*Traceability: seed header; phase map (Phase 2 in detail).*

---

## Success Metrics

Phase 1 and 2 metrics are measured by the balance harness and by playtest. No telemetry exists, so playtest data comes from friends' diagnostics copies and notes.

### Technical Metrics

| Metric | Target | Measured by |
|---|---|---|
| Harness passes Phase 1 targets (first location win, first region, stall detection, dividend band) for idle and active profiles | Pass at Phase 1 exit | Balance harness CLI in CI |
| Harness passes Phase 2 targets including first dimension | Pass at Phase 2 exit | Balance harness CLI in CI |
| Save round-trip and migration tests | 100% pass | Vitest in CI |
| Non-paying, ad-free profile meets every target | Pass at every phase exit | Balance harness baseline profile |

### Gameplay Metrics

| Metric | Target | Measured by |
|---|---|---|
| First location won (active profile) | 5 to 15 min | Harness; confirmed in the Phase 1 internal playthrough |
| First region complete | 1 to 3 h | Harness; Phase 1 playthrough |
| First dimension (Phase 2 config) | 1 to 2 days of mixed play: 86,400 to 172,800 s of wall clock from a new game to the Ascend unlock **[ASSUMPTION D50]** | Harness `mixed` profile (nightly run and Phase 2 exit); friends' playtest notes |
| Friends reaching the Ascend unlock (the end of the first dimension) in the Phase 2 build | At least 3 of the friends the owner invites (the owner sets the invite count) **[ASSUMPTION D10]** | Owner's playtest notes and diagnostics copies |
| Phase 1 exit | All unit and end-to-end tests pass, and the owner completes a full internal playthrough of region 1 | CI; the owner's playthrough |
| Phase 2 exit | The harness passes the Phase 2 targets including the first dimension; the hosted build is live; the friends' playtest has run, with feedback returned as Copy diagnostics plus the five questions (D49's four and M8's fifth) **[ASSUMPTION D49, D50]** | CI; the deploy run; the owner's playtest notes |

*Traceability: seed §11. The PRD (`prd.md`) takes four of these as its headline metrics to satisfy `docs/standards/planning.md`; the rest stay here as supporting measures.*

---

## Out of Scope

- **Never (all phases):** backend, accounts, cloud saves, multiplayer, leaderboards, telemetry.
- **Deferred:** mobile, ads and real money (Phase 4); art and audio (Phase 5); challenge runs (Phase 6).
- **Not in Phase 1:** regions 2 and later, dimension prestige, permanent tree, twists, Condiment Timing, the Arcade tab, investor and rival spy customers.
- **Not in Phase 2:** regions 4 and later, generated regions, Order Memory and the street performer (placeholders only), Phase 3 twists and generated twist combinations, rival scaling by dimension (D41), a "no twist" option, Auto-buy offline or for Night Shift, Franchise and permanent-tree levels, permanent-tree QoL unlocks other than Auto-buy (D43).
- **Not in the web build:** ads and real-money purchases.

*Traceability: seed §13; phase map Phases 1 and 2.*

---

## Assumptions and Dependencies

### Assumptions (index)

| ID | Assumption | Where |
|---|---|---|
| D4 | **Ascend** is a manual button unlocked by finishing `dimensionUnlockRegion` | Prestige and Reset Mechanics |
| D6 | Shares per second formula and constants | Primary Mechanics |
| D8 | Rival chain, owner and branch names | Level Design Framework |
| D9 | Items, signature effects, formulas (including Dimension currency and the dividend cap), achievements, twists, customer behaviour, mini-game bands, locations per region, generated naming | Throughout |
| D10 | Success-metric targets and the friends threshold | Success Metrics |
| D11 | Accessibility and security standards applied to a game | Technical Specifications |
| D12 | Keyboard bindings and a Relaxed timing setting | Controls; Accessibility |
| D13 | The six Phase 2 epics (the phase map names none) | Development Epics; `epics.md` |
| D14 | Performance targets (frame rate, load time, offline catch-up) and the mini-game reward bands | Performance Requirements; Mini-games |
| D15 | After a win the rival keeps growing, share keeps being derived, and `peakShare` and time held run until Move on | Market share and the rival |
| D16 | Move on clears the active event, customer, timed boosts and click tokens; keeps counters, cooldown, a waiting before-you-go boost (owner-accepted 2026-12-22, Story 6.4), the welcome-back record and an open offline Sausage Catch session (Story 9.6: the session is not saved, and Move on does not end it) | Prestige and Reset Mechanics |
| D17 | Phase 1: The final location of region 1 is conquered at the win, with no Move on, and the player may keep playing. Story 11.1: every regional final win writes a conquest, the slice ends on the final win of `dimensionUnlockRegion`, and bulk-buy still unlocks at 1.4. | Win/Loss Conditions |
| D18 | Mini-game band scaling for multipliers, Cash lumps and the before-you-go boost | Mini-games |
| D19 | Placeholder values for `START_CASH`, Night Shift, `RELAXED_TIME_SCALE`, `CUSTOMER_STAY_SECONDS` and Sausage Catch | Balance constants; Mini-games |
| D20 | Digit and `B` shortcuts only while the play area has focus, with a Settings switch (WCAG 2.1.4) | Controls and Input |
| D21 | Dividend-band window is every location except the first and last | Balance harness |
| D23 | The rival curve is bounded by a per-location ceiling instead of growing without limit; each location must be winnable by the idle profile within `LOCATION_MAX_SECONDS` | Market share and the rival |
| D24 | A thin PRD (`prd.md`) points at the GDD, with four headline metrics (owner chose Option B) | `prd.md`; Success Metrics |
| D22 | The Phase 1 income-curve check and `mixed` and `longAbsence` profiles, report-only until the post-Epic-9 balance fix gave them regression bands (P5; D35) | Balance constants; `epics.md` Stories 3.2 and 6.6 |
| D25 | The income-curve check's non-decreasing part is judged per location: it restarts at each Move on and reads income before timed event effects (owner, 2026-12-18) | Balance constants; `epics.md` Story 4.2 |
| D26 | Rival events: the gap from one event's end to the next start is uniform in [0.5, 1.5] x `EVENT_INTERVAL` from the `events` stream (owner, 2026-12-18); a start due while hidden is dropped and a running event is not paused; the Tea Urn moves the multiplier towards 1 by `SIG_URN_EVENT` (owner-confirmed 2026-12-18) | Rival events; `epics.md` Story 4.5 |
| D27 | Countering: `COUNTER_STRENGTH_BASE` is 1; the goal reads your income before events, live; a counted click still pays its Cash; an event with a zero goal is countered by the first counted click (these four owner-confirmed 2026-12-18); the batch-counting rule and the Franchise hook through which the tree multiplies `counterStrength` were resolved from the documents, not asked | Rival events; `epics.md` Story 4.6 |
| D28 | Epic 4 readings confirmed: one shared `RIVAL_LIMIT_RATIO`; the retuned rival placeholders (OD1); `conquered` is an append-only list, and the final location's record is not refreshed in Phase 1; an event cuts `incomePerSecond` and not click income; CI runs `activeHeld`; an exit run needs a stall ratio only on a profile that has a stall target (owner, 2026-12-18) | Market share and the rival; Rival events; Win/Loss Conditions |
| D29 | Rival events cost the `active` profile 0.5 to 1.5% of region 1 time on every seed, by `EVENT_INTERVAL` 120; the seconds-to-counter test is retired (owner, 2026-12-21) | Rival events |
| D30 | Free customer rewards (Story 9.2): a Food critic's boost does not count towards market share; `RIVAL_LOCATION_STEP` 2 to 2.11 keeps `active` inside the targets and the events cost band (owner decisions OD13 and OD14, 2026-12-25: share ignores the boost for this and every later customer or mini-game reward; 2.11 accepted, Story 9.5 re-checks the margin) (3) OD17, 2026-12-25 (Story 9.5): a new customer boost never replaces a stronger running one; the stronger multiplier stays until its own end, and an equal or stronger new boost replaces it (a free Take after a bigger reward would otherwise cut x4.2 for 60 s to x2 for 30 s). | Customers; Balance constants |
| D31 | Bigger customer rewards (Story 9.5): the Food critic's x5 for 60 s and the Bulk order's 900 s become `CUSTOMER_CRITIC_BIG_MULTIPLIER`, `CUSTOMER_CRITIC_BIG_SECONDS` and `CUSTOMER_BULK_BIG_SECONDS`, scaled by D18; the harness bots with the band `good` (`active`, `activeHeld` and `baseline`: owner decision OD15) take them when the cooldown allows, and `active` region 1 fell to 2,948 to 3,397 s from 3,841 to 3,874 s, under the lower bound on four seeds at the old rival step. `RIVAL_LOCATION_STEP` 2.11 to 2.45 and `EVENT_INTERVAL` 120 to 105 bring `active` back inside the targets (3,286 to 3,522 s) and put the events cost at 0.61, 0.97, 1.07, 0.95 and 1.41% (seeds 1 to 5); no single-knob retune did. Owner decision OD16 (2026-12-25): `active` resting on the 10% tolerance (every seed under the nominal 3,600 s) and a 0.09-point margin to the band edge are accepted for Epic 9, and the owner runs `bmad-correct-course` on the region-1 targets and the events-cost band after it. Post-Epic-9 balance fix (2026-12-26, D34, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26.md` P4; owner to confirm the numbers): `CUSTOMER_BULK_BIG_SECONDS` 900 to 300, `CUSTOMER_CRITIC_BIG_MULTIPLIER` 5 to 3.5 and `RIVAL_REGION_BASE` 50 to 45 (the owner authorised it) take `active` and `baseline` region 1 from 3,272 to 3,581 s to 3,652 to 3,851 s and `idle`'s first win from 1,824 to 1,892 s to 1,711 to 1,787 s on seeds 1 to 20, every timing target on its nominal bound, the events cost at 0.98% on average and 3.37% at worst; `RIVAL_LOCATION_STEP` 2.45 and `EVENT_INTERVAL` 105 are unchanged | Customers; Balance constants |
| D32 | Offline claims through Sausage Catch (Story 9.6): the welcome-back x2 and the before-you-go boost are claimed from a finished Sausage Catch session, as a customer's bigger reward is (D31): the core opens the session, draws its seed from the `minigame` stream and resolves the band from the host's score, and no action, debug control or screen takes a band. The three reward routes share `MINIGAME_COOLDOWN` and one open session at a time, so a claim never refuses the game that is open. A welcome-back whose Cash is 0 is refused (owner decision OD10). `SCHEMA_VERSION` stays 4 (the session is not saved). The harness: `mixed` takes a customer's bigger reward only when its cooldown ends before its next absence, `longAbsence` (which leaves at a win it cannot foresee) only after it has left, and `active`'s end-of-run before-you-go claim is left to the cooldown, because holding rewards back to fit it moved `active` region 1 by up to 156 s. No config value moved | Mini-games, harness |
| D33 | Rival events cost the `active` profile 0.5 to 1.5% of region 1 time on average over seeds 1 to 20, no seed above 4%; replaces D29's per-seed band (owner, 2026-12-26, Epic 9 correct-course) | Rival events |
| D34 | Balance ownership: a new income feature pays from its own constants; rival, event and economy-wide knobs move only by owner decision (owner, 2026-12-26) | Balance harness |
| D35 | A harness pass that needs the 10% tolerance is reported as `pass (tolerance)` and needs an owner decision; a balance change is not done while a per-PR profile relies on it (owner, 2026-12-26) | Balance harness; `test-design-qa.md` |
| D36 | WCAG 2.2.1: the Timing setting gains a Customers wait level (a customer stays until served or dismissed); mini-games keep x2 under the essential exception; `sc:settings` version bumps, `SCHEMA_VERSION` stays 4 (owner, 2026-12-26) | Accessibility; Settings; Story 10.6 |
| D37 | Sausage Catch non-visual play: announced catches and misses plus a recorded 1.1.1 exception; the keyboard-only top band is judged in the Phase 1 playtest, controls unchanged (owner, 2026-12-26) | Accessibility; Mini-games; Stories 10.6, 10.9 |
| D38 | Region tier-up flow; Phase 1 end-of-slice saves get Move on and re-score 1.4's record; no tier income multiplier; item unlocks follow the furthest region reached in the dimension **[ASSUMPTION, accepted by standing instruction 2026-12-30]** | Prestige and Reset Mechanics; Win/Loss Conditions; Rival events; Items (generators); Items by region |
| D39 | Signature constants and readings for items 5 to 8 **[ASSUMPTION, as D38]** | Items by region; Balance constants |
| D40 | Ascend flow: confirmation, twist pick commits, live payout, refused during a mini-game, Move on's clear and keep rules, lifetime counters, Dimension tab at first unlock **[ASSUMPTION, as D38]** | Prestige and Reset Mechanics; Win/Loss Conditions; Meta-Progression; Art Style; Accessibility |
| D41 | No rival scaling by dimension in Phase 2 **[ASSUMPTION, as D38]** | Prestige and Reset Mechanics |
| D42 | Permanent-tree levels and prices; `OFFLINE_RATE_MAX` 1.0 replaces Story 6.5's sum rule **[ASSUMPTION, as D38]** | Upgrade Trees; Balance constants |
| D43 | Auto-buy scope, switch and online-only rule; Auto-buy is Phase 2's only QoL unlock **[ASSUMPTION, as D38]** | Upgrade Trees; Automation Systems; Art Style; Out of Scope |
| D44 | Twist rules and constants **[ASSUMPTION, as D38]** | Prestige and Reset Mechanics; Balance constants |
| D45 | Condiment Timing parameters and its 1.1.1 exception **[ASSUMPTION, as D38]** | Mini-games; Accessibility |
| D46 | Game choice on reward routes; Arcade pays and counts nothing; Order Memory and dimension-3 placeholders **[ASSUMPTION, as D38]** | Mini-games; Meta-Progression; Upgrade Trees; Art Style |
| D47 | Investor appearance rule, weight and rewards **[ASSUMPTION, as D38]** | Customers; Balance constants |
| D48 | Rival spy trigger, stay and rewards; ending an event this way is not a counter **[ASSUMPTION, as D38]** | Customers; Rival events; Meta-Progression |
| D49 | Hosted test build and feedback route **[ASSUMPTION, as D38]** | Technical Specifications; Success Metrics |
| D50 | Phase 2 harness targets and bot policy **[ASSUMPTION, as D38]** | Number Balancing; Balance harness; Balance constants; Success Metrics |
| D51 | Share-tail correct-course before Phase 2 stories; Phase 2 balance revisits **[ASSUMPTION, as D38]** | Development Epics; Open items |
| D52 | Review corrections: customer-paid Shares do not count towards Dimension currency; Ascend clears an unclaimed welcome-back record and ends an open Arcade game; the dimensions-completed family thresholds; `DIM2_REGION1_RATIO` measured per twist at Ascend delay 0 **[ASSUMPTION, as D38]** | Shares; Customers; Prestige and Reset Mechanics; Meta-Progression; Balance harness; Economy and Resources |
| D53 | Share tail: `WIN_THRESHOLD` 0.95 and the rival constants unchanged (the pace from about 92% to the win is accepted); the share bar marks the win line and names the target until the win, in a post-Phase-1 fix (owner, 2026-12-30) | Win/Loss Conditions; Art Style; Development Epics; Open items |
| D54 | Hosting is Cloudflare Pages, set up straight away for the Phase 1 build (owner, 2026-12-30) | Technical Specifications |
| D55 | Friends play at the custom domain; each deploy checks both addresses and deletes every other deployment (owner, 2026-12-30) | Technical Specifications; `docs/deploy.md` |
| D56 | How D55 works: previews are deleted too, a failed delete fails the run, Bot Fight Mode is off for the zone, and rollback re-runs a good deploy or reverts `main` **[ASSUMPTION, accepted by standing instruction]** | Technical Specifications; `docs/deploy.md` |
| D57 | Wrangler's patch and minor updates merge themselves on green CI; the `deploy-test-build` and `deploy-test` jobs deploy each pull request that touches a deploy path to a throwaway Pages project in a test account (owner, 2026-12-30; details by standing instruction) | Technical Specifications; `docs/deploy.md` |
| D58 | A dividend upgrade is priced on `max(currentIncomePerSecond, highestIncomePerSecond)`; Night Shift stayed on current income until D59; Phase 2 needs a peak per dimension (issue #133; PR #135 merged) **[ASSUMPTION, accepted by standing instruction]** | Dividends; Prestige and Reset Mechanics |
| D59 | Night Shift is priced on `max(currentIncomePerSecond, highestIncomePerSecond)` before events, the income dividend upgrades use (D58), and the Upgrades tab shows "Best income: £X/s" first in the Dividends section; this reopens owner decision T14 (issue #143; PR #165) **[ASSUMPTION, accepted by standing instruction]** | Night Shift; Dividends |

### Dependencies

- The architecture picks the UI framework and the big-number library, and records the ASVS chapter table.
- Test design with the owner finalises the harness targets.
- Phase 4 depends on app store billing rules and UK GDPR consent requirements checked at the time.

### Open items

1. The `[ASSUMPTION]`s D4 to D21 were confirmed by the owner on 2026-12-12 (decision log v0.4); D22 to D37 carry their own owner decisions; D38 to D52 are item 4. A later change request still overrides any of them.
2. Trademark check on rival names before any release.
3. Done: the Phase 2 epics are Epics 11 to 16 in `epics.md` (P2-E1 to P2-E6, with Twists before the permanent tree, epics Open Item 18), and their stories came from `bmad-create-epics-and-stories` after the PRD's Phase 2 update (2026-12-31).
4. D38 to D52 (Phase 2 update, 2026-12-30) were taken as the agent's recommendations under the owner's standing instruction, not reviewed one by one; any can be overridden by a change request.
5. Done: the share-tail decision went through `bmad-correct-course` on 2026-12-30 (D51, D53). No constant changes, and the share bar marks the win line (post-Phase-1 fix).
6. At Phase 2 balance: Night Shift reachability and the nightly band design (D51); whether Cut-throat is felt (D51); the permanent-tree prices against `DIM2_REGION1_RATIO` in P2-E3 (D50); the owner's remark that level-50 milestones felt weaker than expected (2026-12-30; `deferred-work.md` entry, owner decision, before the P2-E1 stories). In Phase 3's rival balance pass: Fish Friday's missing effect (PRD open question 5, 2026-12-30) and `RIVAL_DIMENSION_STEP` (D41).
7. Done: the 2026-12-18 `counterFactor` retune (Rival events), Close forfeiting the welcome-back x2 (Story 10.5, Customers) and the post-Epic-9 balance fix numbers (D31) are confirmed as shipped (PRD open question 5, 2026-12-30).
