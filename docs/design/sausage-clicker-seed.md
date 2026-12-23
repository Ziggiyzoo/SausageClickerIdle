# Sausage Clicker — Design Seed

**Status:** Authoritative. Decisions agreed in the design interview of 2026-12-11.
**Downstream agents:** treat every decision here as settled. Raise only gaps, contradictions, or items listed in §12. Do not reopen, re-ask, or offer alternatives to decided items.
**Numbers marked (placeholder)** are starting values for the balance config, to be tuned by the balance harness (§11). They are not design commitments.

---

## 1. Overview

| Field | Value |
|---|---|
| Title | Sausage Clicker |
| Genre | Idle / incremental (GDS game type: Idle/Incremental) |
| Platform | Browser first (desktop and mobile web). Native mobile later via Capacitor wrapper of the same codebase. |
| Release intent | Possible eventual release. First target: a functional test build for friends who play idle games. |
| Premise | You run a hotdog business competing for customers against a British fish & chip shop chain. Conquer locations one at a time across Britain, grow from a cart to a nationwide franchise, then sell up and move to a new dimension with a large bonus. |

**Pillars**
1. Exponential growth with layered prestige.
2. Always a visible goal: out-compete the chippy at this location.
3. Near-endless play: three prestige layers, generated regions, generated achievements, dimension twists.
4. Ads and mini-games are optional and never pay permanent progress. The game is fully balanced for players who never pay.

**Tone:** British and grounded, light puns. Absurdity is reserved for generated regions (e.g. "Lunar Kiosk") and dimension twists, so it escalates rather than starting at maximum.

---

## 2. Progression structure

Three nested loops: location (short), region (medium), dimension (long).

| Layer | Trigger | Resets | Keeps | Grants |
|---|---|---|---|---|
| **Location** (small prestige) | Rival share threshold reached → "Move on" button, pressed when the player chooses | Cash, items, item levels, Grill Master, active milestone effects | Dividends, shares, Franchise tree, achievements, permanent tree, purchases | Location joins dividend and share income; dominance sets its starting dividend % and share-rate bonus |
| **Region** (tier-up) | Beating a region's final location | Nothing beyond the location move | Everything | Business tier upgrade (cart → stand → …); 1–2 new item types |
| **Dimension** (big prestige) | Completing the configured unlock region (`dimensionUnlockRegion`) | World map, dividends, shares, Franchise tree, cash, items | Dimension currency, permanent tree, achievements, real-money purchases | Dimension currency; choice of next dimension twist |

### 2.1 World map

Hand-made regions, each with 3–5 locations (exact count in config):

| # | Region | Your tier | Rival shop (scales with you) |
|---|---|---|---|
| 1 | Village Fête | Cart | Fête chip stall |
| 2 | High Street | Stand | High street chippy |
| 3 | Seaside Promenade | Van | Chip van |
| 4 | Music Festival | Stall | Festival chippy |
| 5 | Shopping Centre | Kiosk | Food-court chippy |
| 6 | Football Ground | Concession stand | Stadium chip kiosk |
| 7 | City Centre | Diner | Sit-down fish restaurant |
| 8 | Nationwide | Franchise | Chain HQ (final boss: the owner) |

- `dimensionUnlockRegion` is config. Full game: 8 (Nationwide). Phase 2 test build: 3.
- After the last hand-made region, regions are generated: procedural names with escalating absurdity; they add multipliers to existing items rather than new items.

### 2.2 The rival: a fish & chip chain

- One recurring chain across the whole game. Each location's rival is one of its branches; Nationwide's boss is the chain's owner. This gives a story arc for little extra cost.
- Names are original and decided at GDD stage. Pun names such as "The Codfather" and "Oh My Cod" are used by real shops; any released name needs a trademark check.

**Market share (core mechanic)**
- Each location has a customer pool split between you and the rival: `share = yourIncome / (yourIncome + rivalIncome)`.
- Rival income follows a deterministic closed-form curve `rivalIncome(t)` per location, so offline progress can be calculated exactly.
- Win condition: `share ≥ winThreshold` (default 95%, placeholder). The rival leaves and can never win the location back.
- Winning unlocks a "Move on" button. There is no automatic advance. A win happens only while the game is running (decided 2026-12-11: nothing is bought offline). The button waits once won.
- **Dominance** at departure (share above threshold and/or time held after winning; formula at GDD stage) sets that location's starting dividend % and share-rate bonus. This is the single "stay longer" reward.

**Rival events**
- Occasional chippy-themed events temporarily cut your share or income, e.g. Fish Friday rush, free mushy peas promotion, rain shower sends everyone for hot chips.
- Countered by clicking (Grill Master value). They reward active play without punishing absent players.
- No rival events while offline.
- Counter strength is upgradeable in the Franchise tree. Auto-counter is a QoL unlock from an achievement (§5).

---

## 3. Economy

### 3.1 Currencies

| Currency | Source | Spent on | Horizon | Reset by |
|---|---|---|---|---|
| **Cash** (incl. dividends) | Items, clicks, and each conquered location paying a % of current income | Items, Grill Master, dividend % upgrades, Night Shift (§6) | Short | Location move resets cash; dividend % survives until dimension |
| **Shares** | Each conquered location yields a fixed amount per second, set by its region tier (+ dominance bonus) | Franchise tree (§3.6) | Medium (one dimension) | Dimension |
| **Dimension currency** | Dimension prestige | Permanent tree (§3.7) | Long | Never |

**Rule:** every reward in the game must state which of these three it pays. No fourth currency without a design decision.

### 3.2 Items (generators)

- Items build up across regions: 4 at Cart, +1–2 per hand-made region, about 12–16 by Franchise. Generated regions add multipliers to existing items, not new items.
- Cost growth per level about 1.0735× (placeholder; retuned from 1.07 in Story 8.2, owner OD3b). It must stay low enough for level-1000 milestones to be reachable late in a long location run; the balance harness checks this.
- All items and levels reset on location move.

### 3.3 Grill Master (click item)

- A levelled item with the same milestone rules as other items. Resets on location move.
- Click value = flat component × multipliers + X% of income per second (placeholder X).
- Counted clicks are capped at about 15 per second (placeholder) to stop auto-clickers distorting achievements and balance comparisons. The "click frenzy" customer reward lifts the cap temporarily.
- Clicking counters rival events.

### 3.4 Milestones

Applies per item level, to every item and to Grill Master. **Only the highest tier applies at each level:**

| Level | Tier | Reward |
|---|---|---|
| Multiple of 1000 | Huge | Unique signature effect for that item, e.g. Grill Master 1000: every click hits active rival events; Condiment Station 1000: customers appear twice as often |
| Multiple of 100 (not of 1000) | Big | Larger item multiplier (×3, placeholder) + small boost to all income |
| Multiple of 10 (not of 100) | Small | Item multiplier (×1.25, placeholder) |

So 10–90 are Small, 100 is Big (not Small), 1000 is Huge (not Big, not Small), and so on.

- Signature effects must be expressible as multipliers or rate changes on existing numbers, so the balance harness can model them.
- The first time any item reaches its 1000 milestone grants a permanent achievement (§5), so the rarest moments outlast the run.

### 3.5 Dividends

- Each conquered location pays a percentage of your **current** location's income, displayed as its own line ("Seaside: £X/s").
- Percentages across locations add together, never multiply, so the endless map cannot cause runaway income.
- Upgrading a location raises its %. Costs are priced as N seconds of current income × growth (placeholder), so they stay relevant at any scale.
- Starting % comes from dominance at departure.
- Survive location moves; wiped by dimension prestige.

### 3.6 Franchise tree (shares)

- Business operations upgrades: rival-event counter strength, customer frequency, starting cash after moving, global multipliers.
- **No QoL unlocks here**: losing auto-buy or bulk-buy on every dimension reset annoys players.
- No overlap with permanent-tree upgrades.
- Wiped by dimension prestige.

### 3.7 Permanent tree (dimension currency)

- Big multipliers, offline rate and cap upgrades, QoL unlocks, and content unlocks.
- Dimension milestones unlock content: dimension 2 unlocks the Order Memory mini-game; dimension 3 a new customer type; further unlocks at GDD stage.
- Dimension currency formula at GDD stage (based on progress within the dimension).

### 3.8 Dimension twists

- On dimension prestige, choose the next dimension from 2–3 offered twists.
- Each twist is a clear set of multipliers on existing numbers, with no new mechanics, so the harness can model it. Examples:
  - Vegan Dimension: item costs ×2, customer frequency ×3
  - Cut-throat Dimension: rivals grow faster, shares yield more
  - Night Market: better offline rate
- Beyond the hand-made twists, combinations are generated.
- Challenge runs (restricted runs for unique permanent rewards) are deferred to Phase 6.

---

## 4. Customers

- Appear every few minutes (placeholder), stay about 15 seconds.
- Types, each with a free reward and a bigger reward:
  - **Food critic:** temporary multiplier
  - **Bulk order:** lump of cash
  - **Investor:** shares
  - **Rival spy:** interacts with rival events (details at GDD stage)
  - further types unlocked by dimension milestones
- **Free reward:** cash or a short boost.
- **Bigger reward:** via a rewarded ad (mobile only) or a mini-game (web and mobile). Bigger rewards may pay shares.
- Mini-game route: has a cooldown; pays at most about 80% of the ad reward (placeholder). Ads have no cooldown.
- Customers never pay dimension currency or anything permanent.
- No customers while offline.

---

## 5. Achievements

- Each gives a small permanent income bonus (+1%, placeholder); bonuses add together. Survive dimension resets.
- Specific achievements unlock QoL features:
  - First region beaten → bulk-buy ×10 / ×100 / max
  - 50 rival events countered → rival-event auto-counter
  - more at GDD stage
- **Families** run forever via generated thresholds (e.g. earn 1e6, 1e9, 1e12, …), alongside hand-made and hidden joke achievements.
- First 1000 milestone per item → achievement.
- **No achievement rewards watching adverts.**

---

## 6. Offline progress

- Default: 50% of normal income for up to 8 hours (placeholders).
- The rival keeps growing on its curve while you're away, at 10% of normal speed for the whole absence (`RIVAL_OFFLINE_RATE`, decided 2026-12-12). Your share can only fall while away, so no location is won offline. An open tab, focused or not, is not away and earns at 100%; away means the game was not running (sleep, suspension, closed).
- No customers or rival events offline.
- On return: a "welcome back" summary, with a one-time ×2 on offline earnings via an ad or a mini-game (mini-game cooldown applies).
- If the device clock has gone backwards, offline time counts as zero.

**Offline upgrade routes**

| Route | Effect | Lasts until | Currency |
|---|---|---|---|
| Permanent tree | Raises rate and cap (main route) | Forever | Dimension currency |
| Night Shift purchase | Expensive extra rate/cap levels, priced as hours of current income | Dimension reset | Cash |
| Before-you-go boost | Next absence only: cap +4h, rate +25% (placeholders) | Next return | Ad or mini-game (mini-game cooldown applies) |
| Real-money boost | Permanent offline boost; survives dimension resets | Forever | £, mobile only (Phase 4) |

---

## 7. Mini-games

**Shared format (all mini-games)**
- 30 seconds or less; score maps to a reward band; a bad score still earns the minimum.
- Seeded randomness for testability.
- Pause when the tab loses focus.
- Playable with mouse, touch or keyboard.
- Implemented behind one shared interface so new mini-games plug in.

| Mini-game | Skill | Available |
|---|---|---|
| Sausage Catch: catch falling sausages, avoid burnt ones | Reactions | From start |
| Condiment Timing: stop the bar in the sweet spot | Timing | From start |
| Order Memory: repeat a customer's order | Memory | Unlocked at dimension 2 |

- **Arcade tab:** any mini-game, any time, for fun. No rewards; rewards come only through customers, the welcome-back ×2 and the before-you-go boost.

---

## 8. Monetisation (later phases)

- **Ads:** rewarded only, always optional. The web build has no ads. All ad calls go through one ad-provider interface; the web build ships without a provider.
- **Real money:** mobile only. The app store holds the purchase record and handles restore, so no backend is needed. All purchase checks go through one entitlement interface. Local, exportable saves must never be the source of truth for paid unlocks (they are trivially editable).
- **Balance rule:** fully balanced for non-paying, ad-free players. The balance harness runs that profile as its baseline.
- **Phase 4 work:** ad provider, UK GDPR consent for personalised ads, privacy policy, app store billing rules (vary by region and have changed recently; check at the time), mini-game cooldown tuning against ad income.

---

## 9. Presentation and UI

**Art:** interface first, placeholder art (cards, icons, CSS animation). Art direction comes after the game is functional (Phase 5). Define fixed art slots now:
- one stand sprite per tier
- one rival shop sprite per region
- one customer sprite per type
- map tiles

**Layout:** portrait-phone first, scaling up for desktop.
- Main screen: your stand facing the rival chippy; market-share bar across the top; item list below.
- Tabs: Map, Upgrades, Shares, Dimension, Achievements, Arcade, Settings.

**Number formats (player setting)**
1. **Named (default):** million, billion, … up to centillion, then two-letter codes `aa`–`zz`, then `Aa`–`Zz`, then scientific notation as the final fallback.
2. **Scientific:** e.g. 1.23e45.
3. **Logarithmic:** e.g. e45.08.

**Settings:** number format; buy amount ×1/×10/×100/max (once unlocked); reduced motion; sound on/off.

**Accessibility:** playable by keyboard; colour is never the only signal (market-share bar needs a numeric label or pattern).

**Audio:** none in Phase 1; event hooks only.

---

## 10. Technical constraints (fixed for architecture)

| Area | Constraint |
|---|---|
| Stack | TypeScript (strict), Vite. **No game engine.** UI framework (Svelte, Preact or plain DOM) is the architecture stage's choice, with rationale. |
| Game core | Framework-free, DOM-free module. Pure state transitions: `(state, dt, rng) → state`. Shared by UI, tests and the balance harness. |
| Big numbers | Big-number library required (doubles overflow near 1.8e308). Architecture stage chooses (e.g. break_infinity.js vs break_eternity.js) based on expected ceilings and performance. |
| Balance data | All tunable numbers in data/config files, never hard-coded. |
| Randomness | Seeded RNG everywhere, so harness and tests reproduce exactly. |
| Offline | Calculated analytically where possible (closed-form rival curve); otherwise bounded stepped simulation. |
| Saves | Local only. Autosave every 30s and when the tab is hidden. Versioned schema with automatic migrations. Export/import as text or file. 3 rolling backups. |
| Platform adapters | Interfaces for storage, clock, RNG, ad provider, entitlements. Web build: no ad provider, no entitlements owned. |
| Mobile readiness | Avoid APIs that break inside a Capacitor WebView. No backend. |
| Debug panel | Time skip, grant currency, set levels. Excluded from release builds by build flag. |
| Hosting | Static build on a host of the user's choice. No telemetry. |
| Diagnostics | "Copy diagnostics" button: game version + save data, for playtester bug reports. |
| Click cap | Enforced in core, not just UI. |
| Testing | Vitest for core; Playwright for end-to-end; balance harness as a CLI run in CI. |
| Code comments | Sparse. Record decisions, traps and non-obvious constraints only; never restate what the code does. |

---

## 11. Balance harness

A headless CLI that runs the real game core with a bot player and reports pacing. Used after every balance change and for playtest comparison.

- **Bot policy:** buy the purchase with the best payback time; move on at the win threshold (configurable delay to test the dominance reward); configurable click rate.
- **Profiles:** idle (0 clicks/s), active (5–10 clicks/s), non-paying baseline, payer (Phase 4).
- **Report:** time to first purchase, each location win, each region, first dimension; income share from dividends; currency totals over time.
- **Pass/fail targets** (placeholders; finalised at test-design stage with the user):
  - first location win: 5–15 min (active)
  - first region complete: 1–3 h
  - first dimension (Phase 2 config): 1–2 days of mixed play
  - no stage takes more than ~3× the previous comparable stage (stall detection)
  - dividends 10–40% of total income in mid-game
  - level-1000 milestones reachable on at least the cheapest items late in a long run
  - non-paying, ad-free profile meets every target

---

## 12. Open items for GDD stage

1. Rival chain name, branch and owner names (original; trademark check before release).
2. Item list per region: names, base costs, outputs (Phases 1–2 regions in full; later regions outlined).
3. Signature effect per item and Grill Master (must be multipliers or rate changes).
4. Customer types beyond the four listed; rival spy behaviour.
5. Formulas as parameterised functions: rival curve, dominance, dividend %, shares/s, dimension currency, click value.
6. Achievement list: hand-made, families, hidden.
7. Dimension twist list.
8. Locations per region (3–5).
9. Generated region naming scheme.

## 13. Out of scope (all phases unless noted)

Backend, accounts, cloud saves, multiplayer, leaderboards, telemetry. Deferred: mobile, ads, real money (Phase 4); art and audio (Phase 5); challenge runs (Phase 6).

See `sausage-clicker-phase-map.md` for build phases.
