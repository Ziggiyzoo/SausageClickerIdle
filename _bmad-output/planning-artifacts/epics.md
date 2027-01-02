---
status: final
stepsCompleted: [1, 2, 3, 4]
phase2StepsCompleted: [1, 2, 3, 4]
phase2Created: 2026-12-31
supersedes: _bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/epics.md (retired, readiness cleanup 2026-12-12)
inputDocuments:
  - _bmad-output/planning-artifacts/prd.md
  - _bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/gdd.md
  - _bmad-output/planning-artifacts/game-architecture.md
  - docs/design/sausage-clicker-phase-map.md
  - docs/design/sausage-clicker-seed.md
  - _bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/decision-log.md
  - docs/standards/planning.md
  - docs/standards/testing.md
  - docs/standards/accessibility-web.md
  - docs/standards/security.md
---

# SausageClickerIdle - Epic Breakdown

## Overview

This document breaks Phase 1 (core-loop slice, Epics 1 to 10) and Phase 2 ("through the first dimension", Epics 11 to 16) of Sausage Clicker into epics and stories. **The PRD (`prd.md`) is a thin wrapper** that states the product type, goals, success metrics and NFRs, and points at the GDD for requirements (owner decision). The GDD (v0.5 for Phase 2) is the requirements document, the game architecture gives the technical constraints, and the phase map fixes each phase's scope, epic order and exit criteria. The seed breaks ties. Phases 3 to 6 appear as one-line stubs only.

**Traceability.** `docs/standards/planning.md` expects stories to name a PRD goal. The PRD adopts the GDD's three project goals, so each FR names one. Phase 2 FRs also sit under the PRD Scope feature they serve:

- **G1** Ship a functional test build (Phase 1, then Phase 2 hosted) that tells the owner whether the loop is fun and whether it lasts to the first dimension (GDD Goals and Context, goal 1; wording refreshed from the PRD on 2026-12-31).
- **G2** Keep the whole economy modelled by a headless balance harness (goal 2).
- **G3** Keep the mobile option open with no backend or telemetry (goal 3).

**Tunables.** Acceptance criteria name config keys (for example `WIN_THRESHOLD`), never literal values. Values live in `src/data/` and are tuned by the harness.

## Requirements Inventory

### Functional Requirements

The GDD has no numbered FRs, so these IDs are assigned here. Source section in brackets. Phase 1 is FR1 to FR48 and FR37a; Phase 2 starts at FR49, below FR48.

#### Phase 1

**Core and economy**
- FR1: The game state is plain data advanced by pure transitions; the same core serves the UI, tests and the harness. [Technical Specifications] (G1, G2)
- FR2: The core steps any `dt` exactly, using one function for the live loop, background timers, offline and the harness. [Architecture D-3] (G2)
- FR3: A seeded, serialisable RNG with named streams drives every random choice. [Architecture 6.3] (G2)
- FR4: Items cost `BASE_COST * ITEM_COST_GROWTH^level` and produce `BASE_OUTPUT * level * milestoneMultiplier * globalMultipliers` Cash per second. Region 1 has four items: Bun Tray, Condiment Station, Second Griddle, Tea Urn. [Primary Mechanics; Items by region] (G1)
- FR5: Grill Master is a levelled click item whose `clickValue` follows the GDD formula and pays Cash. [Grill Master] (G1)
- FR6: Counted clicks are capped at `CLICK_CAP` per second inside the core. [Grill Master; Architecture D-10] (G1, G2)
- FR7: Milestones apply per item level in three tiers (small, big, huge), and only the highest tier applies at a level. [Milestones] (G1)
- FR8: Each Phase 1 item and Grill Master has its signature effect at level 1000, modelled as a multiplier or rate change. [Items by region] (G1, G2)
- FR9: Items and Grill Master reset on location move; items unlocked by tier-up persist. [Items] (G1)

**Rival and market share**
- FR10: Rival income follows the closed-form bounded curve `RIVAL_BASE + (RIVAL_LIMIT - RIVAL_BASE) * (1 - exp(-RIVAL_GROWTH * t))` for the location, with a per-location ceiling `RIVAL_LIMIT`; share is `yourIncome / (yourIncome + rivalIncome)`. [Market share] (G1)
- FR11: A location is won when share reaches `WIN_THRESHOLD`, only while the game is running; the win is checked after every income change. [Win/Loss; Architecture 6.2] (G1)
- FR12: After a win the **Move on** button waits for the player. The rival cannot win the location back. [Win/Loss] (G1)
- FR13: Dominance at departure sets the starting dividend % and a Shares-rate bonus using the GDD formulas. [Market share] (G1)
- FR14: Region 1 (Village Fête) has four locations; beating the final one triggers the region-complete achievement and an end-of-slice screen. Locations per region are config. [Level Design; phase map] (G1)
- FR15: Rival events (Fish Friday rush, Free mushy peas promotion, Rain shower) start every `EVENT_INTERVAL` on the seeded RNG, only while the game is open and attended. [Rival events] (G1)
- FR16: Counted clicks fill an event's counter; the event ends when the counter reaches `counterFactor * incomeBeforeEvents` (your income before events, read live at the click). Countering pays nothing. [Rival events] (G1)

**Prestige, dividends, Shares**
- FR17: Each conquered location pays `dividendPct * currentLocationIncome` as Cash on its own line; percentages add and never multiply. [Dividends] (G1)
- FR18: Dividend upgrades are priced in seconds of the player's best income (`DIVIDEND_UPGRADE_SECONDS`, `DIVIDEND_UPGRADE_GROWTH`): the higher of the current income and the highest income reached so far (lifetime), so Move on does not make them nearly free (issue #133). They are capped at `DIVIDEND_CAP`. [Dividends] (G1, G2)
- FR19: Each conquered location yields Shares per second by region tier and dominance bonus. [Shares] (G1)
- FR20: A basic Franchise tree, bought with Shares: Sharper Tongs, Open Late, Float in the Till, Franchise Handbook. [Upgrade Trees] (G1)
- FR21: Location move resets Cash, items and Grill Master, and keeps dividends, Shares, tree, achievements. [Prestige and Reset] (G1)

**Offline**
- FR22: On return from an absence, offline earnings use `OFFLINE_RATE` up to `OFFLINE_CAP_HOURS`, calculated in closed form. [Automation Systems; Architecture 8] (G1)
- FR23: The rival advances at `RIVAL_OFFLINE_RATE` of the whole absence; nothing is bought, won or spawned while away. [Architecture A-1, A-3] (G1)
- FR24: A tab that stays open earns at full rate, focused or not. Only a wake-up gap above `BACKGROUND_MAX_GAP_SECONDS` counts as away. Customers and events pause while hidden. [Architecture A-2] (G1)
- FR25: A welcome-back summary offers a one-time ×2 on offline earnings through a mini-game, subject to `MINIGAME_COOLDOWN`. [Automation Systems] (G1)
- FR26: A before-you-go boost (next absence only) is claimable through a mini-game. [Automation Systems] (G1)
- FR27: A Night Shift purchase raises offline rate and cap, priced as hours of the best income, `max(current income before events, highest income)` (D59, owner decision OD7, reopening T14; the income dividend upgrades are priced on, D58), until dimension reset. [Automation Systems] (G1)
- FR28: A clock-backwards guard credits zero offline time and never lowers `highWater`. [Architecture 8.3] (G1)

**Saves, settings, formats**
- FR29: Autosave every 30 s, on hidden, on `pagehide`, before Move on and import, and immediately after a successful welcome-back, before-you-go or customer reward claim (free serve or mini-game). [Platform-Specific Details; Architecture 9.2] (G1)
- FR30: A versioned save schema with a migration chain and fixtures per released version. [Architecture 9.3] (G1)
- FR31: Export and import as `SC1:` text and as a file; import validates untrusted input and previews before replacing. [Architecture 9.4] (G1)
- FR32: Three rolling backups spaced by `BACKUP_MIN_INTERVAL`; load falls back through them and never overwrites corrupt keys silently. [Architecture 9.2] (G1)
- FR33: Number formats Named, Scientific and Logarithmic are a player setting. [Number Balancing] (G1)
- FR34: Settings: number format, buy amount (once unlocked), reduced motion, sound on/off, Relaxed timing, keyboard shortcuts on/off (D20); stored per device, not in the save. [Art Style; Architecture A-4] (G1)
- FR35: A Copy diagnostics button copies game version, schema version, config hash and the save. [Platform-Specific Details] (G1)

**Achievements**
- FR36: Each achievement gives `ACHIEVEMENT_BONUS` additive income and survives resets. [Meta-Progression] (G1)
- FR37: Phase 1 core hand-made set: Hot Off the Grill, Mustard Keen, Fête Worse Than Death, Not Today Chippy, Dividend Day, Back in Business, Regular Custom, Thousand Island (first level-1000 per item). [Meta-Progression] (G1)
- FR37a: Phase 1 hidden joke achievements (owner decision: in scope): Cod Almighty (win a location without ever clicking), Mushy Pea Soup (let a mushy peas promotion run its full length), Wrong Sauce (reach Grill Master level 100 before buying a Condiment Station). Each pays `ACHIEVEMENT_BONUS`. [Meta-Progression] (G1)
- FR38: Generated achievement families run forever, with thresholds `FAMILY_BASE * FAMILY_STEP^n`. [Meta-Progression] (G1)
- FR39: Fête Worse Than Death unlocks bulk-buy ×10, ×100 and max. Not Today, Chippy unlocks the rival-event auto-counter. [Meta-Progression] (G1)

**Customers and mini-games**
- FR40: Customers appear every `CUSTOMER_INTERVAL`, stay about 15 s, and each has a free and a bigger reward. Phase 1 types: Food critic, Bulk order. [Customers] (G1)
- FR41: The bigger reward comes from a mini-game, with `MINIGAME_COOLDOWN` and `MINIGAME_REWARD_CAP`. Customers never pay permanent progress. [Customers] (G1)
- FR42: One shared `MiniGame` interface; time moves only through `step(dtMs)`; the host enforces the 30 s limit and pauses on blur or hide. [Mini-games; Architecture 11] (G1)
- FR43: Sausage Catch: 30 s, seeded, playable by mouse, touch or keyboard; score maps to reward bands and the lowest band is always paid. [Mini-games] (G1)

**Platform, dev tooling, UI**
- FR44: Platform adapters for storage, clock, RNG, lifecycle and frame scheduler; no ad provider and no entitlements in the web build. [Platform-Specific Details; Architecture 5.2] (G3)
- FR45: A debug panel (time skip, grant currency, set levels) exists in dev builds only and flags the run `debugUsed`. [Architecture 10] (G2)
- FR46: A headless balance harness CLI runs the real core with a bot player for idle, active, baseline (and mixed, longAbsence) profiles, reports pacing, and exits with a code CI can gate on. [Balance harness; Architecture 13] (G2)
- FR47: Portrait-first UI shell; Phase 1 shows only the tabs it needs. [Art Style] (G1)
- FR48: Full play by keyboard, and the share bar carries a numeric label. [Controls; Accessibility] (G1)

#### Phase 2

From the GDD v0.5 Phase 2 sections and decisions D38 to D53, as the PRD's "Functional requirements" section asks. Each group is named after the feature it serves in the PRD Scope table. GDD section and decisions are in brackets, the goal in parentheses.

**Regions 2 and 3** (PRD Scope: Regions 2 and 3)
- FR49: Region 2 (High Street, Stand tier) and region 3 (Seaside Promenade, Van tier) each have four locations, with the location and Batterside branch names of the GDD tables. Their rival bases follow `RIVAL_REGION_STEP` and `RIVAL_LOCATION_STEP`, and the same three rival events run in every region with no per-region values. [Level Types; Locations and rival names; Rival events; D38] (G1)
- FR50: Items 5 to 8 (Onion Fryer and Loyalty Card Scheme at region 2, Deckchair Delivery and Pier Pavilion Hatch at region 3) take their base cost and output from config. They unlock at their region's tier-up and stay unlocked for the rest of the dimension; after an Ascend only region 1's items are available until region 2 is reached again. [Items; Items by region; D38] (G1)
- FR51: Items 5 to 8 have their level-1000 signature effects. Onion Fryer makes every item's Small milestones use `SIG_ONION_SMALL` in place of `MILESTONE_SMALL`. Loyalty Card Scheme multiplies the summed dividend line by `SIG_LOYALTY_DIVIDEND`, and the percentages still add. Deckchair Delivery adds `SIG_DECKCHAIR_OFFLINE` to the offline rate of an absence that starts with it at level 1000, inside `OFFLINE_RATE_MAX`. Pier Pavilion Hatch multiplies Shares income by `SIG_PIER_SHARES` while it is at level 1000 at the current location, and the effect ends at Move on. [Items by region; Milestones; Dividends; Shares; D39] (G1, G2)
- FR52: Move on from the final location of a region before `dimensionUnlockRegion` is the tier-up. The departure is recorded as for any location, the player arrives at the next region's first location, the business tier rises (Cart to Stand, Stand to Van) and the region's items unlock. There is no tier income multiplier. A tier-up dialog names the new tier, the new items and the Batterside branch the player now faces, and at region 1 says that bulk-buy is unlocked. It replaces Phase 1's end-of-slice screen. [Region tier-up; Win/Loss Conditions; D38] (G1)
- FR53: A Phase 1 save that ended the slice at 1.4 loads with Move on available. That departure re-scores 1.4's conquered record (peak share and time held since the win) instead of adding a second record. [Region tier-up; D38] (G1)
- FR54: Region achievements: Stand Up Comic (reach the Stand tier), By the Seaside (reach the Van tier) and Fry Day Feeling (counter a Fish Friday rush within 5 s of its start). Thousand Island counts every item's first level-1000 milestone, items 5 to 8 included. [Meta-Progression; PRD open question 6] (G1)
- FR55: The item list shows each item's next milestone and that milestone's multiplier, with no balance change. [Milestones; PRD open question 4; `deferred-work.md` share-tail entry, option 1] (G1)

**Dimension prestige** (PRD Scope: Dimension prestige)
- FR56: Winning the final location of `dimensionUnlockRegion` (3 in the Phase 2 config) records it as conquered at the win, leaves Move on unavailable, opens a dimension-complete dialog and unlocks Ascend on the dialog and on the Dimension tab. The player may keep playing there with every system running. The dialog frames Ascend as the business selling up and moving to a new dimension with a large bonus. [Win/Loss Conditions; Ascend; D4, D40] (G1)
- FR57: Ascend shows the live Dimension currency payout. Pressing it opens a confirmation that lists what resets, what is kept and the payout, and warns that an unclaimed welcome-back x2 will be lost. Confirming opens the twist choice (FR69), and picking a twist performs the Ascend. Cancelling at either step changes nothing. Ascend is unavailable while a reward-route mini-game session is open, it ends an open Arcade game (which pays nothing), and the game saves before it. [Ascend; D40, D52; Architecture 9.2] (G1)
- FR58: An Ascend resets the world map (back to region 1, location 1), the conquered list, dividend levels, Shares, `sharesEarnedThisDimension`, the Franchise tree, Cash, items, Grill Master, Night Shift levels and the twist. It clears what Move on clears (the active event, customer, timed boosts and click tokens) and an unclaimed welcome-back record. It keeps Dimension currency, the permanent tree, achievements, the mini-game cooldown, a waiting before-you-go boost, settings and the Auto-buy switch. Rival curves do not scale by dimension. [Prestige and Reset Mechanics; Ascend; D16, D40, D41, D52] (G1)
- FR59: The payout is `floor(DIM_SCALE * (sharesEarnedThisDimension / DIM_REFERENCE)^DIM_EXPONENT)` Dimension currency, where `sharesEarnedThisDimension` counts Shares from conquered locations only, never from a customer reward. [Prestige and Reset Mechanics; Shares; D52] (G1, G2)
- FR60: The dimension number starts at 1 and rises by one at each Ascend. It is saved, and the import preview reads it. The Dimension tab appears at the first Ascend unlock and stays. It holds Ascend with its live payout, the dimension number and the current twist, and later the permanent tree and the milestones (FR64, FR67). [Ascend; Art Style; D40; Architecture 9.4] (G1)
- FR61: Achievement progress is lifetime. Counters and family counts (locations conquered, customers served, events countered and the rest) never fall at an Ascend, although the lists they were read from are cleared. [Ascend; Meta-Progression; D40] (G1)
- FR62: Dividend upgrades are priced on the higher of the current income and the highest income reached in the current dimension. An Ascend resets that peak. The lifetime highest income stays for its achievement family. [Dividends; issue #133] (G1, G2)
- FR63: Sell Up and Ship Out is earned at the first Ascend. The dimensions-completed family has thresholds `FAMILY_DIM_BASE * FAMILY_DIM_STEP^n`. [Meta-Progression; D52] (G1)

**Permanent tree and Auto-buy** (PRD Scope: Permanent tree and Auto-buy)
- FR64: A permanent tree, bought with Dimension currency and never reset, has four upgrades. Brand Recognition multiplies global income by `PT_BRAND_MULTIPLIER` per level, multiplied. Sleeping Partner adds `PT_SLEEPING_RATE_STEP` offline rate per level. Long Weekend adds `PT_LONG_WEEKEND_HOURS` offline cap per level. Auto-buy has one level. Each upgrade has its own `PT_MAX_LEVEL`, `PT_PRICE_BASE` and `PT_PRICE_GROWTH`, and the next level costs `PT_PRICE_BASE * PT_PRICE_GROWTH^level`. [Upgrade Trees; D42] (G1)
- FR65: The effective offline rate is clamped at `OFFLINE_RATE_MAX`. It covers the base rate, Sleeping Partner, Night Shift, the before-you-go boost, the Deckchair Delivery signature and any twist. The clamp replaces Story 6.5's config rule that kept the sum at 1 or less. The Dimension tab shows the effective rate and says when a level would add nothing. [Upgrade Trees; Automation Systems; D42] (G1, G2)
- FR66: Auto-buy buys items, Grill Master levels and dividend upgrades one at a time, choosing by the harness bot's payback rule. It never buys Night Shift, Franchise or permanent-tree levels. It is on when bought and has a saved on/off switch beside the buy amount. It runs only while the game is running, never in an offline settle. [Upgrade Trees; Automation Systems; D43; Architecture 6.2, A-1] (G1, G2)
- FR67: Dimension milestones unlock without a purchase and pay no currency. Dimension 2 unlocks Order Memory and dimension 3 the street performer, both placeholders in Phase 2. The Dimension tab lists both, and each shows "Coming in a later update" once reached. [Upgrade Trees; D5, D46] (G1)

**Twists** (PRD Scope: Twists)
- FR68: Two twists act as multipliers on existing numbers. Vegan multiplies item and Grill Master costs by `TWIST_VEGAN_ITEM_COST` (not dividend upgrades or Night Shift) and customer frequency by `TWIST_VEGAN_CUSTOMER_FREQUENCY` (dividing `CUSTOMER_INTERVAL`, not changing rival spies). Cut-throat multiplies `RIVAL_GROWTH` by `TWIST_CUTTHROAT_RIVAL_GROWTH` and Shares per second by `TWIST_CUTTHROAT_SHARES`. Dimension 1 has no twist. A twist lasts one dimension, is saved, and is shown on the Dimension tab. [Prestige and Reset Mechanics; Twist choice; Items; Shares; D44] (G1, G2)
- FR69: At each Ascend the player must pick one of the offered twists (both in Phase 2, with no "no twist" option) in a twist-choice dialog. Each card opens with a one-line premise, then states its multipliers in plain words with the numbers. [Twist choice; Controls and Input; D40, D44] (G1)

**Condiment Timing and the Arcade** (PRD Scope: Condiment Timing and the Arcade)
- FR70: Condiment Timing is a second mini-game on the shared `MiniGame` interface. A marker sweeps the bar end to end in `CT_SWEEP_SECONDS`, and the player stops it with a click, tap, Space or Enter. A session is `CT_ATTEMPTS` attempts of up to `CT_ATTEMPT_SECONDS`, `CT_GAP_SECONDS` apart. Each attempt has a sweet spot `CT_ZONE_WIDTH` wide with its centre drawn from `CT_ZONE_CENTRE_RANGE` by the session seed, and scores `CT_POINTS` by distance. Bands come from `CT_BAND_MIN_SCORES`. A key repeat never stops the marker. Relaxed timing divides the sweep speed and multiplies the attempt time by `RELAXED_TIME_SCALE`. It is unlocked from the start. [Mini-games; D45] (G1)
- FR71: Each reward route (customer bigger reward, welcome-back x2, before-you-go boost) lists every unlocked mini-game, and the player picks one. Rewards, bands, the shared `MINIGAME_COOLDOWN` and the one-open-session rule are the same whichever game is played. [Mini-games; D46] (G1)
- FR72: An Arcade tab, shown from the start, plays any unlocked mini-game at any time. A session pays nothing, starts no cooldown and counts towards no achievement or counter. The cooldown does not block it. Starting a reward session ends an open Arcade game, and an Arcade game does not stop a customer's stay. Order Memory is listed as locked ("Unlocks at dimension 2"), and from dimension 2 as "Coming in a later update". [Mini-games; Art Style; D5, D46; Architecture 11] (G1)
- FR73: Perfect Condiment is earned by scoring the top band in Condiment Timing in a reward session. Arcade sessions do not count. [Meta-Progression; D46] (G1)

**Investor and rival spy** (PRD Scope: Investor and rival spy)
- FR74: The investor joins the customer draw at `CUSTOMER_WEIGHT_INVESTOR`, but only while the Shares rate is above 0. Its free reward is `CUSTOMER_INVESTOR_FREE_SECONDS` of current income in Cash. Its bigger reward is `CUSTOMER_INVESTOR_BIG_SECONDS * MINIGAME_REWARD_CAP * bandFraction` seconds of the current Shares rate (twist and dominance included), paid in Shares that do not count towards `sharesEarnedThisDimension`. D18's floor does not apply to it. [Customers; Shares; D47, D52] (G1)
- FR75: When a rival event starts with no customer present, a rival spy appears with chance `RIVAL_SPY_CHANCE`, drawn from the seeded customer randomness. It stays `CUSTOMER_STAY_SECONDS` or until its event ends, whichever is sooner. Under the Customers wait setting it stays until served or dismissed. A regular customer who falls due during its stay waits. Its free reward is `CUSTOMER_SPY_FREE_SECONDS` of current income in Cash. Its bigger reward ends the event if it is still running and pays `CUSTOMER_SPY_BIG_SECONDS * MINIGAME_REWARD_CAP * bandFraction` seconds of income in Cash, never below the free reward. An event a spy ends is not countered. Customer-frequency changes do not change `RIVAL_SPY_CHANCE`. [Customers; Rival events; D36, D48] (G1)
- FR76: Phase 2 customers appear in every region, region 1 included, and serving any type counts one customer served. Spy Who Loved Me is earned by serving 10 rival spies. [Customers; Meta-Progression; D34, D48] (G1)

**Phase 2 harness** (PRD Scope: Phase 2 harness; every epic extends it)
- FR77: The harness runs the Phase 2 config (`--phase 2`, `dimensionUnlockRegion` 3, targets in `data/targets/phase2.ts`). A run lasts to the Ascend unlock, or through dimension 2's region 1 for the dimension-2 targets. The report gives the time to each location win, each region and the first dimension on both clocks. [Balance harness; D50; Architecture 13] (G2)
- FR78: The Phase 2 bot policy Ascends at the unlock plus a configurable delay. It buys permanent-tree levels by a configurable priority list (default: Auto-buy, then the cheapest Brand Recognition level, then Sleeping Partner and Long Weekend), takes a configurable twist, and plays reward-route mini-games at its configured band whichever game is offered. [Balance harness; D50] (G2)
- FR79: The Phase 2 targets (M5, M6) pass. The first dimension takes 86,400 to 172,800 s of wall clock on `mixed`, checked nightly and at the exit. Regions 2 and 3 keep the stall rule for `idle`, `active` and `baseline`. `idle` wins every location of regions 2 and 3 within `LOCATION_MAX_SECONDS`. The dividend band holds in the middle locations of regions 2 and 3. Dimension 2's region 1 takes at most `DIM2_REGION1_RATIO` of dimension 1's for `active` at Ascend delay 0, for each twist, and each twist passes the stall rule through dimension 2's region 1. Phase 1's region-1 targets still pass with the investor and rival spy in play (C1). Some readings are report-only: dimension 2's region-1 time for each twist, when `baseline` and `mixed` first buy Night Shift, and C2's offline Cash share on `mixed`. [Balance harness; D50; PRD M5, M6, C1, C2, open questions 3 and 5] (G2)

**Hosted test build and friends' playtest** (PRD Scope: Hosted test build and friends' playtest)
- FR80: The release deploy serves the Phase 2 config as a release build with no debug panel. Settings shows the game version, and Copy diagnostics gives the game version and the dimension and region reached. [Platform-Specific Details; D49, D54; PRD M7] (G1, G3)
- FR81: A friend's save loads in every later build through migrations, and an older build refuses a newer save instead of downgrading it. [Platform-Specific Details; D49; Architecture 9.3] (G1, G3)
- FR82: Friends send feedback by hand: the Copy diagnostics text plus D49's four questions and M8's fifth, "Was it fun? If not, why not?", through a channel the owner chooses. The game sends nothing. The Phase 2 exit report, `_bmad-output/implementation-artifacts/phase-2-exit-report.md`, records M5 to M8, C1 and C2, with friends named Friend A, Friend B and so on. [Platform-Specific Details; Success Metrics; D49; PRD Success metrics] (G1)
- FR83: Before the hosted build, each rival and branch name the build ships is searched for clashes with real businesses, and any clash is renamed. [Locations and rival names; D8; PRD open question 11] (G1)

### NonFunctional Requirements

- NFR1 (performance): 60 fps during a 10-minute active session on a mid-range phone browser from 2020 or later. CI gates on desktop Chromium with 4× CPU throttle; the owner checks a real phone at Phase 1 exit. [D14; Architecture 7.4]
- NFR2 (performance): first load under 3 s on 4G; web bundle under 150 kB gzip. [D14; Architecture A-8]
- NFR3 (performance): an 8-hour offline catch-up completes in under 1 s. [D14]
- NFR4 (accessibility): WCAG 2.2 A and AA plus the adopted-by-default criteria, per `docs/standards/accessibility-web.md`; axe checks on every tab. Timing Adjustable (2.2.1) is met through the Timing setting's Customers wait level, with the mini-game clock under the essential exception (D36). [Accessibility and Security]
- NFR5 (accessibility): colour is never the only signal; reduced motion honoured by setting and `prefers-reduced-motion`. [Seed §9]
- NFR6 (security): OWASP ASVS 5.0.0 Level 2 per `docs/standards/security.md`. Applicable chapters: V1, V2, V3, V5, V12, V13, V14 (light), V15, V16 (light). [Architecture 15]
- NFR7 (determinism): the same seed, config and actions give an identical state; the harness self-checks determinism. [Architecture 12, 13]
- NFR8 (privacy): no backend, accounts, telemetry or network calls after load. [Out of Scope]
- NFR9 (balance): the non-paying, ad-free baseline profile meets every target. [Success Metrics]
- NFR10 (balance): targets are first location win in the active profile's range, first region complete range, stall ratio at most 3× the previous comparable stage, dividends 10–40% of income across every location of a region except its first and last (D21) (targets in `data/targets/`, placeholders until test design with the owner). [Number Balancing]
- NFR11 (testing): Vitest for core, Playwright for end-to-end, the harness in CI; ATDD per `AGENTS.md`. [Technical Specifications; `docs/standards/testing.md`]
- NFR12 (portability): avoid APIs that break inside a Capacitor WebView. [Technical Specifications]
- NFR13 (language): UK English in prose, American English in code. [`AGENTS.md`]

**Phase 2 additions** (PRD "Non-functional requirements"). NFR1 to NFR13 hold for the Phase 2 build.

- NFR14 (accessibility, Condiment Timing): it plays with one key or one tap. It announces each attempt's points and the final band, slows under Relaxed timing, and honours Reduced motion: the marker still moves, since it is the game, and decorative animation stops. Non-visual play is a recorded 1.1.1 exception, as for Sausage Catch (D37). The game is also an exception to 2.1.3 Keyboard (No Exception), an adopted-by-default criterion, for D37's reason: the mini-game is optional and the free reward is always offered. The P2-E5 story records both reasons. [D45; PRD]
- NFR15 (accessibility, rival spy): under the Customers wait setting the spy waits until it is served or dismissed (2.2.1). [D36, D48]
- NFR16 (accessibility, Ascend): Ascend asks for confirmation. The confirmation lists what resets, what is kept and the payout, warns that an unclaimed welcome-back will be lost, and can be cancelled (3.3.4, and the adopted 3.3.6). [D40, D52]
- NFR17 (accessibility, twist choice): the twist choice is a modal dialog that moves focus into it and returns focus on cancel (2.4.3). It states each twist's effect in text with its numbers, not by colour or icon alone (1.4.1). [D40, D44]
- NFR18 (accessibility, dialogs): the tier-up and dimension-complete dialogs are announced (4.1.3) and reachable by keyboard (2.1.1), like Phase 1's end-of-slice screen. Hearing them in a screen reader is part of the owner's open pass O2. [GDD Accessibility]
- NFR19 (accessibility, tabs): the Dimension and Arcade tabs get the same axe checks as every other tab. [PRD]
- NFR20 (security, import): save import validates every new field: the dimension number, a known twist id, permanent-tree levels within their maximums, Dimension currency finite and not negative, and the Auto-buy switch. A field that fails rejects the whole import (ASVS V1, V2). [GDD Security; PRD]
- NFR21 (security, hosted build): the hosted build ships no debug panel and no secrets. [D49; PRD]
- NFR22 (reliability, saves): a friend's save loads in every later build through migrations, and an older build refuses a newer save. Every change to what a save holds follows the `AGENTS.md` save-change rule. [Architecture 9.3; PRD]
- NFR23 (privacy, playtest): friends' names, contact details and raw messages never go into the repository, PRs or CI output. A friend's Copy diagnostics text is never committed. Exit reports name friends as Friend A, Friend B and so on, and record only derived facts. A test fixture based on a friend's save is rebuilt from synthetic data. [PRD Privacy]
- NFR24 (performance, offline): NFR3's catch-up bound (under 1 s) applies at the largest offline cap the config allows with every offline source at its maximum. At today's values that is about 32.2 h. [PRD Performance, A3]
- NFR25 (balance): NFR9 holds, and NFR10 gains the Phase 2 targets (FR79, M6). The effective offline rate never exceeds `OFFLINE_RATE_MAX`, whatever the permanent tree adds, and a unit test checks it. [D42; PRD Balance]
- NFR26 (testing, proposed): Playwright runs WebKit at the iPhone SE (3rd generation) screen size with touch. It covers the 320 px layout, saves surviving a reload, the return after the page was hidden, and a late save's Move on. CI installs Chromium only, so this needs the owner's workflow change, and the owner can drop it. Real-phone speed, device sleep and screen-reader speech stay owner checks. [PRD open question 7]

### Additional Requirements

From `game-architecture.md`.

- AR1: **No starter template.** Greenfield TypeScript (strict) + Vite + Preact 11. The first story of Epic 1 scaffolds the project and the `make` targets. [D-1]
- AR2: Module layout `core, data, runtime, minigames, sim, platform, ui, debug, app` with import rules enforced by ESLint `no-restricted-imports` and dependency-cruiser; core bans `window`, `document`, `Date`, `Math.random` and timers. [D-8, 5.1]
- AR3: Big numbers through the `core/big` facade over break_infinity.js 2.2.0, `encodeBig`/`decodeBig` for saves, and a conformance suite also run against break_eternity.js. [D-2, 4]
- AR4: Config is TypeScript in `data/`, validated by valibot at boot; harness overrides through `--set` and `--config`; `configHash` stamped on saves and reports. [D-12, 6.5]
- AR5: sfc32 RNG seeded through splitmix32, named streams, serialised in state. [6.3]
- AR6: Fixed 100 ms shell tick; store snapshot at most 10 Hz; hidden tabs switch to a 1 s timer. [D-3, D-4, 7]
- AR7: `GameState` is plain data; derived values are never stored; transient `outbox` for audio hooks and toasts. [6.1]
- AR8: Click cap is a token bucket on simulation time with `CLICK_BURST`. [6.4]
- AR9: Save envelope, key layout, write order, time-spaced backups, `highWater`. [9]
- AR10: Settings live in a separate key `sc:settings`. [9.1]
- AR11: The debug panel is dynamically imported behind `__DEBUG__`; `scripts/check-release-bundle.mjs` fails the release build if the sentinel `__SC_DEBUG_PANEL__` appears. [10]
- AR12: Harness is a Node CLI using type stripping (`erasableSyntaxOnly`), with `tsx` as the fallback. Event-driven virtual time, pluggable `BotPolicy`, versioned JSON and Markdown report, exit codes 0 to 3. [13]
- AR13: Harness CI step: `node src/sim/cli.ts run --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`; non-zero exit fails `integration`. [13.6]
- AR14: Playwright with axe: a keyboard-only test plays a location to Move on. [12, 16]
- AR15: `migrate` and `seed` are documented no-ops. `integration` is build, smoke test and Playwright from Story 1.1 (the Story 1.1 spec folds in PR #6) and gains the harness in Story 3.4. The exception is already in `docs/standards/testing.md`. [18]
- AR16: `public/_headers` is drafted as a complete file under `docs/proposed-ci/` (owner decision), mirroring its target path, for the owner to copy into place. `dependabot.yml` already lists `npm`, and `ci.yaml` and `toolchain.env` already match the architecture. Agents cannot edit `.github/workflows/`. [18; `AGENTS.md`] *(As built 2026-12-30: the file moved to `public/_headers` with the Cloudflare Pages deploy, D54; `docs/deploy.md`.)*
- AR17: `innerHTML`, `dangerouslySetInnerHTML`, `eval` and `new Function` are banned by lint. [15]

**Phase 2 additions.** The architecture had no Phase 2 section when these were drawn up (Open Item 19); its section 20 now records them. These come from the Phase 2 hooks it already fixes, and from the deferred work and retro watches Phase 2 inherits.

- AR18: Region, dimension and twist logic live in `core/prestige` (`location`, `region`, `dimension`, `twists`), with twist data in `data/twists.ts`. A twist is a set of multipliers read through `derive` and adds no mechanic, so the harness models it. [5, 6.6]
- AR19: Auto-buy is a step boundary. When it is owned, the instant the best-payback purchase becomes affordable, `(cost - cash) / income`, is computed in closed form and the purchase fires there. At most `MAX_BOUNDARIES_PER_STEP` fire per `step` call, so a coarse background step buys exactly what a 100 ms step would. It never fires in an offline settle. The Auto-buy boundary is the first non-event boundary kind that is saved, so its story adds the save reader's boundary checks (`deferred-work.md`, Story 7.1 entry). [6.2, A-1]
- AR20: The save payload gains the `dimension` group (number, twist, Dimension currency), permanent-tree levels, the Auto-buy switch, the per-dimension peak income and the lifetime counters an Ascend must not lower. `SCHEMA_VERSION` is 4 today. Each story that changes the payload follows the `AGENTS.md` save-change rule: it states whether `SCHEMA_VERSION` bumps, and a bump ships with its migration step (defaults set in the step) and the new version's fixture from `npm run fixture:save`. A released version's fixture is never regenerated. [9.1, 9.3]
- AR21: Autosave runs before Ascend, as before Move on and import. [9.2]
- AR22: The import preview reads the saved dimension number instead of the "Dimension 1" constant in `app/transfer.ts`. [9.4]
- AR23: Arcade sessions use the mini-game host with `rewards: 'none'`, so the host offers no claim. A mini-game's unlock rule is `{ kind: 'start' }` or `{ kind: 'dimension', dimension >= 2 }`. Condiment Timing is `start`, and Order Memory has no registry entry until Phase 3 (the Arcade lists it from config text only). [11]
- AR24: `--phase 2` selects `data/targets/phase2.ts` and the Phase 2 config. The per-PR profiles run in `make integration` through `scripts/ci-sim-args.mjs`, and `mixed` and the first-dimension target run in `npm run sim:nightly` (`scripts/nightly-sim.mjs`) and the exit run, not per PR (PRD open question 3). Both scripts are agent-editable. Only `.github/workflows/` changes are the owner's. A report field added or renamed bumps the report version and refreshes the comparison fixture under `tests/fixtures/reports/`. [13, 13.6]
- AR25: The dimension reset has one registry. `DIMENSION_SCOPE_KEYS` lists every field an Ascend wipes, or the reset wipes it beside the registry, and a test checks that every wiped field resets and every kept field survives. [6.1; `deferred-work.md`, Story 6.5 entry]
- AR26: Retro watch `epic-10-retro-item-98` carries into Phase 2: `src/core/state/apply.ts` (501 lines), `src/app/main.ts` wiring (515 lines, covered only end to end), the duplicated claim state machine, unattributed 280 to 1,700 ms perf stalls, and late-region Move on. A Phase 2 story that grows one of these reads the watch first and records in its spec what it did about it. [`sprint-status.yaml`]

### UX Design Requirements

No UX document exists. UX requirements are taken from the GDD (Art Style, Controls) and architecture §16:

- UX-DR1: Main screen: your stand facing the rival, a share bar across the top, the item list below. Portrait first, scaling to desktop.
- UX-DR2: Tabs for Phase 1 features only. Phase 1 has Map, Upgrades, Shares, Achievements and Settings. The Dimension and Arcade tabs are hidden.
- UX-DR3: Keyboard map in one table (`ui/input/keymap.ts`): Space or Enter clicks, digits 1–9 buy items, a key cycles buy amount. Bindings are proposed (assumption D12) and need owner confirmation.
- UX-DR4: Share bar is `role="progressbar"` with `aria-valuenow` and a numeric label, and marks the win line at `WIN_THRESHOLD` with the target named in the label (D53, owner 2026-12-30; post-Phase-1 fix `share-bar-win-marker`).
- UX-DR5: Customers are announced through a polite `aria-live` region and can be opened by keyboard.
- UX-DR6: Mini-game views have instructions text, a Paused overlay with a resume button, and an on-screen button set for touch.
- UX-DR7: Welcome-back summary shows how far the rival pulled ahead.
- UX-DR8: End-of-slice screen after region 1's final location.
- UX-DR9: "DEBUG BUILD" strip on dev builds.

**Phase 2 additions** (GDD Art Style, Controls and Input, Accessibility; architecture §16):

- UX-DR10: Tabs: Arcade is shown from the start, and Dimension from the first Ascend unlock onwards. The Dimension tab holds Ascend and its live payout, the dimension number and current twist, the permanent tree with the effective offline rate, and the dimension milestones.
- UX-DR11: The tier-up dialog names the new tier, the new items and the Batterside branch the player now faces, and at region 1 says bulk-buy is unlocked. It is non-modal and announced through the live region, like Phase 1's end-of-slice dialog.
- UX-DR12: The dimension-complete dialog frames Ascend as selling up and moving to a new dimension with a large bonus, holds the Ascend button and offers to keep playing. It is non-modal and announced through the live region.
- UX-DR13: The Ascend confirmation lists what resets, what is kept and the payout, warns about an unclaimed welcome-back x2, and has Cancel.
- UX-DR14: The twist choice is a modal dialog with one button per twist. Each card has a one-line premise, then its multipliers in plain words with the numbers. Focus moves in on open and returns on cancel.
- UX-DR15: The Auto-buy on/off switch sits beside the buy amount once Auto-buy is bought.
- UX-DR16: Each reward route lists every unlocked mini-game as a choice.
- UX-DR17: Each item row shows the item's next milestone and its multiplier.
- UX-DR18: Region 3 has nine rows, and digits 1 to 9 reach every row. Ascend, the twist choice and the permanent tree are ordinary buttons in Tab order.
- UX-DR19: Settings shows the game version.
- UX-DR20: The Condiment Timing view follows UX-DR6: instructions text, a Paused overlay with a resume button, and an on-screen stop button for touch. It also announces each attempt's points and the final band.

### FR Coverage Map

FR1: Epic 1 - Pure-transition core
FR2: Epic 1 - Exact stepping for any dt
FR3: Epic 1 - Seeded RNG streams
FR4: Epic 2 - Four region 1 items
FR5: Epic 2 - Grill Master click value
FR6: Epic 2 - Core click cap
FR7: Epic 2 - Three milestone tiers
FR8: Epic 2 - Signature effects
FR9: Epic 4 - Location-move reset of Cash, items and Grill Master (owner approved the move from Epic 5)
FR10: Epic 4 - Closed-form rival and share
FR11: Epic 4 - Win check after income changes
FR12: Epic 4 - Move on
FR13: Epic 4 - Dominance
FR14: Epic 4 - Region 1 locations and progression (achievement in Epic 8, end-of-slice screen in Epic 10)
FR15: Epic 4 - Rival events
FR16: Epic 4 - Event click counters
FR17: Epic 5 - Additive dividends
FR18: Epic 5 - Dividend upgrades
FR19: Epic 5 - Shares
FR20: Epic 5 - Franchise tree
FR21: Epic 5 - What a location move keeps (dividends, Shares, tree, achievements)
FR22: Epic 6 - Offline rate and cap
FR23: Epic 6 - Rival offline time
FR24: Epic 6 - Open tabs run at full rate
FR25: Epic 6 - Welcome-back x2 (mini-game stubbed, wired in Epic 9)
FR26: Epic 6 - Before-you-go boost (mini-game stubbed, wired in Epic 9)
FR27: Epic 6 - Night Shift
FR28: Epic 6 - Clock-backwards guard
FR29: Epic 7 - Autosave
FR30: Epic 7 - Versioned schema and migrations
FR31: Epic 7 - Export and import
FR32: Epic 7 - Three backups
FR33: Epic 7 - Number formats
FR34: Epic 7 - Settings
FR35: Epic 7 - Copy diagnostics
FR36: Epic 8 - Achievement bonus
FR37: Epic 8 - Core hand-made set
FR37a: Epic 8 - Hidden jokes
FR38: Epic 8 - Generated families
FR39: Epic 8 - Bulk-buy and auto-counter unlocks
FR40: Epic 9 - Food critic and Bulk order
FR41: Epic 9 - Mini-game reward route
FR42: Epic 9 - MiniGame interface and host
FR43: Epic 9 - Sausage Catch
FR44: Epic 1 - Platform adapters
FR45: Epic 3 - Debug panel
FR46: Epic 3 - Balance harness and CI
FR47: Epic 10 - Portrait-first shell
FR48: Epic 10 - Keyboard play and share bar label

NFRs and architecture requirements apply across epics. Epic 1 carries AR1-AR8 (scaffold, lint rules, big numbers, config, RNG, loop). Epic 3 carries AR11-AR13, AR15 and AR16. Epic 7 carries AR9 and AR10. Epic 10 carries AR14 and the UX-DRs. NFR1-NFR3 are verified in Epic 10 (NFR3 also in Epic 6).

**Phase 2**

FR49: Epic 11 - Regions 2 and 3 with their locations and rivals
FR50: Epic 11 - Items 5 to 8 unlock at tier-up (the reset to region 1's items is Epic 12)
FR51: Epic 11 - Item 5 to 8 signature effects
FR52: Epic 11 - Tier-up and its dialog
FR53: Epic 11 - Phase 1 end-of-slice saves move on
FR54: Epic 11 - Region achievements and Thousand Island for items 5 to 8
FR55: Epic 11 - Next milestone in the item list
FR56: Epic 12 - Final-location win and the dimension-complete dialog
FR57: Epic 12 - Ascend flow (the twist step is added in Epic 13)
FR58: Epic 12 - What an Ascend resets and keeps
FR59: Epic 12 - Dimension currency payout
FR60: Epic 12 - Dimension number, import preview and Dimension tab
FR61: Epic 12 - Lifetime achievement counters
FR62: Epic 12 - Per-dimension peak income for the dividend price
FR63: Epic 12 - Sell Up and Ship Out and the dimensions-completed family
FR64: Epic 14 - Permanent tree
FR65: Epic 11 (the `OFFLINE_RATE_MAX` clamp, Story 11.3) and Epic 14 (the tree's offline sources and the effective-rate display)
FR66: Epic 14 - Auto-buy
FR67: Epic 14 - Dimension milestones
FR68: Epic 13 - Vegan and Cut-throat twists
FR69: Epic 13 - Twist-choice dialog
FR70: Epic 15 - Condiment Timing
FR71: Epic 15 - Mini-game choice on reward routes
FR72: Epic 15 - Arcade tab
FR73: Epic 15 - Perfect Condiment
FR74: Epic 15 - Investor customer
FR75: Epic 15 - Rival spy customer
FR76: Epic 15 - Customers in every region and Spy Who Loved Me
FR77: Epic 11 - `--phase 2` harness config and report
FR78: Epics 12 to 15 - Bot policy, extended in the epic that adds each choice
FR79: Epics 11 to 16 - Phase 2 targets, each added by the epic that makes it measurable; the exit run is Epic 16
FR80: Epic 16 - Hosted Phase 2 release build
FR81: Epic 16 - Saves load in later builds (every save-changing story also carries NFR22)
FR82: Epic 16 - Feedback and the Phase 2 exit report
FR83: Epic 16 - Name clash search

Phase 2 carry. Epic 11 carries AR24 (`--phase 2`). Epic 12 carries AR20 to AR22 and AR25, and NFR16. Epic 13 carries AR18 (twists) and NFR17. Epic 14 carries AR19, NFR24 and NFR25. Epic 15 carries AR23, NFR14 and NFR15. Epic 16 carries NFR21, NFR23 and NFR26, and NFR18 to NFR20 and NFR22 are checked again there. AR26 applies to every Phase 2 story. The UX-DRs go with the story that builds each screen.

## Epic List

Phase 1 epics follow the phase map's order. The harness (Epic 3) sits straight after items so every later story is validated by it.

### Epic 1: Core engine
The owner can run a deterministic, headless game core and a bare shell on a clean checkout, with all lint, type and test gates working.
**FRs covered:** FR1, FR2, FR3, FR44

### Epic 2: Items, Grill Master and milestones
A player can click Grill Master, buy the four region 1 items and see milestones multiply their income, with the click cap enforced in the core.
**FRs covered:** FR4, FR5, FR6, FR7, FR8

### Epic 3: Balance harness, debug panel and CI
The owner can run a bot through the real core, read a pacing report, skip time in dev builds, and have CI fail on a balance regression.
**FRs covered:** FR45, FR46

### Epic 4: Rival, market share and rival events
A player competes with the chippy: share rises and falls, a location is won at `WIN_THRESHOLD`, Move on advances through region 1, and rival events can be countered by clicking.
**FRs covered:** FR9, FR10, FR11, FR12, FR13, FR14, FR15, FR16

### Epic 5: Location prestige, dividends, Shares and Franchise tree
Conquered locations keep paying through dividends and Shares, and the player spends Shares on the basic Franchise tree.
**FRs covered:** FR17, FR18, FR19, FR20, FR21

### Epic 6: Offline progress
A player who leaves earns offline income, returns to a welcome-back summary, and can boost it, while open tabs keep earning.
**FRs covered:** FR22, FR23, FR24, FR25, FR26, FR27, FR28

### Epic 7: Saves, settings and number formatting
A player keeps their progress across sessions, can move it between devices, recover from corruption, and choose how numbers look.
**FRs covered:** FR29, FR30, FR31, FR32, FR33, FR34, FR35

### Epic 8: Achievements
A player earns permanent bonuses and QoL unlocks, including bulk-buy and the rival-event auto-counter.
**FRs covered:** FR36, FR37, FR37a, FR38, FR39

### Epic 9: Customers, mini-game interface and Sausage Catch
Customers visit and offer rewards; the player plays Sausage Catch for the bigger reward, and the welcome-back and before-you-go claims use it.
**FRs covered:** FR40, FR41, FR42, FR43

### Epic 10: UI shell and polish
A player can play all of region 1 in a portrait-first, keyboard-accessible interface and reach the end-of-slice screen.
**FRs covered:** FR47, FR48 (plus the end-of-slice screen from FR14 and the welcome-back screen, UX-DR7, from Epic 6)

### Phase 2 epics

The PRD's Scope table proposes epics P2-E1 to P2-E6 (D13), and the phase map names none. Each epic keeps its P2 label. Twists (P2-E4) come before the permanent tree (P2-E3) for two reasons. Picking a twist is what performs an Ascend (FR57). And the tree's prices are tuned against `DIM2_REGION1_RATIO`, which is measured for each twist (FR79; PRD open question 5). Each epic is standalone. Until Epic 12, region 3's final win ends the slice as region 1's did in Phase 1. Until Epic 13, confirming an Ascend performs it. Until Epic 14, Dimension currency is earned and shown but not spent. Epic 15 adds to the reward routes and customer draw that Epics 11 to 14 leave as they are. Every epic extends the harness for what it adds (FR77 to FR79), and test design for Phase 2 runs before Epic 11.

### Epic 11: Regions 2 and 3 (P2-E1)
A player who wins region 1 tiers up to the Stand on the High Street and then to the Van on the Seaside Promenade. Items 5 to 8 and their signature effects come with them, along with the region achievements and the next milestone in the item list. The harness runs the Phase 2 config through region 3.
**FRs covered:** FR49, FR50, FR51, FR52, FR53, FR54, FR55, FR65 (the clamp), FR77, FR79 (regions 2 and 3 readings)

### Epic 12: Dimension prestige (P2-E2)
A player who wins region 3's final location can Ascend: they see the payout, confirm, collect Dimension currency and start dimension 2 at region 1, keeping their achievements and lifetime counts. The bot Ascends, and the nightly run measures the first dimension.
**FRs covered:** FR56, FR57, FR58, FR59, FR60, FR61, FR62, FR63, FR78 (Ascend), FR79 (first dimension)

### Epic 13: Twists (P2-E4)
At each Ascend the player picks Vegan or Cut-throat, and the next dimension plays with that twist's numbers.
**FRs covered:** FR68, FR69, FR78 (twist), FR79 (each twist's stall rule)

### Epic 14: Permanent tree and Auto-buy (P2-E3)
A player spends Dimension currency on Brand Recognition, Sleeping Partner, Long Weekend and Auto-buy, which carry from one dimension to the next, and sees the dimension milestones. The tree's prices are tuned so dimension 2's region 1 is faster than dimension 1's.
**FRs covered:** FR64, FR65 (tree sources and display), FR66, FR67, FR78 (tree priority), FR79 (`DIM2_REGION1_RATIO`)

### Epic 15: Condiment Timing, the Arcade and new customers (P2-E5)
A player chooses Condiment Timing or Sausage Catch on every reward route, plays either for fun in the Arcade, and meets the investor and the rival spy in every region.
**FRs covered:** FR70, FR71, FR72, FR73, FR74, FR75, FR76, FR78 (mini-game choice), FR79 (C1)

### Epic 16: Hosted build and friends' playtest (P2-E6)
Friends play the Phase 2 release build from a link and send feedback by hand, and the owner reads the Phase 2 exit report.
**FRs covered:** FR80, FR81, FR82, FR83, FR79 (exit run)

### Later phases (stubs, no stories)
- **Phase 2:** Epics 11 to 16 above. *(Hosting was pulled forward: the Cloudflare Pages deploy was built on 2026-12-30 for the Phase 1 build, D54, so Epic 16 keeps the Phase 2 config and the playtest.)* Exit: the harness passes the Phase 2 targets, including the first dimension; the hosted build is live; the friends' playtest has run.
- **Phase 3:** regions 4 to 8, generated regions and twists, Order Memory, full achievements, full balance pass.
- **Phase 4:** Capacitor mobile, rewarded ads, real-money offline boost, UK GDPR consent.
- **Phase 5:** art direction and audio.
- **Phase 6:** challenge runs.

**Note on Epics 1 and 3.** Neither is player-facing. The phase map fixes them, so they are kept, and their user is the owner (and every later story depends on them). Epic 1 does not build features beyond the core and its gates.

## Open Items (owner decisions pending)

Collected here so a fresh session can see them. Update the status column as items close.

| # | Item | Where | Decision or action needed | Status |
|---|---|---|---|---|
| 1 | Grill Master level-1000 effect | Story 2.5, 4.6 | Decided: `counterStrength` multiplied by `SIG_GM_COUNTER`. Placeholder value is in config and the GDD Items row is updated. This supersedes the seed §3.4 example ("every click hits active rival events"). | Decided |
| 2 | Auto-counter strength | Story 8.5 | Decided: `AUTO_COUNTER_RATE` in equivalent clicks per second, placeholder 2, tuned by the harness. | Decided (placeholder) |
| 3 | Customer type weights | Story 9.1 | Decided: `CUSTOMER_WEIGHT_CRITIC` and `CUSTOMER_WEIGHT_BULK`, placeholder 50 and 50, tuned by the harness. | Decided (placeholder) |
| 4 | Keyboard bindings | Story 10.4 | Decided: confirmed as proposed, cycle-buy-amount key is `B`. | Decided |
| 5 | Balance targets in `data/targets/phase1.ts` | Stories 3.2, 4.x, 5.2, 10.9 | Decided at test design, 2026-12-12: values, tolerance and idle bounds are in `_bmad-output/test-artifacts/test-design-qa.md`. Story 3.2 turns them into data. | Decided |
| 8 | Level-1000 milestone target cannot pass with placeholder values (Bun Tray level 1000 costs about 3.5e31) | Stories 2.4, 3.2 | Owner decision 2026-12-12: keep the target, measured in a long multi-location run (`longRun`), so staying put stays hard. Not testable until later regions exist; retune `ITEM_COST_GROWTH` or milestone values before it goes live. | Open, not a Phase 1 gate |
| 6 | Exception to `docs/standards/testing.md`: `migrate` and `seed` exit 0 as documented no-ops, and `integration` is build, smoke test and Playwright from Story 1.1. | Story 1.1, 3.4 | Approved and applied: `docs/standards/testing.md` carries the exception and `dependabot.yml` lists `npm`. `public/_headers`, drafted in Story 3.4, now ships in the build and Cloudflare Pages applies it (fix cloudflare-pages-deploy, 2026-12-30). | Approved, applied |
| 7 | Reference phone for the performance check | Story 10.8 | Decided: iPhone SE (3rd generation), Safari. The proxy throttle is calibrated against it at the Phase 1 exit check. Architecture §7.4 and the GDD now name it. | Decided |
| 9 | `docs/standards/planning.md` requires a PRD with 2 to 4 success metrics | Decided 2026-12-12 (Option B): a thin `prd.md` points at the GDD and holds four headline metrics. The owner sets any calendar date | Decided |
| 10 | Assumptions D4, D6, D8 to D24. See `decision-log.md` | Owner confirmed all on 2026-12-12 | Decided |
| 11 | ASVS and WCAG IDs cited in stories are not yet checked against ASVS 5.0.0 and WCAG 2.2 text | Check at Story 10.9 and before each story starts. Result: Checked at Story 10.9 (2026-12-27): every cited ID exists and fits its use, no mismatch (`phase-1-exit-report.md` section 5). Owner to close; a story that cites a new ID checks it as it is written | Open, result recorded |
| 12 | Not Today, Chippy needs 50 countered events (seed). At the placeholder `EVENT_INTERVAL` (105 s since Story 9.5, D31; 120 s from 2026-12-21, D29) that is about 1.46 h of attended play if every event were countered, more at the two in three the `active` profile counters, and region 1 targets 1 to 3 h, so the auto-counter cannot unlock inside Phase 1 | Owner accepted 2026-12-12: Phase 1 tests it by test setup, and it is revisited at playtest | Decided |
| 13 | Rival soft-lock: an unbounded exponential rival could never be caught | Decided 2026-12-12 (D23): the rival's curve is bounded by a per-location ceiling, and the `location-attainable` target checks each location | Decided |
| 14 | Dividend band feasibility: with `DIVIDEND_CAP` 0.15, one conquered location gives at most a 13% dividend share of income | Harness result decides; retune `DIVIDEND_CAP` or `DIVIDEND_STEP` if the band fails. Result: Met at the Phase 1 exit (Story 10.9, 2026-12-27): 0.117 to 0.121 on seeds 1 to 5 for `idle`, `active` and `baseline`, band 0.1 to 0.4, no tolerance. Owner to close | Open, result recorded |
| 15 | Epic 4 readings: one shared `RIVAL_LIMIT_RATIO`, the retuned rival placeholders, the append-only `conquered` list, no refresh of the final location's record in Phase 1, events not cutting click income, hidden-tab event handling, the Tea Urn reading, the counting rules (D26, D27, D28), CI running `activeHeld`, and the exit-run stall rule | Stories 4.1 to 4.6 | Owner confirmed each recommended answer on 2026-12-18 | Decided |
| 16 | Placeholder `counterFactor` values (0.25, 0.30, 0.15): an `active` run counters every event it meets, so events may not bite a clicker. Epic 4 agents may not retune them (OD1) | Stories 4.5, 4.6 | Owner decided 2026-12-18: larger factors, with a seconds-to-counter figure in the harness report. Done in the post-epic fixes; values are agent-proposed and the owner confirms them (D28) | Decided |
| 17 | The share tail before a win: the last stretch of each location's share bar felt slow in the owner's Phase 1 playthrough; options were a lower `WIN_THRESHOLD` with a matching `RIVAL_REGION_BASE`, or a win marker only | Story 10.9 exit; GDD D51 | Owner decided 2026-12-30 (D53): the pace from about 92% is acceptable, so the constants stay; a post-Phase-1 fix marks the win line on the share bar (`sprint-change-proposal-2026-12-30-share-tail.md`) | Decided |
| 18 | Phase 2 epic order: Twists (P2-E4) are Epic 13, before the Permanent tree (P2-E3, Epic 14), because picking a twist performs the Ascend and `DIM2_REGION1_RATIO` is measured per twist. The PRD's epic column is a proposal (D13) and the phase map names no Phase 2 epics | Epics 13, 14 | Defaulted to the recommended order (2026-12-31). Owner to confirm or reverse | Open, recommendation taken |
| 19 | `game-architecture.md` has no Phase 2 sections (dimension state, `core/prestige`, twists, the permanent tree, Auto-buy's boundary, the Arcade). AR18 to AR26 are drawn from the GDD and the architecture's existing rules | All Phase 2 epics | Recommended: a `gds-game-architecture` update before sprint planning, so stories build on recorded decisions. The alternative is that each story records its decisions in the architecture as it builds them (the "same PR" rule) | Recommendation taken (2026-12-31): `game-architecture.md` section 20 (D-13 to D-22, ADR-10 to ADR-13) records Phase 2, with test design blockers B-4 (20.3) and B-5 (20.10). The choices taken by default are listed in 20.15 for the owner to confirm |
| 20 | Every merge to `main` deploys once the owner approves `deploy.yaml`, so Epics 11 to 15 would put an unfinished Phase 2 build on the hosted link | Epics 11 to 16 | Recommended: the owner holds deploy approvals from Epic 11 until Story 16.5, unless a fix to the live Phase 1 build is needed. Owner decides | Open |
| 21 | Safari may clear a site's storage after 7 days without a visit, inside the two-week playtest | Stories 16.2, 16.5 | Recommended: the playtest kit asks friends to export a save every few days. Story 16.2 decides whether a `persist` retry helps | Open, recommendation in Story 16.5 |
| 22 | `src/data/regions.ts` names regions 2 and 3 "Market Town" and "Seaside"; the GDD names them High Street and Seaside Promenade | Story 11.1 | Story 11.1 renames them to the GDD's names; Story 16.4 checks every shipped name for clashes | Planned |
| 23 | Story 16.3 (WebKit phone emulation, NFR26) needs the owner to add WebKit to CI; agents cannot edit `.github/workflows/` | Story 16.3 | Owner decides whether to keep the story and, if so, makes the workflow change the PR proposes | Open |
| 24 | Retro action `epic-10-retro-item-94` (a `make lint` check that frozen-spec test names exist) is a process tool, not a Phase 2 story | Every Phase 2 story | Not given a story here. Until it exists, the Phase 2 definition of done asks each spec to name its tests at freeze, and review checks them by hand. Owner decides when to build it | Open |
| 25 | Retro watches `epic-10-retro-item-98`: `apply.ts` at 501 of 600 lines, `main.ts` wiring at about 515 lines and covered only end to end, the duplicated claim state machine, and unattributed perf stalls | Every Phase 2 story (AR26) | Each story that grows these files says so in its PR; Epic 12's Ascend is the likeliest to push `apply.ts` past 600 lines and splits it if so | Carried |
| 26 | The share-bar win-marker fix (`post-phase-1-share-bar-win-marker`) is still `backlog` | Story 16.5 | It merges before the hosted Phase 2 build; Story 16.5's gate checks it | Open |
| 27 | Owner checks O1, O3 and the phone half of O4 (`phase-1-exit-report.md`) have not run | Story 16.5 | They run before the hosted Phase 2 build, on the iPhone SE (3rd generation). Story 16.3 covers what emulation can | Open |
| 28 | Items 5 to 8 at level 1000 are likely out of reach at the shipped cost growth, as Open Item 8 found for region 1, so their signature effects (Story 11.3) and Thousand Island for those items (Story 11.6) may not be earned in Phase 2 play | Stories 11.3, 11.6 | Decided at PRD open question 6 (2026-12-30): level 1000 is not a Phase 2 target, and Open Item 8's retune comes before the first public release. The stories build and test the effects by test setup; `ITEM_COST_GROWTH` and the milestone multipliers change only by owner decision (D34) | Decided (PRD) |
| 29 | ASVS 2.3.1 is cited for the first time (Story 12.2, Ascend step order) and has not been checked against the ASVS 5.0.0 text (Open Item 11's rule) | Story 12.2 | Checked when Story 12.2's spec is frozen; Story 16.6 lists every Phase 2 ID with its check | Open |
| 30 | Owner planning proposals from the Phase 1 playthrough (`epic-10-retro-item-96`: Float in the Till, the keyboard top band, `mixed` pacing, the bad Food critic reward, level-1000 pace, the achievement budget) are not in these epics | Owner session | If the session changes constants or stories, `bmad-correct-course` updates these epics; `mixed` pacing bears on M5 | Open |

**Process notes**
- The PRD is a thin wrapper (Option B). The GDD is the requirements document, and FRs cite the shared goals G1 to G3.
- Moving FR9 (reset on Move on) from Epic 5 to Epic 4 was approved by the owner.
- Hidden joke achievements, Relaxed timing and the keep-playing option after the end-of-slice screen were added to scope by the owner.
- Phase 2 (2026-12-31): written from the GDD v0.5, the PRD and the phase map, with the same rules as Phase 1. Under the owner's standing instruction to take the recommended option, the workflow's menus were not put to the owner: the Step 1 requirements inventory, the Step 2 epic list and each epic's stories in Step 3 were each continued with the recommended [C]. The owner reviews them in the PR.
- Phase 2 design choices taken as recommendations, for the owner to confirm: the epic order (Open Item 18); FR53 (the Phase 1 save at the end of the slice) built in Story 11.1, because 11.1 changes what the saved end of slice means; the `OFFLINE_RATE_MAX` clamp built in Story 11.3, not Epic 14, because the Deckchair signature alone breaks Story 6.5's offline-sum rule; each epic standing alone (until Epic 12 the end of region 3 ends the slice, until Epic 13 the Ascend takes no twist, until Epic 14 Dimension currency is earned but not spent); the harness bot's mini-game defaulting to Sausage Catch (Story 15.2), so the Phase 1 goldens do not move.
- Phase 2 final validation (2026-12-31): every FR49 to FR83 is cited by at least one story, every NFR14 to NFR26, AR18 to AR25 and UX-DR10 to UX-DR20 likewise, and AR26 applies through the Phase 2 definition of done. No story cites a later story or epic as a dependency. File churn was considered: Epics 11 to 15 each touch `core/state/apply.ts`, `core/config/schema.ts`, `data/balance.ts` and the harness policy. The split is kept, because each epic ends in its own harness run (the balance feedback loop D50 asks for) and a merged epic would put several untuned mechanics into one run, so a failing target could not be traced to one of them.

## Epic 1: Core engine

The owner can run a deterministic, headless game core and a bare shell on a clean checkout, with every lint, type and test gate working. Serves G1, G2 and G3. Carries AR1-AR8, NFR7, NFR11, NFR12 and NFR13.

**Definition of done (every story in this epic):** `scripts/toolchain-check.sh` and `make lint unit` pass; each new test was seen failing before the code made it pass. Nothing here affects balance, so no harness run is required until Epic 3 exists.

### Story 1.1: Project scaffold and quality gates

As the owner,
I want a TypeScript (strict), Vite and Preact project whose `make lint` and `make unit` really run,
So that every later story is checked from its first push.

**Serves:** AR1, AR2, AR17, NFR11. **ASVS:** 1.3.2, 3.2.2, 15.1.2.

**Acceptance Criteria:**

**Given** a clean checkout
**When** I run the install command and `make lint unit`
**Then** both run real checks (`tsc --noEmit` strict, ESLint, dependency-cruiser, format check, Vitest) and exit 0
**And** the `TODO` rows for install and build in `AGENTS.md` are replaced with the real commands

**Given** a file in `src/core` that imports `src/ui`, or uses `document`, `Date`, `setTimeout` or `Math.random`
**When** I run `make lint`
**Then** it fails and names the rule
**And** one test fixture per rule proves that each rule fires

**Given** any file under `src/` that uses `innerHTML`, `dangerouslySetInnerHTML`, `eval` or `new Function`
**When** I run `make lint`
**Then** it fails

**Given** `make migrate` and `make seed`
**When** they run
**Then** they exit 0 and print "no database in this product", as documented no-ops under the owner-approved exception to `docs/standards/testing.md`
**And** `docs/proposed-ci/testing-standard-exception.md` holds the wording the owner adds to that standard

**Given** `make integration`
**When** it runs
**Then** it builds the production bundle, runs a smoke test that serves it and asserts that `index.html` and its entry script load with status 200, and runs the Playwright shell tests at both viewports
**And** it runs smoke and e2e even if one fails once the build has passed (they need its output, so a failed build skips them), exits non-zero if any fails, and so never passes without running a check (Story 3.4 adds the harness, and Epic 10 adds the game's end-to-end suite)
**And** the sim stub stays out of `make integration` until Story 3.1
**And** the PR template says `integration` has no balance coverage until Story 3.4

**Given** a production build
**When** the app loads
**Then** it renders a placeholder shell from `app/main.ts` with no console errors

**Given** the PR
**When** it is opened
**Then** the lockfile is committed, new dependencies are listed under "New dependencies", and the `break_infinity.js` release-inactivity note is included

### Story 1.2: Big-number facade and codec

As the owner,
I want all currency maths behind one `Big` facade with a lossless save codec,
So that no code imports the library directly and it can be swapped.

**Serves:** AR3. **ASVS:** 2.2.1, 15.1.2.

**Acceptance Criteria:**

**Given** `core/big`
**When** other code needs `Big`
**Then** it imports only from `core/big`
**And** a lint fixture shows that importing `break_infinity.js` or `break_eternity.js` elsewhere fails

**Given** any finite `Big` value
**When** it goes through `encodeBig` then `decodeBig`
**Then** the result is exactly equal
**And** a property test (fast-check) covers exponents up to 1e6, and `toString()` is never used for saves

**Given** the conformance suite
**When** it runs
**Then** the same round-trip, monotonicity, `add` associativity (within epsilon) and `pow`/`log10` inverse properties pass against both libraries

**Given** a malformed or non-finite string
**When** `decodeBig` is called
**Then** it throws a typed error and never returns NaN

### Story 1.3: Config schema, data modules and validation

As the owner,
I want every tunable to live in typed data files that are validated at boot,
So that a bad number fails loudly and the harness can override it.

**Serves:** AR4. **ASVS:** 2.1.1, 2.2.1.

**Acceptance Criteria:**

**Given** `data/balance.ts` and the `core/config` valibot schema
**When** `createCore(config)` runs
**Then** it validates once and throws `ConfigError` carrying the failing path for negative costs, unordered milestone tiers, an unknown item ID in a region, or a probability outside [0, 1]

**Given** the keys in the GDD "Balance constants" table
**When** I search `src/` outside `data/`
**Then** no tunable appears as a literal
**And** a unit check lists the keys and asserts each is read from config

**Given** overrides (`KEY=value` pairs or a JSON file)
**When** they are merged onto the shipped config
**Then** the result is re-validated, and an invalid override is reported with its key

**Given** the same final config
**When** `configHash` is computed from its canonical JSON
**Then** the hash is identical across runs and changes when any value changes

**Given** the config
**When** it is loaded
**Then** `TICK_MS`, `MAX_STEPS_PER_FRAME`, `PUBLISH_MS`, `BACKGROUND_MAX_GAP_SECONDS` and `MAX_BOUNDARIES_PER_STEP` exist

### Story 1.4: Seeded RNG with named streams

As the owner,
I want a serialisable seeded RNG with independent named streams,
So that runs reproduce and unrelated systems do not disturb each other.

**Serves:** FR3, AR5, NFR7.

**Acceptance Criteria:**

**Given** a seed
**When** two RNG bundles are created from it
**Then** every stream (`events`, `customers`, `minigame`, `generation`, `bot`) yields identical sequences in both

**Given** extra draws on one stream
**When** I read another stream
**Then** the other stream's sequence is unchanged

**Given** a stream's four state words saved and restored
**When** I continue drawing
**Then** the sequence continues exactly as if it had never been saved

**Given** a large sample with a fixed seed
**When** I check the output distribution
**Then** it passes a basic uniformity check

**Given** any use of `Math.random` under `src/`
**When** I run `make lint`
**Then** it fails

### Story 1.5: Game state and exact stepping

As the owner,
I want a pure `step(state, dt, rng)` that is exact for any `dt`,
So that the live loop, background timers, offline and the harness all use one function.

**Serves:** FR1, FR2, AR7, NFR7.

**Acceptance Criteria:**

**Given** `initialState(config, seed)` deep-frozen
**When** `step` runs
**Then** nothing throws and the original object is unchanged

**Given** a state with scheduled boundaries
**When** `step` runs with a `dt` spanning several of them
**Then** each fires in order at its own time
**And** at most `MAX_BOUNDARIES_PER_STEP` fire per call, with the remainder of `dt` carried to the next call

**Given** the same seed, config and action list
**When** run twice
**Then** the final states are identical

**Given** a purchase-free run
**When** one 60 s step is compared with 600 steps of 100 ms
**Then** results match within a relative error of 1e-9 (property test)

**Given** `derive(state, ctx)` called twice on an unchanged revision
**When** the second call runs
**Then** it returns the memoised result, and `GameState` holds no derived values

**Given** the `GameEvent` type
**When** I read it
**Then** it names the six audio hooks (`click`, `buy`, `milestone`, `win`, `customerArrived`, `eventStart`) beside the other events, each raised by the story that owns it (2.2, 2.1, 2.4, 4.2, 9.1, 4.5), so Phase 5 audio needs no core change

**Given** `step` raises an event for the outside world
**When** the state is serialised
**Then** the event sits in `state.outbox`, is excluded from the serialised form, and `drainOutbox` returns it once

**Given** any code path
**When** time advances
**Then** it advances only through `step`

### Story 1.6: Platform ports and adapters

As the owner,
I want adapter interfaces for storage, clock, RNG, lifecycle and frame scheduling, with web and in-memory implementations,
So that the shell can be tested without a browser.

**Serves:** FR44, NFR12.

**Acceptance Criteria:**

**Given** `core/ports`
**When** I inspect the build
**Then** it contains `StorageAdapter`, `Clock`, `RngFactory`, `Lifecycle`, `FrameScheduler`, `AdProvider` and `Entitlements` as types only

**Given** the web build
**When** it boots
**Then** no ad provider is registered and `Entitlements.owned` returns false for every SKU

**Given** the web `StorageAdapter`
**When** `write` is called
**Then** `localStorage.setItem` has already run synchronously before the promise is returned (tested with a spy)
**And** `navigator.storage.persist()` is called once

**Given** the in-memory adapters and a fake clock
**When** a test runs
**Then** `wallNow` and `monotonicNow` move only when the test advances them

**Given** the PR
**When** it is opened
**Then** it records a short Capacitor WebView compatibility checklist for the APIs used

### Story 1.7: Runtime loop and store

As the owner,
I want a DOM-free shell that drives the core at a fixed tick and publishes snapshots,
So that gameplay can be tested with a fake clock.

**Serves:** FR2, AR6.

**Acceptance Criteria:**

**Given** the frame loop with a fake clock
**When** time advances by multiples of `TICK_MS`
**Then** `core.step` runs per tick
**And** a stall longer than `MAX_STEPS_PER_FRAME` ticks is absorbed by one larger exact step with no state lost

**Given** the store
**When** the state changes
**Then** subscribers receive a snapshot at most once per `PUBLISH_MS`, and immediately after a dispatched action
**And** nothing is published if the state is unchanged (income changes state without bumping the revision)

**Given** an action
**When** it is dispatched
**Then** the runtime steps the core to the current time first, then applies the action

**Given** the page becomes hidden
**When** `Lifecycle.onHidden` fires
**Then** the loop switches to a 1 s timer and `attention` is false
**And** on becoming visible the loop resumes with `attention` true
**And** a hidden run earns the same as a visible one over the same monotonic time

**Given** live play
**When** the system wall clock is edited
**Then** nothing changes, because the loop uses the monotonic clock only

## Epic 2: Items, Grill Master and milestones

A player can click Grill Master, buy the four region 1 items and watch milestones multiply income, with the click cap enforced in the core. Serves G1 and G2. Carries AR8 and NFR7.

**Definition of done (every story in this epic):** the Epic 1 gates, plus a unit test for each formula. These stories set economy numbers but run before the harness exists; Story 3.2 is the first harness run to cover every Epic 2 formula, and its income-curve target must pass before Epic 3 closes.

### Story 2.1: Buy items and earn Cash

As a player,
I want to buy the four region 1 items and earn Cash from them every second,
So that my sausage business grows without clicking.

**Serves:** FR4, G1.

**Acceptance Criteria:**

**Given** the config items Bun Tray, Condiment Station, Second Griddle and Tea Urn
**When** the core loads
**Then** each has `baseCost` and `baseOutput` read from config
**And** `START_CASH` is a config key

**Given** an item at level `L`
**When** I derive its cost
**Then** it equals `baseCost * ITEM_COST_GROWTH^L`

**Given** enough Cash
**When** I apply `{type:'buy', item}`
**Then** the cost is deducted, the level rises by one, the new state is returned and a `buy` outbox event is raised

**Given** too little Cash or an unknown item ID
**When** I buy
**Then** the state is unchanged and the action reports `insufficient` or `unknown` (ASVS 2.2.1)

**Given** items with levels
**When** the core steps for `dt` seconds with no boundary in between
**Then** Cash rises by `sum(baseOutput * level) * dt`, with multipliers excluded at this story

**Given** a property test
**When** it runs
**Then** cost is strictly increasing in level and an unaffordable buy never changes the state

### Story 2.2: Grill Master click item

As a player,
I want to click Grill Master and level it up,
So that active play earns Cash faster.

**Serves:** FR5, G1.

**Acceptance Criteria:**

**Given** Grill Master at level `L`
**When** I derive `clickValue`
**Then** it equals `CLICK_FLAT * (1 + CLICK_FLAT_PER_LEVEL * L) * clickMultipliers + CLICK_INCOME_SHARE * incomePerSecond`

**Given** `apply({type:'click'})` with a token available
**When** it runs
**Then** Cash rises by `clickValue`, the click counter rises by one and a `click` outbox event is raised

**Given** Grill Master's `baseCost`
**When** I buy a level
**Then** the same cost formula as items applies, through the same purchase action

**Given** the state
**When** it is serialised
**Then** click counters are plain data and no derived value is stored

**Given** a click while no rival event exists
**When** it is applied
**Then** it has no effect on events (event counters arrive in Epic 4)

### Story 2.3: Core-enforced click cap

As the owner,
I want counted clicks capped in the core,
So that auto-clickers and held keys cannot distort balance or achievements.

**Serves:** FR6, AR8, NFR7. **ASVS:** 2.3.2, 2.4.1.

**Acceptance Criteria:**

**Given** a token bucket on simulation time
**When** I idle and then click rapidly
**Then** at most `CLICK_BURST` clicks count at once and tokens refill at `CLICK_CAP` per second

**Given** a click with no token
**When** I apply it
**Then** the state is unchanged: no Cash, no counter progress, no achievement progress

**Given** `apply` driven at 10,000 clicks per second for a simulated minute
**When** I count the counted clicks
**Then** the total is at most `CLICK_CAP * 60 + CLICK_BURST`

**Given** `{type:'clickBatch', count, window}`
**When** it runs
**Then** it resolves through the same bucket and equals the same clicks dispatched one by one at evenly spaced times

**Given** the runtime advances the core to "now" before every click
**When** a script sends 1000 key events per second
**Then** counted clicks stay at or below `CLICK_CAP` per second

**Given** `clickCapMultiplier`
**When** it is derived
**Then** it defaults to 1 and is read through `derive` for later epics

### Story 2.4: Milestone tiers

As a player,
I want milestone bonuses at levels 10, 100 and 1000,
So that buying levels feels rewarding.

**Serves:** FR7, G1.

**Acceptance Criteria:**

**Given** an item or Grill Master at level `L`
**When** I derive its milestone tier
**Then** only the highest applies: a multiple of 1000 is Huge, a multiple of 100 not of 1000 is Big, a multiple of 10 not of 100 is Small

**Given** levels 10 to 90, 100 and 1000
**When** I derive the tier
**Then** they are Small, Big (not Small) and Huge (not Big, not Small)

**Given** `milestoneMultiplier(item, L)`
**When** it is computed
**Then** it equals `MILESTONE_SMALL^nSmall * MILESTONE_BIG^nBig` over the milestones reached
**And** each Big milestone also multiplies all income by `MILESTONE_BIG_GLOBAL`

**Given** a level crossing a milestone
**When** it is bought
**Then** a `milestone` event goes to the outbox and income is recomputed on the same revision

**Given** a bulk jump across several milestone levels
**When** it is applied
**Then** every crossed milestone counts

**Given** a fast-check test
**When** it runs
**Then** the tier rule and multiplier agree with a straightforward reference implementation

### Story 2.5: Signature effects at level 1000

As a player,
I want each Phase 1 item to have a distinct signature effect at level 1000,
So that the rarest milestones feel special.

**Serves:** FR8, G1, G2.

**Acceptance Criteria:**

**Given** Bun Tray at level 1000
**When** I derive income
**Then** all income is multiplied by `SIG_BUN_GLOBAL`

**Given** Second Griddle at level 1000
**When** I derive `CLICK_INCOME_SHARE`
**Then** the effective value is doubled

**Given** Condiment Station at level 1000
**When** I derive the customer interval
**Then** it is halved (consumed in Epic 9)

**Given** Tea Urn at level 1000
**When** I derive rival event duration and impact
**Then** both are halved (consumed in Epic 4)

**Given** Grill Master at level 1000
**When** I derive `counterStrength`
**Then** it is multiplied by `SIG_GM_COUNTER` (owner decision; consumed in Epic 4)

**Given** an item below level 1000
**When** I derive any signature value
**Then** it is the neutral value

**Given** the config
**When** a signature effect is defined
**Then** it is a multiplier or rate change on an existing number, read from config, so the harness can model it
**And** a unit test sets the level directly in test state to check each effect

## Epic 3: Balance harness, debug panel and CI

The owner can run a bot through the real core, read a pacing report, skip time in dev builds, and have CI fail on a balance regression. Serves G2. Carries AR11-AR13, AR15, AR16, NFR7, NFR9 and NFR10.

**Definition of done (every story in this epic):** the Epic 1 gates. The harness is built against items and clicks first because the rival does not exist yet. Its stages and targets are data, so Epics 4 and 5 add the location, region and dividend-band targets as they land, and Epic 6 adds the `mixed` and `longAbsence` profiles.

### Story 3.1: Harness CLI over the real core

As the owner,
I want a CLI that runs a bot through the real core in virtual time and reports pacing,
So that I can check the economy before I play it.

**Serves:** FR46, AR12, NFR7, NFR9.

**Acceptance Criteria:**

**Given** Node pinned by `toolchain.env`
**When** I run `node src/sim/cli.ts run --profile idle,active --seeds 1-5 --phase 1`
**Then** TypeScript runs directly through type stripping
**And** if `erasableSyntaxOnly` or `.ts` import extensions cause friction, `tsx` is pinned as a devDependency and the PR records why

**Given** the `paybackPolicy`
**When** it decides
**Then** it buys the purchase with the lowest `cost / Δincome`, counting the next milestone when it is within `MILESTONE_LOOKAHEAD` levels
**And** a unit test shows that a milestone-gated item is chosen

**Given** the core does not yet reject items outside the current region (Story 4.4 adds that gate)
**When** the bot chooses a purchase
**Then** it considers only Grill Master and the items in `regions[0].itemIds`, so the measured curve matches the game as shipped
**And** a unit test shows that an item from a later region is never chosen
**And** Story 4.4 removes this restriction

**Given** virtual time
**When** the bot waits to afford a target
**Then** one exact `core.step` jumps there, up to `HARNESS_MAX_JUMP` while customers or events are possible
**And** wall-clock cost scales with decisions, not virtual seconds

**Given** the `active` profile
**When** it clicks at its profile rate
**Then** the clicks go through the real bucket, so a rate above `CLICK_CAP` is truncated to it

**Given** a finished run
**When** the report is written
**Then** it carries `reportVersion`, `meta` (game version, `configHash`, node, seed, profile, phase), `stages`, log-spaced `samples` (Big values through `encodeBig`) and `verdict`, as JSON and Markdown
**And** `--summary` appends the Markdown to `$GITHUB_STEP_SUMMARY`

**Given** the first seed
**When** it runs twice
**Then** the reports must match, or the CLI exits 3

**Given** a bad flag, an invalid override or a schema failure
**When** I run the CLI
**Then** it exits 2
**And** a target failure exits 1, a fault or non-finite state exits 3, and all targets passing exits 0

**Given** `--set KEY=value` or `--config overrides.json`
**When** the CLI starts
**Then** the overrides merge onto the shipped config and revalidate

### Story 3.2: Targets, stall detection and the compare command

As the owner,
I want pass and fail targets held as data, with stall detection and report comparison,
So that a balance change fails loudly and I can see what moved.

**Serves:** FR46, NFR10.

**Acceptance Criteria:**

**Given** `data/targets/phase1.ts`
**When** the harness loads it
**Then** each target is typed as a range, a ratio limit or a band over a window, with nominal bounds held as data exactly as in `test-design-qa.md` (idle upper bounds doubled)
**And** one `tolerance` of 0.10, relative, widens each bound outwards at evaluation, and reports print nominal bounds, effective bounds and the measured value
**And** no target value appears as a literal in `src/sim`

**Given** a stage with `requiredAtPhase1Exit` set
**When** the Phase 1 exit run finds it `not-yet-available`
**Then** the run fails (H-1), and `milestone-1000-reachable` is not required at exit

**Given** the `move-on-delay` target
**When** the harness runs `active` with `moveOnDelaySeconds` of 0 and of `DOMINANCE_TIME_CAP`
**Then** region 1 completion time with the wait over the time without it is at least 0.90 (effective 0.81), on seeds 1 to 5

**Given** the `longRun` profile (`active`, moves on at the win threshold through every available location, up to `--max-sim-days 14`)
**When** the harness loads
**Then** it exists, and the `milestone-1000-reachable` stage is `not-yet-available` until later regions exist

**Given** the stage list is data-driven
**When** a stage has no producer yet
**Then** it is reported as `not-yet-available` and does not fail the run
**And** `firstPurchase` and an income-curve stage exist now, with location, region and dividend-band stages added in Epics 4 and 5

**Given** two comparable stages
**When** the second takes longer than the stall ratio (a config key) times the first
**Then** the run fails with the stall rule and exit code 1

**Given** `--max-sim-days`
**When** a run has not finished by then
**Then** it counts as a stall failure

**Given** the income-curve stage and its target (D22)
**When** the harness runs the `idle` and `active` profiles to `INCOME_CURVE_HORIZON_S`
**Then** it exercises every Epic 2 formula (items, Grill Master, click cap, milestones, signature effects), the report counts each, and the profiles pass
**And** the target passes when income per second is finite and non-decreasing across the run and the first purchase happens within `INCOME_CURVE_FIRST_PURCHASE_S` (bounds are placeholders for the owner). From Story 4.2 the non-decreasing check is per location: it restarts at each Move on and reads income before timed event effects (owner decision, 2026-12-18)

**Given** the `location-attainable` target (D23)
**When** the harness runs the `idle` profile
**Then** every location is won within `LOCATION_MAX_SECONDS` of arriving

**Given** a three-location mini-config
**When** a Vitest scenario runs the harness
**Then** it asserts the targets inside `make unit`, so a broken policy is caught without a full harness run

**Given** two reports
**When** I run `node src/sim/cli.ts compare a.json b.json`
**Then** a delta table is printed

### Story 3.3: Dev-only debug panel

As the owner,
I want a debug panel that skips time and grants currency in dev builds only,
So that I can reach any game state quickly and playtest notes can be trusted.

**Serves:** FR45, AR11, G2. **ASVS:** 13.4.2, 15.2.3.

**Acceptance Criteria:**

**Given** a dev build
**When** it loads
**Then** `app/main.ts` dynamically imports the panel behind `__DEBUG__`, a visible "DEBUG BUILD" strip shows, and the panel offers time skip, grant Cash, set item level and reset `highWater`

**Given** `skip(seconds)`
**When** I choose full-rate or offline mode
**Then** full-rate goes through `core.step`, and offline goes through `settleOffline` once Epic 6 provides it
**And** until then the offline option and the reset `highWater` action are shown disabled

**Given** any panel action
**When** it runs
**Then** `state.debugUsed` becomes true, and it is saved and shown in diagnostics once Epic 7 provides them (until then it is held in state and asserted by a unit test)

**Given** the debug hooks
**When** I search `core`
**Then** no debug action exists in it
**And** the hooks sit in `runtime`, only when `__DEBUG__` is true, with a test with the flag off asserting they are absent

**Given** `scripts/check-release-bundle.mjs` and a `--mode production` build
**When** `make lint` runs
**Then** it fails if the output contains `__SC_DEBUG_PANEL__`
**And** a fixture test proves it fails when the sentinel is present

### Story 3.4: Harness in CI and proposed CI changes

As the owner,
I want `make integration` to run the harness and the remaining config files drafted for me,
So that balance regressions fail the `integration` check.

**Serves:** FR46, AR13, AR16, NFR9, NFR11.

**Acceptance Criteria:**

**Given** `make integration`
**When** it runs
**Then** it keeps the smoke test and Playwright shell tests from Story 1.1 and also runs `node src/sim/cli.ts run --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5 --out reports/report.json --md reports/report.md --summary` and fails on a non-zero exit *(`activeHeld` added on 2026-12-18, owner-confirmed; the argument list lives in `scripts/ci-sim-args.mjs`)*
**And** `baseline` is `active` with no ads and `entitlements: []`

**Given** `docs/proposed-ci/`
**When** I open it
**Then** it holds a complete `public/_headers` mirroring its target path, with CSP, `X-Content-Type-Options` and `Referrer-Policy` headers (ASVS 3.4.1, 3.4.3, 3.4.4, 3.4.5, 3.4.6 and 12.2.1, all applied by the host, since the file is the owner's to deploy)
**And** no `dependabot.yml` draft is needed, because `.github/dependabot.yml` already lists `npm`

**Given** the existing `.github/workflows/ci.yaml`
**When** I read it
**Then** it already has no database service and uploads `reports/` as the `harness-report` artefact, so the harness writes its JSON and Markdown reports under `reports/` and no workflow change is proposed

**Given** a golden `tests/fixtures/reports/phase1.json`
**When** `compare` runs in CI
**Then** its summary prints for information and never gates

**Given** the PR
**When** it is opened
**Then** no file under `.github/workflows/` is touched

## Epic 4: Rival, market share and rival events

A player competes with the chippy: share rises and falls, a location is won at `WIN_THRESHOLD`, Move on advances through region 1, and rival events can be countered by clicking. Serves G1. Carries NFR7, NFR9 and NFR10.

**Definition of done (every story in this epic):** the Epic 1 gates, and for every story marked ⚖ a passing harness run (`make integration`).

### Story 4.1: Rival income and market share ⚖

As a player,
I want a rival chippy whose income grows on a fixed curve and a share bar that compares us,
So that I can see how well I am doing against it.

**Serves:** FR10, G1.

**Acceptance Criteria:**

**Given** the region 1 locations
**When** the core loads
**Then** each has `RIVAL_BASE(region, location)` computed from `RIVAL_REGION_BASE`, `RIVAL_REGION_STEP` and `RIVAL_LOCATION_STEP`
**And** a per-location factor applies to `RIVAL_GROWTH`, and `RIVAL_LIMIT = RIVAL_BASE * RIVAL_LIMIT_RATIO` is set per location, all read from config

**Given** `t` seconds since arriving
**When** I derive `rivalIncome`
**Then** it equals `RIVAL_BASE + (RIVAL_LIMIT - RIVAL_BASE) * (1 - exp(-RIVAL_GROWTH * t))`, in closed form with no per-tick integration
**And** it never exceeds `RIVAL_LIMIT` for any `t`, and share never falls below `income / (income + RIVAL_LIMIT)` (property test)

**Given** my income and the rival's
**When** I derive `share`
**Then** it equals `yourIncome / (yourIncome + rivalIncome)`, and is 0 when both are 0

**Given** a purchase or time passing
**When** share is derived
**Then** a purchase raises it at once and elapsed time lowers it (property test)

**Given** the harness
**When** it runs the `active` and `idle` profiles
**Then** it reports share over time and passes

### Story 4.2: Win a location and Move on ⚖

As a player,
I want to win a location when my share reaches the threshold, then choose when to Move on,
So that I always have a clear goal and progress at my own pace.

**Serves:** FR9, FR11, FR12, G1.

**Acceptance Criteria:**

**Given** the game is running
**When** an action or boundary raises income and `share >= WIN_THRESHOLD`
**Then** the location is marked won, `peakShare` is recorded and `heldSince` is set
**And** the check runs after every income change, not on a timer

**Given** a won location
**When** time passes
**Then** the win is permanent and Move on is offered, but nothing advances until I press it
**And** the rival keeps growing on its curve and share keeps being derived, so it may fall back below `WIN_THRESHOLD` without undoing the win (D15)
**And** `peakShare` is the highest share seen from the win until Move on, and `heldSince` the time of the win

**Given** `apply({type:'moveOn'})` on a won location
**When** it runs
**Then** the next location loads, the rival timer resets to `t = 0`, and Cash, items and Grill Master reset
**And** the active rival event, active customer, timed boosts and click tokens are cleared, while counters, achievements, the mini-game cooldown, a waiting before-you-go boost (Story 6.4 reading, owner-accepted 2026-12-22) and an unclaimed welcome-back record are kept (D16)
**And** `moveOn` on a location not yet won is rejected
**And** tier-up item persistence is a Phase 2 concern, because Phase 1 has no tier-up

**Given** the win fires
**When** it is recorded
**Then** a `win` outbox event is raised

**Given** Move on runs
**When** it fires
**Then** a `beforeMoveOn` outbox event is raised for Epic 7's autosave

**Given** the harness `paybackPolicy`
**When** it reaches `WIN_THRESHOLD`
**Then** it presses Move on after `moveOnDelaySeconds`
**And** the first-location-win target from `data/targets/phase1.ts` is evaluated for the `active` profile and passes

**Given** the win check
**When** `settleOffline` is later built in Epic 6
**Then** it must not run the win check (recorded here as a constraint; tested in Epic 6)

**Given** the three-location mini-config unit test (`src/sim/scenario.test.ts`)
**When** `make unit` runs
**Then** it asserts the location targets (`first-location-win`, `location-attainable`, `stall-ratio`) on a small run, so a broken location stage fails `make unit` and not only the full harness
*(Added by the owner on 2026-12-18; Epic 3 retro item 5, finding F8.)*

### Story 4.3: Dominance ⚖

As a player,
I want a dominance score when I leave a location,
So that staying longer or winning bigger sets up a better dividend and Shares rate.

**Serves:** FR13, G1.

**Acceptance Criteria:**

**Given** `peakShare` and `secondsHeldAfterWin`
**When** I press Move on
**Then** `shareScore = clamp((peakShare - WIN_THRESHOLD) / (1 - WIN_THRESHOLD), 0, 1)` and `timeScore = clamp(secondsHeldAfterWin / DOMINANCE_TIME_CAP, 0, 1)`

**Given** the scores
**When** dominance is computed
**Then** `dominance = DOMINANCE_SHARE_WEIGHT * shareScore + DOMINANCE_TIME_WEIGHT * timeScore`

**Given** dominance
**When** the departure record is stored
**Then** `startDividendPct = DIVIDEND_MIN + dominance * (DIVIDEND_MAX - DIVIDEND_MIN)` and `dominanceBonus = dominance * SHARES_DOMINANCE_MAX` are saved on the conquered-location record, for Epic 5 to pay

**Given** table-driven cases (win then immediate leave, peak of 1.0, hold of `DOMINANCE_TIME_CAP`, hold beyond it)
**When** I run them
**Then** results stay in [0, 1] and are monotone in each input (fast-check)

**Given** the harness with `moveOnDelaySeconds` of 0 and of `DOMINANCE_TIME_CAP`
**When** both runs complete
**Then** both pass and the report shows dominance for each

*(Built as the `active` profile, delay 0, and the `activeHeld` profile, delay `DOMINANCE_TIME_CAP`; the report's Dominance table lists each location left. The `move-on-delay` ratio target stays `not-yet-available` until Epic 5. CI runs `activeHeld`, owner-confirmed 2026-12-18. The conquered list is an append-only list of departure facts, not keyed or unique: Story 4.4 appends the final location at the win, and Epic 5 keeps its per-location fields in state of its own, owner-confirmed 2026-12-18.)*

### Story 4.4: Region 1 progression and end of slice ⚖

As a player,
I want to work through all four Village Fête locations to the end of region 1,
So that the slice has a start, a middle and an end.

**Serves:** FR14, G1.

**Acceptance Criteria:**

**Given** the config
**When** it loads
**Then** region 1 has Parish Green, Duck Pond Fair, Scout Hut Jumble and Vicarage Garden Party in order with their rival branch names, and the location count is config

**Given** location N is won and I Move on
**When** the next loads
**Then** it is location N+1 with that location's `RIVAL_BASE`

**Given** an item that is not in the current region's `itemIds` (for example Onion Fryer while in region 1)
**When** I try to buy it
**Then** `buy` changes nothing, charges nothing and reports `locked`
**And** every item in the current region's `itemIds`, and Grill Master, stay buyable, and a property test shows that no item outside the region can be bought
**And** `ApplyResult` gains `locked`, and the architecture's `applyResult` result list (section 6.1) is updated in the same PR
**And** the region 1 restriction on the harness bot (Story 3.1) is removed, so the bot buys whatever `buy` accepts

**Given** the final location is won
**When** the win fires
**Then** a `regionComplete` outbox event is raised once and `endOfSlice` becomes true
**And** the location is recorded as conquered at that moment, with dominance computed from `peakShare` and the time held so far, so it pays dividends and Shares like any other (D17; owner-confirmed 2026-12-18: the record is not refreshed as the player keeps playing in Phase 1, and Epic 5 decides whether dividends refresh it)
**And** Move on does not advance beyond region 1 in Phase 1, and the player stays in the won location with every system running (the keep-playing option)

**Given** a saved state with `endOfSlice`
**When** it loads
**Then** it stays true and the event is not raised again

**Given** the harness
**When** the `active` and `idle` profiles run
**Then** location-win and region-complete stages are produced and the stall rule passes
**And** the first location win and first region complete targets in `data/targets/phase1.ts` pass

**Given** a harness run on the shipped config *(added by the owner on 2026-12-18, from the PR 34 review deferrals)*
**When** it finishes
**Then** each required stage kind that has a producer yields a numeric measurement, and the kinds without a producer are listed in the test, so a new producer forces the list to change

**Given** an exit run (`--phase-exit`) *(added by the owner on 2026-12-18, from the PR 34 review deferrals)*
**When** the stall ratio cannot be measured (fewer than two comparable stages)
**Then** the run fails, naming the stall ratio

*(Built: the run lasts until `endOfSlice` and at least `INCOME_CURVE_HORIZON_S`, within `--max-sim-days`, and records a `region` stage. `first-region-complete` and idle's `stall-ratio` are measured. `move-on-delay` stays `not-yet-available` until Epic 5, because waiting cannot finish a run sooner before dividends pay; CI does not pass `--phase-exit` until the `dividend` and `moveOn` stages exist.)*

**Given** the end-of-slice screen
**When** this story is done
**Then** the screen itself is left to Epic 10

### Story 4.5: Rival events ⚖

As a player,
I want chippy-themed events that temporarily hurt my income or share,
So that active play matters but being away is never punished.

**Serves:** FR15, G1.

**Acceptance Criteria:**

**Given** the three events (Fish Friday rush, Free mushy peas promotion, Rain shower)
**When** the config loads
**Then** each has its effect, duration and `counterFactor` read from config

**Given** an event starts
**When** it fires
**Then** an `eventStart` outbox event is raised

**Given** `attention` is true
**When** time passes
**Then** events start about every `EVENT_INTERVAL`, drawn from the `events` RNG stream
**And** the gap from one event's end to the next start is uniform in [0.5, 1.5] x `EVENT_INTERVAL`, one event runs at a time, and the three types are equally likely *(owner decision OD4, 2026-12-18)*
**And** with `attention` false none start: a start that falls due while hidden is dropped and a fresh gap is drawn when `attention` returns, and an event already running is not paused and ends at its time *(owner-confirmed 2026-12-18: a running event is not paused, so "pause while hidden" in the GDD's offline section means no new event starts)*

**Given** an active event
**When** I derive income or rival income
**Then** the effect applies (Fish Friday on rival income, mushy peas and rain on mine) and ends at its duration boundary

**Given** an event is active *(owner-confirmed 2026-12-18)*
**When** I derive `clickValue`
**Then** it is computed from income before the event, so Rain shower and the peas promotion scale `incomePerSecond` only and do not cut click income

**Given** the Tea Urn signature at level 1000
**When** an event is active
**Then** its duration and impact are halved, as derived in Story 2.5
**And** impact moves the multiplier towards 1 by `SIG_URN_EVENT` (`1 + (m - 1) x SIG_URN_EVENT`: x0.5 becomes x0.75, x1.5 becomes x1.25), fixed when the event starts *(owner-confirmed 2026-12-18)*

**Given** an event starting or ending
**When** it fires
**Then** income is recomputed and the win check runs on the same revision

**Given** the state
**When** it is serialised
**Then** the active event is not saved and the stream's words are

**Given** the harness `idle` profile
**When** it runs
**Then** events are not countered and the run passes its targets with them active

**Given** Move on *(D16)*
**When** an event is active or a start is scheduled
**Then** the active event and the event boundaries are cleared, and boundaries of other kinds are kept

**Given** the income-curve check *(owner decision OD2, 2026-12-18)*
**When** an event cuts income
**Then** the non-decreasing check reads income before timed event effects and does not fail, while a genuine fall within a location still does

**Given** a harness run with `state.pending` above 0 *(added by the owner on 2026-12-18, from the Epic 3 code review deferrals)*
**When** it applies an action
**Then** the harness has run the runtime's `finishPending` step first (as `dispatch` does in `src/runtime/runtime.ts`), so it models the same clock as the runtime

**Given** a boundary handler that reschedules itself at the current time *(added by the owner on 2026-12-18, from the Story 1.5 and Story 3.1 review deferrals and the Epic 2 retro note on `MAX_BOUNDARIES_PER_STEP`)*
**When** the step loop runs
**Then** it stops the runaway with a backstop rather than relying on `MAX_BOUNDARIES_PER_STEP` alone, in `core.step` and in the harness's closing loop

**Given** seeds 1 to 5 *(the tripwire built in Story 4.4, replaced deliberately here)*
**When** the harness runs
**Then** seeds give different event sequences, and the same seed twice gives an identical report

### Story 4.6: Counter events by clicking ⚖

As a player,
I want my clicks to counter rival events,
So that tapping with purpose beats the chippy's tricks.

**Serves:** FR16, G1.

**Acceptance Criteria:**

**Given** an active event
**When** a counted click lands
**Then** `clickValue * counterStrength` is added to its counter
**And** the event ends early when the counter reaches `counterFactor * incomeBeforeEvents` (your income before events, read live at the click)

**Given** clicks blocked by the cap
**When** they land
**Then** they add nothing

**Given** a countered event
**When** it ends
**Then** nothing is paid and an `eventCountered` outbox event is raised

**Given** `counterStrength`
**When** it is derived
**Then** it has a base value read from config and a hook for the Franchise tree (Epic 5)

**Given** the harness `active` profile
**When** it counters events through the real bucket
**Then** the run passes its targets and the report shows events countered against events started

**Given** Grill Master at level 1000
**When** a counted click lands on an active event
**Then** the counter gains `clickValue * counterStrength`, with `counterStrength` including `SIG_GM_COUNTER` from Story 2.5 (owner decision)

**Given** the counting rules the GDD leaves open *(owner-confirmed 2026-12-18 for the base, the live income read, Cash and the zero goal; the batch rule and the Franchise hook were resolved from the documents)*
**When** a counted click lands on an active event
**Then** it still pays its normal Cash, the goal reads `counterFactor * incomeBeforeEvents` live at the click, and `counterStrength` is `COUNTER_STRENGTH_BASE` (1, placeholder) times `SIG_GM_COUNTER` times the Franchise hook
**And** a `clickBatch` counts only the clicks at or after the event's start, so it fills the counter as the same clicks landing one at a time would

## Epic 5: Location prestige, dividends, Shares and Franchise tree

Conquered locations keep paying through dividends and Shares, and the player spends Shares on the basic Franchise tree. Serves G1. Carries NFR9 and NFR10.

**Definition of done (every story in this epic):** the Epic 1 gates, and for every story marked ⚖ a passing harness run (`make integration`). Franchise level limits are config keys.

### Story 5.1: Conquered locations pay dividends ⚖

As a player,
I want each location I have conquered to keep paying me,
So that moving on feels like growing a business rather than starting over.

**Serves:** FR17, FR21, G1.

**Acceptance Criteria:**

**Given** a Move on from a won location
**When** it runs
**Then** the location joins a conquered list with the `startDividendPct` stored in Story 4.3

**Given** conquered locations
**When** I derive dividend income
**Then** each pays `dividendPct(location) * currentLocationIncome` as Cash on its own line, where `currentLocationIncome` is the income of the location the player is currently in, excluding all dividend lines (owner decision 2026-12-12: dividends never feed their own base)
**And** the percentages add and never multiply (property test)

**Given** a Move on
**When** the next location loads
**Then** Cash, items and Grill Master reset (Story 4.2), and dividends, Shares, the Franchise tree and achievements are kept

**Given** the dividend lines
**When** I derive income
**Then** they are a component of total income, and share (Story 4.1) uses the total

**Given** the harness
**When** the `active` profile runs
**Then** the dividend share of income is reported per sample and the run passes

### Story 5.2: Dividend upgrades ⚖

As a player,
I want to upgrade a location's dividend, priced in seconds of my best income (my income now, or the highest I have reached if that is higher; issue #133),
So that dividends stay worth buying at any scale.

**Serves:** FR18, G1, G2.

**Acceptance Criteria:**

**Given** a conquered location with `k` upgrades bought
**When** I derive the cost
**Then** it equals `DIVIDEND_UPGRADE_SECONDS * max(currentIncomePerSecond, highestIncomePerSecond) * DIVIDEND_UPGRADE_GROWTH^k`, `highestIncomePerSecond` being the highest income reached so far (issue #133; until then `currentIncomePerSecond` alone)

**Given** an upgrade is bought
**When** it applies
**Then** that location's percentage rises by `DIVIDEND_STEP`, never above `DIVIDEND_CAP`
**And** a purchase at the cap is rejected with the state unchanged

**Given** the cost
**When** my income and my best income both double
**Then** the cost doubles (property test)

**Given** I have just moved on, so the new location's income starts again near zero
**When** I derive the cost
**Then** it is priced on my best income, not on the new location's income (issue #133)

**Given** the harness policy
**When** it chooses
**Then** it buys dividend upgrades by payback in seconds of income

**Given** the dividend-band target
**When** the harness runs the `idle`, `active` and `baseline` profiles
**Then** dividends are 10 to 40% of total income across every location of a region except its first and last (D21) (values in `data/targets/phase1.ts`) and the run passes
**And** the stall rule and the Epic 4 targets still pass

**Given** the `move-on-delay` target *(added by the owner on 2026-12-21, OD3)*
**When** the harness runs the `activeHeld` profile
**Then** it pairs that run with an `active` run on the same seed, emits the `moveOn` stage with `value` set to the held region 1 time over the `active` region 1 time, and the target is measured
**And** the `dividend` stage producer measures the dividend share across every location of a region except its first and last (D21)
**And** `activeHeld` is judged only on the move-on-delay ratio and the stall rule, no longer on the timing targets (a deliberate owner decision, not a weakening of any target), documented in `docs/standards/testing.md`

**Given** CI *(added by the owner on 2026-12-21, OD4(d))*
**When** it runs the harness
**Then** `--phase-exit` stays off (owner decision OD4(d)); the entry is owned by the owner decision in `deferred-work.md`

### Story 5.3: Shares from conquered locations ⚖

As a player,
I want conquered locations to earn me Shares,
So that I can invest in the Franchise tree.

**Serves:** FR19, G1.

**Acceptance Criteria:**

**Given** a conquered location
**When** I derive its rate
**Then** `sharesPerSec = SHARES_BASE * SHARES_TIER_GROWTH^(regionTier - 1) * (1 + dominanceBonus)`, using the `dominanceBonus` from Story 4.3

**Given** time passing
**When** the core steps
**Then** Shares accrue at the summed rate, exactly across boundaries (step-size invariance holds with Shares)

**Given** Shares
**When** they are saved
**Then** they are stored as `Big`, and total Shares earned is tracked separately for achievements

**Given** the harness
**When** it runs
**Then** Shares over time is in the report and the run passes

**Given** `regionTier` *(Story 5.3 reading, owner to confirm)*
**When** I derive a record's rate
**Then** `regionTier` is the 1-based region number, so region 1 has tier 1 and the exponent is the record's 0-based `region`
**And** the final location's record, made at its win, pays Shares (not a dividend, OD2), since the GDD says it "pays dividends and Shares" and Shares feed nothing back into income

**Given** the harness *(Story 5.3)*
**When** it writes a report
**Then** each sample carries `shares` and `sharesPerSecond`, the report is version 5, and a non-finite Shares figure is a harness fault

### Story 5.4: Franchise tree ⚖

As a player,
I want to spend Shares on four Franchise upgrades,
So that my conquests make the business stronger.

**Serves:** FR20, G1.

**Acceptance Criteria:**

**Given** the four upgrades (Sharper Tongs, Open Late, Float in the Till, Franchise Handbook)
**When** the config loads
**Then** each has its level limit, base cost and cost growth read from config

**Given** enough Shares
**When** I apply `{type:'buyFranchise', id}`
**Then** the cost is deducted and the level rises
**And** insufficient Shares, an unknown ID or a maxed level is rejected with the state unchanged (ASVS 2.2.1)

**Given** Franchise Handbook
**When** I derive global income
**Then** each level multiplies it by its config factor

**Given** Float in the Till
**When** I Move on
**Then** starting Cash is the configured number of minutes of previous income per level
**And** previous income is the total income per second of the location being left, measured at the Move on (owner decision 2026-12-21, OD5); dividend lines included and before rival events is the build's reading (owner to confirm)

**Given** Sharper Tongs
**When** I derive `counterStrength`
**Then** the per-level increase is applied (the hook from Story 4.6)

**Given** Open Late
**When** I derive the customer interval
**Then** its per-level factor is applied (consumed in Epic 9)
**And** `derive` returns it as a customer-interval factor read from config, with a test; nothing consumes it until Epic 9 (owner decision 2026-12-21, OD5)

**Given** random sequences of actions (buys, clicks, dividend buys, Franchise buys, steps) with random income, rival and cash
**When** the win check runs after each
**Then** the recorded win never precedes the share reaching `WIN_THRESHOLD` and never un-sets once recorded (a property test; Epic 4 retro F12, owner decision 2026-12-21, OD4(a))

**Given** the harness policy
**When** it chooses
**Then** it buys Franchise upgrades by payback and the run passes all targets

## Epic 6: Offline progress

A player who leaves earns offline income and returns to a welcome-back summary. They can boost it, and open tabs keep earning. Serves G1. Carries NFR3, NFR9, NFR10 and UX-DR7 (data side).

**Definition of done (every story in this epic):** the Epic 1 gates, and for every story marked ⚖ a passing harness run (`make integration`). The mini-game claims in Stories 6.3 and 6.4 take a reward band as input and are wired to Sausage Catch in Epic 9. The welcome-back screen is built in Epic 10.

### Story 6.1: Offline settle in closed form ⚖

As a player,
I want my business to keep earning while I am away, and the rival to keep growing,
So that coming back is rewarding but not free.

**Serves:** FR22, FR23, G1. **ASVS:** 2.3.2.

**Acceptance Criteria:**

**Given** `settleOffline(state, awaySeconds)`
**When** it runs
**Then** `credited = min(awaySeconds, offlineCap)`
**And** Cash and Shares rise by income and Shares rate times `offlineRate` times `credited`, with dividends counted in income
**And** `OFFLINE_RATE` and `OFFLINE_CAP_HOURS` come from config through `derive`

**Given** the equivalence test
**When** it builds its reference
**Then** it uses a second core with `RIVAL_GROWTH * RIVAL_OFFLINE_RATE` and steps the whole absence in one call, with no production hook (B-1)
**And** `shareAfter <= shareBefore` and no location state changes after any absence (A-1)

**Given** the same call
**When** the rival advances
**Then** `rivalDt = RIVAL_OFFLINE_RATE * awaySeconds`, for the whole absence and not only the credited part
**And** share is evaluated once from the closed form

**Given** the settle
**When** it runs
**Then** it buys nothing, runs no win check, spawns no customers or events and adds no click-based achievement progress
**And** a location already won stays won, and credited seconds count towards time held for dominance

**Given** timed effects with time left
**When** the settle runs
**Then** they apply as `(duration, multiplier)` segments

**Given** the settle returns
**When** I read `summary`
**Then** it carries `awaySeconds`, `creditedSeconds`, `cashEarned`, `sharesEarned`, `capped`, `rate`, `shareBefore` and `shareAfter`

**Given** the equivalence test
**When** `settleOffline` is compared with `step` over the same duration (purchases off, rival time scaled, attention off)
**Then** Cash and share agree within a relative error of 1e-9

**Given** an 8-hour absence
**When** I time the settle
**Then** it completes in under 1 s (benchmark test)

**Given** the settle
**When** it runs
**Then** no RNG is used

### Story 6.2: Away detection, hidden tabs and the clock guard ⚖

As a player,
I want a tab I leave open to keep earning in full and a closed or sleeping game to earn the offline rate,
So that the game behaves the way I expect an idle game to.

**Serves:** FR24, FR28, G1. **ASVS:** 2.2.1, 2.3.2.

**Acceptance Criteria:**

**Given** a wake-up with `wallGap` within `BACKGROUND_MAX_GAP_SECONDS`
**When** it runs
**Then** the live loop steps `monoGap` at full rate, hidden or not
**And** customers and events stay paused while hidden

**Given** a wake-up with `wallGap` above that limit
**When** it runs
**Then** `settleOffline(wallGap)` runs instead
**And** a summary is offered if at least `WELCOME_BACK_MIN_SECONDS` were credited

**Given** a load of a saved game
**When** it starts
**Then** the gap since the save's `highWater` is always settled offline, whatever its length

**Given** the wall clock reads earlier than `highWater`
**When** I return
**Then** away is 0 and `highWater` is not lowered

**Given** a reading more than `CLOCK_JUMP_MAX_DAYS` past `highWater`
**When** it is seen
**Then** it is treated as a bad clock and ignored

**Given** `highWater`
**When** it changes
**Then** it never decreases and is stamped on `pagehide` and on hidden

**Given** a throttled hidden tab waking once a minute for an hour, replayed with a fake clock
**When** the run ends
**Then** it earns the same as an hour at full rate

**Given** the debug panel
**When** the offline skip option is chosen
**Then** it goes through `settleOffline`, enabling the option disabled in Story 3.3

### Story 6.3: Welcome-back summary and x2 claim ⚖

As a player,
I want a welcome-back summary and a one-time x2 on my offline earnings,
So that returning feels like a reward and tells me what the rival did.

**Serves:** FR25, G1. **UX:** UX-DR7 (data only).

**Acceptance Criteria:**

**Given** a settle that credited at least `WELCOME_BACK_MIN_SECONDS`
**When** it returns
**Then** a pending welcome-back record is held in state with the summary and an unclaimed x2 offer
**And** a settle that earned no Cash makes no record, since a claim would pay nothing and still start the cooldown (owner, 2026-12-22, all recommended)
**And** the runtime tells the shell about a qualifying absence that earned Shares and no Cash (`onAwayNotice`), and the shell shows an unsaved informational notice with no x2 when the earned Shares format to a nonzero value (issue 152, OD6 and OD10, D60 and its follow-up)

**Given** `apply({type:'claimWelcomeBack', band})` and the cooldown has passed
**When** it runs
**Then** offline Cash is increased by `cashEarned * MINIGAME_REWARD_CAP * bandFraction`, where `cashEarned` is the offline earnings (the ad-equivalent x2 reward), the offer is marked claimed and `MINIGAME_COOLDOWN` starts
**And** the lowest band is always paid

**Given** `data/minigames.ts`
**When** it loads
**Then** reward bands (bad, ok, good, perfect) each have a `minScore` and a `bandFraction` read from config, the lowest `minScore` is 0, and `resolveBand(gameId, score)` returns the highest band reached (the table is reused by Story 9.5)

**Given** a second claim, or a claim during the cooldown
**When** it runs
**Then** it is rejected with the state unchanged

**Given** a band
**When** the claim is scaled
**Then** the bonus is `cashEarned * MINIGAME_REWARD_CAP * bandFraction`, so a mini-game claim never pays more than `MINIGAME_REWARD_CAP` of the ad equivalent (D18)

**Given** the real mini-game is not built
**When** Epic 6 ships
**Then** the band comes from a test or debug input only, and the PR says so

**Given** an unclaimed offer and a reload
**When** the save loads
**Then** the offer is dropped

**Given** the harness `active` profile
**When** it claims with its scripted `miniGameBand`
**Then** the run passes
**And** the `mixed` profile's claim is met in Story 6.6, where that profile is built (owner decision OD1, 2026-12-22)

### Story 6.4: Before-you-go boost ⚖

As a player,
I want to boost my next absence before I leave,
So that a long break is more rewarding.

**Serves:** FR26, G1.

**Acceptance Criteria:**

**Given** the config
**When** it loads
**Then** the boost's cap increase and rate increase are keys (`BEFORE_YOU_GO_CAP_HOURS`, `BEFORE_YOU_GO_RATE`)

**Given** `apply({type:'claimBeforeYouGo', band})` and the cooldown has passed
**When** it runs
**Then** the next absence uses a cap raised by `BEFORE_YOU_GO_CAP_HOURS * MINIGAME_REWARD_CAP * bandFraction` and a rate raised by `BEFORE_YOU_GO_RATE * MINIGAME_REWARD_CAP * bandFraction` (D18), and `MINIGAME_COOLDOWN` starts
**And** the band is stubbed as in Story 6.3

**Given** the next settle
**When** it runs
**Then** the boost applies once and the flag clears on return

**Given** a boost claimed twice before leaving
**When** the second claim runs
**Then** it is rejected

**Given** the harness profile `active` with its scripted `beforeYouGoBand`
**When** it leaves at the end of its window
**Then** it claims the boost once, a refusal is not a fault, and the run passes
**And** the added earnings (`boostCashEarned` on the next settle's summary) are asserted from the returned state in tests
**And** the `mixed` profile's use of the boost, with the added earnings in the report, is met in Story 6.6, where that profile is built (owner decision OD1, 2026-12-22)

**Given** a boost waiting and an absence that credits less than `WELCOME_BACK_MIN_SECONDS` (Story 6.4 reading, owner-accepted 2026-12-22)
**When** the settle runs
**Then** the boost is neither used nor cleared (a brief tab-hide does not waste it)
**And** Move on keeps a waiting boost, as it keeps the cooldown (D16; owner-accepted 2026-12-22)

### Story 6.5: Night Shift purchase ⚖

As a player,
I want to buy extra offline rate and cap with Cash,
So that I can invest in earning while away.

**Serves:** FR27, G1.

**Acceptance Criteria:**

**Given** the Night Shift levels in config
**When** I derive the cost
**Then** it is priced as hours of the best income, `max(current income before events, highest income)`, with config keys for hours and growth (D59; it was hours of current income until fix night-shift-best-income, issue #143, which reopened T14)

**Given** enough Cash
**When** I buy a level
**Then** the offline rate and cap rise by the config step
**And** an unaffordable or maxed purchase is rejected with the state unchanged

**Given** Night Shift levels
**When** I inspect the state
**Then** they are stored under a `dimensionScope` key that Phase 2's dimension reset will clear, and a unit test asserts that registry lists them (the wipe itself is tested in Phase 2)

**Given** the harness `baseline` profile
**When** it buys Night Shift by payback
**Then** the run passes

**Given** the Night Shift and the offline rate (Story 6.5 readings, owner-accepted 2026-12-22)
**When** the config is validated and a level is priced
**Then** `OFFLINE_RATE` plus the best before-you-go raise plus every Night Shift level must not exceed 1 (a schema rule, 0.95 shipped), the first level costs `NIGHT_SHIFT_BASE_HOURS` hours of the best income (fix night-shift-best-income, D59: `max(income before events, highest income)`; Story 6.5 built it on the income before events alone), and the shipped `baseline` buys none in region 1 because a level repays more slowly than an item (the bot buys one once every item is near level 400). The baseline criterion above ('buys Night Shift by payback, then the run passes') is owner-accepted (2026-12-22) as met by the policy test (a late-game state where the policy buys a level) and a run at `NIGHT_SHIFT_BASE_HOURS` 0.02 that buys one and passes: no profile buys a level in region 1 at the shipped price, since a level repays more slowly than an item (Story 6.6: payback 150,000 s of the `mixed` cycle against 98,526 s for `baseline`'s, and under 40,000 s for an item), so the shipped `baseline` report equals `active` row for row. Whether a level should be reachable in region 1 stays an owner decision (`deferred-work.md`)
**And** one entitlement context reaches every derive call in the core, the runtime and the harness (Epic 2 retro F3, assigned to this story by the owner on 2026-12-21)

### Story 6.6: Offline harness profiles ⚖

As the owner,
I want `mixed` and `longAbsence` profiles,
So that I can see how absences change pacing and how much share a long break costs.

**Serves:** FR46, G2, NFR10.

**Acceptance Criteria:**

**Given** the profile definitions
**When** the harness loads
**Then** `mixed` is active play for a configured session length, an absence of a configured length, repeated
**And** `longAbsence` is active play until the first location is won, then three days away, then active again (owner decision 2026-12-22: it leaves while that win is held, before Move on, because a 30 minute session left at a share of about 0.007 and lost about 0.005, too little to measure); the trigger and the length away are held as profile data (`atFirstWin`, `awaySeconds`)
**And** `mixed` claims a returned welcome-back x2 with a scripted band, as `active` does in Story 6.3 (owner decision OD1)
**And** `mixed` claims the before-you-go boost before each absence, as `active` does at the end of its window in Story 6.4, and the report shows the added earnings (owner decision OD1)

**Given** a `longAbsence` run
**When** it finishes
**Then** the report shows share before and after the absence and the cost of `RIVAL_OFFLINE_RATE`

**Given** the harness replays an absence
**When** it checks wins
**Then** no location is won while away (regression test)

**Given** the `mixed` and `longAbsence` profiles
**When** they run (nightly, per `test-design-qa.md`)
**Then** they must finish without stall, non-finite state or an offline win, and report share lost and time to region complete, with no pass range in Phase 1 (D22)
**And** the per-PR `integration` run keeps `idle,active,baseline,activeHeld` only

## Epic 7: Saves, settings and number formatting

A player keeps their progress across sessions, can move it between devices, can recover from corruption, and can choose how numbers look. Serves G1. Carries AR9, AR10, NFR6 (ASVS V1, V2, V5, V14, V16) and NFR11.

**Definition of done (every story in this epic):** the Epic 1 gates. None of these stories change balance, so no harness run is required. The UI pieces (import and export dialogs, settings controls) are plain Preact components mounted in the placeholder shell, and Epic 10 arranges them into tabs. Exact ASVS and WCAG IDs are fetched and cited in a final pass after all epics are drafted.

### Story 7.1: Save envelope and payload schema

As a player,
I want my game state written in a versioned, checked format,
So that it can be read back reliably.

**Serves:** FR30, AR9, NFR7. **ASVS:** 2.2.1, 15.3.5.

**Acceptance Criteria:**

**Given** the state
**When** it is serialised
**Then** the envelope carries `format`, `schemaVersion`, `gameVersion`, `configHash`, `savedAt`, `highWater`, a CRC32 `checksum` over the canonical payload JSON, and the payload

**Given** the payload
**When** it is written
**Then** it holds only the fields in architecture §9.1
**And** the active customer, active event, click tokens, outbox, derived values, entitlements, generated content and mini-game sessions are absent, each asserted by a unit test

**Given** the schema
**When** I deserialise
**Then** a valibot strict schema validates it and `Big` fields are decoded with `decodeBig`

**Given** any reachable state
**When** I serialise and deserialise it
**Then** the result is deep-equal to the original minus the dropped fields (property test)

**Given** a corrupted checksum or truncated JSON
**When** I load it
**Then** it fails with a typed error naming the cause, and no stack trace reaches the player

### Story 7.2: Autosave, storage protocol and backups

As a player,
I want my game saved automatically with backups,
So that a crash or a bad save does not cost me my progress.

**Serves:** FR29, FR32, AR9, AR10. **ASVS:** 14.3.3, 16.5.1, 16.5.3.

**Acceptance Criteria:**

**Given** the runtime
**When** 30 s pass, the tab hides, `pagehide` fires, or Move on, import or a migration is about to run
**Then** an autosave is written

**Given** a write
**When** it runs
**Then** the keys are `sc:save:current` and `sc:save:backup:1` to `:3`, and the backup shift is written before `current`
**And** a test that crashes after each write step always leaves a valid `current` or a valid backup

**Given** the crash test
**When** it runs
**Then** it drives a fault-injecting storage adapter in `platform/memory` that fails after the Nth write

**Given** `current` and `backup:1` were saved at least `BACKUP_MIN_INTERVAL` apart, either way (or there is no `backup:1`)
**When** a save is written
**Then** backups shift `2->3`, `1->2`, `current->1`, otherwise they are untouched
**And** forced rotations happen before a migration, an import and any Move on

**Given** a corrupt or invalid `current`
**When** the game loads
**Then** it tries `backup:1` to `:3` in order and raises a "Restored from backup N (saved <time>)" notice

**Given** all keys fail to load
**When** the game starts
**Then** it offers import or a new game and never overwrites the corrupt keys until the player chooses
**And** (owner decision OD3a, 2026-12-22) Story 7.2 builds the screen with the new-game choice and an import slot, a plain Preact component in the placeholder shell that Epic 10 arranges; Story 7.4 wires import into the slot
**And** (as built) choosing a new game asks for a second, explicit confirmation first, because it cannot be undone (WCAG 3.3.6, `docs/standards/accessibility-web.md`)

**Given** a save with a `schemaVersion` newer than the build
**When** it loads
**Then** it is refused and the message names the version

**Given** these behaviours
**When** they are tested
**Then** they run against the in-memory storage adapter with a fake clock, with no browser

**As built (not an acceptance criterion):** the rotation check is the absolute difference between `current` and `backup:1`, so a clock set back cannot freeze the backups; the criterion above was reworded to match (owner, 2026-12-22, all recommended, PR #78 owner-to-confirm 3). See the "As built (Story 7.2" bullets in `_bmad-output/planning-artifacts/game-architecture.md` (Rotation). As built after the story: a `current` that failed to load is rotated into backup 1 before it is replaced (fix `damaged-current-backup`, owner decision 2026-12-22; architecture 9.2, "A failed `current` is rotated into backup 1"), so "never overwrites the corrupt keys until the player chooses" holds with that copy.

**Decided from the Epic 1 retro (owner decision OD2, 2026-12-22; not an acceptance criterion):** this is the earliest story that consumes core events (`beforeMoveOn`, raised by Epic 4, through `runtime.onEvents`); Epic 8 achievements come later. The runtime discards events raised while no listener is attached, and Story 7.2 adds no buffer: the autosave registers its listener before `runtime.start()`. Source: `_bmad-output/implementation-artifacts/deferred-work.md`, Stories 1.7 and 2.1.

### Story 7.3: Migration chain and fixtures

As the owner,
I want schema changes to ship with migrations and fixtures,
So that no future change can break a player's save without a failing test.

**Serves:** FR30, AR9. **ASVS:** 2.2.1, 16.5.3.

**Acceptance Criteria:**

**Given** `core/save/migrations`
**When** it loads
**Then** each migration is a pure function from the N payload to the N+1 payload with its own input schema, and the chain runs to the current version then validates against the current schema

**Given** a synthetic chain `tests/fixtures/saves/synthetic/` (v0 to v1 to v2)
**When** the machinery test runs
**Then** each migration is pure and in order, defaults are set in the migration, and a throwing migration leaves the original untouched (H-2, until a second real version exists)

**Given** `tests/fixtures/saves/v1.json` produced by a real run
**When** CI runs
**Then** the fixture migrates, validates, loads and `step`s a minute without throwing
**And** (as built) the real chain is empty at version 1, so "migrates" holds for the machinery and the one real version only

**Given** a payload shape change with no migration and no new fixture
**When** `make unit` runs
**Then** the test comparing the current fixture with `initialState` plus 1 s of play fails (as built: it compares shape, and the fixture is a 7,000 s real run holding a win, conquests, a boost and levels; see the note below)

**Given** a migration
**When** it runs
**Then** a forced backup was written first (as built: the raw text of `current`, written by `store.load()` and not `saveNow('migration')`), and new-field defaults are set in the migration, never by a read-site default

**Given** a deliberately broken migration in a test
**When** it throws
**Then** the original save is untouched and the player is offered the backup (as built: the Story 7.2 "Restored from backup N" notice, which is an automatic restore; the original stays untouched until the next autosave, which first rotates its text into backup 1: fix `damaged-current-backup`, owner decision 2026-12-22)

**As built:** the forced backup is written by `store.load()` and is the raw text of `current`, not a `saveNow('migration')` (a migration runs before any runtime exists); "offered the backup" is the Story 7.2 "Restored from backup N" notice; the fixture comparison is of shape (keys and kinds of values, tuple lengths), because the committed fixture is a longer run than one second. AC 1 and AC 3 are met for the machinery and the one real version only: the real chain is empty. See architecture 9.3 "As built (Story 7.3".

### Story 7.4: Export and import

As a player,
I want to export my save as text or a file and import it elsewhere,
So that I can move between devices and keep my own backups.

**Serves:** FR31, AR9, NFR6. **ASVS:** 1.5.2, 2.2.1, 2.2.3, 3.2.2, 5.2.1, 5.2.2, 15.3.5, 15.3.6. **WCAG:** 3.3.1, 3.3.3, 3.3.6.

**Acceptance Criteria:**

**Given** Export
**When** I choose text
**Then** I get `SC1:` followed by base64url of the envelope JSON
**And** choosing file downloads `sausage-clicker-<date>.json` with the same envelope

**Given** an import
**When** it runs
**Then** it goes through the pipeline: reject over 1 MiB, decode, `JSON.parse`, reject any `__proto__` or `constructor` key, envelope schema (strict, bounded numbers, strings and arrays), migrate, payload schema, semantic checks (known item IDs, levels within caps, `Big` fields finite and non-negative)

**Given** a valid import
**When** it passes
**Then** a preview shows dimension, location and saved time, and nothing changes until I confirm
**And** a forced backup is written, then it commits

**Given** invalid input (oversized, malformed base64, prototype-pollution keys, a wrong `format`, an unknown item ID, a negative Cash value)
**When** I import
**Then** it is rejected with a clear message and the current game is untouched
**And** each case has a test

**Given** imported strings
**When** they are shown
**Then** they are rendered as text and never as HTML, no `Object.assign` of parsed data into live objects occurs, and a lint rule bans the unsafe patterns

**Given** the all-keys-failed screen from Story 7.2 (owner decision OD3a, 2026-12-22)
**When** it is shown
**Then** this story renders the import control in that screen's import slot (`LoadFailed`'s `importSlot`), which Story 7.2 leaves empty
**And** importing from it goes through the same pipeline as any other import (as built, 2026-12-22: the same checks and preview, and no forced backup of a game, because there is none to keep; the damaged `current` text is rotated into backup 1 before it is replaced, by the fix `damaged-current-backup`, owner decision 2026-12-22)

**Given** the settings from Story 7.6
**When** I import a friend's save
**Then** my own settings are unchanged
**And** (as built, owner decision OD3b, 2026-12-22) Story 7.6 does not exist yet, so Story 7.4 asserts that the raw `sc:settings` value is byte-identical after an import, on both routes; Story 7.6 adds the same check with real settings

**As built (not an acceptance criterion):** the preview shows "Dimension 1" from a constant, because the save has no dimension until Phase 2; the import is committed by writing `current` and reloading the page; the imported game keeps its own `highWater` and is stamped `savedAt` now. See architecture 9.4 "As built (Story 7.4".

### Story 7.5: Number formatting

As a player,
I want to read big numbers in a format I like,
So that the game stays legible at any scale.

**Serves:** FR33, G1.

**Acceptance Criteria:**

**Given** a `Big` and the Named format
**When** I format it
**Then** values run million, billion, and so on up to centillion, then `aa` to `zz`, then `Aa` to `Zz`, then scientific
**And** (owner decision OD4, 2026-12-22) a name follows a mantissa of up to two decimals (`1.23 million`, then letter pairs), every format shows values below 1e6 as the grouped number with up to two decimals (`999,999`, `12.5`), every format truncates and never rounds up, and zero shows `0`

**Given** the Scientific format
**When** I format 1.23e45
**Then** the output is `1.23e45`

**Given** the Logarithmic format
**When** I format a value
**Then** the output is `e` followed by the base-10 log to two decimals (for example `e45.08`)

**Given** boundary values (0, below 1000, 1e3, 1e6, the centillion boundary, the `zz` to `Aa` boundary, the largest `Zz`, and above)
**When** each is formatted
**Then** a table test covers the result

**Given** the format functions
**When** I inspect them
**Then** they are pure `format(Big, settings) -> string` functions in `ui/format/` with no DOM

### Story 7.6: Settings and Copy diagnostics

As a player,
I want settings that persist on my device and a button that copies diagnostics,
So that the game fits how I play and I can report problems.

**Serves:** FR34, FR35, AR10, NFR4, NFR5. **ASVS:** 14.2.3, 14.3.3, 16.5.1. **WCAG:** 2.2.1, 2.3.3 (AAA, assessed per story: the Reduced motion setting meets it).

**Acceptance Criteria:**

**Given** the settings
**When** I open them
**Then** I can choose number format, buy amount (shown only once bulk-buy is unlocked in Epic 8; Story 8.5 supplies the unlock), reduced motion, sound on or off, Relaxed timing, and keyboard shortcuts on or off (D20)

**Given** a setting changes
**When** it is saved
**Then** it goes to `sc:settings` with its own small version, never in the save payload or an export

**Given** Reduced motion is on, or `prefers-reduced-motion` is set
**When** the app renders
**Then** the app root has a `reduced-motion` class that CSS animations honour

**Given** Relaxed timing is on
**When** the game reads `timeScale`
**Then** it is the config key `RELAXED_TIME_SCALE` (placeholder 2), exposed to customers and mini-games (consumed in Epic 9)

**Given** Copy diagnostics
**When** I press it
**Then** the text holds `gameVersion`, `schemaVersion`, `configHash`, `userAgent`, `debugUsed`, `highWater`, `savedAt` and `saveExport`, with no personal data
**And** the interface says it includes the save

**Given** an unexpected error reaches the shell
**When** it is shown
**Then** the player sees a message with no stack trace, and the error text is added to diagnostics

**As built (not an acceptance criterion; owner decisions OD3b to OD3e, 2026-12-22):** the buy-amount control is stored but hidden until Epic 8 unlocks bulk-buy (a test pins that it is hidden; Story 8.5 supplies the unlock), `timeScale` is exposed and unit-tested (consumed since by a customer's stay, Story 9.1, and by a mini-game session's limit and Sausage Catch's pacing, Stories 9.3 and 9.4), sound is a stored switch that nothing reads before Epic 10, and the keyboard shortcuts switch is read only by the mini-game host, from Story 9.3, for its letter and digit keys, the import-leaves-settings-unchanged check runs with real settings, Copy diagnostics holds nine fields (the eight of architecture 9.4 plus `errors`, the recent error messages, scrubbed of addresses, paths and e-mail addresses), the Sound hint says there are no sounds yet (the Keyboard shortcuts hint was reworded in Story 9.3: the keys play the game, and there are no other keyboard shortcuts in this version yet), and an unexpected error shows a fixed plain message with its text kept for diagnostics, while boot failure and fatal-error routing stay with Story 10.1. See architecture 9.1 and 9.4 "As built (Story 7.6".

## Epic 8: Achievements

A player earns permanent bonuses and QoL unlocks, including bulk-buy and the rival-event auto-counter. Serves G1 and G2. Carries NFR9 and NFR10.

**Definition of done (every story in this epic):** the Epic 1 gates, and a passing harness run (`make integration`) for every story marked ⚖. Achievement thresholds are config keys. A story that changes the payload states its `SCHEMA_VERSION` decision (AGENTS.md).

### Story 8.1: Achievement framework and income bonus ⚖

As a player,
I want achievements that give a permanent income bonus and survive resets,
So that milestones leave a lasting mark.

**Serves:** FR36, G1.

**Acceptance Criteria:**

**Given** `data/achievements.ts`
**When** the config loads
**Then** each achievement has an ID, a condition referencing named counters or events, and an optional unlock

**Given** a condition becomes true
**When** the core evaluates it after the action or boundary that changed the counter
**Then** the achievement unlocks once, an `achievementUnlocked` outbox event is raised and the ID is stored in state

**Given** `n` unlocked achievements
**When** I derive global income
**Then** `ACHIEVEMENT_BONUS` is added per achievement additively (`1 + n * ACHIEVEMENT_BONUS`) and never multiplied

**Given** a location move
**When** it runs
**Then** unlocked achievements and counters are kept

**Given** the counters (clicks, events countered, customers served, locations conquered, Cash and Shares earned, highest income per second)
**When** state is saved and loaded
**Then** they persist
**And** offline settles advance the Cash and Shares totals (Story 6.1) but not click-based ones

**Given** the achievements and counters this story adds to the payload
**When** the PR is opened
**Then** `SCHEMA_VERSION` goes 1 -> 2, `migrations[1]` turns a v1 payload into v2 with each new field's default set in the step (no achievement unlocked; each counter's starting value stated in the spec), and `tests/fixtures/saves/v2.json` is committed beside the unchanged `v1.json` (architecture 9.3)
**And** a v1 save loads, migrates and plays a minute

**Given** the harness
**When** it runs
**Then** achievement counts appear in the report and the run passes all targets

**Owner decisions, 2026-12-23 (pre-Epic-8 triage, all recommended):** every Epic 8 story that changes the payload bumps `SCHEMA_VERSION` again (v2, v3, ...) with its own migration step and fixture. The unused `achievement` `GameEvent` type is renamed `achievementUnlocked` and given an `id`. Event payloads on `buy` and `milestone` are not added now: the story that consumes them adds them (`deferred-work.md`, the `buy` and `milestone` event entries, `owner: owner decision`).

**As built (Story 8.1; not an acceptance criterion):** see architecture 6.7 and 9.1. `data/achievements.ts` ships empty (Story 8.2 fills it), so the harness reads 0 of 0 achievements and its pacing did not move; the unlock paths are tested with a test config. `SCHEMA_VERSION` 1 -> 2 because the payload gained `achievements`, `cashEarned`, `highestIncome` and `customersServed`; `migrations[1]` starts each at empty or 0, and `v2.json` sits beside the unchanged `v1.json`. The bonus scales location income as the Franchise Handbook does (dividends, the click's income share and offline credit follow; the flat click part does not). Report version 8 carries the counts.

### Story 8.2: Core hand-made achievements ⚖

As a player,
I want the eight core achievements,
So that my first hours have clear things to aim for.

**Serves:** FR37, G1.

**Acceptance Criteria:**

**Given** the config
**When** it loads
**Then** these exist with thresholds as keys: Hot Off the Grill (buy the first Bun Tray), Mustard Keen (Grill Master level), Fête Worse Than Death (region complete), Not Today, Chippy (events countered), Dividend Day (locations paying dividends), Back in Business (offline absence length), Regular Custom (customers served), Thousand Island (first level-1000 milestone for each item)

**Given** each condition
**When** a test sets the state just below and then at the threshold
**Then** it unlocks exactly at the threshold and not before (table test per achievement)

**Given** Thousand Island
**When** each of the four items first reaches level 1000
**Then** one bonus is awarded per item, once

**Given** Back in Business
**When** a settle returns with `awaySeconds` at or above the config threshold
**Then** it unlocks, and a shorter absence does not unlock it

**Given** Regular Custom
**When** customers are served (Epic 9 builds them)
**Then** the counter works from state, and the unit test sets the counter directly

**Given** the harness
**When** it runs with all eight enabled
**Then** it passes

**As built (Story 8.2; not an acceptance criterion):** see architecture 6.7. Eleven achievements (Thousand Island is one per item of region 1). Hot Off the Grill, Mustard Keen, Thousand Island and Fete Worse Than Death read saved state (`itemLevel`, `grillMasterLevel`, `endOfSlice`), so they also unlock on a load; Dividend Day and Not Today, Chippy read saved counters (`conquered.length`, `eventsCountered`), so they too unlock on a load; Back in Business reads the settle's `awaySeconds` and is not retroactive. Mustard Keen and Thousand Island count the current location run (Move on resets the levels) and stay earned. `SCHEMA_VERSION` stays 2 (no field added). With the bonus applying, `ITEM_COST_GROWTH` went from 1.07 to 1.0735 (OD3b) so `active` still completes region 1 inside its bounds; the golden report and `v2.json` were regenerated.

### Story 8.3: Hidden joke achievements ⚖

As a player,
I want three hidden joke achievements,
So that playing oddly is rewarded with a smile.

**Serves:** FR37a, G1.

**Acceptance Criteria:**

**Given** Cod Almighty
**When** I win a location with zero counted clicks in that location
**Then** it unlocks, and a single counted click in that location prevents it

**Given** Mushy Pea Soup
**When** a Free mushy peas promotion runs its full duration without being countered
**Then** it unlocks, and an early counter does not unlock it

**Given** Wrong Sauce
**When** Grill Master reaches the configured level before a Condiment Station has been bought in the same location run
**Then** it unlocks (owner confirmed this scope)

**Given** the achievement list
**When** it is derived
**Then** hidden achievements carry a `hidden` flag so the UI shows them only after unlocking (shown in Epic 10)

**Given** each achievement
**When** a table test drives it
**Then** it fires at the right time and not otherwise

**As built (Story 8.3; not an acceptance criterion):** see architecture 6.7 and 9.1. Cod Almighty reads a new saved counter, `locationClicks` (the clicks counted in the location run, reset by Move on), so `SCHEMA_VERSION` goes 2 -> 3 with `migrations[2]` (the default is the save's total `clicks`, so a v2 save cannot falsely earn it) and `v3.json` beside the unchanged `v1.json` and `v2.json`. Mushy Pea Soup waits for the new `eventExpired` core event, so a counter, Move on or a reload prevents it. Wrong Sauce reads Grill Master and Condiment Station levels of the location run. `hidden` is a flag on the config entry, carried by `core.achievements.list(state)`. In the harness `idle` earns Cod Almighty and Mushy Pea Soup and the other profiles Mushy Pea Soup; the held profile's region time fell by 936 to 1,083 s on every seed (the last location's win sits on a knife-edge, see the PR); `idle` first-region-complete moved 6,941 to 7,050 s -> 6,798 to 6,906 s, `active` and `baseline` 3,688.6 to 3,697.9 s -> 3,671.8 to 3,685.0 s, and `activeHeld` stall ratio on seeds 2, 4 and 5 1.47 to 1.54 -> 1.88 to 1.92 (bound 3); no target, stage status or verdict changed.

### Story 8.4: Generated achievement families ⚖

As a player,
I want achievement families that never run out,
So that long runs keep paying out small bonuses.

**Serves:** FR38, G1, G2.

**Acceptance Criteria:**

**Given** a family
**When** I derive threshold `n`
**Then** it is `FAMILY_BASE * FAMILY_STEP^n` for the Cash family, and other families read their own base and step from config

**Given** the Phase 1 families (total Cash earned, highest income per second, total clicks, locations conquered, rival events countered, customers served, total Shares earned)
**When** the config loads
**Then** each has its counter and constants as keys

**Given** a counter value crossing the next threshold, possibly several at once
**When** it is evaluated
**Then** every crossed threshold unlocks and pays `ACHIEVEMENT_BONUS` each

**Given** the state
**When** it is saved
**Then** only the counters and the count of unlocked thresholds per family are stored, and generated names and thresholds are recomputed on load

**Given** a very large counter
**When** thresholds are derived
**Then** the cost is bounded by the number of newly crossed thresholds, not the total

**Given** the harness
**When** it runs
**Then** the family achievement count is reported and the run passes

**As built (Story 8.4; not an acceptance criterion):** see architecture 6.7 and 9.1. Seven families are config (`families` in `data/achievements.ts`: counter, `base`, `step`, a name pool); the Cash family reads `FAMILY_BASE` and `FAMILY_STEP`, the other six are owner-decision OD2 placeholders in `FAMILY_CONSTANTS`. The state holds `familyCounts` (unlocked thresholds by family id), so `SCHEMA_VERSION` goes 3 -> 4 with `migrations[3]` (every count 0; the load's first evaluation raises each to what the saved counters have reached, paying each threshold once) and `v4.json` beside the unchanged `v1.json` to `v3.json`. The count comes from a logarithm corrected by exact compares, so the cost does not depend on the counter; events are raised for the newest 64 thresholds of a family per evaluation only. The harness reports each family's unlocked count and their total (report version 9). Post-Epic-8 fix: the base of total clicks is 1e5 (it was 1000 when built; owner decision P0 #91 Q1, narrowed on 2026-12-25 to "clicks only"), and the base of highest income per second stays 1e3 (at 1e5 as well it broke the owner's 0.5 to 1.5% band on the cost of rival events to `active`, seed 4 0.399%); v4 was unreleased so `SCHEMA_VERSION` stays 4 and `v4.json` was regenerated. The per-PR harness reaches two families (Cash earned and highest income per second) and `active` and `baseline` complete region 1 in 3,632 to 3,646 s. `settleAchievements` stops after 64 rounds.

### Story 8.5: Bulk-buy and auto-counter unlocks ⚖

As a player,
I want completing region 1 to unlock bulk-buy, and countering enough events to unlock an auto-counter,
So that late actions get easier and I can ease off clicking.

**Serves:** FR39, G1.

**Acceptance Criteria:**

**Given** Fête Worse Than Death is unlocked
**When** I open the buy amount setting
**Then** x10, x100 and max are available, and before that only x1

**Given** a buy amount
**When** I apply `{type:'buy', item, amount}`
**Then** it buys that many levels at the summed cost, `max` buys as many as I can afford in closed form, and a partial amount is not bought
**And** an amount not unlocked is rejected

**Given** a bulk purchase crossing milestones
**When** it applies
**Then** every crossed milestone counts (Story 2.4)

**Given** Not Today, Chippy needs 50 countered events (seed)
**When** the harness runs region 1 at the placeholder `EVENT_INTERVAL`
**Then** it may not unlock inside Phase 1 (Open Item 12), so these ACs use test setup to unlock it

**Given** Not Today, Chippy is unlocked and an event is active
**When** time passes
**Then** the auto-counter adds `AUTO_COUNTER_RATE * clickValue * counterStrength` of counter progress per second, earns no click income and does not use the click bucket

**Given** the auto-counter is on and the player also clicks
**When** both act
**Then** both add to the counter

**Given** the harness
**When** `active` and `baseline` run with the auto-counter enabled
**Then** the run passes

**Given** the config
**When** it loads
**Then** `AUTO_COUNTER_RATE` is a placeholder in equivalent clicks per second, tuned by the harness

**As built (Story 8.5; not an acceptance criterion):** see architecture 6.4 (Bulk buy, Auto-counter), 6.7 and 9.1. `SCHEMA_VERSION` stays 4: the payload is unchanged (the buy amount is a device setting, the unlocks are the saved `achievements`, and the auto-counter's progress is the unsaved `activeEvent.counter`). `{type:'buy', item, amount}` takes 1, 10, 100 or `max`; an amount above 1 before Fete Worse Than Death is `notUnlocked`, and Grill Master takes the same amounts. The Buy amount control shows once the loaded game holds the unlock (the shell's buy path, `buyAction`, is ready for Epic 10's buttons). The auto-counter has no switch, runs while Not Today, Chippy is held and an event is active, and ends the event at the exact time its counter fills; an offline settle drops the event, so it makes no progress while away. The harness unlocks it by a sim option (`--auto-counter`); `active` and `baseline` pass seeds 1 to 5 with it, and `AUTO_COUNTER_RATE` stays at 2. The golden report did not move.

## Epic 9: Customers, mini-game interface and Sausage Catch

Customers visit and offer rewards. The player plays Sausage Catch for the bigger reward, and the welcome-back and before-you-go claims use it. Serves G1. Carries NFR4 (WCAG 2.2.1), NFR9, UX-DR5 and UX-DR6.

**Definition of done (every story in this epic):** the Epic 1 gates, and for every story marked ⚖ a passing harness run (`make integration`). Customer type weights are a config key with values set at test design.

### Story 9.1: Customers visit and are announced

As a player,
I want customers to appear every so often and stay for a short while,
So that active play has something extra to notice.

**Serves:** FR40, G1. **WCAG:** 2.2.1, 4.1.3. Adopted 2.2.6 (Timeouts) is met because no customer or game timeout loses entered data.

**Acceptance Criteria:**

**Given** `attention` is true
**When** time passes
**Then** a customer appears about every `CUSTOMER_INTERVAL` (after the Condiment Station and Open Late modifiers), drawn from the `customers` RNG stream
**And** it stays `CUSTOMER_STAY_SECONDS` multiplied by `timeScale`

**Given** `attention` is false or the game is offline
**When** time passes
**Then** no customer appears

**Given** a customer spawns
**When** its type is chosen
**Then** it is Food critic or Bulk order by the config weights `CUSTOMER_WEIGHT_CRITIC` and `CUSTOMER_WEIGHT_BULK` (placeholders, tuned by the harness), and a `customerArrived` outbox event is raised

**Given** the state
**When** it is saved
**Then** the active customer is not saved

**Given** the UI component
**When** a customer arrives
**Then** it is a native button reachable by keyboard, announced through a polite `aria-live` region, and can be dismissed
**And** under Relaxed timing the stay time is stretched

**Given** the harness `idle` profile
**When** it runs
**Then** customers are ignored and the run passes

**Carries from the Epic 4 retro (owner-approved 2026-12-23; not an acceptance criterion):** a same-instant burst of customer and event boundaries above `MAX_BOUNDARIES_PER_STEP` fires each boundary once and carries the rest to the next step, with a test of a burst above the cap at the call's start instant. `core.step` (`src/core/state/step.ts`) throws a `StateError` when a whole cap fires and `current.time` equals `state.time`, so the story also decides whether that guard needs a same-head check (Epic 4 retro F11 left it open). Only the Epic 9 half of item 32 is carried here; the Epic 6 half is retired with Epic 6. Source: Epic 4 retro item 32.

**As built (Story 9.1; not an acceptance criterion):** see architecture 6.8 and `spec-9-1-customers-visit-and-are-announced.md`. `SCHEMA_VERSION` stays 4: the customer and the customer boundaries are never saved. The gap to the next customer is uniform in 0.5 to 1.5 times `CUSTOMER_INTERVAL` (after the Condiment Station and Open Late modifiers), from the `customers` stream, and the next spawn is never earlier than the previous customer's leave time, so a long stay cannot stack customers. The stay is `CUSTOMER_STAY_SECONDS` times the settings store's `timeScale`, read once when the customer arrives (the core takes a `timeScale` supplier), so Relaxed timing stretches it. A spawn due while `attention` is false is dropped, not delayed. WCAG 2.2.1 is met by Relaxed timing (the stay is adjustable) and Dismiss (the limit can be ended). An offline settle clears the customer and its boundaries, except that a 0 s settle keeps the customer, because no time was missed (raised as an owner question in PR #97); Move on clears them too. The same-instant burst test (Epic 4 retro item 32, OD11) failed against the old guard, so the `step` guard gained a same-head check: it throws only when the boundary left at the cap was not queued at the call's start, and a handler that reschedules itself still throws. `MAX_DEBUG_SKIP_SECONDS` went from 1e6 to 4e5 so events and customers recurring at their fastest finish inside `MAX_PENDING_PASSES`. Every bot was open to customers and served none, so no harness number moved; the golden report was regenerated for the new boundaries and no target, stage status or verdict changed.

### Story 9.2: Free customer rewards ⚖

As a player,
I want to take a customer's free reward,
So that stopping to serve them pays off.

**Serves:** FR40, G1.

**Acceptance Criteria:**

**Given** a Food critic
**When** I take the free reward
**Then** income is multiplied by the config factor for the config duration, as a timed effect that pays no currency

**Given** a Bulk order
**When** I take the free reward
**Then** Cash rises by the config number of seconds of current income

**Given** a reward is taken
**When** it resolves
**Then** the customer leaves, `customersServed` increases and the win check runs on the same revision
**And** nothing permanent is paid, tested by asserting that no Shares or Dimension field changes

**Given** the customer expires unclaimed
**When** the stay ends
**Then** nothing is paid and no counter moves

**Given** the harness `active` profile
**When** it takes free rewards (`takesFreeCustomers`)
**Then** the run passes

**As built (Story 9.2; not an acceptance criterion; owner decisions OD13 and OD14, 2026-12-25):** see architecture 6.8, GDD D30 and `spec-9-2-free-customer-rewards.md`. The new config keys are `CUSTOMER_CRITIC_FREE_MULTIPLIER` 2, `CUSTOMER_CRITIC_FREE_SECONDS` 30 and `CUSTOMER_BULK_FREE_SECONDS` 60 (`src/data/balance.ts`); taking a reward counts one customer served and `takesFreeCustomers` is set on `active`, `activeHeld`, `baseline`, `mixed` and `longAbsence` (not `idle` or `longRun`). `SCHEMA_VERSION` stays 4: `customerBoost` and its end are never saved, so a reload within the boost loses the rest of it, as it does a running event; Move on and an offline settle clear it. Market share ignores the Food critic's boost (`Derived.incomeBeforeBoost`; OD13): the first build let the boost lift share, every location's win then fell inside a critic's window, and `active` region 1 dropped to 2,070 to 2,684 s with the events cost out of its band at every retune tried. The boost raises Cash income only, and every later customer or mini-game reward keeps that rule. The Bulk order pays `incomePerSecond` (the displayed, current income) for its seconds. A second critic during a boost refreshes it instead of stacking (Story 9.5 changed this: a stronger running boost is kept, OD17). The retune was `RIVAL_LOCATION_STEP` 2 to 2.11 (OD14; accepted, with Story 9.5 to re-check the events-cost margin), which moved `active` region 1 to 3,841 to 3,874 s and `activeHeld` region 1 to 4,525 to 4,599 s, and `activeHeld` no longer unlocks Cod Almighty. Open Late was not valued by customer income in the bot and was re-owned `unassigned` in `deferred-work.md`.

### Story 9.3: Mini-game interface, host and registry

As the owner,
I want one interface that every mini-game plugs into,
So that adding a game later is one directory, one data entry and one registry line.

**Serves:** FR42. **WCAG:** 2.1.1, 2.2.1.

**Acceptance Criteria:**

**Given** the `MiniGame` type from architecture §11
**When** I implement it
**Then** it exposes `id`, `maxDurationMs`, `hint`, `init`, `step`, `isFinished` and `score`, and never reads a DOM event or wall clock

**Given** the registry
**When** it starts
**Then** it asserts `maxDurationMs <= 30000` and that each game has an unlock rule from config
**And** a game over the limit fails a test

**Given** a session
**When** it runs
**Then** its states are `idle -> playing <-> paused -> finished`
**And** the host accumulates `dtMs` and finishes the session at `maxDurationMs * timeScale` whatever `isFinished` says

**Given** the page hides or the window blurs during play
**When** the event fires
**Then** the host stops stepping and shows a "Paused" overlay with a resume button, and no time is lost

**Given** a closed or reloaded tab mid-game
**When** the game restarts
**Then** the session is gone, nothing is paid and no cooldown starts

**Given** the host in `rewards: 'none'` mode (for Phase 2's Arcade)
**When** a session ends
**Then** no claim action is offered, and a test shows the host cannot pay

**Given** the input layer
**When** pointer, keyboard or on-screen buttons are used
**Then** each maps to `GameInput`, and a scripted keyboard-only run completes any registered game

**As built (Story 9.3; not an acceptance criterion):** see architecture 11 "As built (Story 9.3)" and `spec-9-3-mini-game-interface-host-and-registry.md`. `SCHEMA_VERSION` stays 4: a session is shell memory and the core gains no state or action. The host is fixed-step (the independent review replaced a first, narrower reading of "the result does not depend on the frame rate"): it steps a game in whole slices of 50 ms, carries the remainder to the next `advance`, applies an input to the next slice that runs and keeps at most 64 inputs waiting, so one press in a 120 ms frame and in four 30 ms frames gives the same result. A session's limit is `maxDurationMs` times `timeScale`, read once when it opens (`timeScale` is now consumed by the mini-game host as well as by customers). The unlock rule (OD7) is `unlock: { kind: 'start' } | { kind: 'dimension', dimension >= 2 }` on each `minigames` entry, and the registry takes the dimension as a parameter because Phase 1 has none. `GAMES` was empty until Story 9.4, so the host's unit tests ran on a fixture game, which the debug and e2e builds open through the host check (`__SC_TEST_GAME__`, a third marker in `scripts/check-release-bundle.mjs`). The caller supplies the seed (drawing it from the `minigame` stream changes the state the core owns, so Story 9.5 made that change; spec 9.3 called that a "saved-state change", but the stream was already saved, so it needed no schema bump). `onHidden` and window `blur` pause, and the page coming back does not resume by itself. Arrows, Space, Enter and Escape always work and the letter and digit keys follow the Keyboard shortcuts setting, so a game can be completed with it off (WCAG 2.1.4). The on-screen set is Left, Right and Action. Only the 20 `configHash` lines of the golden report moved.

### Story 9.4: Sausage Catch

As a player,
I want a short catching game,
So that I can earn a bigger reward with a bit of skill.

**Serves:** FR43, G1. **WCAG:** 1.4.1, 2.1.1, 2.2.1.

**Acceptance Criteria:**

**Given** `init(seed, {timeScale})`
**When** the game runs
**Then** it lasts at most 30 s (stretched by `timeScale`) and the same seed and input script produce the same score

**Given** the Sausage Catch parameters in `data/minigames.ts`
**When** the config loads
**Then** spawn interval, burnt share, points per sausage, points lost per burnt sausage and the band `minScore` values are config keys (placeholders in the GDD, tuned by playtest, not the harness)

**Given** falling sausages
**When** I move the catcher
**Then** catching a sausage raises the score and catching a burnt one lowers it
**And** the score never goes below 0 and is monotone in sausages caught

**Given** mouse, touch or keyboard
**When** I play
**Then** all three work: pointer position, left and right actions, and an on-screen button set

**Given** the view
**When** it renders
**Then** it shows the `hint` text, burnt sausages are distinguished by shape or label and not by colour alone, and reduced motion is honoured

**Given** a scripted keyboard-only run
**When** the test executes
**Then** it completes the game and produces a score

**Given** the game
**When** I inspect it
**Then** it never knows about rewards

**As built (Story 9.4; not an acceptance criterion):** see architecture 11 "As built (Story 9.4)", GDD "Mini-games" and `spec-9-4-sausage-catch.md`. `SCHEMA_VERSION` stays 4 and the golden report did not move. The `SC_*` parameters and the band minimum scores (0, 10, 16, 22 in `src/data/minigames.ts`) were already config and were referenced, not moved. Because `minigames/` may not import `data/`, `GAMES` became `createGames(balance)`, which the shell calls with the loaded balance. The score is a running total clamped at 0 at each catch in order (`scoreAfter`), not `max(0, caught x SC_POINTS - burntCaught x SC_BURNT_PENALTY)` from counts: that form let a good catch leave a displayed 0 unchanged after a burnt one, against AC 3 ("catching a sausage raises the score"); the GDD's "never below 0" holds either way and the band minimums are unaffected. Choices the documents left open: five lanes, a 2 s fall, 36 sausages dealt in 30 s from the seed, a sausage counts if the catcher is in its lane at the landing slice, Space and the Action button centre the catcher, and `timeScale` slows the fall and the spawn gap but not the controls. A spawn gap under 50 ms (one host slice) throws a `RangeError`. Under reduced motion the fall is drawn in five jumps. Until Story 9.5 only the debug build's Mini-game host check opened the game. Whether the top band is reachable enough from the keyboard is an open owner question (Epic 9 retro, question 4).

### Story 9.5: Bigger customer rewards through the mini-game ⚖

As a player,
I want to play Sausage Catch for a customer's bigger reward,
So that skilled play pays more without being required.

**Serves:** FR41, G1.

**Acceptance Criteria:**

**Given** the bands and `resolveBand(gameId, score)` from Story 6.3
**When** Sausage Catch registers its score table
**Then** a score maps to the highest band reached, and the lowest band is returned for any non-negative score

**Given** a finished session for a customer
**When** I claim
**Then** the reward is `adEquivalent * MINIGAME_REWARD_CAP * bandFraction`
**And** the ad-equivalent is Food critic income x5 for 60 s, or Bulk order Cash of 15 minutes of income (config)

**Given** a band and a bigger reward that is a timed multiplier
**When** it is scaled
**Then** the multiplier becomes `1 + (m - 1) * MINIGAME_REWARD_CAP * bandFraction` and the duration is unchanged, a Cash lump scales linearly, and the result never falls below the customer's free reward (D18)

**Given** a customer whose bigger reward is on offer
**When** I choose it
**Then** the Sausage Catch view opens, its band feeds the claim, and closing it without finishing pays nothing and starts no cooldown

**Given** the cooldown
**When** I claim
**Then** `MINIGAME_COOLDOWN` starts, and a claim during it is rejected with the state unchanged

**Given** a customer who has already been served
**When** I claim
**Then** the claim is rejected

**Given** the harness `active` profile
**When** it takes bigger rewards with its scripted `miniGameBand`
**Then** the run passes, and the `idle` profile never takes them

**Given** any customer reward
**When** a test checks it
**Then** it pays no Shares, Dimension currency or anything permanent

**As built (Story 9.5; not an acceptance criterion; owner decisions OD6 and OD15 to OD17, 2026-12-25):** see architecture 6.8 and 11, GDD D31 and `spec-9-5-bigger-customer-rewards-through-the-mini-game.md`. `SCHEMA_VERSION` stays 4: the session lives on the unsaved `customer`, and `minigameReadyAt` and the `minigame` stream were already saved. The band never comes from the caller: `startCustomerGame` draws the seed from the `minigame` stream, `claimCustomerGame` takes `{ gameId, score }` and resolves the band itself, and only the start draws (closing unfinished leaves the stream as it was). While the game is open the stay is paused and Take, Dismiss and a second start are refused as `inSession`; closing it unfinished or finished and unclaimed pays nothing, starts no cooldown and gives the customer back the rest of its stay (OD6). Each bigger component is the larger of the scaled and the free value, so a retune cannot pay less than the free reward. A new boost never replaces a stronger running one; an equal or stronger one replaces it (OD17, GDD D30). `active`, `activeHeld` and `baseline` take the bigger reward with the band `good` (OD15; the epic's "the `active` profile" was widened so the move-on-delay pair differs only by the delay), `idle` and `longRun` never do, and `mixed` and `longAbsence` kept free rewards until Story 9.6. The bigger rewards took `active` region 1 out of the targets and the events cost out of its band, and the retune is `RIVAL_LOCATION_STEP` 2.11 to 2.45 and `EVENT_INTERVAL` 120 to 105 (`src/data/balance.ts`): about 1,500 combinations were scanned and this one passes all five seeds, with an events-cost margin of 0.09 points and `active` region 1 at 3,286 to 3,522 s, which rests on the tolerance (OD16; the owner runs `bmad-correct-course` on the region-1 targets and the events-cost band after Epic 9). `idle` region 1 moved to 9,459 to 9,612 s. The shipped `active` no longer makes its end-of-run before-you-go claim, because the cooldown a bigger reward started is still running. **Retuned after Epic 9 (post-Epic-9 balance fix, 2026-12-26, D31, D34; owner to confirm):** the bigger rewards are smaller, `CUSTOMER_BULK_BIG_SECONDS` 900 to 300 and `CUSTOMER_CRITIC_BIG_MULTIPLIER` 5 to 3.5, and `RIVAL_REGION_BASE` goes 50 to 45, so that `active` and `baseline` complete region 1 in 3,652 to 3,851 s and `idle` wins its first location in 1,711 to 1,787 s on seeds 1 to 20, all on their nominal bounds; the events cost is judged over seeds 1 to 20 (D33: mean 0.98%, worst 3.37%). `RIVAL_LOCATION_STEP` 2.45 and `EVENT_INTERVAL` 105 stay. The offer line shows up to x3 (from x4.2) and 240 s of income (from 720 s). The end-of-run before-you-go claim is made on seeds 1, 3, 4 and 5 of 1 to 5 (the cooldown is over there), which the Story 9.6 harness reading allows.

### Story 9.6: Offline claims through Sausage Catch ⚖

As a player,
I want the welcome-back x2 and the before-you-go boost to use Sausage Catch,
So that the same mini-game powers every reward route.

**Serves:** FR25, FR26, FR41, G1.

**Acceptance Criteria:**

**Given** the welcome-back offer
**When** I choose to play
**Then** Sausage Catch runs and its band replaces the stub in Story 6.3

**Given** the before-you-go boost
**When** I choose to play
**Then** the same flow replaces the stub in Story 6.4

**Given** a shared cooldown
**When** I claim one reward
**Then** `MINIGAME_COOLDOWN` applies to the others

**Given** this story is done
**When** I inspect the shipped paths
**Then** the test and debug band inputs from Epic 6 are removed from them and remain only in tests

**Given** the harness
**When** `mixed` and `longAbsence` run
**Then** they pass using scripted bands

**As built (Story 9.6; not an acceptance criterion; owner decision OD10, 2026-12-25):** see architecture 8.1 "As built (Story 9.6)", GDD D32 and `spec-9-6-offline-claims-through-sausage-catch.md`. `SCHEMA_VERSION` stays 4: the session is an unsaved `GameState` field (`offlineSession`, null on load) and `minigameReadyAt` and `beforeYouGo` keep their shape. The band actions are gone; one trio (`startOfflineGame`, `claimOfflineGame`, `endOfflineGame`) serves both routes (`welcomeBack`, `beforeYouGo`), and the claim pays by the route the session was opened for, so an x2 session cannot claim the boost. There is one session at a time over the three routes, so an offline claim cannot start the cooldown under a customer's open game. The claim refuses an offer whose Cash is 0 (`emptyOffer`, OD10). A settle clears a welcome-back session only when it makes a new welcome-back record (narrowed from "a settle clears the session", because clearing it for every settle closed the player's game when nothing had changed; raised as an owner question in PR #102). The debug panel's band input and claim buttons were removed and the Epic 6 claim tests keep their bands through `claim-by-band.testing.ts`. `mixed` takes the bigger customer reward only when a cooldown started now would end before its next absence, so its before-you-go claim is not refused; `longAbsence` takes free rewards until it has left, because it leaves at its first win and cannot foresee it. `active` still makes no end-of-run claim, since holding bigger rewards back moved region 1 by up to 156 s and pushed the events cost to 3.4% against the 1.5% band (OD16), and the claim is pinned by unit and nightly tests only. No config key moved and the golden report did not change. The nightly profiles moved sharply and are bounded only by `no-stall` (`mixed` end income 1.06 to 2.14 million per second, `longAbsence` 450,000 to 640,000), an input to the post-Epic 9 correct-course.

## Epic 10: UI shell and polish

A player can play all of region 1 in a portrait-first, keyboard-accessible interface and reach the end-of-slice screen. Serves G1 and G2. Carries FR47, FR48, UX-DR1 to UX-DR9, AR14 and NFR1, NFR2, NFR4 and NFR5. Story 10.6 is its named accessibility story (`epic-7-retro-item-62`; added by `sprint-change-proposal-2026-12-26-accessibility.md`, which renumbered the former 10.6 to 10.8 as 10.7 to 10.9).

**Definition of done (every story in this epic):** the Epic 1 gates, plus the UI checklist from `docs/standards/accessibility-web.md` completed in each PR. None of these stories change balance, so no harness run is required. The adopted-by-default AAA criteria (1.4.6, 2.1.3, 2.2.6, 2.4.12, 2.4.13, 2.5.5) apply; any set aside needs a reason recorded in the story and the PR.

### Story 10.1: Shell, layout and store hook

As a player,
I want a portrait-first screen with my stand, the rival and the share bar,
So that I can see where I stand at a glance.

**Serves:** FR47, UX-DR1, UX-DR2. **WCAG:** 1.4.10, 2.4.3, 2.4.7, 2.4.12, 2.4.13, 2.5.5, 4.1.2.

**Acceptance Criteria:**

**Given** a 320 CSS px wide viewport
**When** the app renders
**Then** it reflows with no horizontal scrolling
**And** the stand faces the rival, the share bar is across the top and the item list is below, scaling up to desktop

**Given** `useGame(selector)`
**When** a component subscribes
**Then** it re-renders only when its selected slice changes (component test), and no component holds game state

**Given** the tab bar
**When** it renders
**Then** it shows Map, Upgrades, Shares, Achievements and Settings only, with the `role="tablist"` pattern and arrow-key movement
**And** the Dimension and Arcade tabs are absent

**Given** any control
**When** I inspect it
**Then** it is a native element with an accessible name, a visible focus indicator and a target size meeting 2.5.5

**Given** reduced motion is set
**When** the shell renders
**Then** CSS animations are removed (Story 7.6)

**Given** `data/artSlots.ts`
**When** the shell renders
**Then** it lists the fixed art slots (stand per tier, rival shop per region, customer per type, map tiles) and each Phase 1 slot renders a placeholder card, so Phase 5 fills slots without a layout change

**Carries from the Epic 1 retro (proposed, for the owner to confirm; not an acceptance criterion):** the runtime has no route for a fatal error yet. Decide, with tests, how a failed step reaches the UI (the loop halts and events queued by the earlier ticks of that step are never delivered), what the player sees when boot fails (today `src/app/main.ts` leaves a blank page), and where subscriber and `onEvents` listener errors go (`main.ts` passes `console.error` as `reportError`, so they are effectively silent). Source: `_bmad-output/implementation-artifacts/deferred-work.md`, Story 1.7.

**Also carries (owner-requested 2026-12-23):** the `deferred-work.md` entries with `owner: story 10.1`, cited by summary text (`grep -n 'owner: story 10.1'`): a render error while the runtime and autosave keep running; a boot failure before mount that leaves a blank page; an import into a runtime that has halted; swallowed errors in `prepareImport`, `onFile` and `exportProps.attempt`; and the unchecked `reportError` wiring in `src/app/main.ts`. Source: Epic 7 retro item 64.

**As built (Story 10.1; not an acceptance criterion):** see architecture 7.3 "As built (Story 10.1)" and `spec-10-1-shell-layout-and-store-hook.md`. `SCHEMA_VERSION` stays 4.

### Story 10.2: Play screen, share bar and rival events

As a player,
I want to click Grill Master, buy items, watch my share and counter rival events,
So that the core loop is playable.

**Serves:** FR47, FR48, UX-DR4, UX-DR5. **WCAG:** 1.4.1, 1.4.3, 1.4.6, 4.1.3.

**Acceptance Criteria:**

**Given** the share bar
**When** it renders
**Then** it is `role="progressbar"` with `aria-valuenow` and a numeric label, and colour is never the only signal

**Given** items and Grill Master
**When** I tap or click
**Then** I click or buy through `dispatch`, with costs and levels formatted by Story 7.5
**And** a click shows feedback even when the cap ignores it

**Given** a location is won
**When** the win fires
**Then** a Move on button appears and nothing advances until I press it

**Given** an active rival event
**When** it shows
**Then** its name, effect, time left and counter progress are visible as text and a progress element, and its start and end are announced through a polite live region

**Given** a customer arrives
**When** it shows
**Then** the component from Story 9.1 renders in this screen

**Given** a Food critic boost is running
**When** the play screen shows
**Then** its multiplier and time left are visible as text, and its end is announced through a polite live region
**And** a Bulk order's serve announcement states the Cash paid, not only the seconds of income

**Given** axe runs on this screen
**When** it finishes
**Then** it reports no violations

**As built (Story 10.2; not an acceptance criterion):** see architecture 7.3 "As built (Story 10.2)" and `spec-10-2-play-screen-share-bar-and-rival-events.md`. `SCHEMA_VERSION` stays 4.

**Changed after Phase 1 (post-Phase-1 fix `share-bar-win-marker`, GDD D53, owner 2026-12-30; not an acceptance criterion of this story):** the share bar draws a line at `WIN_THRESHOLD` from config. Its label names the target until the win ("(win at 95%)", then "(won)") and rounds the figure down to 0.1, so the bar never shows the target reached before the win. The line keeps 3:1 contrast and survives forced colours. No core, save or balance change. See `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-30-share-tail.md` P1.

### Story 10.3: Tabs for Phase 1 features

As a player,
I want a tab for each system I have unlocked,
So that I can manage dividends, Shares and achievements.

**Serves:** FR47, UX-DR2, G1. **WCAG:** 1.3.1, 2.4.6, 2.4.10.

**Acceptance Criteria:**

**Given** the Map tab
**When** it opens
**Then** it lists region 1's locations with won, current and locked states in text, not colour alone

**Given** the Upgrades tab
**When** it opens
**Then** it shows each conquered location's dividend line (for example "Parish Green: £X/s"), its upgrades with the cost in seconds of the best income (issue #133), Night Shift, and a Before you go panel to claim the boost before leaving

**Given** the Shares tab
**When** it opens
**Then** it shows the Shares balance, rate and the four Franchise upgrades with level, cost and effect

**Given** the Achievements tab
**When** it opens
**Then** it lists unlocked and locked achievements, hidden ones appear only once unlocked, and the bonus total is shown
**And** a locked hidden achievement's visible text and accessible name never contain its name ("Hidden achievement"), and `core.achievements.list` stops returning that name

**Given** the Settings tab
**When** it opens
**Then** it holds the Epic 7 settings, export and import, and Copy diagnostics

**Given** each tab
**When** it renders
**Then** it has a heading and an accessible name, and axe reports no violations

**As built (Story 10.3; not an acceptance criterion):** a locked hidden achievement is listed as "Hidden achievement: locked" (so the count is visible) and takes its real name when it unlocks; the Upgrades, Shares and Night Shift entries carry Buy buttons; Settings, export, import and Copy diagnostics are in the Settings tab while a game runs (the settings section reads "Preferences" there). `SCHEMA_VERSION` stays 4. See architecture "As built (Story 10.3".

### Story 10.4: Keyboard play

As a player who does not use a pointer,
I want to play the whole game from the keyboard,
So that I can reach every part of the game.

**Serves:** FR48, UX-DR3. **WCAG:** 2.1.1, 2.1.3, 2.1.4, 2.4.3. Auto-updating numbers (2.2.2) are assessed per story: the share bar and income are essential, and motion is covered by Reduced motion.

**Acceptance Criteria:**

**Given** `ui/input/keymap.ts`
**When** I open it
**Then** it is one table: Space or Enter activates the focused control (Grill Master is focused by default on the Map tab), digits 1 to 9 buy items, and `B` cycles the buy amount once unlocked
**And** the digit and `B` shortcuts are active only while the play area has focus and can be turned off in Settings, which meets WCAG 2.1.4 (D20)

**Given** a held key
**When** it repeats
**Then** counted clicks stay at or below `CLICK_CAP` per second

**Given** Tab order
**When** I press Tab
**Then** focus follows the visual order and never lands on a hidden control

**Given** a customer, an event, a dialog or a mini-game appears
**When** I use the keyboard
**Then** I can open, act on and dismiss it, and focus returns to where it was

**Given** the keymap table
**When** a component test presses each bound key
**Then** the matching action is dispatched once, and unbound keys do nothing

**Given** a mini-game's play area has focus
**When** I press a key it handles
**Then** the shortcut handler ignores the event (`defaultPrevented`), so a game key never also buys an item or changes the buy amount

**As built (Story 10.4; not an acceptance criterion):** Grill Master is the Click Grill Master button, on the play screen above the tabs, and it takes focus once, when the shell first mounts with nothing else focused (the Map tab is open then); digit `n` buys the nth row of the Equipment list (Grill Master is row 1); the play area is the whole play screen except the tabs and their panels; a held digit or `B` acts once. The Settings hint for Keyboard shortcuts says what the keys are. `SCHEMA_VERSION` stays 4 and `sc:settings` stays at version 1. See architecture "As built (Story 10.4".

### Story 10.5: Welcome-back and end-of-slice screens

As a player,
I want a welcome-back summary and an end-of-slice screen,
So that returning and finishing both feel like moments.

**Serves:** FR14, FR25, FR26, UX-DR7, UX-DR8. **WCAG:** 2.1.2, 2.4.3, 4.1.3.

**Acceptance Criteria:**

**Given** a settle with a pending welcome-back record
**When** the game starts
**Then** a dialog shows time away, credited time, Cash and Shares earned, whether the cap was hit, and event-free share before and after, so the player sees how far the rival pulled ahead

**Given** the dialog
**When** I use it
**Then** I can play for the x2, claim the before-you-go boost or close it, by keyboard, with no focus trap

**Given** a qualifying absence that earned Shares which format to a nonzero value and earned no Cash, so there is no record
**When** the game starts
**Then** the dialog shows as a notice with the time away, the credited time, whether the cap was hit, the Shares earned, and the event-free share comparison, with no offers
**And** Close and Escape dismiss it without dispatching anything, and a reload shows no second notice (issue 152, OD6 and OD10, D60 and its follow-up)

**Given** either return dialog
**When** it is shown or announces the return
**Then** it says where to spend Shares when the current balance formats to a nonzero value
**And** when settlement dropped a rival event it names the event and gives its signed effect on departure market share and its signed Cash effect if the event changed the credit (OD10, D60 follow-up)

**Given** `endOfSlice`
**When** the final location is won
**Then** the region-complete achievement fires first and the end-of-slice screen follows
**And** the screen says Phase 1 ends here, notes that bulk-buy is now unlocked, and offers to keep playing the won location with every system running (owner decision, D17)

**Given** the end-of-slice screen
**When** I reload
**Then** it shows again and does not repeat the achievement

**As built (Story 10.5; not an acceptance criterion):** both screens are non-modal dialogs drawn before the play area and outside it (see architecture 7.3 "As built (Story 10.5)"). The welcome-back dialog reads `GameState.welcomeBack`; Close and Escape dispatch the new core action `dismissWelcomeBack`, which forfeits an unclaimed x2; `OfflineSummary` gains `boostSharesEarned`. The end-of-slice dialog follows the region-complete achievement (it waits for it), shows again on reload without the "Achievement unlocked" line, and Keep playing closes it for the session only. `SCHEMA_VERSION` stays 4: neither the welcome-back record nor the dismissal is saved. See `spec-10-5-welcome-back-and-end-of-slice-screens.md`.

**Story 11.1 update to the Phase 1 acceptance criteria and as-built note above.** The slice ends on the final win of `dimensionUnlockRegion`. Bulk-buy still unlocks with Fête Worse Than Death at 1.4. The end-of-slice dialog follows the terminal flag and offers Keep playing.

### Story 10.6: Accessibility pass

As a player who uses a screen reader, the keyboard, enlarged text or a narrow screen,
I want every Phase 1 screen to announce, move focus, reflow and time things in a way I can use,
So that I can play all of region 1.

**Serves:** FR48, NFR4, NFR5, UX-DR3, UX-DR5, UX-DR6. **WCAG:** 1.1.1, 1.3.1, 1.4.4, 1.4.10, 1.4.12, 2.1.1, 2.2.1, 2.4.3, 4.1.2, 4.1.3. Runs after Stories 10.1 to 10.5 have built the screens and before Story 10.7 adds axe to CI. Added by `sprint-change-proposal-2026-12-26-accessibility.md` (`epic-7-retro-item-62`, `epic-8-retro-item-72`, `epic-9-retro-item-78`).

**Acceptance Criteria:**

**Given** the Timing setting
**When** I open Settings
**Then** it offers Standard, Relaxed (x2) and Customers wait (D36)
**And** under Customers wait a customer stays until I serve or dismiss it, and the next customer arrives a fresh gap after that; mini-games keep the Relaxed x2 (their own time limit is essential to the game, 2.2.1 essential exception)
**And** a stored `relaxedTiming: true` reads as Relaxed after the `sc:settings` version bump; `SCHEMA_VERSION` stays 4, because the customer is never saved

**Given** a customer arrives
**When** I reach it by keyboard
**Then** the free reward (Take) is one Tab from the customer button, without opening the offer first

**Given** every live region in the app (settings notice, copy result, export and "Importing", load screens, customer, mini-game host, offline offers, rival events, achievement unlocks, Buy amount unlock)
**When** the app mounts
**Then** each region is mounted empty before its first message and uses `role="status"`; `role="alert"` wraps only error text, never a whole section; an identical consecutive message is announced again
**And** the debug e2e locators are scoped to the debug panel (a locator change, not a weaker check)

**Given** a focused control leaves the page (Dismiss, a customer expiring, a refused Play, Cancel or Replace on import, Start a new game, a claim)
**When** it goes
**Then** focus moves to the target the story's focus table names, through one shared helper, and never falls to `<body>` (an e2e case per row)
**And** a click with `detail` 0 on a mini-game button returns focus to the play area as a pointer click does

**Given** the mini-game cooldown is running
**When** a Play button shows
**Then** the wait is shown as text and referenced by `aria-describedby` before I press it

**Given** any figure shown through `format`
**When** a screen reader reads it
**Then** its accessible text reads as words (for example "1.23 times ten to the 45"), tested for each number format

**Given** each Phase 1 screen (every tab, customer, mini-game host and Sausage Catch, welcome-back, end-of-slice, load-failed and restore notice)
**When** Playwright renders it at 320 CSS px, with the 1.4.12 text-spacing overrides, and at 200% text
**Then** nothing scrolls horizontally and no text is clipped or overlaps (the Burnt label included)

**Given** Reduced motion is on
**When** any overlay or the debug panel renders outside `<main>`
**Then** it is covered too (the class sits on `document.documentElement`)

**Given** Sausage Catch
**When** I play it
**Then** a catch, a burnt catch and a miss are announced through the game's polite region, coalesced to at most one announcement a second
**And** the story and the PR record the exception for non-visual play (1.1.1, D37): the game is optional and the free reward is always offered; the keyboard-only top band is a Story 10.9 playtest item

**Given** the PR
**When** it is opened
**Then** it records a manual screen-reader pass (NVDA with Firefox, or VoiceOver with Safari) over every screen and the debug panel, with the UI checklist ticked for each screen, including the 1.4.12 and 320 px items left unticked on #73, #75, #76 and #77

**Carries (not an acceptance criterion):** the `deferred-work.md` entries with `owner: story 10.6`, cited by summary text (`grep -n 'owner: story 10.6'`), re-owned by the 2026-12-26 accessibility correct-course, and the manual screen-reader pass left over from the Story 3.3 review (T8).

**As built (Story 10.6; not an acceptance criterion):** the Timing setting is a radio group (Standard, Relaxed (x2), Customers wait) in `sc:settings` version 2; `SCHEMA_VERSION` stays 4. Take is one Tab from the customer button. Every live region is a `LiveRegion`, the focus table is `src/ui/focus.ts`, figures have spoken words, and Sausage Catch announces its play at most once a second. The manual screen-reader pass and the checklist ticks that need a human are the owner's (OD4). See `spec-10-6-accessibility-pass.md` and architecture 7.3 "As built (Story 10.6)".

### Story 10.7: End-to-end, accessibility and CI

Renumbered from 10.6 by the 2026-12-26 accessibility correct-course.

As the owner,
I want Playwright tests and axe checks in CI,
So that the UI is verified in a real browser.

**Serves:** AR14, NFR4, NFR11. **WCAG:** 2.1.1, 4.1.2.

**Acceptance Criteria:**

**Given** Playwright
**When** `make integration` runs
**Then** it runs the harness (Story 3.4) and the end-to-end suite, and fails if either fails

**Given** the e2e suite
**When** it runs
**Then** it covers boot, buy, win, Move on, save and reload, export and import, and the offline welcome-back with a faked clock

**Given** a keyboard-only test
**When** it runs
**Then** it plays a location to Move on without a pointer

**Given** `@axe-core/playwright`
**When** it runs on every tab
**Then** it reports no violations

**Given** the PR
**When** it is opened
**Then** it notes that the existing `ci.yaml` already installs Chromium for Playwright, so no workflow change is needed

**Carries from the pre-Epic-8 triage (owner-approved 2026-12-23; not an acceptance criterion):** the `deferred-work.md` entry with `owner: story 10.7`, cited by summary text: add `@axe-core/playwright` and run axe-core on the debug panel and the app (a new dependency, which the story says in its PR). The manual screen-reader pass left over from the Story 3.3 review (T8) moved to Story 10.6.

**As built (Story 10.7; not an acceptance criterion):** most of the criteria were met by the specs of Stories 10.1 to 10.6 (boot, buy, win, Move on, save and reload, export and import, the welcome-back with a faked clock, axe on the play screen and the tabs, `make integration`'s failure paths). The story added `tests/e2e/axe.spec.ts` (whole-page axe on every tab, the debug panel and Sausage Catch paused), `journey.spec.ts` (the keyboard-only journey, with a pointer-event recorder), `failures.spec.ts` (stopped game, throwing re-render, failed boot, failed load, the `reportError` hand-overs), more reflow screens, a forced-colors computed-style case, and the ESLint rule for `*.testing.ts` imports. `ci.yaml` already installs Chromium, so there is no workflow change; `SCHEMA_VERSION` stays 4. See `spec-10-7-end-to-end-accessibility-and-ci.md` and architecture 12.

### Story 10.8: Performance and bundle gates

Renumbered from 10.7 by the 2026-12-26 accessibility correct-course.

As the owner,
I want performance checked against the targets,
So that the game stays smooth on a mid-range phone.

**Serves:** NFR1, NFR2, NFR3. **ASVS:** 13.4.2, 15.2.3.

**Acceptance Criteria:**

**Given** a Playwright performance run with 4x CPU throttle and the Chrome "Slow 4G" network profile (a stricter proxy than the 4G target)
**When** a 10-minute active session plays
**Then** frame intervals are sampled with `requestAnimationFrame`, and at least 95% are 20 ms or less, and first load completes within 3 s (D14)

**Given** the production build
**When** `make lint` runs
**Then** it fails if the web bundle exceeds the config limit in gzip

**Given** an 8-hour offline catch-up
**When** it runs in the browser
**Then** it finishes within the catch-up target (also tested in Story 6.1)

**Given** the owner's reference phone, an iPhone SE (3rd generation) running Safari
**When** the owner runs the checklist
**Then** the 10-minute session, frame rate and cold load on mobile data are checked by hand and the proxy throttle is recalibrated
**And** the checklist also covers Safari-specific behaviour: `localStorage` saves survive a reload, the tab returning from the background is settled correctly, and no WebKit-only layout break appears at 320 CSS px

**As built (Story 10.8; not an acceptance criterion):** `npm run perf` (not part of `npm run test:e2e` or the per-PR checks, OD5) plays the production build for 10 minutes under 4x CPU and the DevTools Slow 4G profile and writes `reports/perf.json` and `perf.md`; the pass rule is the verdict maths in `tests/perf/frame-stats.ts` (at least 95% of `requestAnimationFrame` intervals at 20 ms or less; every one of three cold loads and the session's own load within 3,000 ms; the 8 hour catch-up under 1 s under the same CPU throttle; the run also fails on a hidden page, an overflowed frame buffer, a driver that played under half the session or never bought, opened a tab or opened Sausage Catch, a load under the throttle's latency, and the sampler floor of 30 frames a second, which does not bound the time share; owner to confirm, see the spec). `make lint` fails over 150,000 bytes of gzip across every script and stylesheet (`scripts/bundle-budget.json`). The 8 hour browser case is `tests/e2e/catch-up.spec.ts`. The iPhone SE checklist is in the spec, unticked: it is the owner's (OD4). `SCHEMA_VERSION` stays 4. See `spec-10-8-performance-and-bundle-gates.md` and architecture 7.4 "As built (Story 10.8)".

### Story 10.9: Phase 1 exit verification

Renumbered from 10.8 by the 2026-12-26 accessibility correct-course.

As the owner,
I want a checked exit for Phase 1,
So that I know whether the loop is fun before Phase 2 starts.

**Serves:** G1, G2, NFR9, NFR10. Covers the phase map's exit criteria.

**Acceptance Criteria:**

**Given** `make integration`
**When** it runs for `idle`, `active` and `baseline` on seeds 1 to 5
**Then** it passes the first location win, first region complete, stall detection and dividend band targets on their nominal bounds, with no `pass (tolerance)` unless the owner has recorded an exception (D35)

**Given** the events-cost unit test and the nightly run
**When** they run at exit
**Then** the events cost meets D33 (mean 0.5 to 1.5% over seeds 1 to 20, no seed above 4%) and `mixed` and `longAbsence` are inside their regression bands

**Given** CI
**When** it runs
**Then** all unit and end-to-end tests pass, and the save round-trip and migration tests pass

**Given** a playthrough checklist in the PR
**When** the owner completes a full internal playthrough of region 1
**Then** each tab and each Phase 1 feature has a tick, with notes on pacing
**And** the checklist includes a keyboard-only Sausage Catch run (arrow keys only), with a note on whether the top band is reachable (D37; Story 9.4 review question 1)

**Given** behaviour changed during the phase
**When** this story is done
**Then** the GDD, architecture and epic files are updated in the same PR

**Carries from the pre-Epic-8 triage (owner-approved 2026-12-23; not an acceptance criterion):** the `deferred-work.md` entries with `owner: story 10.9`, cited by summary text: revisit the Float in the Till design (one level wins the next location on arrival) in the playthrough; and judge the pacing of the `mixed` offline profile (it finishes region 1 well ahead of `active`).

**Given** `make integration` on seeds 1 to 5
**When** it runs at exit
**Then** `move-on-delay` passes and no stage marked `requiredAtPhase1Exit` is `not-yet-available` (H-1)

**Given** the cited ASVS and WCAG IDs
**When** this story is done
**Then** they are checked against ASVS 5.0.0 and WCAG 2.2 (Open Item 11)

**Given** the deferred open items (placeholder balance targets, the test phone and Open Items 9 to 14)
**When** this story is done
**Then** they are listed for the owner

**As built (Story 10.9; not an acceptance criterion):** the exit report is `_bmad-output/implementation-artifacts/phase-1-exit-report.md` (verdicts with numbers, the ASVS and WCAG check, the owner list, and the playthrough checklist, unticked, OD4). On the shipped config `idle`, `active` and `baseline` pass every target on nominal bounds on seeds 1 to 5 with no `pass (tolerance)`, `move-on-delay` passes and no required stage is `not-yet-available` (`src/sim/phase-1-exit.test.ts`, which reads the CI profile set as a `--phase-exit` run); the events cost is 0.98% on average and 3.37% at worst over seeds 1 to 20 (D33); `mixed` and `longAbsence` are inside their bands. No constant moved and `SCHEMA_VERSION` stays 4. The playthrough, the keyboard-only Sausage Catch run, the Float in the Till revisit and the `mixed` pacing judgement are the owner's.

---

# Phase 2: Through the first dimension

Stories for Epics 11 to 16, written on 2026-12-31 under the same rules as Phase 1: the GDD (v0.5) is the requirements document, the phase map fixes scope and the exit, every acceptance criterion is testable, core-logic stories include unit tests, every story marked ⚖ includes a passing harness run in its definition of done, and criteria name tunables by config key.

**Definition of done (every Phase 2 story), on top of the Epic 1 gates:**
- Story 11.2 adds the `--phase 2` run to `make integration`. From then on, a story marked ⚖ needs a passing run of both the `--phase 1` and the `--phase 2` profiles.
- A golden report or comparison fixture that moves is listed in the PR, with what moved and why. A test bound that moves is listed with its before and after values (`AGENTS.md`).
- Balance ownership (D34): a story tunes only the constants it adds, such as a feature's reward sizes, durations, rates or prices. The rival and event knobs and the economy-wide curve (`ITEM_COST_GROWTH` and the milestone multipliers) change only by owner decision, proposed with before and after numbers over seeds 1 to 20. If a feature cannot fit at a size its GDD section still recognises, the story stops and asks the owner.
- A story that changes what a save holds, or what a saved value may be, states its `SCHEMA_VERSION` decision with the reason (AR20, `AGENTS.md`).
- The spec, when frozen, names the test that checks each acceptance criterion. The story also reads the `deferred-work.md` entries it owns before it starts, and the AR26 watch if it grows `apply.ts` or `main.ts`.
- A story that cites an ASVS or WCAG ID not cited before checks it against the ASVS 5.0.0 or WCAG 2.2 text as it is written (Open Item 11).

## Epic 11: Regions 2 and 3 (P2-E1)

A player who wins region 1 tiers up to the Stand on the High Street and then to the Van on the Seaside Promenade. Items 5 to 8 and their signature effects come with them, along with the region achievements and the next milestone in the item list. The harness runs the Phase 2 config through region 3. Serves G1 and G2. Carries AR24, NFR18 (tier-up dialog), NFR25 (the clamp) and UX-DR11, UX-DR17 and UX-DR18.

**Definition of done (every story in this epic):** the Phase 2 definition of done above. Phase 2 test design (`bmad-testarch-test-design`) has set the target bounds, profiles and seeds before Story 11.2 adds a target (PRD open question 3). Until Epic 12, the final location of `dimensionUnlockRegion` ends the slice as region 1's did in Phase 1.

### Story 11.1: Tier-up into regions 2 and 3 ⚖

As a player,
I want winning a region's last location to move my business up a tier into the next region,
So that the game carries on past the Village Fête.

**Serves:** FR49, FR50, FR52 (the core move), FR53, NFR22, G1. **ASVS:** 1.5.2, 2.2.3.

**Acceptance Criteria:**

**Given** the config
**When** it loads
**Then** it has `dimensionUnlockRegion`, set to 3 in the shipped config (region numbers counted from 1, as in the GDD), validated to lie between 1 and the number of regions
**And** regions 2 and 3 carry the GDD's names and ids, High Street (Stand) and Seaside Promenade (Van), with the location and Batterside branch names of the GDD tables, replacing the "Market Town" and "Seaside" names in `src/data/regions.ts`
**And** their rival bases follow `RIVAL_REGION_STEP` and `RIVAL_LOCATION_STEP`, and the three rival events run in every region with no per-region values

**Given** a win at the final location of a region before `dimensionUnlockRegion`
**When** it happens
**Then** it works as any win: Move on appears and waits for the player, and the region-complete achievement event is raised for that region

**Given** Move on from that final location
**When** the player confirms it
**Then** the departure is recorded as for any location (dominance from peak share and time held), the player arrives at the next region's first location, and the business tier rises (Cart to Stand, Stand to Van)
**And** no tier income multiplier is applied, and the next region's locations pay Shares grown by `SHARES_TIER_GROWTH`

**Given** the items of regions 2 and 3
**When** the player has reached a region in the current dimension
**Then** that region's items (Onion Fryer and Loyalty Card Scheme at region 2, Deckchair Delivery and Pier Pavilion Hatch at region 3) are buyable, with their base cost and output from config, and stay buyable at every later location of the dimension
**And** before that region is reached they are not shown as buyable and cannot be bought (a buy action for one is refused by the core)

**Given** a win at the final location of `dimensionUnlockRegion`
**When** it happens
**Then** the slice ends there as region 1's did in Phase 1: the location is conquered at the win, Move on is unavailable and the end-of-slice dialog opens

**Given** Fête Worse Than Death
**When** region 1's final location is won
**Then** it is earned and bulk-buy unlocks, now keyed to that win and not to the end-of-slice flag
**And** a save that earned it at Phase 1's end of slice keeps it

**Given** a Phase 1 save that ended the slice at 1.4
**When** it loads in this build
**Then** Move on is available, and that departure re-scores 1.4's conquered record (peak share and time held since the win) instead of adding a second record
**And** the story states its `SCHEMA_VERSION` decision for the changed meaning of the saved end-of-slice flag, and a migration test loads each released save fixture (v1 to v4) that holds it

**Given** `make integration`
**When** the `--phase 1` profiles run on this config
**Then** each run ends at region 1's final win, as before, and every Phase 1 target still passes on its nominal bounds

### Story 11.2: Phase 2 harness run and the regions 2 and 3 targets ⚖

As the owner,
I want the harness to play the Phase 2 config through region 3 and check its pacing,
So that I know regions 2 and 3 neither stall nor drag before the dimension is built on them.

**Serves:** FR77, FR79 (regions 2 and 3 targets and the Night Shift reading), AR24, NFR10, G2.

**Acceptance Criteria:**

**Given** `npm run sim -- --phase 2`
**When** it runs
**Then** it selects `src/data/targets/phase2.ts` and the shipped config, and runs each profile until the final location of `dimensionUnlockRegion` is won (the Ascend unlock from Epic 12)
**And** an unknown phase is refused with a message and exit code 2, as Phase 1's bad arguments are

**Given** the Phase 2 report
**When** a run finishes
**Then** it gives the time to each location win, each region and the end of the dimension on both the wall clock and the game clock
**And** a report field added or renamed bumps the report version and refreshes the comparison fixture (`tests/fixtures/reports/`), listed in the PR

**Given** `idle`, `active` and `baseline` on the Phase 2 seeds
**When** the targets are checked
**Then** no location or region of regions 2 and 3 breaks the stall rule (`STALL_RATIO` against the previous comparable stage)
**And** `idle` wins every location of regions 2 and 3 within `LOCATION_MAX_SECONDS`
**And** the dividend share holds inside the dividend band in the middle locations of regions 2 and 3

**Given** the report-only readings
**When** a `--phase 2` run of `baseline` or `mixed` finishes
**Then** the report shows the time of its first Night Shift purchase, or that it never bought one, with no pass or fail

**Given** `make integration`
**When** it runs
**Then** it runs the `--phase 2` profiles that test design chose, through `scripts/ci-sim-args.mjs`, beside the unchanged `--phase 1` run, and fails on a Phase 2 target failure
**And** a target that fails on the shipped values is reported to the owner with the numbers over seeds 1 to 20 and options. The story does not move a rival, event or economy-wide knob itself (D34), and may tune only items 5 to 8's base cost and output

**Carries from `deferred-work.md` (not an acceptance criterion):** the entry owned by this story, cited by summary text: Night Shift reachability, decided as a report-only reading.

### Story 11.3: Item 5 to 8 signature effects and the offline-rate clamp ⚖

As a player,
I want items 5 to 8 to have their own level-1000 signature effects,
So that pushing each new item to 1000 is worth it.

**Serves:** FR51, FR65 (the clamp), NFR25, G1, G2.

**Acceptance Criteria:**

**Given** the Onion Fryer at level 1000 at the current location
**When** milestone multipliers are derived
**Then** every item's Small milestones use `SIG_ONION_SMALL` in place of `MILESTONE_SMALL`, and only the highest tier still applies at a level

**Given** the Loyalty Card Scheme at level 1000
**When** dividend income is derived
**Then** the summed dividend line is multiplied by `SIG_LOYALTY_DIVIDEND`, and the dividend percentages still add and never multiply

**Given** an absence that starts with the Deckchair Delivery at level 1000
**When** it is settled
**Then** `SIG_DECKCHAIR_OFFLINE` is added to that absence's offline rate

**Given** the Pier Pavilion Hatch at level 1000 at the current location
**When** the Shares rate is derived
**Then** it is multiplied by `SIG_PIER_SHARES`, and the effect ends at Move on with the item's levels

**Given** the effective offline rate (the base rate, Night Shift, the before-you-go boost and the Deckchair Delivery signature)
**When** `derive` computes it
**Then** it is clamped at `OFFLINE_RATE_MAX`, and a unit test with every source at its maximum shows the rate never exceeds it
**And** the clamp replaces Story 6.5's config rule that kept the sum at 1 or less, and the GDD and architecture 8.1 say so

**Given** each signature
**When** its unit test runs
**Then** it reaches level 1000 by test setup and checks the effect, and a second test shows the effect is absent at level 999

**Given** the harness
**When** these effects ship
**Then** the bot's payback rule values them as it values Phase 1's signatures, and the `--phase 1` and `--phase 2` runs pass

### Story 11.4: Tier-up dialog and the nine-row item list

As a player,
I want a tier-up to tell me what changed and to reach every item from the keyboard,
So that I know what the new region offers and can play it without a pointer.

**Serves:** FR52 (dialog), FR48, NFR18, UX-DR11, UX-DR18, G1. **WCAG:** 2.1.1, 2.4.3, 3.2.5, 4.1.3.

**Acceptance Criteria:**

**Given** Move on from a region's final location before `dimensionUnlockRegion`
**When** the player arrives in the next region
**Then** a tier-up dialog names the new tier, the new items and the Batterside branch the player now faces
**And** at region 1's tier-up it also says that bulk-buy is unlocked

**Given** the tier-up dialog
**When** it opens
**Then** its text is announced through the live region, it is reachable by keyboard and it is non-modal: Tab and Escape never trap focus, like Phase 1's end-of-slice dialog

**Given** region 3
**When** the item list shows Grill Master and items 1 to 8
**Then** the digit keys 1 to 9 buy each of the nine rows in list order, under the existing shortcut rules (play area focused, shortcuts on)

**Given** the 320 px portrait layout
**When** region 3's nine rows are shown
**Then** nothing is clipped and no horizontal scroll appears (Playwright at 320 px)

**Given** the fixed art slots
**When** the shell renders regions 2 and 3
**Then** the Stand and Van, and the region 2 and 3 rival shops and map tiles, are drawn as labelled slots (GDD Art Style), and no layout moves when one is filled

**Given** axe
**When** it runs on the Map tab with the tier-up dialog open
**Then** it reports no violations

### Story 11.5: Next milestone in the item list

As a player,
I want each item to show its next milestone and what it will multiply by,
So that I can see what a few more levels will give me.

**Serves:** FR55, UX-DR17, G1. **WCAG:** 1.3.1, 4.1.2.

**Acceptance Criteria:**

**Given** an item or Grill Master row
**When** it renders
**Then** it shows the next milestone level above the current level and that milestone's multiplier, read from the milestone config (`MILESTONE_SMALL`, `MILESTONE_BIG`, the huge tier, and `SIG_ONION_SMALL` when the Onion Fryer signature is active)

**Given** a level that crosses a milestone
**When** the row updates
**Then** it shows the following milestone

**Given** the row's accessible name
**When** a screen reader reads it
**Then** the next milestone and its multiplier are part of the text, not shown by colour or icon alone

**Given** the economy
**When** this story ships
**Then** no balance value changes, and the harness report is unchanged

**Carries from `deferred-work.md` (not an acceptance criterion):** the entry owned by this story, cited by summary text: show the next milestone in the item list (option 1).

### Story 11.6: Region achievements ⚖

As a player,
I want achievements for reaching the new tiers and for a fast Fish Friday counter,
So that regions 2 and 3 have their own goals.

**Serves:** FR54, FR36, G1.

**Acceptance Criteria:**

**Given** the tier-up into region 2
**When** the player arrives
**Then** Stand Up Comic is earned, and By the Seaside at the tier-up into region 3

**Given** a Fish Friday rush
**When** the player counters it within `HAND_MADE_THRESHOLDS.fryDayFeelingSeconds` of its start, measured on the game clock
**Then** Fry Day Feeling is earned, and an auto-countered or uncountered rush does not earn it

**Given** Thousand Island
**When** any of items 5 to 8 first reaches level 1000
**Then** that item's Thousand Island achievement is earned, as for items 1 to 4

**Given** each new achievement
**When** it is earned
**Then** it pays `ACHIEVEMENT_BONUS` and survives Move on, and its id is appended so no earlier id moves
**And** the story states its `SCHEMA_VERSION` decision for the new ids

**Given** the Achievements tab
**When** it renders
**Then** the new achievements appear with their conditions

**Carries from `deferred-work.md` (not an acceptance criterion):** the entry owned by this story, cited by summary text: Thousand Island covers items 5 to 8.

## Epic 12: Dimension prestige (P2-E2)

A player who wins region 3's final location can Ascend: they see the payout, confirm, collect Dimension currency and start dimension 2 at region 1, keeping their achievements and lifetime counts. The bot Ascends, and the nightly run measures the first dimension. Serves G1 and G2. Carries AR20, AR21, AR22, AR25, NFR16, NFR18, NFR19, NFR20, NFR22 and UX-DR10 (Dimension tab), UX-DR12 and UX-DR13.

**Definition of done (every story in this epic):** the Phase 2 definition of done. Until Epic 13, confirming an Ascend performs it and dimension 2 has no twist. Until Epic 14, Dimension currency is earned and shown but has nothing to buy.

### Story 12.1: Dimension state and the live payout ⚖

As a player,
I want winning region 3's final location to complete the dimension and show what an Ascend would pay,
So that I can see the reward for going on.

**Serves:** FR56 (core), FR59, FR60 (dimension number, import preview), AR20, AR22, NFR20, NFR22, G1, G2. **ASVS:** 1.5.2, 2.2.1, 2.2.3.

**Acceptance Criteria:**

**Given** a win at the final location of `dimensionUnlockRegion`
**When** it happens
**Then** the location is recorded as conquered at the win, Move on stays unavailable, every system keeps running, and the state records that Ascend is unlocked in place of the end of the slice

**Given** Shares earned during a dimension
**When** they are credited online or offline
**Then** `sharesEarnedThisDimension` rises by the Shares paid by conquered locations only, and a Share from any other source never counts

**Given** the live payout
**When** it is derived
**Then** it is `floor(DIM_SCALE * (sharesEarnedThisDimension / DIM_REFERENCE)^DIM_EXPONENT)` Dimension currency, as a `Big`, rising as Shares are earned while the player stays

**Given** a new game
**When** it starts
**Then** the dimension number is 1, Dimension currency is 0 and there is no twist

**Given** the save payload
**When** this story ships
**Then** it holds the `dimension` group (dimension number, twist, Dimension currency) and `sharesEarnedThisDimension`. `SCHEMA_VERSION` bumps with a migration step that sets each new field's default (dimension 1, no twist, 0 currency, and Shares earned rebuilt or set to 0 as the spec decides, with the reason), and the new version's fixture comes from `npm run fixture:save`

**Given** an imported save
**When** it is validated
**Then** a dimension number that is not a whole number of 1 or more, a twist other than none, a Dimension currency that is not finite or is negative, or a negative or non-finite `sharesEarnedThisDimension` rejects the whole import with a message naming the field

**Given** the import preview
**When** it shows a save
**Then** it reads the saved dimension number instead of the "Dimension 1" constant in `app/transfer.ts`

**Given** the Phase 2 harness
**When** a run reaches the Ascend unlock
**Then** the report gives the payout at the unlock, and the `--phase 1` and `--phase 2` runs pass

**Carries from `deferred-work.md` (not an acceptance criterion):** the entry owned by this story, cited by summary text: the payload groups not yet saved (the `dimension` group; the permanent-tree levels follow in Story 14.1).

### Story 12.2: Ascend resets the dimension and keeps the rest ⚖

As a player,
I want an Ascend to start a new dimension from region 1 while keeping my currency, achievements and lifetime counts,
So that each dimension is a fresh run with a lasting reward.

**Serves:** FR57 (core action), FR58, FR61, AR21, AR25, G1. **ASVS:** 2.3.1.

**Acceptance Criteria:**

**Given** `core.apply(state, { type: 'ascend' })`
**When** Ascend is unlocked and no reward-route mini-game session is open
**Then** Dimension currency rises by the live payout, the dimension number rises by one, and the player is at region 1, location 1 with `START_CASH`

**Given** an Ascend
**When** it applies
**Then** it resets the world map, the conquered list, dividend levels, Shares, `sharesEarnedThisDimension`, the Franchise tree, Cash, items and their region unlocks, Grill Master, Night Shift levels and the twist
**And** it clears the active event, customer, timed boosts and click tokens, as Move on does, and an unclaimed welcome-back record
**And** it keeps Dimension currency, achievements, the mini-game cooldown, a waiting before-you-go boost and settings

**Given** the reset
**When** a test lists every saved field
**Then** each field is either wiped by the Ascend (listed in `DIMENSION_SCOPE_KEYS` or wiped beside it) or kept, and the test fails on a field in neither list

**Given** achievement progress
**When** an Ascend clears the lists it was read from
**Then** the counters and family counts (locations conquered, customers served, events countered and the rest) do not fall, and Dividend Day's location count is read from a lifetime count, not the cleared list
**And** the story states its `SCHEMA_VERSION` decision for any lifetime count it adds

**Given** Ascend is not unlocked, or a reward-route session is open
**When** `ascend` is applied
**Then** the core refuses it and the state is unchanged (steps in order, ASVS 2.3.1)

**Given** the rival
**When** dimension 2 starts
**Then** its curves are the same as dimension 1's: nothing scales by dimension (D41)

**Given** the runtime
**When** the player Ascends
**Then** the game saves before the Ascend, as before Move on and import

**Carries from `deferred-work.md` (not an acceptance criterion):** the entries owned by this story, cited by summary text: Franchise levels wiped with Shares; `DIMENSION_SCOPE_KEYS` lists only Night Shift; a monotonic count for conquered locations; `familyCounts` kept at the reset.

### Story 12.3: Dividend price on the dimension's peak income ⚖

As a player,
I want dividend upgrades in a new dimension priced on that dimension's income,
So that an Ascend does not leave them priced on my best income from the last one.

**Serves:** FR62, FR18, G1, G2.

**Acceptance Criteria:**

**Given** a dividend upgrade
**When** its price is derived
**Then** it is `DIVIDEND_UPGRADE_SECONDS * DIVIDEND_UPGRADE_GROWTH^level` seconds of the higher of the current income and the highest income reached in the current dimension

**Given** an Ascend
**When** it applies
**Then** the dimension's peak income resets, and the lifetime highest income stays for its achievement family

**Given** a save from before this story
**When** it loads
**Then** the dimension's peak starts at the saved lifetime peak, and the story states its `SCHEMA_VERSION` decision for the new field

**Given** a unit test
**When** a state with a high lifetime peak Ascends
**Then** dimension 2's first dividend upgrade costs seconds of dimension 2's income, not of the lifetime peak

**Carries from `deferred-work.md` (not an acceptance criterion):** the entry owned by this story, cited by summary text: the per-dimension peak income for the dividend price.

### Story 12.4: Ascend in the harness and the first-dimension target ⚖

As the owner,
I want the bot to Ascend and the nightly run to time the first dimension,
So that I know whether the first dimension takes one to two days of real time.

**Serves:** FR78 (Ascend), FR79 (first dimension), FR77, NFR10, G2.

**Acceptance Criteria:**

**Given** a Phase 2 profile
**When** the Ascend unlocks
**Then** the bot Ascends after the profile's configurable Ascend delay (0 by default), and the run can continue through dimension 2's region 1

**Given** `npm run sim:nightly`
**When** it runs
**Then** it runs `mixed` on the Phase 2 config through `scripts/nightly-sim.mjs`, and fails unless the wall-clock time to the Ascend unlock is 86,400 to 172,800 s on every seed test design chose (M5)
**And** the `mixed` and `longAbsence` regression bands are re-set by test design for the Phase 2 config, reading end income before events

**Given** a `--phase 2` run that continues past the Ascend
**When** it finishes dimension 2's region 1
**Then** the report gives dimension 2's region-1 time beside dimension 1's, as a report-only reading

**Given** C2
**When** the nightly `mixed` run finishes
**Then** the report's offline section gives offline Cash as a share of all Cash earned up to the Ascend unlock, with no pass or fail

**Given** a first-dimension result outside its band
**When** the story ends
**Then** the owner gets the numbers over seeds 1 to 20 and options, and no rival, event or economy-wide knob moves without the owner's decision (D34)

**Carries from `deferred-work.md` (not an acceptance criterion):** the entry owned by this story, cited by summary text: the nightly bands re-set by test design, reading end income before events.

### Story 12.5: Dimension-complete dialog, Dimension tab and Ascend confirmation

As a player,
I want to be told the dimension is complete and to confirm an Ascend knowing what I lose and keep,
So that I never erase a dimension by accident.

**Serves:** FR56 (dialog), FR57 (UI), FR60 (tab), NFR16, NFR18, NFR19, UX-DR10, UX-DR12, UX-DR13, G1. **WCAG:** 2.1.1, 2.4.3, 3.2.5, 3.3.4, 3.3.6, 4.1.3.

**Acceptance Criteria:**

**Given** the win at the final location of `dimensionUnlockRegion`
**When** it happens
**Then** a dimension-complete dialog replaces the end-of-slice dialog. It frames Ascend as the business selling up and moving to a new dimension with a large bonus, holds the Ascend button with the live payout, and offers to keep playing
**And** it is announced through the live region, reachable by keyboard and non-modal

**Given** the first Ascend unlock
**When** it happens
**Then** a Dimension tab appears and stays from then on, holding Ascend with its live payout, the dimension number and the current twist ("none" in dimension 1)

**Given** Ascend
**When** the player presses it
**Then** a confirmation lists what resets, what is kept and the payout, and warns when an unclaimed welcome-back x2 will be lost
**And** confirming performs the Ascend, and Cancel or Escape changes nothing and returns focus to Ascend

**Given** a reward-route mini-game session is open
**When** the player looks at Ascend
**Then** it is disabled and says why

**Given** a Playwright run with a save at the Ascend unlock
**When** the player Ascends by keyboard only
**Then** the game shows dimension 2, region 1, location 1, and the Dimension currency shown equals the payout confirmed

**Given** axe
**When** it runs on the Dimension tab, the dimension-complete dialog and the confirmation
**Then** it reports no violations

### Story 12.6: Sell Up and Ship Out and the dimensions-completed family ⚖

As a player,
I want achievements for Ascending,
So that completing dimensions keeps paying.

**Serves:** FR63, FR36, FR38, G1.

**Acceptance Criteria:**

**Given** the first Ascend
**When** it applies
**Then** Sell Up and Ship Out is earned and pays `ACHIEVEMENT_BONUS`

**Given** the dimensions-completed family
**When** the count of completed dimensions reaches `FAMILY_DIM_BASE * FAMILY_DIM_STEP^n`
**Then** achievement `n` of the family is earned, and the count is lifetime

**Given** the new ids
**When** they are added
**Then** they are appended so no earlier id moves, and the story states its `SCHEMA_VERSION` decision

**Given** the Achievements tab
**When** it renders
**Then** Sell Up and Ship Out and the family's next threshold appear

## Epic 13: Twists (P2-E4)

At each Ascend the player picks Vegan or Cut-throat, and the next dimension plays with that twist's numbers. Serves G1 and G2. Carries AR18, NFR17, NFR20 (the twist id) and UX-DR14.

**Definition of done (every story in this epic):** the Phase 2 definition of done. A twist adds no mechanic: it is a set of multipliers read through `derive`, so the harness models it. Until Story 13.2, the Ascend confirmation passes the first twist in `data/twists.ts`, so Story 13.1's required twist keeps Story 12.5's Ascend and its tests working; Story 13.2 replaces it with the dialog (implementation readiness 2026-12-31).

### Story 13.1: Vegan and Cut-throat twists ⚖

As a player,
I want each dimension after the first to carry a twist that changes its numbers,
So that the second run does not play like the first.

**Serves:** FR68, AR18, NFR20, G1, G2. **ASVS:** 1.5.2, 2.2.1.

**Acceptance Criteria:**

**Given** `src/data/twists.ts`
**When** the config loads
**Then** it lists Vegan (`TWIST_VEGAN_ITEM_COST`, `TWIST_VEGAN_CUSTOMER_FREQUENCY`) and Cut-throat (`TWIST_CUTTHROAT_RIVAL_GROWTH`, `TWIST_CUTTHROAT_SHARES`), each with an id, a name, a one-line premise and its multipliers, validated as positive and finite

**Given** a Vegan dimension
**When** prices and customers are derived
**Then** item and Grill Master costs are multiplied by `TWIST_VEGAN_ITEM_COST`, and dividend upgrades and Night Shift are not
**And** `CUSTOMER_INTERVAL` is divided by `TWIST_VEGAN_CUSTOMER_FREQUENCY`

**Given** a Cut-throat dimension
**When** the rival and Shares are derived
**Then** `RIVAL_GROWTH` is multiplied by `TWIST_CUTTHROAT_RIVAL_GROWTH` and the Shares rate by `TWIST_CUTTHROAT_SHARES`, which stacks with the Pier Pavilion Hatch signature

**Given** `core.apply(state, { type: 'ascend', twist })`
**When** it applies
**Then** a known twist id is required and saved as the new dimension's twist, and an unknown or missing id is refused with the state unchanged
**And** dimension 1 still has no twist, and a twist lasts until the next Ascend

**Given** an imported save
**When** it is validated
**Then** a twist that is not none or a known id rejects the whole import, and a twist saved in dimension 1 is rejected too

**Given** the Dimension tab
**When** it renders
**Then** it shows the current twist's name and multipliers

**Given** a unit test for each twist
**When** it compares a twisted state with the same state untwisted
**Then** each multiplier, and only those multipliers, differs by its config value

### Story 13.2: Twist choice dialog

As a player,
I want to pick the next dimension's twist as part of the Ascend,
So that I choose the challenge I take on.

**Serves:** FR69, FR57 (the twist step), NFR17, UX-DR14, G1. **WCAG:** 1.4.1, 2.1.1, 2.4.3, 3.3.4.

**Acceptance Criteria:**

**Given** the Ascend confirmation
**When** the player confirms
**Then** a modal twist-choice dialog opens with focus moved into it, offering both twists and no "no twist" option

**Given** each twist card
**When** it renders
**Then** it opens with the twist's premise, then states its multipliers in plain words with the numbers read from config, not by colour or icon alone

**Given** the twist dialog
**When** the player picks a twist
**Then** that pick performs the Ascend with that twist

**Given** the twist dialog
**When** the player cancels it with Cancel or Escape
**Then** nothing changes and focus returns to Ascend

**Given** a Playwright run by keyboard only
**When** the player Ascends and picks Cut-throat
**Then** the Dimension tab shows dimension 2 with Cut-throat, and axe reports no violations on the dialog

### Story 13.3: Twists in the harness ⚖

As the owner,
I want the harness to play each twist through dimension 2's region 1,
So that I know neither twist stalls and can see how much each is felt.

**Serves:** FR78 (twist), FR79 (each twist's stall rule; dimension 2's region-1 time per twist), NFR10, G2.

**Acceptance Criteria:**

**Given** a Phase 2 profile
**When** the bot Ascends
**Then** it takes the profile's configured twist, and a run can name either twist

**Given** each twist
**When** `active` runs through dimension 2's region 1 on the Phase 2 seeds
**Then** no stage breaks the stall rule

**Given** the report
**When** a run passes dimension 2's region 1
**Then** it gives that region's time for each twist beside dimension 1's, report-only (GDD open item 6: whether Cut-throat is felt)

**Given** `make integration`
**When** it runs
**Then** it covers each twist as test design chose, and passes

## Epic 14: Permanent tree and Auto-buy (P2-E3)

A player spends Dimension currency on Brand Recognition, Sleeping Partner, Long Weekend and Auto-buy, which carry from one dimension to the next, and sees the dimension milestones. The tree's prices are tuned so dimension 2's region 1 is faster than dimension 1's. Serves G1 and G2. Carries AR19, AR20 (tree levels, the Auto-buy switch), NFR20, NFR24, NFR25 and UX-DR10 (tree and milestones) and UX-DR15.

**Definition of done (every story in this epic):** the Phase 2 definition of done. The tree's own constants (`PT_MAX_LEVEL`, `PT_PRICE_BASE`, `PT_PRICE_GROWTH`, `PT_BRAND_MULTIPLIER`, `PT_SLEEPING_RATE_STEP`, `PT_LONG_WEEKEND_HOURS`) are this epic's to tune. The owner approves their values in Story 14.4's PR (PRD open question 5).

### Story 14.1: Permanent tree: Brand Recognition, Sleeping Partner and Long Weekend ⚖

As a player,
I want to spend Dimension currency on upgrades that never reset,
So that each Ascend makes the next dimension faster.

**Serves:** FR64, FR65 (tree sources), AR20, NFR20, NFR24, NFR25, G1, G2. **ASVS:** 1.5.2, 2.2.1, 2.3.2.

**Acceptance Criteria:**

**Given** the permanent tree in config
**When** it loads
**Then** Brand Recognition, Sleeping Partner, Long Weekend and Auto-buy each have their own `PT_MAX_LEVEL`, `PT_PRICE_BASE` and `PT_PRICE_GROWTH`, validated

**Given** a tree level
**When** the player buys it with enough Dimension currency and below `PT_MAX_LEVEL`
**Then** it costs `PT_PRICE_BASE * PT_PRICE_GROWTH^level` Dimension currency, where `level` is the levels already bought
**And** a buy above the maximum or without enough currency is refused with the state unchanged

**Given** Brand Recognition levels
**When** income is derived
**Then** global income is multiplied by `PT_BRAND_MULTIPLIER` once per level, multiplied

**Given** Sleeping Partner and Long Weekend levels
**When** an absence is settled
**Then** the offline rate rises by `PT_SLEEPING_RATE_STEP` per level, inside the `OFFLINE_RATE_MAX` clamp, and the offline cap by `PT_LONG_WEEKEND_HOURS` per level

**Given** an Ascend or Move on
**When** it applies
**Then** tree levels are kept, and the AR25 reset test lists them as kept

**Given** the save payload
**When** this story ships
**Then** it holds the tree levels. `SCHEMA_VERSION` bumps with a migration step that sets every level to 0 and a new fixture, and an import with a level that is negative, not a whole number or above its `PT_MAX_LEVEL` is rejected whole

**Given** the largest offline cap the config allows, with every offline source at its maximum (about 32.2 h at today's values)
**When** the offline benchmark runs
**Then** the settle completes in under 1 s (NFR3, NFR24)

**Given** a unit test with every offline source at its maximum
**When** the effective offline rate is derived
**Then** it never exceeds `OFFLINE_RATE_MAX`

**Carries from `deferred-work.md` (not an acceptance criterion):** the entry owned by Story 12.1, for the tree levels left to this story: the payload groups not yet saved.

### Story 14.2: Dimension tab: the tree, the effective offline rate and dimension milestones

As a player,
I want to see and buy the tree on the Dimension tab, with my offline rate and the dimension milestones,
So that I know what each level gives and what the next dimension unlocks.

**Serves:** FR64 (UI), FR65 (display), FR67, UX-DR10, G1. **WCAG:** 1.3.1, 2.1.1, 2.5.5, 4.1.2.

**Acceptance Criteria:**

**Given** the Dimension tab
**When** it renders
**Then** it lists each tree upgrade with its level, maximum, effect and next price, and a buy button that is disabled with its reason when the level is maxed or unaffordable

**Given** the effective offline rate
**When** the tab renders
**Then** it shows the rate after the `OFFLINE_RATE_MAX` clamp, and says when a Sleeping Partner level would add nothing

**Given** the dimension milestones
**When** the tab renders
**Then** it lists dimension 2 (Order Memory) and dimension 3 (the street performer), each locked until its dimension is reached and then shown as "Coming in a later update"
**And** a milestone pays no currency and needs no purchase

**Given** keyboard play
**When** the player Tabs through the Dimension tab
**Then** every buy button is an ordinary button in Tab order, at least 44 by 44 CSS pixels (2.5.5)

**Given** axe
**When** it runs on the Dimension tab with the tree shown
**Then** it reports no violations

### Story 14.3: Auto-buy ⚖

As a player,
I want Auto-buy to keep buying the best-payback purchase while I play,
So that I do not have to buy every level by hand.

**Serves:** FR66, AR19, AR20 (the switch), NFR20, UX-DR15, G1, G2. **ASVS:** 1.5.2, 2.2.1, 2.3.2.

**Acceptance Criteria:**

**Given** Auto-buy owned and switched on
**When** the game is running
**Then** it buys items, Grill Master levels and dividend upgrades one at a time, choosing by the harness bot's payback rule, and never buys Night Shift, Franchise or permanent-tree levels

**Given** Auto-buy in `step`
**When** the best purchase becomes affordable
**Then** it fires at the instant computed in closed form, `(cost - cash) / income`, as a step boundary
**And** at most `MAX_BOUNDARIES_PER_STEP` boundaries fire per `step` call, the remainder of `dt` carrying to the next call

**Given** step invariance
**When** the same state is stepped once over 600 s and in 100 ms steps
**Then** both buy the same purchases at the same times and end with Cash within a relative error of 1e-9

**Given** an offline settle
**When** it runs with Auto-buy owned
**Then** Auto-buy buys nothing (A-1)

**Given** the Auto-buy switch
**When** the player turns it off or on beside the buy amount
**Then** Auto-buy stops or starts, the switch is saved, an Ascend keeps it, and it is on when first bought

**Given** the save reader
**When** a save holds an Auto-buy boundary
**Then** it refuses the save if the boundary's `at` is earlier than the saved `time`, if more than `MAX_BOUNDARIES_PER_STEP` boundaries are due at the loaded time, or if a kind scheduled once appears twice, with one test for each check
**And** a bad Auto-buy switch rejects the whole import, and the story states its `SCHEMA_VERSION` decision for the switch and whether the boundary is saved or rebuilt on load

**Given** a Vegan dimension
**When** Auto-buy chooses
**Then** it reads the twisted costs

**Carries from `deferred-work.md` (not an acceptance criterion):** the entry owned by this story, cited by summary text: the save reader's checks for non-event boundaries.

### Story 14.4: Tree policy in the harness and the dimension-2 target ⚖

As the owner,
I want the bot to buy tree levels and the harness to check that dimension 2's region 1 is fast enough,
So that the permanent tree is felt in the next dimension.

**Serves:** FR78 (tree priority), FR79 (`DIM2_REGION1_RATIO`), NFR10, G2.

**Acceptance Criteria:**

**Given** a Phase 2 profile after an Ascend
**When** it has Dimension currency
**Then** the bot buys tree levels by the profile's configurable priority list, by default Auto-buy, then the cheapest Brand Recognition level, then Sleeping Partner and Long Weekend

**Given** Auto-buy bought in a harness run
**When** the bot keeps buying
**Then** its purchases are the same as with Auto-buy off, since both follow the same payback rule (a test compares the two runs)

**Given** `active` with an Ascend delay of 0
**When** it runs through dimension 2's region 1 for each twist
**Then** dimension 2's region-1 time is at most `DIM2_REGION1_RATIO` of dimension 1's on the Phase 2 seeds

**Given** the target
**When** it fails at the GDD's placeholder prices
**Then** the story tunes only the tree's own constants (`PT_PRICE_*`, `PT_BRAND_MULTIPLIER`, and the step sizes if needed), shows the numbers over seeds 1 to 20 in the PR, and the owner approves them there
**And** if no tree values meet it, the story stops and asks the owner (D34)

**Given** `make integration` and the nightly run
**When** they run after this story
**Then** every earlier Phase 2 target still passes, the M5 band on `mixed` included

## Epic 15: Condiment Timing, the Arcade and new customers (P2-E5)

A player chooses Condiment Timing or Sausage Catch on every reward route, plays either for fun in the Arcade, and meets the investor and the rival spy in every region. Serves G1 and G2. Carries AR23, NFR14, NFR15, NFR19 (the Arcade tab), UX-DR16 and UX-DR20.

**Definition of done (every story in this epic):** the Phase 2 definition of done. The investor and the spy pay from their own constants, so a target that fails with them in play is reported to the owner with numbers over seeds 1 to 20, and no rival, event or economy-wide knob moves (D34). Condiment Timing's `CT_*` values are tuned by playtest, not by the harness.

### Story 15.1: Condiment Timing

As a player,
I want a second mini-game that tests timing instead of reactions,
So that the bigger rewards do not always mean the same game.

**Serves:** FR70, NFR14, UX-DR20, G1. **ASVS:** 1.5.2, 2.2.1. **WCAG:** 1.1.1 (recorded exception), 2.1.1, 2.1.3 (recorded exception), 2.2.1, 2.5.5, 4.1.3.

**Acceptance Criteria:**

**Given** the balance config
**When** it loads
**Then** it validates `CT_SWEEP_SECONDS`, `CT_ATTEMPT_SECONDS` and `CT_GAP_SECONDS` as positive and finite, `CT_ATTEMPTS` as a positive integer, `CT_ZONE_WIDTH` inside (0, 1), `CT_ZONE_CENTRE_RANGE` as an ordered pair inside [0, 1], `CT_POINTS` as three non-increasing non-negative integers and `CT_BAND_MIN_SCORES` as four increasing integers starting at 0, and a bad value fails the load with the key named
**And** a schema rule refuses a config whose longest session at Relaxed timing (`CT_ATTEMPTS` attempts of `CT_ATTEMPT_SECONDS * RELAXED_TIME_SCALE` with `CT_GAP_SECONDS` between them) exceeds the game's `maxDurationMs * RELAXED_TIME_SCALE`, with one test at the limit and one just over it

**Given** the mini-game registry
**When** the shell builds it
**Then** Condiment Timing is a second `MiniGame` from `createGames`, its config entry has `unlock: { kind: 'start' }` (AR23), and it passes the registry's duration and hint checks

**Given** a session seed
**When** two sessions are played with the same seed and the same stop times
**Then** each attempt's sweet-spot centre, each attempt's points and the final score are identical, and every centre lies inside `CT_ZONE_CENTRE_RANGE`

**Given** the marker at Standard timing
**When** time advances
**Then** it moves from one end of the bar to the other in `CT_SWEEP_SECONDS` and back, with unit tests at half a sweep, one sweep and one and a half sweeps
**And** at Relaxed timing the sweep takes `CT_SWEEP_SECONDS * RELAXED_TIME_SCALE` and each attempt lasts `CT_ATTEMPT_SECONDS * RELAXED_TIME_SCALE`, while the gap stays `CT_GAP_SECONDS`

**Given** a stop at distance `d` from the sweet-spot centre
**When** the attempt is scored
**Then** it scores the first, second or third value of `CT_POINTS` when `d` is at most `CT_ZONE_WIDTH / 4`, `CT_ZONE_WIDTH / 2` or `CT_ZONE_WIDTH`, and 0 beyond, with a unit test exactly at and just past each boundary
**And** an attempt not stopped within its time scores 0, and the session's score is the sum of its attempts

**Given** a session score
**When** the band is read
**Then** it is the highest band whose `CT_BAND_MIN_SCORES` entry the score reaches, with a unit test at each band's minimum and one below it, and a score of 0 earns the bad band

**Given** the stop input
**When** the player clicks, taps the on-screen stop button, or presses Space or Enter
**Then** the marker stops and the attempt ends
**And** a keydown with `repeat` set never stops the marker, and a second press in the same attempt or during a gap does nothing

**Given** the Condiment Timing view (UX-DR20)
**When** it renders
**Then** it shows the instructions text, an on-screen stop button at least 44 by 44 CSS pixels, and the Paused overlay with a resume button when the tab loses focus, as Sausage Catch does (UX-DR6)
**And** each attempt's points and the final band are announced through the host's cues, and Reduced motion keeps the marker moving and stops decorative animation

**Given** the story's spec
**When** it is frozen
**Then** it records non-visual play as a 1.1.1 exception and timed keystrokes as a 2.1.3 exception, each for D37's reason: the game is optional and the free reward is always offered, and the architecture's accessibility section records both

### Story 15.2: Choose the mini-game on every reward route

As a player,
I want to choose which mini-game to play for a bigger reward,
So that I can play the one I am better at or enjoy more.

**Serves:** FR71, FR78 (mini-game choice), UX-DR16, G1, G2. **WCAG:** 2.1.1, 2.4.3, 4.1.2.

**Acceptance Criteria:**

**Given** a customer's bigger reward, the welcome-back x2 or the before-you-go boost
**When** the player takes the mini-game route
**Then** it lists every game `registry.unlocked` returns for the current dimension, each by name, and the player picks one before the session opens

**Given** the same route, seed and band
**When** it is played with Sausage Catch and then with Condiment Timing
**Then** the reward paid, the band fraction applied, the `MINIGAME_COOLDOWN` started and the one-open-session rule are the same, with one test for each route

**Given** the choice list
**When** the player cancels it
**Then** no session opens, no cooldown starts, the route's offer stays as it was, and focus returns to the control that opened it

**Given** the harness bot
**When** it takes a reward route
**Then** it plays at its profile's configured band whichever game it is offered, and the game it picks is a policy option that defaults to Sausage Catch
**And** the `--phase 1` and `--phase 2` reports are unchanged by this story, checked against their comparison fixtures

**Given** a Playwright run by keyboard only
**When** a customer's bigger reward is taken with Condiment Timing and every attempt is stopped
**Then** the session closes, the reward is paid at the band shown, and axe reports no violations on the choice list

### Story 15.3: Arcade tab and Perfect Condiment ⚖

As a player,
I want to play any unlocked mini-game for fun, and to earn an achievement for a perfect Condiment Timing round,
So that I can practise without a customer and have a goal to aim for.

**Serves:** FR72, FR73, FR57 (an Ascend ends an open Arcade game), AR23, NFR19, G1, G2. **ASVS:** 2.2.3. **WCAG:** 2.1.1, 2.4.3, 4.1.2.

**Acceptance Criteria:**

**Given** the Phase 2 build
**When** the tab bar renders
**Then** it shows the Arcade tab from the start, listing every unlocked mini-game with a Play control
**And** it lists Order Memory from config text only, not playable, as "Unlocks at dimension 2" in dimension 1 and "Coming in a later update" from dimension 2 (AR23)

**Given** an Arcade session
**When** it opens
**Then** the host runs it with `rewards: 'none'`, so it offers no claim, pays no currency, starts no cooldown and counts towards no achievement, counter or family count, with a unit test for each
**And** a running `MINIGAME_COOLDOWN` does not stop the player starting an Arcade session

**Given** an open Arcade game
**When** the player starts a reward-route session
**Then** the Arcade game ends and pays nothing, and the reward session opens
**And** a customer's stay keeps counting down while an Arcade game is open

**Given** an open Arcade game
**When** the player Ascends
**Then** the game ends and pays nothing before the Ascend applies (FR57)

**Given** a reward-route Condiment Timing session
**When** it ends in the top band of `CT_BAND_MIN_SCORES`
**Then** Perfect Condiment is earned with its +1% income bonus
**And** a top-band Arcade session does not earn it, and a lower band in a reward session does not earn it, with one test for each

**Given** the harness
**When** a policy picks Condiment Timing at band perfect
**Then** the run earns Perfect Condiment at its first reward-route session, and the default policy's reports are unchanged

**Given** a Playwright run
**When** it opens the Arcade tab and plays both games by keyboard
**Then** axe reports no violations on the tab or either game, and no currency, cooldown or achievement changes

### Story 15.4: The investor ⚖

As a player,
I want an investor customer who pays in Shares,
So that I choose between Cash now and Shares for the Franchise tree.

**Serves:** FR74, FR76 (the investor counts one customer served), FR79 (C1), G1, G2. **ASVS:** 2.2.1.

**Acceptance Criteria:**

**Given** the customer draw
**When** the Shares rate is 0
**Then** the investor cannot be drawn, and the draw and its seeded sequence are those of Phase 1
**And** when the Shares rate is above 0 the investor joins the draw at `CUSTOMER_WEIGHT_INVESTOR` against `CUSTOMER_WEIGHT_CRITIC` and `CUSTOMER_WEIGHT_BULK` in any region, region 1 included, with a seeded test of the observed share over many draws

**Given** an investor
**When** the player takes the free reward
**Then** it pays `CUSTOMER_INVESTOR_FREE_SECONDS` of current `incomePerSecond`, a running event or boost included, in Cash

**Given** an investor
**When** the player takes the bigger reward at band fraction `b`
**Then** it pays `CUSTOMER_INVESTOR_BIG_SECONDS * MINIGAME_REWARD_CAP * b` seconds of the current Shares rate, twist and dominance included, in Shares
**And** those Shares are not added to `sharesEarnedThisDimension`, so the Ascend payout does not change, and D18's floor is not applied

**Given** any investor reward
**When** it is taken
**Then** it counts one customer served towards Regular Custom and the customers-served family, as the other customers do

**Given** the investor art slot
**When** the customer renders
**Then** it uses the investor sprite slot, with its name in text and its two rewards stated in words

**Given** the harness
**When** a profile meets an investor
**Then** it serves it by the profile's existing customer rule
**And** `--phase 1` still passes every region-1 target with the investor in play (C1), and the moved goldens and fixtures are listed in the PR with their before and after values

### Story 15.5: The rival spy ⚖

As a player,
I want a rival spy who can end a rival event early,
So that a well-timed bigger reward gets the rival off my back.

**Serves:** FR75, FR76 (Spy Who Loved Me; the spy counts one customer served), FR79 (C1), NFR15, G1, G2. **ASVS:** 2.2.1. **WCAG:** 2.2.1.

**Acceptance Criteria:**

**Given** a rival event starting
**When** no customer is present
**Then** a spy appears with chance `RIVAL_SPY_CHANCE` in any region, region 1 included, drawn from the seeded customer stream, with a seeded test of the observed rate
**And** when a customer is present no spy appears and no draw is made, and no spy appears offline, as no customer does

**Given** a spy present
**When** time passes
**Then** it leaves after `CUSTOMER_STAY_SECONDS` or when its event ends, whichever is sooner
**And** under the Customers wait setting it stays until served or dismissed (NFR15)
**And** a regular customer due during its stay waits until it leaves, so one customer is present at a time

**Given** a spy
**When** the player takes the free reward
**Then** it pays `CUSTOMER_SPY_FREE_SECONDS` of current `incomePerSecond`, the event included, in Cash

**Given** a spy
**When** the player takes the bigger reward at band fraction `b`
**Then** it ends the event if it is still running at the claim, and pays `CUSTOMER_SPY_BIG_SECONDS * MINIGAME_REWARD_CAP * b` seconds of income in Cash, never below the free reward
**And** an event ended this way does not count towards Not Today, Chippy, Fry Day Feeling or the countered family

**Given** a frequency change (Open Late, the Condiment Station signature or the Vegan twist)
**When** the spy chance is read
**Then** it is still `RIVAL_SPY_CHANCE`

**Given** the tenth spy served
**When** the reward is taken
**Then** Spy Who Loved Me is earned at `HAND_MADE_THRESHOLDS.spyWhoLovedMeSpies` with its +1% income bonus, and the spy count is lifetime and never falls at an Ascend
**And** each spy served counts one customer served

**Given** the rival spy art slot
**When** the spy renders
**Then** it uses the spy sprite slot, with its name in text and its two rewards stated in words

**Given** the harness
**When** a profile meets a spy
**Then** it serves it by the profile's existing customer rule
**And** `--phase 1` still passes every region-1 target with the spy in play (C1), and the moved goldens and fixtures are listed in the PR with their before and after values

## Epic 16: Hosted build and friends' playtest (P2-E6)

Friends play the Phase 2 release build from a link and send feedback by hand, and the owner reads the Phase 2 exit report. Serves G1, G2 and G3. Carries NFR21, NFR23 and NFR26, and checks NFR18 to NFR20 and NFR22 again across the Phase 2 build.

**Definition of done (every story in this epic):** the Phase 2 definition of done. Nothing a friend sends (names, contact details, messages, diagnostics text) goes into the repository, a PR or CI output (NFR23). Deploying stays the owner's approval in `deploy.yaml`.

### Story 16.1: Game version in Settings and fuller diagnostics

As a friend playing the hosted build,
I want to see which version I am playing and copy where I got to,
So that my feedback tells the owner which build I played and how far I got.

**Serves:** FR80 (version and diagnostics), UX-DR19, PRD M7 (measurement), G1, G3. **ASVS:** 14.2.3. **WCAG:** 1.3.1, 4.1.2.

**Acceptance Criteria:**

**Given** the Settings tab
**When** it renders
**Then** it shows the game version as text, read from `GAME_VERSION`, with a test that the text matches it

**Given** Copy diagnostics
**When** the player copies it
**Then** the text gives the game version, the dimension number, the current twist, the region and location reached, and whether the Ascend unlock has been reached, with a unit test for a dimension-1 save at region 3 and for a dimension-2 save
**And** the existing removal of web addresses, file paths and e-mail addresses still applies, and the text holds nothing the player typed

**Given** the Phase 2 release
**When** its version is set
**Then** `GAME_VERSION` and `version` in `package.json` move together to the Phase 2 release version, and the existing test that pins them equal passes

**Given** the game
**When** it runs
**Then** it sends nothing over the network (no analytics or error reporting), checked by a Playwright run that fails on any request outside the build's own files

### Story 16.2: Saves across builds

As a friend,
I want my save to keep working as the owner ships new builds,
So that I never lose progress to an update.

**Serves:** FR81, NFR22, G1, G3. **ASVS:** 1.5.2, 2.2.1.

**Acceptance Criteria:**

**Given** every released save fixture in `tests/fixtures/saves/`
**When** the current build loads each one
**Then** it migrates to the current `SCHEMA_VERSION` with each step's documented defaults, and the fixture list is read from the directory, so a new version's fixture is checked without a code change

**Given** the Phase 1 release's last fixture
**When** a Playwright run seeds storage with it and boots the Phase 2 build
**Then** the player keeps their region-1 progress, achievements and lifetime counts, and a save at the end of the Phase 1 slice can Move on into region 2 (Story 11.1)

**Given** a stored save with a `SCHEMA_VERSION` above the build's
**When** the build boots
**Then** it refuses the save with the newer-version message, does not migrate it down, and never writes over it, so autosave leaves the stored save byte for byte as it was, checked by a test

**Given** an imported save with a newer version
**When** the import is validated
**Then** it is refused with the same message and the current save is unchanged

**Given** the Phase 2 release
**When** this story closes
**Then** each Phase 2 version's fixture is present, and none of the released fixtures v1 to v4 has changed, checked against their committed hashes

**Carries from `deferred-work.md` (not an acceptance criterion):** the entry owned by this story, cited by summary text: the bfcache restore signal (`pageshow`) and the `persist` retry after denial. The story decides whether the hosted build needs either (the Story 7.2 and 10.1 notes say neither has a consumer yet) and closes the entry or builds the part it needs.

### Story 16.3: WebKit phone emulation (proposed)

As the owner,
I want the end-to-end tests to run in WebKit at the iPhone SE screen size with touch,
So that the phone failures Safari users would hit are caught before friends find them.

**Serves:** NFR26, PRD open question 7, G3. **WCAG:** 1.4.10, 2.5.5.

The owner can drop this story. It needs the owner's workflow change to run in CI.

**Acceptance Criteria:**

**Given** the Playwright config
**When** the `webkit-phone` project is selected
**Then** it runs WebKit with the iPhone SE (3rd generation) viewport, touch and device scale factor, and `npm run test:e2e` without it still runs Chromium only, so CI is unchanged until the owner adds the project

**Given** the `webkit-phone` project
**When** it runs
**Then** it covers the layout at 320 CSS pixels wide with no horizontal scrolling, a save surviving a reload, the return after the page was hidden (offline time settled and the welcome-back offer shown), and Move on from a save made late in a location, each with axe on the screen it opens

**Given** the PR
**When** it is opened
**Then** it lists the CI change under "Workflow changes needed": installing WebKit and running the `webkit-phone` project, with the run time measured locally
**And** it lists what emulation cannot cover (real-phone speed, device sleep, Safari's storage clearing and VoiceOver speech) as owner checks O1, O3 and O4

### Story 16.4: Name clash search

As the owner,
I want every rival and branch name the build ships checked against real businesses,
So that the hosted build does not appear to mock a real shop.

**Serves:** FR83, PRD open question 11, G1.

**Acceptance Criteria:**

**Given** the shipped data
**When** a unit test lists every rival, branch and location name in `src/data/`
**Then** each name has a row in `docs/design/name-clash-search.md` giving where it was searched, the date and the result, and a name with no row fails the test

**Given** a search that finds a real business with the same or a confusingly close name in the same trade
**When** the result is recorded
**Then** the name is renamed in `src/data/` and in the GDD in the same PR, and the record keeps the old name, the clash and the new name

**Given** a renamed name
**When** a save holds it
**Then** the story states whether saves hold names or ids, and if they hold names, it states the `SCHEMA_VERSION` decision and ships a migration test

**Given** the PR
**When** it is opened
**Then** it lists every rename for the owner to confirm

### Story 16.5: Hosted Phase 2 build and the playtest kit

As the owner,
I want the Phase 2 release build live and a kit to send to friends,
So that friends can play from a link and tell me what they thought in a form I can compare.

**Serves:** FR80 (release build), FR82 (feedback), NFR21, NFR23, PRD open questions 8 and 9, G1, G3. **ASVS:** 13.4.2, 14.2.3, 15.2.3.

**Acceptance Criteria:**

**Given** `npm run build` in release mode
**When** `scripts/smoke.mjs` checks `dist/`
**Then** it finds no debug panel, no debug hooks for the Phase 2 additions (dimension, twist, tree, Auto-buy), no test mini-game and no secrets, and fails naming the file if it finds one

**Given** the playtest kit, `docs/playtest/phase-2-playtest.md`
**When** it is read
**Then** it gives the steps to open the link, play to the Ascend unlock and use Copy diagnostics, and lists D49's four questions and M8's fifth, "Was it fun? If not, why not?", word for word
**And** it says the art is placeholder, says the game sends nothing, and recommends exporting a save every few days, because Safari can clear a site's storage after 7 days without a visit
**And** it says feedback goes to the owner by private message, never through GitHub, because the repository is public, and it names no friend or contact detail

**Given** the hosted build gate
**When** the story's PR is marked ready
**Then** the PR shows that the share-bar win-marker fix has merged, that Story 16.4's record is complete, and which of owner checks O1, O3 and the phone half of O4 have run, and the deploy waits on the owner for any that have not

**Given** the owner's approval of the `deploy.yaml` run
**When** the deploy finishes
**Then** a Playwright run against the hosted URL boots the build, finds the Phase 2 release version in Settings and the Arcade tab present, and reports no console errors

### Story 16.6: Phase 2 exit run and report ⚖

As the owner,
I want the Phase 2 exit run and the friends' results in one report,
So that I can decide whether Phase 2 is done and what Phase 3 must change.

**Serves:** FR79 (exit run), FR82 (exit report), NFR23, PRD M5, M6, M7, M8, C1, C2, G1, G2, G3.

**Acceptance Criteria:**

**Given** the shipped Phase 2 config
**When** the exit run plays every Phase 2 profile over seeds 1 to 20
**Then** on seeds 1 to 5 on nominal bounds (A1), every Phase 2 target passes (M6), `mixed` reaches the first dimension in 86,400 to 172,800 s of wall clock (M5), and every `--phase 1` region-1 target passes with the investor and the spy in play (C1)
**And** seeds 6 to 20 are reported, and a seed outside a band there is an owner item, not a fail (test design, defaulted choice 2)
**And** the report gives C2's offline Cash share on `mixed` and each report-only reading without a pass or fail

**Given** a target that fails at the exit
**When** it is reported
**Then** the report gives the numbers over seeds 1 to 20 and the options, and no rival, event or economy-wide knob moves without the owner's decision (D34)

**Given** `_bmad-output/implementation-artifacts/phase-2-exit-report.md`
**When** it is written
**Then** it records M5 to M8, C1 and C2, each with its measurement and result, M7 as the count of friends who reached the Ascend unlock, and M8 as the count of yes answers out of the friends who answered, each no with its reason, and the owner's "lasts" judgement
**And** it lists reasons about the look apart from the rest (PRD open question 9)

**Given** the friends' answers and diagnostics
**When** they are recorded
**Then** friends appear only as Friend A, Friend B and so on, and only derived facts are written (how far each got, how long it took, the slowest stretch, what was unclear, whether they would keep playing, whether it was fun and why)
**And** no name, contact detail, message text or diagnostics text appears in the report, a commit, the PR or CI output (NFR23)

**Given** the Phase 2 accessibility and security requirements
**When** the exit is checked
**Then** the report lists each ASVS and WCAG ID the Phase 2 stories cite with the test or checklist entry that covers it, and any ID still unchecked is an owner item

**Given** the exit report
**When** the PR is opened
**Then** the owner, not the agent, records whether Phase 2 is done
