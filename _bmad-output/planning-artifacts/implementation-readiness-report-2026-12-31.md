---
stepsCompleted: [1, 2, 3, 4, 5, 6]
scope: 'Phase 2 (Epics 11 to 16)'
documents:
  gdd: '_bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/gdd.md'
  decision_log: '_bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/decision-log.md'
  prd: '_bmad-output/planning-artifacts/prd.md'
  architecture: '_bmad-output/planning-artifacts/game-architecture.md'
  epics: '_bmad-output/planning-artifacts/epics.md'
  ux: 'none (epics.md "UX Design Requirements": taken from the GDD and architecture 16)'
  test_design:
    - '_bmad-output/test-artifacts/test-design-architecture-phase-2.md'
    - '_bmad-output/test-artifacts/test-design-qa-phase-2.md'
    - '_bmad-output/test-artifacts/test-design/SausageClickerIdle-phase-2-handoff.md'
---

# Implementation Readiness Assessment Report

**Date:** 2026-12-31
**Project:** SausageClickerIdle
**Scope:** Phase 2, Epics 11 to 16. Phase 1 (Epics 1 to 10) is complete and its exit report is `_bmad-output/implementation-artifacts/phase-1-exit-report.md`.

The owner asked for every recommended option to be taken without a question, so each menu in this workflow was answered with its recommended choice.

## Document inventory

| Type | File | Form | Notes |
|---|---|---|---|
| GDD | `gdds/gdd-SausageClickerIdle-2026-12-11/gdd.md` (with `decision-log.md`) | whole | The requirements source. The PRD defers to it (D24) |
| PRD | `prd.md` | whole | Thin by D24; `prds/prd-SausageClickerIdle-2026-12-30/` holds its run logs and reviews, not shards |
| Architecture | `game-architecture.md` | whole | Section 20 covers Phase 2 (merged in PR #140) |
| Epics and stories | `epics.md` | whole | Epics 11 to 16 for Phase 2 (merged in PR #138) |
| UX | none | n/a | No UX document, as in Phase 1: `epics.md` takes UX from the GDD (Art Style, Controls) and architecture 16 |
| Test design | `test-artifacts/test-design-architecture-phase-2.md`, `test-design-qa-phase-2.md`, `test-design/SausageClickerIdle-phase-2-handoff.md` | whole | Merged in PR #139 |

Duplicates: none. Missing: no UX document. That is a standing choice, not a gap, so it is a warning only.

## GDD Analysis

The GDD (v0.5, 885 lines) and its decision log were read in full, with the PRD (158 lines). The GDD does not number requirements. `epics.md` numbers its Phase 2 rules as FR49 to FR83 and NFR14 to NFR26, as the PRD's "Functional requirements" section asks, so this analysis takes that numbering and checks it against the GDD text rather than inventing a second one. The text below is copied verbatim from the `epics.md` Requirements Inventory.

### Functional Requirements

Phase 1's FR1 to FR48 and FR37a are built (Phase 1 exit report, E1 to E9) and stay in force. The Phase 2 requirements:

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

Total Phase 2 FRs: 35 (FR49 to FR83).

### Non-Functional Requirements

NFR1 to NFR13 hold for the Phase 2 build. The Phase 2 additions:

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

Total Phase 2 NFRs: 13 (NFR14 to NFR26), and NFR1 to NFR13 carried.

### Additional Requirements

- **Architecture (AR18 to AR26):** prestige logic in `core/prestige`, Auto-buy as a step boundary that is saved, the save payload's Phase 2 groups under the save-change rule, autosave before Ascend, the import preview reading the dimension number, Arcade sessions with `rewards: 'none'`, `--phase 2` and the nightly split, one dimension-reset registry, and retro watch `epic-10-retro-item-98`. Architecture section 20 (D-13 to D-22, ADR-10 to ADR-13) records each and fixes the schema plan, v5 at Story 11.1 to v11 at Story 15.5.
- **UX (UX-DR10 to UX-DR20):** no UX document. These come from the GDD's Art Style, Controls and Accessibility sections and architecture 16 and 20.13. Step 4 checks them.
- **Constraints:** no backend, accounts, telemetry or network calls after load; placeholder art and no audio; local saves only; the web build carries no ads or money; the pure core `(state, dt, rng) -> state` shared by UI, tests and harness; the Out of Scope list for Phase 2 (regions 4 and later, generated regions, Order Memory and the street performer beyond placeholders, Phase 3 twists, rival scaling by dimension, a "no twist" option, Auto-buy offline or for Night Shift, Franchise or tree levels, QoL unlocks other than Auto-buy).
- **Balance ownership (D34, D35):** a new income feature pays from its own constants; rival, event and economy-wide knobs move only by owner decision; a `pass (tolerance)` needs an owner decision.
- **Privacy (NFR23):** the repository is public, so friends' details and diagnostics never enter it.
- **Headline metrics (PRD):** M5 and M6 gate the Phase 2 exit; M7 and M8 feed the owner's value review; C1 and C2 are counter-metrics.

### GDD to FR cross-check

Each Phase 2 rule in the GDD, and where the inventory holds it:

| GDD section (Phase 2 part) | Decisions | Requirements |
|---|---|---|
| Win/Loss Conditions: region tier-up, dimension win | D17, D38, D40 | FR52, FR53, FR56 |
| Rival events: same three events in every region | D38 | FR49 |
| Items, Items by region: items 5 to 8, unlock rule, nine rows | D38, D39 | FR50, FR51, UX-DR18 |
| Milestones: next milestone shown | PRD open question 4 | FR55, UX-DR17 |
| Dividends: Loyalty signature, peak-income pricing | D39, issue #133 | FR51, FR62 |
| Shares: Pier signature, Cut-throat, customer Shares excluded | D39, D44, D52 | FR51, FR59, FR68, FR74 |
| Customers: investor, rival spy, every region | D47, D48, D52 | FR74, FR75, FR76, NFR15 |
| Mini-games: Condiment Timing, route choice, the Arcade | D45, D46 | FR70 to FR73, NFR14, UX-DR16, UX-DR20 |
| Upgrade Trees, Automation: tree, clamp, Auto-buy, milestones | D5, D42, D43, D46 | FR64 to FR67, NFR25, UX-DR15 |
| Prestige and Reset: Ascend, payout, reset and keep lists | D4, D16, D40, D41, D52 | FR56 to FR61, NFR16 |
| Twist choice | D44 | FR68, FR69, NFR17, UX-DR14 |
| Meta-Progression: Phase 2 achievements, lifetime counters | D40, D46, D48, D52 | FR54, FR61, FR63, FR73, FR76 |
| Number Balancing, Balance harness: Phase 2 targets and bot | D50 | FR77 to FR79, NFR25 |
| Locations and rival names: regions 2 and 3, name check | D8, D38 | FR49, FR83 |
| Art Style: Arcade and Dimension tabs, Phase 2 art slots | D40, D43, D46 | FR60, FR72, UX-DR10 (art slots: Stories 11.4, 15.4 and 15.5 criteria) |
| Platform-Specific Details: hosted build, saves forward, feedback | D49, D54 | FR80 to FR82, NFR21, NFR22, NFR23 |
| Accessibility and Security: Phase 2 bullets | D11, D36, D40, D45 | NFR14 to NFR20 |
| Success Metrics: first dimension, friends reaching Ascend, Phase 2 exit | D10, D49, D50 | FR79, FR82; PRD M5 to M8 |

No Phase 2 rule in the GDD lacks a requirement.

### GDD Completeness Assessment

The GDD is complete for Phase 2. Every Phase 2 section has its rules, constants and decisions (D38 to D54), and the PRD answered all 13 of its open questions on 2026-12-30. Three places in the GDD lag those answers. None changes what is built, because `epics.md` follows the PRD:

1. **Development Epics and open item 6** say Phase 2 balance revisits Fish Friday's missing effect. PRD open question 5 moved it to Phase 3's rival balance pass, and the `deferred-work.md` entry is owned by `phase 3`.
2. **Open item 7** lists three owner confirmations as open (the `counterFactor` retune, Close forfeiting the welcome-back x2, the post-Epic-9 balance numbers). PRD open question 5 confirms all three as shipped.
3. **Hosted test build (D49)** lists four feedback questions. M8 adds a fifth, "Was it fun? If not, why not?", and the PRD notes that the GDD's list "does not have it yet". FR82 and Story 16.5 carry all five.

Two lines are only out of date: the Development Epics paragraph says `epics.md` "holds the proposed Phase 2 epic list", and open item 3 says stories are still to come. Both were true before PR #138.

## Epic Coverage Validation

The `epics.md` FR Coverage Map assigns each Phase 2 FR to an epic, and every Phase 2 story opens with a `**Serves:**` line. The matrix reads both: the epic from the map, and the stories whose `Serves` line names the FR. All 30 Phase 2 stories have a `Serves` line.

### Coverage Matrix

| FR | Requirement (full text in GDD Analysis) | Epic (coverage map) | Stories (`Serves`) | Status |
|---|---|---|---|---|
| FR49 | Regions 2 and 3, locations, rivals, events in every region | 11 | 11.1 | ✓ Covered |
| FR50 | Items 5 to 8 unlock at tier-up; region 1 items only after an Ascend | 11 (reset half: 12) | 11.1; the reset is in 12.2's criteria ("items and their region unlocks") | ✓ Covered |
| FR51 | Signature effects of items 5 to 8 | 11 | 11.3 | ✓ Covered |
| FR52 | Tier-up and its dialog | 11 | 11.1, 11.4 | ✓ Covered |
| FR53 | Phase 1 end-of-slice saves move on and re-score 1.4 | 11 | 11.1 | ✓ Covered |
| FR54 | Region achievements, Thousand Island for items 5 to 8 | 11 | 11.6 | ✓ Covered |
| FR55 | Next milestone in the item list | 11 | 11.5 | ✓ Covered |
| FR56 | Dimension win and the dimension-complete dialog | 12 | 12.1, 12.5 | ✓ Covered |
| FR57 | Ascend flow, confirmation, twist step, refusals | 12 (twist step: 13) | 12.2, 12.5, 13.2, 15.3 | ✓ Covered |
| FR58 | What an Ascend resets and keeps | 12 | 12.2 | ✓ Covered |
| FR59 | Dimension currency payout | 12 | 12.1 | ✓ Covered |
| FR60 | Dimension number, import preview, Dimension tab | 12 | 12.1, 12.5 | ✓ Covered |
| FR61 | Lifetime achievement counters | 12 | 12.2 | ✓ Covered |
| FR62 | Dividend price on the dimension's peak income | 12 | 12.3 | ✓ Covered |
| FR63 | Sell Up and Ship Out, dimensions-completed family | 12 | 12.6 | ✓ Covered |
| FR64 | Permanent tree | 14 | 14.1, 14.2 | ✓ Covered |
| FR65 | `OFFLINE_RATE_MAX` clamp and effective-rate display | 11 and 14 | 11.3, 14.1, 14.2 | ✓ Covered |
| FR66 | Auto-buy | 14 | 14.3 | ✓ Covered |
| FR67 | Dimension milestones as placeholders | 14 | 14.2 | ✓ Covered |
| FR68 | Vegan and Cut-throat twists | 13 | 13.1 | ✓ Covered |
| FR69 | Twist-choice dialog | 13 | 13.2 | ✓ Covered |
| FR70 | Condiment Timing | 15 | 15.1 | ✓ Covered |
| FR71 | Mini-game choice on reward routes | 15 | 15.2 | ✓ Covered |
| FR72 | Arcade tab | 15 | 15.3 | ✓ Covered |
| FR73 | Perfect Condiment | 15 | 15.3 | ✓ Covered |
| FR74 | Investor customer | 15 | 15.4 | ✓ Covered |
| FR75 | Rival spy customer | 15 | 15.5 | ✓ Covered |
| FR76 | Customers in every region, Spy Who Loved Me | 15 | 15.4, 15.5 | ✓ Covered |
| FR77 | `--phase 2` harness config and report | 11 | 11.2, 12.4 | ✓ Covered |
| FR78 | Phase 2 bot policy | 12 to 15 | 12.4, 13.3, 14.4, 15.2 | ✓ Covered |
| FR79 | Phase 2 targets (M5, M6, C1) and report-only readings | 11 to 16 | 11.2, 12.4, 13.3, 14.4, 15.4, 15.5, 16.6 | ✓ Covered |
| FR80 | Hosted Phase 2 release build, version and diagnostics | 16 | 16.1, 16.5 | ✓ Covered |
| FR81 | Saves load in later builds; newer saves refused | 16 | 16.2 (and each save-changing story, NFR22) | ✓ Covered |
| FR82 | Feedback route and the Phase 2 exit report | 16 | 16.5, 16.6 | ✓ Covered |
| FR83 | Name clash search before the hosted build | 16 | 16.4 | ✓ Covered |

FR79's parts, checked one by one: the stall rule, `idle` wins and the dividend band in regions 2 and 3 (11.2); the first-dimension target on `mixed`, nightly and at the exit, and C2's offline share (12.4, 16.6); `DIM2_REGION1_RATIO` and the dimension-2 stall rule per twist (13.3, 14.4); C1 with the investor and the spy (15.4, 15.5); the report-only readings for Cut-throat (13.3), Night Shift's first purchase (11.2) and C2 (12.4).

The NFR, AR and UX-DR inventories are traced the same way. Every Phase 2 NFR (NFR14 to NFR26), AR18 to AR25 and every UX-DR10 to UX-DR20 is named by at least one story's `Serves` line. AR26 (the `epic-10-retro-item-98` watch) is named by none, by design: the Phase 2 definition of done applies it to every story that grows `apply.ts` or `main.ts`.

### Missing Requirements

None. No Phase 2 FR lacks an epic or a story.

Three FRs go further than the GDD's text. Each rests on a later, recorded decision, so none is an invented requirement:

- **FR55** (next milestone in the item list) comes from PRD open question 4 (owner, 2026-12-30). The GDD names the next milestone only as a secondary goal (Core Gameplay, pillar 2).
- **FR62**'s reset of the peak at each Ascend comes from the `deferred-work.md` entry owned by Story 12.3 and architecture 20.5. The GDD's dividend rule (D58) says "highest income" and does not say per dimension.
- **FR83** narrows GDD open item 2 ("trademark check before any release") to a clash search before the hosted build, by PRD open question 11.

Two smaller points about the GDD's own tables:

- The assumptions index stops at D54. D55 to D58 are only in `decision-log.md`, although D58 is cited inline in the GDD's Dividends section.
- Story 15.5 adds a lifetime spy count that is saved (architecture 20.7: v11, `spiesServed`). It has no `SCHEMA_VERSION` criterion of its own. The Phase 2 definition of done and architecture 20.7 cover this, so it is not a gap.

### Coverage Statistics

- Total Phase 2 FRs: 35 (FR49 to FR83)
- FRs covered in epics: 35, each by at least one story
- Coverage: 100%
- Phase 2 NFRs, ARs and UX-DRs named by a story: NFR14 to NFR26 (13 of 13), AR18 to AR25 (8 of 9, with AR26 applied by the definition of done), UX-DR10 to UX-DR20 (11 of 11)

## UX Alignment Assessment

### UX Document Status

Not found. No `*ux*.md` file or folder exists under `planning-artifacts`. UX is implied: this is a player-facing browser game, and Phase 2 adds two tabs, four dialogs, a mini-game view and a switch. As in Phase 1, `epics.md` takes its UX requirements from the GDD (Art Style, Controls and Input, Accessibility) and architecture 16 and 20.13, as UX-DR10 to UX-DR20.

### UX-DR alignment

| UX-DR | GDD | Architecture | Stories |
|---|---|---|---|
| UX-DR10 Arcade tab from the start, Dimension tab from the first unlock | Art Style (D40, D46) | 20.5 (tab rule), 20.9 | 12.5, 14.2, 15.3 |
| UX-DR11 Tier-up dialog, non-modal, announced | Region tier-up; Accessibility | 16 (LiveRegion, focus table), 20.13 | 11.4 |
| UX-DR12 Dimension-complete dialog | Ascend; Accessibility | 20.5, 20.13 | 12.5 |
| UX-DR13 Ascend confirmation | Accessibility (3.3.4) | 20.4 (Ascend order), 20.13 | 12.5 |
| UX-DR14 Twist choice, modal, focus in and back | Twist choice; Accessibility | 20.4, 20.13 | 13.2 |
| UX-DR15 Auto-buy switch beside the buy amount | Art Style (D43) | 20.8 (`setAutoBuy`, saved v10) | 14.3 |
| UX-DR16 Mini-game choice on each reward route | Mini-games (D46) | 20.9 | 15.2 |
| UX-DR17 Next milestone in each item row | PRD open question 4 | 20.16 (UI on existing modules) | 11.5 |
| UX-DR18 Nine rows, digits 1 to 9, Tab order | Items by region; Controls | 20.13 | 11.4 |
| UX-DR19 Game version in Settings | Hosted test build (D49) | 20.11 | 16.1 |
| UX-DR20 Condiment Timing view | Mini-games; Accessibility (D45) | 11, 20.9, 20.13 | 15.1 |

Performance: the new views add no rendering pattern. Condiment Timing's marker moves through the same `step(dtMs)` host and frame scheduler as Sausage Catch (architecture 11), so NFR1 and the 10-minute perf run already cover it. Architecture 20.12's size watch keeps the new wiring out of `main.ts`.

### Alignment Issues

1. **Architecture 20.13 contradicts the accessibility standard on WCAG 2.1.3** (🟠 major, documentation only). 20.13 says Condiment Timing's timed keystroke "is noted against 2.1.3, which is Level AAA and outside the AA target". `docs/standards/accessibility-web.md` lists 2.1.3 Keyboard (No Exception) as *adopted by default*, which may be set aside only with a reason recorded in the story and the PR. The PRD (owner, 2026-12-30), NFR14 and Story 15.1 all treat it that way: Story 15.1 records a 2.1.3 exception "for D37's reason" and requires that "the architecture's accessibility section records both". As 20.13 is written, that criterion cannot be met, and a Story 15.1 build following the architecture would record the wrong reason. *Fix:* reword 20.13 to record 2.1.3 as an adopted-by-default criterion set aside for D37's reason (the game is optional and the free reward is always offered), with 2.1.1 still met.

No other misalignment. Architecture 20.8 settles Story 14.3's choice (the Auto-buy boundary is saved, `[DEFAULT]`), and the story still states its choice in its spec, as its criterion asks.

### Warnings

- **No UX document** (⚠ warning, standing choice). The UX-DRs are derived and traced above, and Phase 1 shipped the same way. Exact layout, copy and visual order are left to each story's build. Phase 5 owns art direction.
- **Screen-reader speech is not machine-checked.** NFR18 leaves the screen-reader pass for the new dialogs to the owner's open pass O2. axe checks the markup only.

## Epic Quality Review

Epics 11 to 16 and their 30 stories were read in full against the create-epics-and-stories rules: user value, epic independence, story independence, acceptance criteria and data timing.

### Epic structure

| Epic | Player or owner value | Stands on earlier epics only | Interim behaviour stated |
|---|---|---|---|
| 11 Regions 2 and 3 | Two more regions to play, item signature effects, a tier-up dialog, region achievements | Yes (Phase 1) | Yes: until Epic 12, the final win of `dimensionUnlockRegion` ends the slice |
| 12 Dimension prestige | The Ascend: sell up, keep Dimension currency, start again faster | Yes (11) | Yes: until Epic 13 no twist; until Epic 14 the currency has nothing to buy |
| 13 Twists | Each later dimension plays differently | Yes (11, 12) | See finding 1 |
| 14 Permanent tree and Auto-buy | Something to spend Dimension currency on; less clicking on repeat runs | Yes (11 to 13) | Not needed |
| 15 Condiment Timing, Arcade, new customers | A second mini-game, an Arcade tab, the investor and the spy | Yes (Phase 1 reward routes; 12 for the Arcade's Ascend rule) | 15.1 is not reachable by players until 15.2 or 15.3, which is acceptable inside one epic |
| 16 Hosted build and playtest | Friends play from a link; the owner gets a Phase 2 verdict | Yes (11 to 15) | Not needed |

No epic is a technical milestone. The harness stories (11.2, 12.4, 13.3, 14.4) and Epic 16's stories serve the owner's goals G2 and G3, as Phase 1's Epic 3 did, and each names the FR and metric it serves.

### Story checks

- **Format.** Every story has a role, a goal, a reason, a `**Serves:**` line and Given/When/Then criteria. ASVS and WCAG IDs are cited where a story touches input, saves or UI.
- **Testable.** Each criterion has an observable outcome. Balance stories name their target, profile and seeds; UI stories name a Playwright run and axe.
- **Error paths.** Covered where they arise: refused Ascends (12.2), hostile imports per new field (12.1, 13.1, 14.1, 14.3, 15.5), a newer save refused by an older build (16.2), a failed exit target (16.6).
- **Data timing.** Each story creates the state it first needs: the dimension group in 12.1, `locationsConquered` in 12.2, the peak in 12.3, tree levels in 14.1, the Auto-buy switch in 14.3, the spy count in 15.5. Architecture 20.7 assigns one `SCHEMA_VERSION` bump to each.
- **Brownfield.** Phase 1 is complete, so there is no starter story. Compatibility is covered: 11.1 migrates a Phase 1 end-of-slice save (FR53) and 16.2 loads every released fixture.
- **Within-epic order.** Each story uses only earlier stories, with the one exception in finding 1.

### Findings

#### 🔴 Critical violations

None.

#### 🟠 Major issues

1. **Story 13.1 breaks the Ascend UI until Story 13.2.** 13.1 makes `apply({ type: 'ascend', twist })` refuse a missing twist, and architecture 20.5 says `twist` "is optional until Story 13.1 makes it required". The dialog that supplies a twist is 13.2. Between the two, Story 12.5's confirmation sends no twist, so the Ascend is refused and 12.5's keyboard Playwright test fails. This is a forward dependency.
   *Remediation:* Epic 13's definition of done says that, until Story 13.2, the Ascend confirmation passes the first twist in `data/twists.ts`, so 12.5's tests keep passing, and that 13.2 replaces it with the dialog. Alternatively, 13.1 and 13.2 could be built in one PR, but that breaks the one-story-per-PR rule.
2. **Story 16.6's exit gate disagrees with the PRD and test design.** 16.6 runs every profile over seeds 1 to 20 and requires that "every Phase 2 target passes (M6)" and that `mixed` reaches the first dimension in 86,400 to 172,800 s (M5). PRD M5 and M6 (with A1) gate on seeds 1 to 5 on nominal bounds. Test design (architecture defaulted choice 2; QA lines 109 and 198) reports seeds 6 to 20 and treats one outside a band as an owner item, not a fail. Read literally, 16.6 would fail Phase 2 on seeds the PRD does not gate.
   *Remediation:* Reword 16.6's first criterion: the gate is seeds 1 to 5 on nominal bounds, and seeds 6 to 20 are reported. This matches the Phase 1 exit.

#### 🟡 Minor concerns

3. **Story 16.5's last criterion runs after merge.** The Playwright run against the hosted URL can only happen after the owner approves `deploy.yaml`, which comes after the PR merges, and an agent cannot add a workflow job. `ci.yaml` already has `deploy-test-build` and `deploy-test` jobs. *Remediation:* 16.5's spec names where the run lives: an existing job, a local command the owner runs, or a workflow change proposed in the PR.
4. **The D33 events-cost test is not named in Epic 15.** Stories 15.4 and 15.5 name C1 but not D33's events-cost test (`region-1-events-cost.test.ts`), although both add customer events. Test design defaulted choice 7 already asks their specs to name it. *Remediation:* none in the epics; the 15.4 and 15.5 specs carry it.
5. **Two choices are left to the spec, and the architecture has defaults for both.** 12.1 leaves "Shares earned rebuilt or set to 0" open, and 14.3 leaves the Auto-buy switch "saved or rebuilt" open. Architecture 20.5 and 20.8 default these to rebuilt and saved. No conflict; the specs take the defaults unless the owner reverses them.
6. **Owner dependencies outside the stories.** Story 16.3 needs the owner to add WebKit to CI (Open Item 23). Story 16.5 needs `post-phase-1-share-bar-win-marker`, still `backlog` in `sprint-status.yaml`, merged first (Open Item 26), and owner checks O1, O3 and the phone half of O4 (Open Item 27). These are recorded and gated in 16.5; they do not block Epics 11 to 15.

### Compliance checklist

| Check | 11 | 12 | 13 | 14 | 15 | 16 |
|---|---|---|---|---|---|---|
| Delivers player or owner value | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Functions on earlier epics alone | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Stories sized for one PR | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| No forward dependencies | ✓ | ✓ | ✗ (finding 1) | ✓ | ✓ | ✓ |
| Data created when first needed | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Clear acceptance criteria | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ (finding 2) |
| Traceability to FRs | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

## Summary and Recommendations

### Overall Readiness Status

**READY**, with the corrections this PR makes. The PRD, GDD, architecture section 20, test design and Epics 11 to 16 agree on what Phase 2 builds. Every Phase 2 FR (35 of 35) has an epic and a story. Every NFR, AR and UX-DR is named by a story or applied by the definition of done. No critical violation was found.

The assessment found 15 issues in four categories: 5 in GDD analysis, 1 in epic coverage, 3 in UX alignment and 6 in epic quality. Three were major. The owner's standing instruction is to take recommended options, so this PR fixes 9 of the 15, including all three majors:

| Issue | Fix in this PR |
|---|---|
| UX alignment 1 (🟠): architecture 20.13 calls 2.1.3 out of scope | 20.13 now records Condiment Timing's timed keystroke as an exception to adopted-by-default 2.1.3, for D37's reason, as the PRD, NFR14 and Story 15.1 do |
| Epic quality 1 (🟠): Story 13.1 breaks the Ascend UI until 13.2 | Epic 13's definition of done: until Story 13.2, the confirmation passes the first configured twist; 13.2 replaces it with the dialog |
| Epic quality 2 (🟠): Story 16.6 gates on seeds 1 to 20 | 16.6 gates on seeds 1 to 5 on nominal bounds (A1); seeds 6 to 20 are reported, and one outside a band is an owner item |
| GDD analysis 1 to 3: Fish Friday, open item 7, D49's questions lag the PRD | GDD synced: Fish Friday moves to Phase 3's rival balance pass; item 7 and the `counterFactor` heading say confirmed as shipped; D49 and the Phase 2 exit row list five questions |
| GDD analysis 4 and 5: the epic-list sentence and open item 3 are out of date | Both now name Epics 11 to 16 |
| Epic coverage: the assumptions index stops at D54 | D55 to D58 added to the GDD's index from `decision-log.md` |

Six stay open. None blocks Story 11.1:

- **No UX document** (warning, standing choice since Phase 1).
- **Screen-reader speech is not machine-checked** (warning; the owner's pass O2).
- **Story 16.5's hosted-URL Playwright run** happens after merge. Its spec names where it runs.
- **D33 events-cost test.** The Story 15.4 and 15.5 specs name it (test design, defaulted choice 7).
- **Shares rebuilt (12.1) and the Auto-buy switch saved (14.3).** The specs take architecture 20.5's and 20.8's defaults unless the owner reverses them.
- **Owner dependencies for Epic 16.** WebKit in CI (Open Item 23), the share-bar fix (Open Item 26), and owner checks O1, O3 and the phone half of O4 (Open Item 27).

### Critical Issues Requiring Immediate Action

None. The three major issues are fixed in this PR.

### Recommended Next Steps

1. **Owner:** review and merge this PR. It contains the readiness report, the fixes above and the Phase 2 keys in `sprint-status.yaml`.
2. **Owner, before the first Epic 11 merge:** decide epics Open Item 20. The recommendation is to hold `deploy.yaml` approvals from Epic 11 until Story 16.5, unless the live Phase 1 build needs a fix. Without that, an unfinished Phase 2 build reaches friends.
3. **Owner, before Story 11.2 if possible:** decide whether the Phase 1 playthrough proposals (Open Item 30, `epic-10-retro-item-96`) change anything. `mixed` pacing bears on M5, and a change would go through `bmad-correct-course` before 11.2 sets the regions 2 and 3 targets. Confirm or reverse the epic order (Open Item 18).
4. **Agent:** build Story 11.1 (tier-up into regions 2 and 3, `SCHEMA_VERSION` 5) with `bmad-build`. It first reads the `deferred-work.md` entries it owns.
5. **Any time before Story 16.5:** build `post-phase-1-share-bar-win-marker`, run owner checks O1, O3 and the phone half of O4 on the iPhone SE (3rd generation), and decide on WebKit in CI.

### Final Note

This assessment found 15 issues in four categories. None was critical. The three majors and six documentation issues are fixed in this PR. The six that remain are settled at spec time or are owner items for Epic 16. Phase 2 can start with Story 11.1 once this PR merges.

**Assessor:** Claude Code, running `gds-check-implementation-readiness` for the owner, 2026-12-31.
