---
title: 'Game Architecture'
project: 'SausageClickerIdle'
date: '2026-12-11'
version: '1.0-draft'
status: 'draft: awaiting owner review'
gdd: '_bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/gdd.md'
epics: '_bmad-output/planning-artifacts/epics.md'
fixed_constraints: 'docs/design/sausage-clicker-seed.md section 10'
---

# Sausage Clicker: Game Architecture

Seed §10 is fixed and not re-decided here: TypeScript strict + Vite, no engine, a DOM-free core of pure transitions `(state, dt, rng) -> state`, a big-number library for all currency, tunables in data files, seeded RNG, local versioned saves, platform adapters, a build-flagged debug panel, Capacitor-safe APIs, no backend, static hosting, click cap in core. This document decides everything §10 leaves open.

Prose is UK English. Identifiers and comments are American English.

## 1. Decision summary

| # | Decision | Choice | Affects |
|---|---|---|---|
| D-1 | UI framework | **Preact 11** with a small store hook | P1-E10, all UI |
| D-2 | Big-number library | **break_infinity.js 2.2.0**, behind a `core/big` facade, with a conformance suite that also runs against break_eternity.js | P1-E1 |
| D-3 | Simulation clock | Fixed logic step 100 ms; the core accepts any `dt` and integrates exactly between scheduled boundaries | P1-E1, E3 |
| D-4 | Rendering | Store snapshot published at most 10 Hz; CSS handles motion; `requestAnimationFrame` only while visible | P1-E10 |
| D-5 | Background tabs | An open tab keeps running at full rate whether or not it is focused or visible. Only a gap in wake-ups longer than `BACKGROUND_MAX_GAP_SECONDS` (sleep, OS suspension, reload) is *away* and settled offline (owner decision A-2) | P1-E6 |
| D-6 | Offline | Closed form only. Nothing is bought, won or spawned while away; the rival advances at `RIVAL_OFFLINE_RATE` (10%) of the whole absence (owner decisions A-1, A-3) | P1-E6 |
| D-7 | Saves | Versioned envelope, migration chain with fixtures, 3 backups spaced by time, `SC1:` base64 export, schema-validated import | P1-E7 |
| D-8 | Layout | `core`, `data`, `runtime`, `minigames`, `sim`, `platform`, `ui`, `debug`, `app`, with lint-enforced import rules | all |
| D-9 | Mini-games | Pure `MiniGame` state machines driven by host-supplied `dt` and normalised input; host enforces the duration limit | P1-E9 |
| D-10 | Click cap | Token bucket on simulation time, inside `core` | P1-E2 |
| D-11 | Harness | Node CLI over the real core; event-driven virtual time; pluggable bot policies; versioned JSON + Markdown report; exit codes for CI | P1-E3 |
| D-12 | Validation library | valibot (config, save import) | P1-E1, E7 |

Epic IDs: `P1-En` in this document is Epic `n` in `epics.md`. The GDD-folder epics stub that first used these IDs is retired.

## 2. Owner decisions and open items

Three gaps in the seed and GDD were resolved by the owner on 2026-12-11. The seed (§2.2, §6) and GDD wording that said a location could be won offline has been changed to match.

**A-1. No wins offline (decided).** Offline, purchases do not happen, so income is constant while the rival's grows and your share can only fall during an absence. A location is therefore **won only while the game is running**, and the **Move on** button appears from play, not from a settle. Auto-buy (Phase 2 permanent tree) works only while the game is running. There is no offline purchasing and no stepped offline simulation.

**A-2. Background tabs keep running (decided).** Focus and visibility do not change the earning rate. An open game left in another tab or window, 24 hours a day, earns at 100%.
- The runtime switches from `requestAnimationFrame` to a 1 s timer while hidden. Browsers throttle that timer (Chrome's intensive throttling can reduce it to one wake-up a minute), which loses nothing because `step` is exact for any `dt` (§6.2).
- While hidden, customers and rival events do not spawn (they would expire unseen). This follows the seed's "rewards active play without punishing absent players".
- *Away* means the wake-up gap exceeded `BACKGROUND_MAX_GAP_SECONDS` (default 120 s, placeholder): laptop sleep, OS suspension of a mobile app, a discarded tab, or a closed and reopened game. Only then does `settleOffline` run (§7.2, §8).

**A-3. Rival time while away (decided).** The rival advances at `RIVAL_OFFLINE_RATE` = **0.1** (10%, owner figure) of the **whole** absence, not only the credited part: `rivalDt = RIVAL_OFFLINE_RATE * awaySeconds`. Your income still earns only for the credited seconds, at the offline rate and cap. So the rival's offline growth is independent of the cap, and a long absence costs share, but far less than real time would.

**Effect on pacing.** The rival's curve is bounded by a per-location ceiling (`RIVAL_LIMIT`, owner decision D23), so a long absence costs at most the gap between the rival's income now and its ceiling. Share can never fall below `income / (income + RIVAL_LIMIT)` however long you are away. The harness `mixed` profile and a "long absence" profile (3 days away) measure the cost, and `RIVAL_OFFLINE_RATE` is a config value to tune with the owner at test design.

Further assumptions made are marked **[ASSUMPTION]** in place and collected in §14.

## 3. UI framework: Preact

| | Plain DOM | Preact | Svelte 5 |
|---|---|---|---|
| Runtime in bundle | 0 | about 4 kB gzip (about 6 kB with `compat`, not needed) | about 10 to 15 kB gzip, per-component code on top |
| Build requirement | none | Vite preset (esbuild JSX, no compiler) | Vite plugin and compiler; `.svelte` files need svelte-check beside `tsc` |
| Frequent numeric updates | manual diffing, error-prone | vdom diff of a small tree at 10 Hz | fine-grained, fastest |
| Test story | hand-rolled | Vitest + Testing Library, Playwright | same, plus compiler in the test pipeline |
| Maintenance risk | none | low, tiny API | moderate, compiler majors move often |
| Agent consistency | highest drift risk: no component model | TSX, one mental model | custom syntax agents get wrong more often |

**Decision: Preact.**
- The UI is small: about 7 tabs, a 15-row item list, a share bar. A vdom diff of that tree at 10 Hz is far inside the 60 fps budget on a 2020 mid-range phone, so Svelte's fine-grained advantage buys nothing measurable here.
- It stays plain TypeScript. `tsc --strict` checks components; there is no second compiler, and `make lint` has one type checker to run.
- Smallest runtime inside a Capacitor WebView, where parse time counts.
- The harness and tests never import it, so the choice is reversible: `ui/` only reads store snapshots and dispatches actions.

**Trade-off accepted:** less ergonomic reactivity than Svelte. Mitigation: a single `useGame(selector)` hook over the runtime store (§7.3), selectors that return primitives or stable references, and no component-local game state.

**Rejected:** plain DOM (no component model, so each agent invents its own update scheme); Svelte (second toolchain for a UI this small).

**Revisit if** the Phase 1 performance run (§12) misses 60 fps on the reference phone or the throttled proxy and profiling blames reconciliation.

## 4. Big numbers: break_infinity.js

### 4.1 Ceilings

| Source | Magnitude |
|---|---|
| Items: `1.0735^level` to level 1000 (retuned from 1.07 in Story 8.2), per milestone-multiplier stack | about `6e30` times the base cost per item, `1e60` combined output terms |
| Region steps: `RIVAL_REGION_STEP^region` and generated `1.15^n` | `n = 1000` generated regions is about `1e61`; rival `14^1000` is about `1e1146` |
| Three prestige layers: multiplicative stacks, twists, Dimension currency `sqrt` growth | well under `1e100000` for any plausible run |
| Rival curve, bounded by `RIVAL_LIMIT` | at most `RIVAL_LIMIT_RATIO` times its base, trivial |

Everything stays in plain exponent ranges. Nothing in the design needs tetration or a layer above exponent. I measured break_infinity: `14^1,000,000` gives `1.0856e1146128` and `1.15^1e17` gives `1e6069784035361165`. Both are far beyond need; break_eternity agrees on the mantissa and differs only in the last exponent digits, which are beyond double precision anyway.

### 4.2 Comparison

| | break_infinity.js 2.2.0 | break_eternity.js 2.2.2 |
|---|---|---|
| Range | up to about `1e(9e15)` | up to tetrational (`10^^1e308`) |
| Speed | **about 7x faster** in my micro-benchmark (2M iterations of add, mul and pow: 0.68 s vs 5.0 s, Node 26) | slower: layer branching on every op |
| Size | 111 kB unpacked | 1.9 MB unpacked |
| Last release | **2023-02-26** | 2026-11-13 |
| Dependencies | none | none |

My benchmark is a rough mixed-operation loop, not the real core. It shows the order of magnitude only.

**Decision: break_infinity.js.**
- The harness runs days of virtual time with every purchase decision, and the offline target is an 8 h catch-up under 1 s. Cost per operation is the binding constraint, and the extra range of break_eternity is unused.
- A smaller bundle matters in a WebView.

**Risk accepted, recorded for the PR dependency note** (`docs/standards/security.md`: check maintainer release activity): break_infinity has had no release for almost four years. It is stable, dependency-free and small enough to vendor if it is ever abandoned. Mitigations:
1. **`core/big` facade.** The rest of the code imports `Big` and a function set (`add`, `mul`, `div`, `pow`, `log10`, `gt`, `floor`, `fromNumber`, `fromString`, ...) from `core/big`, never the library. Swapping is a one-file change.
2. **Conformance suite** in `core/big/big.contract.test.ts` runs the same property tests (round trip, monotonicity, `add` associativity within epsilon, `pow`/`log10` inverses) against both libraries. break_eternity is a `devDependency` for this only, so the exit door is tested, not assumed.
3. **Lint rule** forbids importing either package outside `core/big`.

### 4.3 Rules
- All currency, cost, rate, multiplier and score-to-reward values are `Big`. Plain `number` is for counts below 2^53 (levels, seconds, clicks) and ratios in [0, 1].
- **Serialisation:** `encodeBig`/`decodeBig` in `core/big/codec.ts`, a string `"<mantissa>e<exponent>"` carrying full double precision. A property test asserts `decodeBig(encodeBig(x))` equals `x` in value. `encodeBig` normalizes a mantissa that arithmetic left outside [1, 10), which can move such a value by an ulp; a normalized value comes back unchanged. Never use `toString()` for saves: it rounds.
- **Determinism trap:** `Math.pow`, `Math.exp` and `Math.log` are not guaranteed bit-identical across JS engines. The harness is bit-reproducible only on the same Node build. CI pins Node with `toolchain.env` (`NODE=26`). Golden-report comparisons use a tolerance (§13.6), never byte equality across machines.
- **Display** (`ui/format/`) is not in `core`. Number formats (named, scientific, logarithmic) are pure functions `format(Big, settings) -> string`, unit tested including the centillion, `aa` to `zz`, `Aa` to `Zz` and scientific fallbacks.
- **As built (Story 7.5, `ui/format/format.ts`).** `format(value, { numberFormat })` takes `'named'`, `'scientific'` or `'logarithmic'` and reads the value only through `encodeBig` (shortest round-trip mantissa digits, so truncation is exact) and the `core/big` comparisons. Settings storage and the control are Story 7.6; the shell does not use the formatter yet (Epic 10).
  - Owner decision OD4: below 1e6 every format shows the number grouped with commas, up to two decimals, trailing zeros dropped (`999,999`, `12.5`), zero is `0`, and every format truncates (`1.999e6` is `1.99 million`).
  - From 1e6, Named is the mantissa (up to two decimals, trailing zeros dropped) and a short-scale name per factor of 1,000: `NAMES` (million to centillion, 100 names, Conway-Wechsler joins with the dictionary spellings of 15, 16 and 19), then `aa` to `zz` (1e306 on), then `Aa` to `Zz` (1e2334 to 1e4361), then Scientific from 1e4362. Scientific is `1.23e45`.
  - Logarithmic is `e45.08` with always two decimals, the log cut by `Math.floor` with a 1e-9 allowance (hundredths) so a float error never reads a hundredth high; a value within 1e-11 above a hundredth boundary reads one hundredth low.
  - A negative value is `-` plus the magnitude's text. NaN, or a value that overflowed past the library's exponent limit, reads `NaN`; a nonzero value that underflowed past it reads `0`; a saturated Infinity reads as the largest representable value (`1e9000000000000000`), owner-to-confirm. An unknown `numberFormat` reads as Named.

## 5. Module layout and dependency rules

```
src/
  core/            pure game logic: no DOM, no timers, no I/O, no Date.now
    big/           Big facade, codec
    rng/           sfc32 streams
    config/        config TYPES and valibot schemas (not the data)
    state/         GameState, initialState, derive (selectors)
    economy/       items, milestones, clicks (cap), dividends, shares
    rival/         curve, share, events, dominance
    prestige/      location, region, dimension, twists
    offline/       closed-form settle (no stepped path)
    customers/     spawn, offers, reward resolution
    achievements/
    save/          envelope, migrations/, codec, validate
    ports/         adapter INTERFACES (types only)
    index.ts       createCore(config) -> { step, apply, derive, settleOffline, ... }
  data/            all tunables: balance.ts, items.ts, regions.ts, achievements.ts,
                   customers.ts, twists.ts, targets/ (harness pass criteria)
  runtime/         imperative shell, still DOM-free: store, loop, autosave, lifecycle
                   (runtime.ts composes step-loop.ts, wake-up.ts and, in dev builds, debug-hooks.ts)
  minigames/       MiniGame interface, registry, sausage-catch/, condiment-timing/
  sim/             harness library: bots, profiles, metrics, report, targets, cli.ts
  platform/        adapter implementations: web/, memory/ (tests), capacitor/ (Phase 4)
  ui/              Preact: tabs, components, format/, input/, minigame views
  debug/           debug panel (dynamically imported behind __DEBUG__)
  app/             composition root: main.ts (with render-guard.ts, show-failure.ts), build flags
tests/e2e/         Playwright
```

### 5.1 Import rules (enforced by `make lint`)

| Module | May import | Must not import |
|---|---|---|
| `core` | `core/*`, `big` lib (only in `core/big`), valibot | everything else, any DOM or Node global typed API |
| `data` | `core/config` types | all else |
| `runtime` | `core`, `data` types | `ui`, `platform` implementations, DOM |
| `minigames` | `core` (types, rng), nothing visual | `ui`, `platform`, DOM |
| `sim` | `core`, `data`, `minigames`, `platform/memory` | `ui`, `runtime`, `debug` |
| `platform` | `core/ports` | `ui`, `runtime` |
| `ui` | `core` types and pure selectors, `runtime` (types and store), `minigames` | `platform` directly |
| `debug` | `runtime` debug hook, `core` types | shipped to release (see §10) |
| `app` | everything | n/a |

**Mechanism:** ESLint `no-restricted-imports` with per-directory overrides, plus `dependency-cruiser` as a second check with an explicit rules file `.dependency-cruiser.cjs`. Both run in `make lint`. Core also bans globals with `no-restricted-globals` (`window`, `document`, `localStorage`, `Date`, `performance`, `setTimeout`, `requestAnimationFrame`) and `no-restricted-properties` for `Math.random`. A forbidden import or global is a lint failure, not a review comment.

**Why `runtime/` exists.** The loop, store and autosave are not game rules, but they are not DOM either. Keeping them DOM-free lets Vitest drive the real shell with a fake clock and in-memory storage, so autosave, offline-on-load, backup rotation and lifecycle behaviour are unit tested without a browser. Playwright is then left with true end-to-end checks.

**Why config types live in `core` and data lives in `data`.** The core receives its tunables by injection (`createCore(config)`), so the harness can run an alternate balance and tests can run a tiny one. `data/` is checked against the `core/config` schema at boot and at lint time.

### 5.2 Ports added to the fixed list

Seed §10 names storage, clock, RNG, ad provider and entitlements. The shell also needs three small ports, all in `core/ports`:
- `Lifecycle`: `onHidden`, `onVisible`, `onPageHide`. Web: Page Visibility API and `pagehide`. Capacitor: App `appStateChange`.
- `FrameScheduler`: `request(cb)` and `cancel`. Web: `requestAnimationFrame` with a `setInterval` fallback; tests: manual stepping.
- `Timers`: `after(ms, cb)` returns a handle; `cancel(handle)`. Web: `setTimeout`; tests: a manual timer set. The hidden-tab 1 s wake uses it, because `FrameScheduler` does not fire in a hidden tab. `Platform.timers` is required.

| Port | Shape | Web build |
|---|---|---|
| `StorageAdapter` | `read(key)`, `write(key, value)`, `remove(key)`, all `Promise` | `localStorage` |
| `Clock` | `wallNow(): number` (epoch ms), `monotonicNow(): number` | `Date.now`, `performance.now` |
| `RngFactory` | `fromSeed(seed): Rng` | sfc32 |
| `AdProvider` | `isAvailable()`, `showRewarded(): Promise<'rewarded'|'dismissed'|'failed'>` | **absent** |
| `Entitlements` | `owned(sku): boolean`, `restore(): Promise<void>` | owns nothing |
| `Lifecycle`, `FrameScheduler`, `Timers` | as above | browser |

**Storage trap.** The `Promise` shape is for Capacitor (`@capacitor/preferences` or SQLite replaces `localStorage`, which iOS can purge under storage pressure). The web implementation must perform the `localStorage.setItem` **synchronously** inside `write` before returning its promise, because `pagehide` handlers cannot await. The web adapter also calls `navigator.storage.persist()` once.

**Entitlement trap** (seed §8). Paid unlocks are never written to the save. `derive(state, ctx)` takes `ctx.entitlements: ReadonlySet<string>`, populated by the shell from `Entitlements.owned` at start and after `restore()`. Editing a save cannot grant an unlock.

## 6. Core design

### 6.1 State and API

```ts
const core = createCore(config)             // closure over the validated config
core.step(state, dt, rng): GameState        // seed signature, config closed over
core.apply(state, action): GameState        // buy, click, moveOn, ascend, claim, ...
core.applyResult(state, action): { state, result }   // same, plus why an action changed nothing: 'ok' | 'insufficient' | 'unknown' | 'locked' | 'capped' | 'notWon' | 'noNext'
core.buyable(state): readonly string[]      // item ids the current region allows (the region gate for `buy`)
core.derive(state, ctx): Derived            // income/s, costs; pure, memoised
core.rival.income(state): Big               // rival income now, closed form of state.time - state.arrivedAt
core.rival.share(state, ctx): number        // yours / (yours + rival), computed as 1 / (1 + rival / yours) so it cannot rise when only the rival grows (A-1); 0 when yours is not above 0; pure, not memoised
core.settleOffline(state, away): { state, summary }   // closed form, no RNG
```

- `apply` takes no `rng` today. An action that draws randomness adds the parameter, with the story that needs it (none does yet).
- `GameState` is plain data (no classes, no functions, no `Date`), `Big` fields included. Transitions return new objects and share unchanged subtrees. At 10 Hz with about 20 items this costs nothing; the harness does not step at 10 Hz (§13).
- **Grill Master and clicks.** `state.grillMaster` (level) and `state.clicks` (counted clicks) are plain numbers, separate from `owned`. Grill Master is bought with `{ type: 'buy', item: 'grill-master' }`, an id reserved in config validation and priced in `derive().itemCosts` like any item. `derive().clickValue` follows the GDD formula; `apply({ type: 'click' })` pays it. Until Story 2.3 every click counts.
- **Rival and share (Story 4.1).** `state.region` and `state.location` (0-based indexes into the config) and `state.arrivedAt` (simulation time of arrival) place the player; they are plain data. Rival income and share vary with `state.time`, not with the revision, so they live in `core.rival` (`src/core/rival/`), outside the memoised `Derived`. `core.rival.base(region, location)`, `limit` and `growth` read `RIVAL_*` and the location's `rivalGrowthScale` from config; `RIVAL_LIMIT` is `RIVAL_BASE * RIVAL_LIMIT_RATIO` per location. Rival seconds are `max(0, time - arrivedAt)`; Epic 6 credits offline rival time by moving `arrivedAt` back, Story 4.2's Move on sets `location`, `arrivedAt` and `win`, and never `region`. Income is a `Big` (region steps pass a double), share a plain number in [0, 1].
- **Win and Move on (Story 4.2).** `state.win` is `null` until the location is won, then `{ heldSince, peakShare }`: the simulation time of the win and the highest share seen from then until Move on (D15). It is plain data, saved with the run (`map` in the payload), and never read by `derive`. The win check (`createWinCheck`, `src/core/rival/win.ts`) marks the win when `share >= WIN_THRESHOLD`, raises one `win` outbox event, and afterwards only raises `peakShare`; the win is permanent until Move on. `{ type: 'moveOn' }` is rejected, with the state returned as the same object, when the location is not won (`'notWon'`) and when it is the last of its region (`'noNext'`: Phase 1 stays there, D17; see the region bullet below). Otherwise it raises a `beforeMoveOn` event for Epic 7's autosave, moves to the next location, sets `arrivedAt` to now (the rival timer restarts at `t = 0`), resets Cash to `START_CASH`, items, Grill Master and `locationClicks` (Story 8.3), empties the click bucket, clears `win`, and bumps the revision (D16). It keeps counters (`clicks`), the seed and rng words, `debugUsed`, `pending` and boundaries of every kind but the rival event's, which it drops together with `activeEvent` (Story 4.5); the stories that add customer and boost boundaries must drop their own kinds there, never the mini-game cooldown. `core.checkWin(state)` runs the same check for a caller that changes income outside `apply` and `step`; today only the debug `setLevel` hook does.
- **Dominance and the conquered record (Story 4.3).** `core.dominance.score(peakShare, secondsHeld)` applies the GDD formulas and returns the two scores, `dominance`, `startDividendPct` and `dominanceBonus`; scores clamp to [0, 1] with NaN read as 0, and `dominance` is clamped too, because config validation lets the two weights sum to 1 only within 1e-9, so the ranges hold exactly. `core.dominance.conquer(state)` builds the record for the won location the player is in, with the seconds held measured in simulation time as `state.time - win.heldSince`, and throws when the location is not won. Move on appends it, before the D16 reset, to `state.conquered`: a plain list of `{ region, location, peakShare, secondsHeld, dominance, startDividendPct, dominanceBonus }`, saved with the run. `derive` reads it for dividends since Story 5.1 (below, and it is in derive's memo key); Epic 5 pays Shares from it too. The win check appends the final location's record with the same function at the win (D17, below).
- **Region 1 progression and the end of the slice (Story 4.4).** A location carries a `rivalName` (the GDD's Batterside branch), and the location count of a region is config. `buy` accepts Grill Master and the items in `itemIds` of the region in `state.region`; any other configured item returns `'locked'` with the identical state and no charge (an id in no region is still `'unknown'`). `core.buyable(state)` lists what `buy` accepts there, and the harness bot chooses from that list, so it has no reachability rule of its own. When the win check marks the win of a region's last location it also raises one `regionComplete` outbox event, sets `state.endOfSlice` (plain data, saved, never read by `derive`), and appends that location's record to `state.conquered` through `core.dominance.conquer`: the win has just happened, so `secondsHeld` is 0 and dominance comes from `peakShare` alone. A state that already has `endOfSlice` is left alone by the win check (no event, no record), and a record already present for that region and location is not added twice, so a loaded state never re-raises the event (Story 7.1's loader restores `endOfSlice` from the save). Move on at that location stays `'noNext'`: the player keeps playing there with every system running, and the end-of-slice screen is Epic 10.
- **Dividends (Story 5.1).** Each record in `state.conquered` pays one Cash line, `pct x currentLocationIncome`, where `pct` is the record's `startDividendPct` plus its upgrades (Story 5.2, below) and `currentLocationIncome` is the income of the location being played before events and excluding every dividend line, so a dividend never feeds a dividend. The percentages add: total income is `locationIncome x (1 + sum of pct)`. The record of the location the player is in pays nothing to itself, so the final location's record, made at its win and never refreshed (owner decision OD2, 2026-12-21; there is no Phase 1 effect because it is the current location), contributes nothing. `Derived` gains `locationIncomeBeforeEvents`, `dividends` (the lines: `region`, `location`, `pct`, `income`) and `dividendIncome`; `incomeBeforeEvents` and `incomePerSecond` are the totals (a `yours` event scales the total, dividends included). `step` pays the total into Cash, the win check and `core.rival.share` read it, so a dividend can win a location. `clickValue` and the counter's goal read the location income alone, so the Epic 2 and 4 economies are unchanged. Derive's memo key holds `conquered` by identity (the win check appends the final record without a revision bump), `region` and `location`; a percentage that is not a number from 0 to 1 throws a `StateError`. Move on keeps `conquered`. The harness bot's payback policy reads `incomeBeforeEvents`, which is now the total, so it values an item at what it adds to dividend-paying income; the income-curve check reads the same total (dividends only grow within a location, so it still catches a real fall). A stored level that is not a whole number from 0 to `ceil(DIVIDEND_CAP / DIVIDEND_STEP)` (0 for a zero step, bounded by the largest safe integer) makes `derive` throw a `StateError`; the bound belongs to the current config, so a save made under another cap or step needs the loader (Story 7.1) to clamp or migrate it.
- **Dividend upgrades (Story 5.2).** `{ type: 'buyDividend', region, location }` raises one place's percentage by `DIVIDEND_STEP`. The per-place levels are `state.dividendLevels` (key `region.location`, `dividendKey`), state of Epic 5's own: the `conquered` list stays an append-only list of departure facts (Story 4.3 decision). The levels are saved (`serializeState`), kept by Move on, bumped with the revision on a purchase, and held in derive's memo key by identity. A line's percentage is `min(DIVIDEND_CAP, start + level x DIVIDEND_STEP)` (never cutting a stored start above the cap), so the last step is clamped, not refused. Each `DividendLine` also carries `level`, `maxed` and `upgradeCost = DIVIDEND_UPGRADE_SECONDS x incomeBeforeEvents x DIVIDEND_UPGRADE_GROWTH^level`. The price reads the player's total income before events: the GDD calls it `currentIncomePerSecond` (not `currentLocationIncome`), and before events a rival event cannot reprice it (owner to confirm). `apply` returns `unknown` (not two integers, or a place outside the config), `notConquered` (no paying record: never conquered, or the location being played, OD2), `maxed` (at the cap) or `insufficient`, each with the same state object returned (ASVS 2.2.1); on success it emits the `buy` hook and runs the win check, since a higher dividend can win the location.
- **Shares (Story 5.3).** `state.shares` (held) and `state.sharesEarned` (every Share ever earned, never spent; the Franchise of Story 5.4 spends from `shares` only) are `Big`, start at 0, are saved (`serializeState`, encoded) and are kept by Move on. Each record in `state.conquered` has a `ShareLine` in `Derived.shares`, `SHARES_BASE x SHARES_TIER_GROWTH^region x (1 + dominanceBonus)` per second, and `Derived.sharesPerSecond` is their sum. `regionTier` is the 1-based region number (region 1, the Cart, is tier 1), so the exponent is the record's 0-based `region` (confirmed by the owner, 2026-12-21). Unlike a dividend line, the played place's record pays Shares: the GDD says the final location's record "pays dividends and Shares", OD2 removes only the dividend, and Shares feed nothing back into the income that earns them (confirmed by the owner, 2026-12-21). `step`'s `advanceTo` adds `sharesPerSecond x span` to both fields beside Cash, so step-size invariance holds for Shares for the same reason: the rate changes only at a boundary or an action, never inside a segment. `derive` throws a `StateError` for a bonus that is not a finite number from 0 up. The held and earned totals feed no derived value and are not in derive's memo key (tests fail if derive starts reading them); the lines and the rate depend on `conquered`, which is. A Franchise purchase spends `shares` and leaves `sharesEarned` alone (below). The stored `shares`, `sharesEarned` and each `dominanceBonus` are checked by `derive` (a `StateError` for a record outside its range), after the dividend checks, so a state with two corrupt records reports the dividend error first; the harness faults when the Shares rate is not finite at any region of the config.
- **Franchise tree (Story 5.4).** Config has a `franchise` list of exactly four entries (`sharper-tongs`, `open-late`, `float-in-the-till`, `franchise-handbook`), each with `maxLevel`, `baseCost`, `costGrowth` and an `effect` whose meaning the id fixes (Tongs adds it to counter strength per level, Open Late multiplies the customer interval by it, Float is minutes of previous income, the Handbook multiplies income by it; the schema checks each range). The levels are `state.franchiseLevels` (by id), saved, kept by Move on (only dimension prestige, not in Phase 1, wipes them), held in derive's memo key by identity and bumped with the revision on a purchase. `Derived.franchise` has a line per upgrade (`level`, `maxLevel`, `maxed`, `cost = baseCost x costGrowth^level` Shares), which `apply` reads so the core and the UI agree. `{ type: 'buyFranchise', id }` returns `unknown` (not a string naming one of the four), `maxed` or `insufficient`, each with the same state object (ASVS 2.2.1); success deducts from `shares` only, bumps the revision, raises the `buy` hook and runs the win check, since the Handbook raises income. A stored level that is not a whole number from 0 to `maxLevel`, or an id outside the four, makes `derive` throw a `StateError`. **Handbook** multiplies the location's item income (beside Big milestones and Bun Tray), so a dividend line, being a percentage of that income, scales with it; the click's income share scales and its flat part does not; the share Story 4.1 computes sees the larger total, and a counter's goal (`counterFactor x locationIncomeBeforeEvents`) rises with each Handbook level, while a click's value rises with it too through its income share (owner to confirm). **Sharper Tongs** is supplied by `createCore` through the Story 4.6 `counterStrength` hook as `1 + effect x level`, multiplied by any hook a caller passes. **Open Late** scales `Derived.customerIntervalMultiplier` (with Condiment Station's signature); nothing consumes it until Epic 9 (OD5). **Float in the Till**: Move on sets Cash to `START_CASH` plus `effect x 60 x level x previous income`, where previous income is `incomeBeforeEvents` (dividend lines in, rival events out) of the location being left, measured at the Move on (OD5; owner to confirm that the gift is added to `START_CASH`, as the GDD says "+"). Post-Epic 5 config rules (agent/post-epic-5): a Franchise `costGrowth` is at least 1; `DIVIDEND_UPGRADE_SECONDS` is above 0 and `DIVIDEND_UPGRADE_GROWTH` at least 1; the item ids `dividend` and `franchise` are reserved beside `grill-master` because the harness counts those purchases under them; `derive` refuses a stored dividend level above `ceil(DIVIDEND_CAP / DIVIDEND_STEP)` (0 for a zero step), so a save made under a different cap or step needs the loader (Story 7.1) to migrate it. Without `--phase-exit`, a run that completed region 1 fails when the `dividend` stage (a region of at least three locations) or the `moveOn` stage is absent for a profile that carries its target (a config whose region 1 has under three locations is exempt from the dividend stage), and a pairing partner that stopped before completing region 1 is a harness fault.
- **Derived values are never stored.** `derive` recomputes income and costs from state (share lives in `core.rival`, which varies with time), memoised on a per-state revision counter that purchases, milestones and boost changes bump. The same function serves UI, bot and tests, so they cannot disagree.
- **Rival events (Story 4.5).** `config.events` lists the three events (`id`, `name`, `target` `yours` or `rival`, `multiplier`, `durationSeconds`, `counterFactor`). `state.activeEvent` is `null` or `{ id, target, multiplier, counterFactor, counter, startedAt, endsAt }` (`counter` is a `Big`, zero at the start, filled by clicks: Story 4.6, section 6.4); `multiplier` and `endsAt` are already scaled by the Tea Urn, fixed when the event starts (duration x `eventDurationMultiplier`; `1 + (m - 1) x eventImpactMultiplier`, so x0.5 becomes x0.75). It is plain data, never saved, and part of derive's memo key. Two boundary kinds, `eventStart` and `eventEnd` (`core/rival/events.ts`), are registered in `createCore`. `eventStart` draws the type from the `events` stream (`int(events.length)`, all equally likely), sets `activeEvent`, schedules `eventEnd`, bumps the revision and raises `eventStart` (payload `id`); `eventEnd` clears it, raises `eventExpired` (payload `id`, Story 8.3: only at the natural end, never for a counter, Move on, a reload or an offline settle) and schedules the next start `(0.5 + u) x EVENT_INTERVAL` later (owner decision OD4: uniform in [0.5, 1.5] x `EVENT_INTERVAL`, measured from the end). `createStep` takes a `prepare` hook that runs at the start of every call with the live rng: while `attention` is true and no event is active or scheduled it draws the first gap, which is how events begin and how they resume after a hidden start was dropped (a start that falls due while `attention` is false does nothing and reschedules nothing) or Move on cleared them. Your income: `derive` multiplies `incomePerSecond` by a `yours` event's multiplier and also returns `incomeBeforeEvents` (what the harness's income-curve check reads, D25); `clickValue` is computed from the income before the event. The rival's: `core.rival.income` multiplies the curve by a `rival` event's multiplier, so share, the win check and dominance see it. `serializeState` leaves out `activeEvent` and the two event boundary kinds and keeps the stream words (`rng`). Clicks can end an event early (section 6.4). `createStep` also throws a `StateError` when a whole `MAX_BOUNDARIES_PER_STEP` fires with the clock where the call began, which is a handler rescheduling itself at the current time.
- **Events for the outside world** (audio hooks, toasts, achievement pop-ups) go to `state.outbox: GameEvent[]`, which is transient, excluded from saves, and drained by `runtime` via `drainOutbox(state)`. The pure signature is preserved and the hooks that Phase 5 audio needs exist from day one. The outbox is unordered by time (owner decision 2026-12-23): events are in emission order, and `at` is not monotonic (a `clickBatch` back-dates its click events after an earlier buy). A consumer that needs time order sorts by `at` (a stable sort, so equal times keep emission order).
- **All time is simulation time.** The core never reads a clock. `state.time` (seconds) advances only through `step`. Timers (customers, events, boosts, cooldowns) are stored as absolute simulation times.

### 6.2 Exact integration between boundaries

Income is piecewise constant: it changes only at purchases, milestone crossings, boost starts and ends, event starts and ends, and customer effects. `step(state, dt)` therefore:
1. finds the next scheduled boundary `b` inside `[0, dt]` (customer spawn or expiry, event start or end, boost expiry, cooldown end);
2. integrates cash, shares and the rival exactly across the interval (`cash += income * Δ`; the rival is evaluated from its closed form);
3. fires the boundary, recomputes income, re-evaluates the win check, repeats until `dt` is spent.

**Auto-buy** (Phase 2) is a boundary too: when owned, the instant the best-payback purchase becomes affordable, `(cost - cash) / income`, is computed in closed form and the purchase fires there, so a coarse background step buys exactly what a 100 ms step would. At most `MAX_BOUNDARIES_PER_STEP` (500) fire per `step` call; any remainder of `dt` carries to the next call. Customers and rival events spawn only while `state.attention` is true, a transient flag the runtime sets from the lifecycle (`{ type: 'setAttention', on }`).

Consequences: any `dt` is valid, so the live loop (100 ms), the harness (seconds) and offline (minutes) all use the same function, and results do not depend on step size apart from the placement of player actions.

**Win check runs after every income change, not on a timer.** Your share only *rises* at the instant income rises (a purchase or boost), then decays as the rival grows, so share peaks right after income changes. The check therefore runs in `apply` after any action that changes income, and at each boundary inside `step`. It records `peakShare`, and `heldSince` when the threshold is first crossed. In `apply` today that is a buy; in `step` it is `createStep`'s `winCheck` argument, called after each boundary handler, so a boundary that raises income wins on the same revision. `settleOffline` never runs it: with no purchases, share cannot newly cross the threshold (A-1).

### 6.3 Seeded RNG

- **Algorithm:** sfc32, four 32-bit words, seeded through splitmix32 from a 32-bit seed. Small, fast, no dependency, and its statistical quality is well beyond what the game consumes.
- **Named streams.** `rng.stream('events' | 'customers' | 'minigame' | 'generation' | 'bot')` derives an independent generator from `hash(runSeed, name)`. Adding a draw in one system does not shift any other system's sequence, which keeps harness comparisons stable across unrelated changes.
- **Serialisable.** Each stream's four words are saved in `state.rng`. A reload continues the sequence, so a saved run stays reproducible. The `Rng` argument to `step` is the stream bundle bound to `state.rng`, and the core writes the advanced words back into the returned state.
- `Math.random` is a lint error everywhere under `src/`.

### 6.4 Click cap (D-10)

- A token bucket on simulation time lives in state as `clickTokens` and `clickTokenAt` (flat fields beside the `clicks` counter, not saved; a loaded state restarts with a full bucket), refilling at `CLICK_CAP` per second up to `CLICK_BURST` (default 2, placeholder), so a cap of 15 per second cannot be spent as a 15-click burst after idling.
- Refill is computed lazily from `state.time`, so `step` never touches the bucket. `apply({ type: 'click' })` first spends a token; with none, the click is ignored (`applyResult` reports `'capped'`, the state is the identical object): no cash, no counter progress, no achievement count. The UI still plays feedback.
- **Countering (Story 4.6).** A counted click, on its own or in a `clickBatch`, adds `clickValue x counterStrength` to `activeEvent.counter` and still pays its normal Cash; a blocked click adds nothing. A batch counts only the clicks at or after the event's `startedAt` (its window can reach back past the start), so it fills the counter as the same clicks landing one at a time would, and clicks after the counter is full add nothing. The event ends when `counter >= counterFactor x locationIncomeBeforeEvents`, read live at the click (the current location's income before the event's own effect and without dividend lines, so a "yours" event does not make countering easier and conquered locations do not make it harder; Story 5.1). Ending happens inside `apply`: the event and its two boundary kinds are dropped as Move on drops them, the revision is bumped, one `eventCountered` outbox event (payload `id`) is raised, countering pays nothing, and the win check runs on that revision (the end of a Fish Friday can win the location). The next `step` draws the next gap in its `prepare` hook, at the same time and from the same `events` stream as after a natural end. `counterStrength` in `Derived` is `COUNTER_STRENGTH_BASE x signature x hook`: the signature is `SIG_GM_COUNTER` at Grill Master level 1000 (section 6.4a), and the hook is the optional `counterStrength(state)` function that `createCore` takes as its third argument (`DeriveHooks`), neutral 1, and `createCore` supplies Sharper Tongs through it since Story 5.4. A hook that returns anything but a positive finite number throws a `StateError`; the hook reads state that a Franchise purchase must bump the revision for, since derive memoises on it. derive's memo key reads the event's target and multiplier, not the event object, so a click that only moves the counter does not evict it.
- **Bulk buy (Story 8.5).** `{ type: 'buy', item, amount }` takes `amount` 1 (the default), 10, 100 or `'max'` (`BUY_AMOUNTS`, `src/core/state/bulk.ts`); Grill Master and every item take the same amounts. Refusals, in order: an item that is not a string or not known (`unknown`), outside the region's shop (`locked`), an amount that is none of the four (`unknown`), an amount above 1 while `bulk-buy` is locked (`notUnlocked`), a purchase that would pass `MAX_SAFE_INTEGER` levels (`capped`) and not enough Cash (`insufficient`). A partial amount is never bought, so a failed buy returns the same state object. The price of `n` levels from derive's next-level price `c` is `c * (g^n - 1) / (g - 1)` with `g` = `ITEM_COST_GROWTH` (`n * c` at `g` of 1), and `n = 1` is derive's own price, bit for bit. `max` takes `floor(log(1 + cash * (g - 1) / c) / log(g))` on `Big`, then corrects it with exact compares (at most eight steps each way), so a Cash of 1e300000 costs the same work as one of 100; a price of 0 (Grill Master with a zero base cost) buys one level. Milestones: the multiplier is level arithmetic and counts every milestone the jump crosses; the `milestone` outbox events are added in one update after the one `buy` event and are bounded at `MAX_MILESTONE_EVENTS` (1000) per purchase, so a `max` purchase cannot build an outbox of millions. The shell's amount is `effectiveBuyAmount(settings, unlocked)` (`src/app/buy-amount.ts`): the stored setting once unlocked, 1 before, whatever the device holds; Epic 10's buy buttons dispatch `buyAction(item, settings, unlocked)`.
- **Auto-counter (Story 8.5, `src/core/state/auto-counter.ts`).** No toggle (the GDD's Settings list has none): it runs whenever `auto-counter` is unlocked and an event is active. `step` adds `AUTO_COUNTER_RATE x clickValue x counterStrength` per second to `activeEvent.counter` on every stretch between boundaries (derive's figures are constant there, so the sum is exact) and, ahead of the next boundary, ends the event at the exact time the counter reaches `counterFactor x locationIncomeBeforeEvents`, through the same `endCountered` a countered click uses (`eventsCountered`, one `eventCountered`, the event's boundaries dropped, the win check, and the next gap drawn from that time). It is not a click: no Cash, no bucket token, no `clicks` or `locationClicks`, no `click` outbox event, so Cod Almighty's zero-click rule and the click families are untouched; the events it counters do count towards `eventsCountered` and its family. A player's counted clicks add on top. It does not count towards `MAX_BOUNDARIES_PER_STEP` (it ends the event it found and so cannot repeat; the next event starts at a counted boundary). **Offline:** a settle drops the running event with its boundaries (A-1, 8.2), so the auto-counter makes no progress and counters nothing while away, and the first step after a return draws a fresh gap. `AUTO_COUNTER_RATE` is a placeholder (2) in equivalent clicks per second; at 2 against a clicking bot's 8 it changes the events countered per `active` run by 0 to 4 and counters none for `idle` (figures in testing.md).
- **The runtime advances the core to "now" before applying a click**, so token accounting uses simulation time, not event arrival time. A held key and a script that fires 1000 events per second both produce at most `CLICK_CAP` counted clicks per second.
- Click frenzy and the street performer's boost change `clickCapMultiplier` (a timed effect), read through `derive`.
- Harness bots dispatch `{ type: 'clickBatch', count, window }`, which resolves through the same bucket: `count` clicks evenly spaced over the `window` seconds that end at `state.time` (step the window first, then dispatch). `count` is an integer up to 1,000,000; a bad payload throws `StateError`. A unit test asserts that a batch equals the same clicks dispatched one by one at evenly spaced times.
- Enforced with a test that drives `apply` directly at 10,000 clicks per second for a simulated minute and asserts the counted total is at most `CLICK_CAP * 60 + CLICK_BURST`.

### 6.4a Milestones (Story 2.4)

- `core.milestones` derives a level's tier from `milestoneTiers` (only the highest applies) by level arithmetic. `derive` multiplies each item's output and Grill Master's flat click part by `MILESTONE_SMALL^nSmall * MILESTONE_BIG^nBig`, and all income by `MILESTONE_BIG_GLOBAL^(Big milestones across items and Grill Master)`. Huge adds no milestone multiplier; at level 1000 `signature.ts` switches on each item's signature (Bun Tray income, Second Griddle click share) and `Derived` exposes the neutral-1 multipliers for customer interval, rival event duration and impact, and `counterStrength`.
- A buy that crosses a milestone emits `milestone` after `buy`, on the same revision bump, so income is recomputed at once.

### 6.5 Data and config

- `data/*.ts` export typed objects (`satisfies GameConfig`). They are TypeScript, not JSON, because type checking catches a misspelt item ID at `tsc` time, and comments can record why a number is what it is. All tunables in GDD "Balance constants" live here.
- `createCore` validates the config with valibot once (non-negative costs, milestone tiers ordered, every item referenced by a region exists, probabilities in [0, 1]) and throws `ConfigError` with the failing path. Invalid config is a boot failure, never a silent default.
- **Overrides for the harness:** `--set RIVAL_REGION_STEP=12` and `--config overrides.json` deep-merge onto the shipped config, then validate. Used for balance experiments without editing files.
- `configHash` (a hash of the canonical JSON of the final config) is stamped into saves and reports, so a report states exactly which numbers produced it.

### 6.6 Generated content

Generated regions and twist combinations are pure functions of `(index, config, rng stream 'generation')`, and achievement family thresholds, names and ids are pure functions of `(index, config)` with no random draw (6.7), not stored lists. Save data holds only counters (`generatedRegionsBeaten`), and content is recomputed on load. Name pools live in `data/`.

### 6.7 Achievements (Story 8.1, `core/achievements`)

**As built.** `data/achievements.ts` lists achievements: `{ id, name, condition, unlock? }`. A condition is `{ kind: 'counter', counter, threshold }` (the counter is one of `clicks`, `eventsCountered`, `customersServed`, `locationsConquered`, `grillMasterLevel`, `cashEarned`, `sharesEarned`, `highestIncomePerSecond`; true at or above the threshold) `{ kind: 'itemLevel', item, threshold }`, `{ kind: 'endOfSlice' }`, `{ kind: 'absence', seconds }` (Story 8.2, below), `{ kind: 'winWithoutClicks' }` and `{ kind: 'counterWithoutItem', counter, threshold, item }` (Story 8.3, below) or `{ kind: 'event', event, id? }` (true when the action or boundary raised a core event of that type, and for `eventStart`, `eventCountered` and `eventExpired` of that rival event id). An achievement may carry `hidden: true` (Story 8.3). `unlock` is `bulk-buy` or `auto-counter`, read through `core.achievements.unlocked(state, feature)` (Story 8.5). Ids are unique and the list may be empty (Story 8.1 shipped it empty; Story 8.2 fills it).
- **Evaluation.** `evaluate` runs after every action that changed the state (`apply`), after each boundary and once more at the end of every `step` call (a Cash total moves with time), after an offline settle and on a load. It first raises `highestIncome` to the current `incomeBeforeEvents` (not in an offline settle), then unlocks each achievement whose condition holds, once: the id is appended to `state.achievements` (unlock order), `achievementUnlocked { at, id }` is raised (the unused `achievement` type is gone) and the revision bumps. An unlock lifts income, so the core runs the win check between rounds until nothing more unlocks; an offline settle does not run it (A-1), so a win an offline unlock makes possible is recorded at the next boundary or action. An unlock is dated at the end of the step or action that found it, late by at most one step.
- **Bonus.** `derive` multiplies location income by `1 + n * ACHIEVEMENT_BONUS`, where `n` is the number of unlocked achievements: the hand-made list plus every family count (Story 8.4), (`Derived.achievementMultiplier`), once, beside the Franchise Handbook. Dividends are a share of that income, the click's income share follows it and the click's flat part does not; an offline settle credits from derived income, so it follows too. Shares are not scaled.
- **Counters.** New state: `customersServed` (Epic 9 raises it), `cashEarned` (income, counted clicks, the offline credit and the welcome-back x2; not the starting Cash, the Float in the Till gift or a debug grant) and `highestIncome`. Locations conquered is `conquered.length`; Shares earned is `sharesEarned`. An offline settle advances the Cash and Shares totals and nothing click-based or `highestIncome`. Locations conquered counts a location when its record exists: at Move on, or at the win itself for a region's last location (GDD D17), so a location that is won and not yet moved on from reads as not yet conquered, the same record Dividend Day (Story 8.2) needs. Move on keeps all of it. Big sums may dip one ulp, so a "never decreases" rule allows a relative 1e-12 (OD6).
- **Hand-made list (Story 8.2).** `data/achievements.ts` ships eleven: Hot Off the Grill (`itemLevel` bun-tray 1), Mustard Keen (`grillMasterLevel` counter 25), Fete Worse Than Death (`endOfSlice`, unlock `bulk-buy`), Not Today, Chippy (`eventsCountered` 50, unlock `auto-counter`), Dividend Day (`locationsConquered` 3), Back in Business (`absence` 14,400 s), Regular Custom (`customersServed` 25) and Thousand Island, one per region 1 item (`itemLevel` 1000). Mustard Keen and Thousand Island count the current location run (Move on resets `owned` and `grillMaster`), and the achievement is permanent once earned; Thousand Island for regions 2 and 3 is a later follow-up. The shipped ids are a persisted contract: a save names them and a save with an id the config lacks is refused (9.1), so removing or renaming one ships a migration (9.3), and a test in `src/sim` pins them. The thresholds are `HAND_MADE_THRESHOLDS` (owner decision OD1). Three condition kinds read saved state and so hold on a load: `counter` (now with `grillMasterLevel`), `itemLevel { item, threshold }` (`owned[item]`) and `endOfSlice` (the saved flag). `absence { seconds }` reads the `awaySeconds` a settle reports (the settle passes it to the evaluator), and is true only inside that settle: an absence is not stored, so like an event condition it is not retroactive. The schema refuses a counter threshold that is not positive, a fraction on a whole-number counter (`clicks`, `eventsCountered`, `customersServed`, `locationsConquered`, `grillMasterLevel`), `locationsConquered` above the config's locations, an unknown item and an absence that is not positive. `SCHEMA_VERSION` stayed 2 in Story 8.2: the stored list of ids was unchanged in shape (Story 8.3 bumped it to 3, below).
- **Hidden jokes (Story 8.3).** `data/achievements.ts` appends three entries with `hidden: true` (an optional boolean on an achievement; `core.achievements.list(state)` returns `{ id, name, hidden, unlocked }` in config order, and the screen of Epic 10 shows a hidden one by name only once unlocked). Cod Almighty is `winWithoutClicks`: true while `win` is set and `locationClicks` is 0. `locationClicks` is new state, the counted clicks in the location run (the click path adds the clicks that paid, a capped click adds none), saved in the payload, reset by Move on, never above `clicks`; the win and the unlock are found in the same action or boundary, so a later click cannot take it back and a click before the win prevents it. Mushy Pea Soup is an `event` condition on the new core event `eventExpired { at, id }`, which `eventEnd` raises when a rival event runs to its natural end; a counter, Move on, a reload and an offline settle (which drops a running event) end it without that event, so each prevents the unlock. Wrong Sauce is `counterWithoutItem { counter, threshold, item }` (the schema accepts only `grillMasterLevel`, the one counter Move on resets, so both sides are of one location run): the counter (Grill Master level, `wrongSauceLevel` 100 in `HIDDEN_THRESHOLDS`) is at its threshold while the item (`condiment-station`) is at level 0; both are per location run, so it reads saved state and holds on a load. The schema refuses an unknown item, a threshold that is not positive or is a fraction on a whole counter, and an `eventExpired` id that names no rival event.
- **Generated families (Story 8.4).** `data/achievements.ts` lists seven in `families` (config key `families`: `{ id, name, counter, base, step, names }`): total Cash earned (`FAMILY_BASE` 1e6, `FAMILY_STEP` 1000, the GDD's), highest income per second (1e3, 1000), total clicks (1e5, 10), locations conquered (5, 2), rival events countered (100, 10), customers served (50, 10) and total Shares earned (1e3, 1000, reading `sharesEarned`); the last six are owner-decision OD2 placeholders in `FAMILY_CONSTANTS` (the base of total clicks was 1000 when v4 was built and became 1e5 before v4 shipped, owner decision P0 #91 Q1 as narrowed on 2026-12-25 to "clicks only", so no migration clamps `familyCounts`; once v4 has shipped a change to a family's base or step does, 9.3. Highest income stays at 1e3: raising it to 1e5 as well broke the owner's band on the cost of rival events to `active`, 0.5 to 1.5% of region 1 time, which fell to 0.399% on seed 4, see `docs/standards/testing.md`). Threshold `n`, from 0, is `base * step^n` (`thresholdOf` in `core/achievements/families.ts`); its name is the pool entry `names[n mod size]`, with the lap number after the first lap, and its event id is `family:<id>:<n>`: pure functions of `(index, config)`, never stored. State holds `familyCounts` (unlocked thresholds by family id, `{}` at the start) and nothing else; `derive` reads `1 + (achievements.length + sum of familyCounts) * ACHIEVEMENT_BONUS`, and the memo key holds `familyCounts`. `evaluate` keeps the next threshold of each family (one compare per family while nothing is crossed); when a counter reaches it, `crossedBy` finds the new count from the logarithm, corrected by exact compares, so the work does not depend on the count, and the count rises by every threshold crossed, each paying the bonus. It raises `achievementUnlocked` for the newest `MAX_EVENTS_PER_FAMILY` (64) of them only, on every evaluation including a load, so a crafted save with a counter of 1e9000000000000000 cannot raise millions of events; the count and the bonus are exact. Families accept the whole-game counters (not Grill Master level, which Move on resets) and a `step` of at least 1.01, so the logarithm estimate is close for any counter a game can reach (at exponents of about 1e13 and above, with a step near 1.01, float error can exceed a few thresholds and the exact-compare loops walk the gap; only a crafted save gets there, and the loops terminate); `crossedBy` stops at the largest safe integer. `settleAchievements` (`src/core/index.ts`) runs at most `MAX_SETTLE_ROUNDS` (64) rounds of evaluate-then-win-check per call; a config whose unlocks each lift income past the next threshold (a step near 1.01 on highest income) stops there with a consistent state, and the next action or boundary carries on, so a cascade is bounded and deterministic. Shipped play needs a handful of rounds, and a test pins the cap. `core.achievements.families(state)` returns each family's count, counter value and next threshold, and `generated(id, n)` the id, name and threshold of one, for the screen of Epic 10. Generated ids never enter `achievements`.
- **Payload.** `SCHEMA_VERSION` 4 (Story 8.4) adds `familyCounts`; `migrations[3]` sets `{}`, because the step has no config and so cannot know the thresholds, and the load's first evaluation raises each count to what the saved counters have reached. Each threshold is paid once: the bonus is read from the stored count, a second load finds nothing new, and the reader refuses a family the config lacks or a count above what the saved counters justify (with the relative 1e-9 slack the Shares check uses). `v3.json` stays as released and `v4.json` is the new fixture. `SCHEMA_VERSION` 3 (Story 8.3) adds `locationClicks`; `migrations[2]` sets it to the save's total `clicks`, because a version 2 save does not say how many fell in this location and a count too low would let a clicked location earn Cod Almighty (too high only withholds it from the location the save was made in; a save with no click holds 0, which is exact). `v2.json` stays as released and `v3.json` is the new fixture. `SCHEMA_VERSION` 2 adds `achievements`, `cashEarned`, `highestIncome` and `customersServed`; `migrations[1]` sets `[]`, `0`, `0` and `0` (a v1 save has no history to count, and the load's evaluation lifts `highestIncome` to the saved state's income); the reader refuses an id the config lacks or lists twice.
- **Unlocks (Story 8.5).** `SCHEMA_VERSION` stays 4: the buy amount is a device setting (`sc:settings`), both unlocks are the saved `achievements`, and the auto-counter's progress is `activeEvent.counter`, which is never saved. `core.achievements.unlocked(state, 'bulk-buy')` gates every buy amount above 1 (section 6.4, Bulk buy) and `'auto-counter'` gates the auto-counter (section 6.4, Auto-counter). Not Today, Chippy needs 50 countered events, which Phase 1 does not reach at the placeholder `EVENT_INTERVAL` (epics.md Open Item 12), so the harness has a sim option that holds it from the start (`RunOptions.autoCounter`, CLI `--auto-counter`, owner decision OD7); the per-PR runs never use it.
- **Known limits and readings (Story 8.1 review).** An event condition reads only the outbox of the action or boundary that raised the event, so it is not retroactive: a saved win does not raise `regionComplete` for an achievement added later (Story 8.2 prefers conditions on state that already exists, which hold on load). A settle's `summary.shareAfter` describes the absence alone, so it stays at or below `shareBefore` (A-1); an unlock found offline lifts the returned state's share, which takes effect on return, like a win found offline. The bonus enters `derive`'s income, so the rival's share rises with each unlock (the share is read from the player's income); this is an owner-to-confirm reading. Generated families (Story 8.4) keep only counters and unlocked counts in the save, so their ids never enter the stored `achievements` list and the reader's refusal of an unlisted id stands (the family section above). The config refuses a zero or fractional threshold on a whole-number counter and a `locationsConquered` above the config's locations (Story 8.2); an item level is checked only for a known item, so a retune of `ITEM_COST_GROWTH` stays testable.

## 7. Runtime: tick loop, rendering, background

### 7.1 Live loop

```
frame(now):                                   // FrameScheduler callback
  gap = monotonic.now - lastFrame
  if wallGap > BACKGROUND_MAX_GAP_SECONDS:  settleOffline(wallGap)   // 7.2: slept, suspended, discarded or reopened
  else: acc += gap
        n = 0
        while acc >= TICK_MS and n < MAX_STEPS_PER_FRAME: state = core.step(state, TICK, rng); acc -= TICK; n++
        if acc >= TICK_MS: state = core.step(state, acc, rng); acc = 0   // catch up in one exact step
  publish snapshot if (now - lastPublish >= PUBLISH_MS or action dispatched)
```

- `TICK_MS = 100`, `MAX_STEPS_PER_FRAME = 10`, `PUBLISH_MS = 100`, `BACKGROUND_MAX_GAP_SECONDS = 120` (all config). Because `step` is exact for any `dt`, a stall is absorbed by one larger step rather than a spiral of death. No state is lost and no catch-up simulation is needed for jank.
- The gap uses the **monotonic** clock, never `Date.now`, so system clock edits do not move live play.
- **Actions** (`click`, `buy`) are applied between steps: the runtime first steps to the current time (so the bucket is correct), then calls `apply`, then publishes immediately. Input never waits for the 10 Hz publish.

### 7.2 Background tabs, sleep and reopening (D-5, A-2)

| Event | Behaviour |
|---|---|
| `visibilitychange` to hidden | Autosave now (synchronous write); cancel the frame request; start a 1 s timer driving the same loop; set `attention` false |
| `visibilitychange` to visible | Cancel the timer; resume `requestAnimationFrame`; set `attention` true |
| Window blur without hiding | Nothing. Only a running mini-game pauses (§11) |
| `pagehide`, Capacitor `pause` | Autosave now; stamp `highWater` |
| Wake-up (timer, frame or app resume) with `wallGap` above `BACKGROUND_MAX_GAP_SECONDS` | The game was not running: `settleOffline(wallGap)`, then show the welcome-back summary if it credited at least `WELCOME_BACK_MIN_SECONDS` (default 60) |
| Wake-up with `wallGap` within the limit | Running: `step(monoGap)` at full rate (hidden tabs included) |
| Load of a saved game | The gap since the save's `highWater` is settled offline, whatever its length, unless the reading is more than `CLOCK_JUMP_MAX_DAYS` from it either way, which re-anchors with no credit (§8.3) |

```
if |wallNow - highWater| > CLOCK_JUMP_MAX_DAYS: highWater = wallNow, wallGap = 0   // re-anchor, no credit (8.3)
wallGap = max(0, clock.wallNow - highWater - steppedSinceAnchor)  // backwards credits nothing; live seconds not twice (8.3)
monoGap = clock.monotonicNow - lastWakeMono     // used only for live stepping
away    = wallGap > BACKGROUND_MAX_GAP_SECONDS
highWater = max(highWater, wallNow)             // never decreases, except a re-anchor beyond CLOCK_JUMP_MAX_DAYS (8.3)
```

A throttled hidden tab wakes about every 60 s at worst, so it stays under the limit and earns 100%. A sleeping laptop or suspended phone app does not wake at all, so its gap exceeds the limit and it earns the offline rate, which is the seed's meaning of away.

**Trade-off:** winding the clock forward by less than 120 s repeatedly earns nothing extra (live steps use the monotonic clock), and winding it forward by more earns offline credit, bounded by the cap and by `CLOCK_JUMP_MAX_DAYS` (§8.3). Local saves are editable anyway (seed §8). The owner accepted this explicitly on 2026-12-22 (§8.3 "Decided", point 4).

**As built (Story 6.2, `src/core/offline/guard.ts`, `src/runtime/wake-up.ts`, `src/runtime/step-loop.ts`).**

- The wall-clock rules are a pure `core.clockGuard` (`read(highWater, wallNow, steppedSeconds)`, `isAway`, `offersWelcomeBack`). The runtime holds `highWater` (null until the first reading on a new game) and exposes it through `getHighWater()` for the save (Story 7.2).
- Every wake-up path (frame, timer, action, hidden, `pagehide`) goes through one `catchUp` (`wake-up.ts`; it calls the step loop's `advance` and `settleAway`). It reads the wall clock, settles a gap above `BACKGROUND_MAX_GAP_SECONDS` or steps the monotonic gap, and then moves `highWater` to the reading. A tab whose wakes arrive within the limit never looks away, however long it was hidden.
- A reading that is not finite, or is behind `highWater` by up to `CLOCK_JUMP_MAX_DAYS`, credits nothing and leaves `highWater` alone. A finite reading more than `CLOCK_JUMP_MAX_DAYS` away in either direction re-anchors `highWater` to it with no credit (owner, 2026-12-22, §8.3 "Decided"; built by `agent/fix/clock-guard`, replacing Story 6.2's "ignored").
- The runtime counts the monotonic time it has run live since `highWater` last moved (`steppedSinceAnchorMs`: wakes while the reading is behind, equal or non-finite, and any before a loaded game's first start), and `read` takes it off the next wall gap, so a set-back clock, once corrected, does not credit that interval twice. The count is not saved, so a reload in between still credits it twice (`deferred-work.md`, owner story 7.2).
- `pending` is finished before a settle, and the settle drops the monotonic gap it covers.
- A settle that credits at least `WELCOME_BACK_MIN_SECONDS` is offered to `onWelcomeBack` listeners (the screen is Story 6.3 and Epic 10). The wake publishes first, so a listener reads the credited state.
- The dropped running event raises nothing on the outbox (it has no `eventEnd` type): the UI reads `state.activeEvent` from the snapshot.
- A loaded game passes its `highWater` to `createRuntime`, and its first `start()` settles the gap since it whatever its length (less any time stepped before the start; a reading more than `CLOCK_JUMP_MAX_DAYS` away re-anchors instead); a restart of the same runtime only stamps `highWater`.
- `Lifecycle.isHidden()` lets a game that starts in a background tab take the 1 s timer with attention off.
- The debug panel's offline skip catches up to now like any action, then calls `settleAway` for the typed number of seconds. The skip is not a wall-clock absence, so it does not move `highWater`.
- Customers are paused while hidden through `attention`, as events are, once Epic 8 builds them.
- The config refuses a `CLOCK_JUMP_MAX_DAYS` shorter than `BACKGROUND_MAX_GAP_SECONDS` or above 36,500 days (a century).

### 7.3 Rendering

- `runtime/store.ts` exposes `getSnapshot()`, `subscribe(fn)` and `dispatch(action)`. The snapshot is `{ state, derived }`; `derived` is computed once per publish, not per component.
- `ui/useGame(selector)` subscribes with `useSyncExternalStore`-style semantics (a 10-line custom hook on Preact hooks; no `compat`). Selectors return primitives or referentially stable objects, so a component re-renders only when its slice changes.
- Per-frame effects (click burst, share bar tween, floating numbers) are CSS animations triggered by class toggles, not React-style state. `prefers-reduced-motion` and the in-game Reduced motion setting both remove them.
- Lists use stable keys by item ID. The share bar and the numeric label update at the publish rate, and the numeric label is the accessible value (`role="progressbar"` with `aria-valuenow`), satisfying "colour is never the only signal".
- No `rAF` runs when hidden, and no work runs when nothing changed (publish is skipped if the state object is unchanged; income changes state without bumping the revision counter).

### 7.4 Performance budget

The GDD targets (D14: 60 fps over 10 minutes active on a mid-range phone browser from 2020 or later, load under 3 s on 4G, 8 h offline under 1 s) are the targets, and the **mobile device is the reference** (owner decision, 2026-12-11). CI cannot run a phone, so it gates on a proxy: desktop Chromium under Playwright with 4x CPU throttling and Slow-4G emulation. The owner's reference phone, an iPhone SE (3rd generation) running Safari, is checked by hand at Phase 1 exit against a short checklist (10-minute active session, frame rate, cold load on mobile data, Safari-specific storage and background behaviour, and whether `performance.now` advances through device sleep, which is also checked on desktop Chromium and Firefox for §8.3 "Decided" point 3), and the proxy throttle is recalibrated against it (owner decision, 2026-12-12). Budget guards in the architecture: bundle under 150 kB gzip for the web build (Preact about 4 kB, break_infinity about 12 kB gzip, valibot a few kB, game code), checked by a `size-limit`-style script in `make lint`.

## 8. Offline progress

### 8.1 Algorithm (D-6)

`core.settleOffline(state, awaySeconds)`, a closed form with no iteration and no RNG:

1. `credited = min(awaySeconds, offlineCap)`. The cap and `offlineRate` come from `derive` (base, permanent tree, Night Shift, before-you-go boost, twist). `awaySeconds` has already passed the clock guard.
2. `cash += income * offlineRate * credited`, counting dividends as a component of `income`. Shares accrue the same way from the conquered locations' per-second yield.
3. **The rival advances** by `rivalDt = RIVAL_OFFLINE_RATE * awaySeconds` (A-3), the whole absence, not only the credited part. `rivalIncome` and `share` at the new time come straight from the closed form (§8.2).
4. Active timed effects (a boost with 20 s left) apply as segments `(duration, multiplier)`, not simulation.
5. **Nothing else happens.** No purchases (including Auto-buy), no win check, no customers, no rival events, no click-based achievement progress. Total-earned counters advance so achievement families still progress. A location already won before leaving stays won, and the time held after the win counts the credited seconds towards dominance (**[ASSUMPTION] A-6**).
6. Returns a `summary` (`awaySeconds`, `creditedSeconds`, `cashEarned`, `sharesEarned`, `capped`, `rate`, `shareBefore`, `shareAfter`, `boostCashEarned`) for the welcome-back screen. The player sees how far the rival has pulled ahead. The ×2 bonus and before-you-go boost are claimed by `apply` actions after a mini-game; the settle never waits on UI.

**As built (Story 6.1, `src/core/offline/settle.ts`).** `offlineRate` and `offlineCapSeconds` are fields of `Derived`, read from `OFFLINE_RATE` and `OFFLINE_CAP_HOURS` today, so the permanent tree, Night Shift, the boost and the twist change them in one place. The settle leaves `time`, `pending` and non-event boundaries alone and moves the rival by moving `arrivedAt` back by `rivalDt`; credited seconds count towards dominance by moving `win.heldSince` back by the same amount. A running rival event is applied as a segment (a `yours` event multiplies the income for `min(credited, time left)` seconds, a `rival` one changes no Cash) and then dropped with its boundaries, because no event runs offline and the sim clock did not move. `shareBefore` and `shareAfter` are both measured without that event, so `shareAfter <= shareBefore` holds for any event. Total-earned counters other than `sharesEarned` do not exist yet (Epic 8). The reference for the equivalence test is a second core with `RIVAL_GROWTH x RIVAL_OFFLINE_RATE`, started with `arrivedAt` moved back so that the seconds already run are scaled too; it is a test fixture, not a hook.

**As built (Story 6.3, `src/core/offline/settle.ts`, `src/core/state/apply.ts`, `src/core/rewards/bands.ts`).** A settle that credits at least `WELCOME_BACK_MIN_SECONDS` (and more than 0) and earned Cash (a zero-Cash absence makes no record, owner 2026-12-22) sets `state.welcomeBack = { summary, claimed: false, bonus: null }`, replacing any older record; a shorter one leaves an older record alone. `apply({ type: 'claimWelcomeBack', band })` takes a band id (`bad`, `ok`, `good`, `perfect`; anything else is `unknown`), and is refused with the state unchanged as `noOffer`, `claimed` or `cooldown`, in that order. Otherwise it adds `cashEarned * MINIGAME_REWARD_CAP * bandFraction` to Cash, marks the record claimed with the `bonus` paid, and sets `state.minigameReadyAt = time + MINIGAME_COOLDOWN`. `minigameReadyAt` is the one cooldown shared with Story 6.4's boost (owner decision OD5): a simulation time, which a settle moves back by the whole absence because `time` does not move, so time away counts towards it. Move on keeps the record and the cooldown (D16). The record is never saved and `minigameReadyAt` is; `core.normalizeLoaded(state)` drops the record and is wired into the save load by Story 7.2 (owner decision OD3). Bands are a `minigames` config table (`data/minigames.ts`): per game, four bands with `minScore` and `bandFraction`; the schema requires the lowest `minScore` to be 0, scores to rise, and every game to agree on a band's fraction, so a claim names a band and no game. `core.bands.resolveBand(gameId, score)` returns the highest band reached (Story 9.5 reuses it) and `fractionOf(band)` what a claim pays. It lives under `core/rewards`, not `core/customers` as section 11 says, because the customers do not exist yet and `core` may not import a path named `minigames`. The band comes from tests, the harness (`miniGameBand` on `active`) and the debug panel until the real mini-game (Epic 9).

**As built (Story 6.4, `src/core/state/apply.ts`, `derive.ts`, `settle.ts`).** `apply({ type: 'claimBeforeYouGo', band })` stores `state.beforeYouGo = { band, fraction }`, sets the shared `minigameReadyAt = time + MINIGAME_COOLDOWN` and bumps the revision; it is refused with the state unchanged as `unknown` (a band that is not one of the four), `claimed` (a boost already waits, checked before the cooldown) or `cooldown`. While it waits, `derive` returns `offlineRate = OFFLINE_RATE + BEFORE_YOU_GO_RATE * MINIGAME_REWARD_CAP * fraction` and `offlineCapSeconds = (OFFLINE_CAP_HOURS + BEFORE_YOU_GO_CAP_HOURS * MINIGAME_REWARD_CAP * fraction) * 3600` (D18; the rate raise is additive; Story 6.5 adds a schema rule that keeps the sum, with the Night Shift levels, at 1 or less). `beforeYouGo` is in derive's memo key. A settle uses and clears it only when the boosted absence credits at least `WELCOME_BACK_MIN_SECONDS`; a shorter absence, and a zero-second one, leave it waiting and credit the plain figures. `summary.boostCashEarned` is the Cash the boost added (the boosted credit minus the plain credit, both from one function). Move on keeps a waiting boost, as it keeps the cooldown and the welcome-back record (D16 clears timed in-play boosts; this one lasts to the next return). `serializeState` saves it, because the player closes the tab to leave; `core.normalizeLoaded` keeps it only if it names a band and that band's own fraction. The band comes from tests, the harness (`beforeYouGoBand`, claimed as a run ends) and the debug panel's Boost button until the real mini-game (Epic 9).

**As built (Story 6.5, `src/core/state/night-shift.ts`, `apply.ts`, `derive.ts`, `context.ts`).** `apply({ type: 'buyNightShift' })` has no payload. Derive's `nightShift` line holds the level, `maxLevel` (`NIGHT_SHIFT_MAX_LEVEL`), `maxed` and the Cash price of the next level, `NIGHT_SHIFT_BASE_HOURS * 3600 * NIGHT_SHIFT_GROWTH^level` times income before events (so a rival event does not move it); a purchase is refused with the state unchanged as `maxed` or `insufficient` (too little Cash, or no income so a price of 0). A level adds `NIGHT_SHIFT_RATE_STEP` to `offlineRate` and `NIGHT_SHIFT_CAP_STEP_HOURS` hours to `offlineCapSeconds`, on top of the base and the boost. The level is `state.dimensionScope.nightShift`; `DIMENSION_SCOPE_KEYS` (`state.ts`) is the registry Phase 2's dimension reset clears, and a type check fails to compile if the scope gains a key the registry lacks. It is saved, in derive's memo key, and `normalizeLoaded` gives a state with no scope level 0. A schema rule keeps `OFFLINE_RATE + BEFORE_YOU_GO_RATE * MINIGAME_REWARD_CAP + NIGHT_SHIFT_MAX_LEVEL * NIGHT_SHIFT_RATE_STEP` at 1 or less (the shipped values reach 0.95; owner-accepted 2026-12-22 as a schema rule, a clamp in `derive` was the alternative). **One entitlement context (Epic 2 retro F3):** `createCore(config, handlers, hooks, entitlements)` takes a supplier of the shell's Set (default empty; it must return the same Set until an entitlement changes, as derive memoises on its identity) and exposes `core.context()`. `apply`, `step`, the win check, Move on (Float in the Till), rival events, `settleOffline`, the runtime's snapshot and the harness all derive with it, so what the UI shows is what `apply` charges. The web shell passes no supplier today.

**As built (Epic 6 post-epic fixes, 2026-12-22).** `derive` throws `StateError` for a before-you-go `fraction` that is not a number from 0 to 1 (checked when the memo misses), because the schema ceiling on the offline rate assumes at most 1. `core.normalizeLoaded` writes back only the `band` and `fraction` of a boost. `EMPTY_ENTITLEMENTS` is a frozen `Set` whose `add`, `delete` and `clear` throw `TypeError`. `settleOffline` is the one place that decides a welcome-back: it records one only when the credited seconds reach `WELCOME_BACK_MIN_SECONDS` and the absence earned Cash, and the runtime queues an offer only for the summary the settle put in the record (an identity check). An absence that credits the minimum but earns no Cash still spends a waiting boost and the cooldown it paid for, and leaves any older record as it was. `SECONDS_PER_HOUR` has one definition, in `src/core/state/time-units.ts`, a leaf module the config schema can import without a cycle.

**As built (offline config rules, 2026-12-23, owner decision Q8).** Two schema relations govern the offline keys. The ceiling `OFFLINE_RATE + BEFORE_YOU_GO_RATE * MINIGAME_REWARD_CAP + NIGHT_SHIFT_MAX_LEVEL * NIGHT_SHIFT_RATE_STEP <= 1` bounds passive absence income only: the welcome-back x2 claim is a separate, active reward and is not inside it (Epic 6 retro item 47b), so a perfect-band, fully upgraded absence can pay more than live passive income once the claim is added; the rule's arithmetic and the shipped 0.95 are unchanged, only its message and comment say so. `WELCOME_BACK_MIN_SECONDS` must be below `OFFLINE_CAP_HOURS * 3600`: the boost and Night Shift only raise the cap, so the base cap is the least a capped absence credits, and the minimum must sit strictly below it (owner Q8: "below"). Equal is refused although a capped absence credits exactly the cap and `offersWelcomeBack` would accept it; a minimum above the cap offers no absence a welcome-back. The rule judges the base cap on purpose, ignoring any boost or Night Shift level, so a cap of 0 hours is refused for every minimum even though a waiting boost could lift it. A cap of 0 is therefore no longer a way to switch offline credit off: `OFFLINE_RATE` 0 together with `BEFORE_YOU_GO_RATE` 0 still is. The ceiling's message names the welcome-back claim (the GDD's x2); the shipped claim pays at most `MINIGAME_REWARD_CAP` times the offline Cash. A config that breaks either is a `ConfigError` at `createCore`.

**Cost:** constant. The 8 h catch-up target (under 1 s) holds trivially, and a benchmark test pins it.

**Equivalence test:** `settleOffline` agrees with running `step` over the same duration with purchases disabled, rival time scaled and attention off, within a relative error of 1e-9 on cash and share. That proves the shortcut is the same game, not a different one.

### 8.2 Closed form of the rival

Implemented in `src/core/rival/rival.ts` (Story 4.1) as `BASE * (1 + (RIVAL_LIMIT_RATIO - 1) * -expm1(-GROWTH * t))`, clamped to `RIVAL_LIMIT`, which is the formula below with `GROWTH = RIVAL_GROWTH * rivalGrowthScale` and `t = max(0, time - arrivedAt)`.

`rivalIncome(t) = RIVAL_BASE + (RIVAL_LIMIT - RIVAL_BASE) * (1 - exp(-RIVAL_GROWTH * t))` with `t` in rival seconds, a closed form that levels off at `RIVAL_LIMIT` (D23). Scaling `t` by `RIVAL_OFFLINE_RATE` equals scaling `RIVAL_GROWTH`, so the equivalence test in B-1 still holds. Offline, `t += rivalDt` and `share = I / (I + rivalIncome(t))` (computed as `1 / (1 + rival / I)`, which rounds monotonically) is evaluated once. With income constant, `share` can only fall, which is why offline wins cannot occur (A-1). Online, the win condition is checked at each income change (§6.2).

### 8.3 Clock-backwards guard (the seed's rule)

- Saves store `highWater`, the largest wall-clock reading ever recorded (epoch ms).
- On load or resume: `away = max(0, now - highWater)`. If `now < highWater` by up to `CLOCK_JUMP_MAX_DAYS`, away is **0** and `highWater` is **not** lowered (further back re-anchors; Decided, point 1). Offline credit resumes when the wall clock passes `highWater` again.
- Trade-off recorded: a clock accidentally set into the future then fixed leaves the player earning no offline credit until real time catches up. That is bounded harm: at most `CLOCK_JUMP_MAX_DAYS`, because a correction further back than that re-anchors (Decided, point 1). Weakening the guard to avoid it reopens the "set the clock back and forth" exploit. If this bites a friend, the diagnostics copy shows `highWater`; the debug panel's Reset highWater (`debugHooks.resetHighWater()`, built in Story 7.2) re-anchors it.
- `highWater` is also bounded: a reading more than `CLOCK_JUMP_MAX_DAYS` (default 365) from the previous `highWater`, either way, is treated as a bad or reset clock and re-anchors with no credit (Decided, point 1).
  - **Before the fix (Story 6.2):** such a reading was ignored, meaning no credit and `highWater` stays where it was, for as long as the reading stays that far ahead; there is no production re-anchor. A non-finite reading is treated the same way. Superseded by the decisions below (re-anchor both ways). Every wake-up moves `highWater`; the rules are `core.clockGuard` (§7.2 "As built").
- Live play uses the monotonic clock, so editing the system clock while the game is open does nothing.
- This is not tamper-proof (local saves are editable by design, seed §8). It exists to stop accidents and trivial exploitation, not to defend against a determined editor, and no value that costs real money depends on it.

**Decided (owner, 2026-12-22, Epic 6 retro F11 and action item 8; ADR-9).** These replace the "ignored" rule above and the matching §7.2 "As built" bullet. Points 1 and 2 are built (`agent/fix/clock-guard`, `src/core/offline/guard.ts`, `src/runtime/wake-up.ts`); the sleep case waits for a measurement.

1. **Re-anchor a far reading, both ways, with no credit.** A finite reading more than `CLOCK_JUMP_MAX_DAYS` from `highWater`, ahead or behind, is a bad or reset clock: `highWater` moves to the reading and the wall gap is 0. Nothing is settled and the rival does not move. This applies on the wake-up path and on the load path, so a save more than a year old, or a player back after more than a year, loads with no offline credit and counts later absences normally. The backward half stops a clock that was briefly far in the future from locking out offline credit until real time reaches it. A reading behind `highWater` by up to `CLOCK_JUMP_MAX_DAYS` keeps the seed rule: no credit, `highWater` stays. A non-finite reading still credits nothing and moves nothing.
2. **No double count after a set-back.** The runtime keeps the monotonic seconds it has stepped live since `highWater` last moved. When a reading passes `highWater` again, that figure is taken off the wall gap before `isAway`, so the interval earned live while the clock read behind is not settled a second time. The figure resets whenever `highWater` moves (every normal wake, and a re-anchor). The `wakeup.test.ts` case "resumes offline credit once the wall clock passes highWater again" changes to match.
3. **Sleep while the clock reads behind: measure first.** With the wall gap refused, a monotonic gap above `BACKGROUND_MAX_GAP_SECONDS` is stepped at full rate today, which earns an absence at 100% on any browser whose `performance.now` advances through sleep. Whether it does is measured on desktop Chromium, desktop Firefox and the reference iPhone SE Safari (§7.4 Phase 1 exit check). Where it advances, such a gap is settled as an absence. Where it does not, nothing is needed. Until then the behaviour stays as built.
4. **Forward edits are accepted.** Each forward clock edit of more than `BACKGROUND_MAX_GAP_SECONDS` and up to `CLOCK_JUMP_MAX_DAYS` credits one absence, bounded by the offline cap, with no limit on repeats. Bounding credit by monotonic time was considered and not taken: it depends on the measurement in point 3, adds state, and protects nothing that costs real money (seed §8). Rule 1 adds no exploit to this, since a re-anchor credits nothing.

## 9. Saves

### 9.1 Envelope and payload

```jsonc
{
  "format": "sausage-clicker-save",
  "schemaVersion": 1,            // integer, bumps with every payload change
  "gameVersion": "0.1.0",        // informational
  "configHash": "ab12...",       // informational, never gating
  "savedAt": 1765470000000,      // epoch ms
  "highWater": 1765470000000,    // §8.3
  "checksum": "crc32:1f2e3d4c",  // over canonical payload JSON, detects truncation, not tampering
  "payload": { ... }
}
```

`payload` holds: `run` (seed, RNG stream words, `time`), `dimension` (index, twist, currency), `map` (region, location, win state, peak share, `heldSince`), `economy` (cash, items, Grill Master), `dividends`, `shares` and Franchise tree levels, permanent tree levels, `achievements` (unlocked IDs, family counters), `counters` (clicks, customers served, events countered, totals), `offline` (Night Shift, before-you-go flag), `cooldowns` (today the one shared mini-game cooldown, `minigameReadyAt`, a simulation time; Story 7.1), and `debugUsed` (true once the debug panel has touched the run).

**Not saved:** the active customer, the active rival event and its `eventStart` and `eventEnd` boundaries (dropped on reload, and the next `step` draws a fresh gap; no events offline, GDD; the `events` stream words are saved), click tokens, the outbox, derived values, entitlements, generated content, mini-game sessions.

**As built (Story 7.1, `core/save`).** The payload is flat, with the fields `serializeState` returns (`seed`, `time`, `pending`, `rng`, `boundaries` for `run`; `region`, `location`, `arrivedAt`, `win`, `endOfSlice` for `map`; `cash`, `owned`, `grillMaster` for `economy`; `conquered` and `dividendLevels` for `dividends`; `shares`, `sharesEarned`, `franchiseLevels` for shares and the Franchise tree; `clicks` and `eventsCountered` for `counters`; `dimensionScope` and `beforeYouGo` for `offline`; `minigameReadyAt` for `cooldowns`; `debugUsed`). A group with no state yet (`dimension`, the permanent tree) is absent, and adding it is a payload change with a migration. **Story 8.1 (schema version 2)** adds `achievements` (unlocked ids) and the counters `cashEarned`, `highestIncome` and `customersServed` (see 6.7). **Story 8.3 (schema version 3)** adds `locationClicks` to `counters`, refused when it is above `clicks`. **Story 8.4 (schema version 4)** adds `familyCounts` to `achievements` (unlocked thresholds by family id), refused for a family the config lacks or a count above what the saved counters justify (see 6.7). `core.save.encode(state, { gameVersion, savedAt, highWater })` returns the envelope text, written with the checksum `crc32:` plus eight hex digits over the payload as canonical JSON (keys sorted at every level). `core.save.decode(text)` returns the state and the envelope metadata or throws a `SaveError` whose `code` is `unreadable`, `too-large` (over 1,048,576 characters, counted as UTF-16 units, not bytes), `format`, `newer-version`, `checksum`, `migration` (Story 7.3) or `invalid` and whose message names the cause and carries no stack. The checks run in that order: size, JSON (a `__proto__`, `constructor` or `prototype` key is refused), format, version, envelope shape, checksum, the migration chain (9.3), then the strict payload schema and the rules of the game (places and ids exist, counts are whole numbers, Shares held plus spent do not exceed Shares earned, `endOfSlice` and a win in a region's last location imply each other (the live game sets them in one transition) and the record, the conquered records number at most the places in the config, a conquered record is never for a place the player has not reached, and `arrivedAt` and the win stamp are not later than `time`). Every field a retune could invalidate is listed here. **Clamped by the reader:** a dividend level above the top level, a dominance bonus above `SHARES_DOMINANCE_MAX`. **Repaired by `normalizeLoaded`:** `nightShift` above `NIGHT_SHIFT_MAX_LEVEL` (capped), `minigameReadyAt` that is not finite (reset to 0) or later than `time` plus the cooldown (capped), and a `beforeYouGo` boost whose band is unknown or whose fraction does not match the band (dropped). **Refused, not clamped:** a Franchise level above a lowered `maxLevel`, and Shares spent that a raised `baseCost` or `costGrowth` now prices above Shares earned; an achievement id the config no longer lists (Story 8.1); a retune that does any of these ships a migration (9.3). Story 7.3 keeps them refused and records the rule in 9.3 (owner-to-confirm on its pull request). A missing field is a refusal, never a default. Schema version 1 requires exactly the five RNG streams; a stream added later bumps `schemaVersion` and its migration derives it from the saved seed. A decode resets what is not saved (full click bucket at the loaded time, no event, no welcome-back, revision 0), runs `normalizeLoaded`, then the core's check (the win check, then the achievement evaluation, 6.7), so the loaded state's outbox holds exactly what that raises (a `win`, `regionComplete` at a region's last location, and an `achievementUnlocked` for each achievement the saved counters now satisfy (for a generated family, its newest 64 thresholds only, 6.7), which also lifts the revision above 0) and nothing from play. A save that already records its win raises no win. The reader's non-`SaveError` failures are typed as `SaveError('invalid')`.

**Settings are device-level**, in their own key `sc:settings` with their own tiny version, not in the payload, so importing a friend's save never changes your number format, reduced-motion or sound choice.

**As built (Story 7.6, `app/settings.ts`, `app/settings-controller.ts`, `ui/SettingsPanel.tsx`).**
- **Stored form.** `sc:settings` holds `{ version: 1, numberFormat, buyAmount, reducedMotion, sound, relaxedTiming, keyboardShortcuts }` as JSON, nothing else. It lives in `app/` because it needs `ui/format`'s `NumberFormat` and the storage port. Defaults: Named, x1, reduced motion off, sound on, Relaxed timing off, keyboard shortcuts on.
- **Untrusted on read (ASVS 14.3.3).** `parseSettings` returns the defaults, whole, for anything that is not exactly that object: text over 4,096 characters, bad JSON, a non-object, an own key outside the seven (checked before the schema as defense in depth; the strict object refuses an unknown key too), a version other than 1, or a value outside its list (valibot `strictObject`). A failed storage read gives the defaults. A read never writes: an invalid value stays as it is until the player changes a setting, so a newer build's value is not destroyed by an older build that only looked.
- **Store.** `createSettingsStore` keeps the settings in memory, applies a change at once, then writes the whole object (writes are chained, so the last change is stored last). A refused value changes nothing. A failed write keeps the change for this visit and the screen says it will not last. Import never reads or writes the key (Story 7.4; Story 7.6 tests it with real settings).
- **`timeScale`.** `timeScale(settings, balance)` is `RELAXED_TIME_SCALE` (2, D19) when Relaxed timing is on and 1 when off; `SettingsStore.timeScale()` exposes it. Nothing multiplies a duration by it before Epic 9.
- **Number format.** `SettingsStore.format(big)` is `format(big, { numberFormat })` from the stored setting; Epic 10 screens use it.
- **Reduced motion.** The app root (`<main>`) carries `reduced-motion` when the setting is on or `prefers-reduced-motion: reduce` matches; `ui/app.css` removes animation, transition and smooth scrolling under it.
- **Buy amount.** Stored; its control is drawn only when `bulkBuyUnlocked(core, state)` (`src/app/settings.ts`) is true, which is when the loaded game holds Fete Worse Than Death (Story 8.5). `main.ts` redraws the screen when the unlock changes, so the control appears at once. The buy path itself is `src/app/buy-amount.ts` (section 6.4). **Sound and keyboard shortcuts** are stored and switchable; nothing reads them before Epic 10.

### 9.2 Keys and write protocol

| Key | Content |
|---|---|
| `sc:save:current` | latest envelope |
| `sc:save:backup:1` to `:3` | rolling backups, 1 newest |
| `sc:settings` | device settings |

- **Autosave** every 30 s, on hidden, on `pagehide`, and before Ascend, Move on and import. A migration's backup is written by `store.load()` (9.3).
- **Backup rotation is time-spaced, not per-write.** Rotating on every 30 s autosave would make three backups cover 90 seconds, which restores nothing useful. Rule: before overwriting `current`, if `current.savedAt` and `backup:1`'s differ by at least `BACKUP_MIN_INTERVAL` (default 10 minutes), in either direction (so a clock set back cannot freeze the backups), or there is no `backup:1`, shift `2->3`, `1->2`, write `current -> 1`. Forced rotations also happen before an import, a Move on and an Ascend, and a migration's backup is written by `store.load()` (9.3).
- **Write order:** write the backup shift first, `current` last. A crash mid-sequence leaves a valid `current` or a valid backup, never neither.
- **Load order:** try `current`; on checksum, parse or schema failure, try `backup:1..3` in order; on success, show "Restored from backup N (saved <time>)". If all fail, offer import or a new game and **never overwrite** the corrupt keys until the player chooses (they stay in storage and in the diagnostics copy).
- A save with a `schemaVersion` newer than the build is refused, never downgraded, and the message names the version.

**As built (Story 7.2, `src/runtime/save-store.ts`, `autosave.ts`, `src/app/boot.ts`).** `createSaveStore` is the protocol over the `StorageAdapter` port and `core.save`: `load()` reads the four keys and `write(state, { savedAt, highWater, force })` writes. `BACKUP_MIN_INTERVAL_MS` (10 minutes) and `AUTOSAVE_INTERVAL_MS` (30 s) are constants in runtime code, not balance keys (owner decision OD1). The decisions the earlier text leaves open:
- **Writes.** `encode`, then `decode` of its own output, run first: text that would not load is never written, and a state `encode` cannot write (a non-finite Big, a time that is not finite) rejects with nothing written. The writes are then issued in order without awaiting between them, because a `pagehide` handler cannot await; the adapter stores before it returns (architecture 5.2). Each is a whole valid envelope to one key (the one exception is the raw text of a failed `current`, copied into backup 1 as it is, below), so a crash after any of them leaves a valid `current` or backup (the crash test drives `createMemoryStorage().failAfter(n)` through every step). A rejected write (or an adapter that throws) marks the store's picture of the keys stale and the next save reads them first; a `hidden` or `pagehide` save is `urgent` and skips that re-read, since what it writes is a whole valid envelope either way.
- **Rotation.** The check is `|current.savedAt - backup1.savedAt| >= BACKUP_MIN_INTERVAL_MS` (the absolute value, so a clock set back cannot freeze the backups), or no backup 1. Only slots that decode are moved, and only what is displaced: `3<-2` when both hold a save, `2<-1`, `1<-current`, then `current`. A damaged slot is never copied over a good one, and the ordinary rotation moves nothing while `current` is damaged (after a restore); the rotation of the failed text itself is the rule below.
- **A failed `current` is rotated into backup 1 before it is replaced (fix `damaged-current-backup`, owner decision 2026-12-22).** The store remembers the raw text of a `current` that is present and failed (damage, a migration that does not run, a newer build's save). The next write, whichever route makes it (the first autosave after "Start a new game" on the all-keys-failed screen, the first autosave after a backup loaded, an import on the all-keys-failed screen), is the rotation above with the failed text as `current`: the backups shift down by the rules above (only slots that decode move; a damaged slot is never copied over a good one), the failed text takes backup 1, then the new `current`. Backups first and `current` last, so a crash at any step leaves a valid save and the failed text. Only the oldest good backup is lost, and only when all three hold a save. A forced write (Move on, import) with a failed `current` is this same rotation: its `current->1` step is the failed text, so the new save is not also written to backup 1. Nothing is written to backup 1 when it already holds the text (a retry), nor when backup 1 could not be read (an unreadable backup 1 is occupied, so the text is not kept then). Backups 2 and 3 follow Story 7.2's rules unchanged: `shiftDown` moves only slots that decode, and a backup 2 or 3 that could not be read counts as empty and may be written over. A `current` that could not be read (`storage`) has no text to keep. The text stays pending until a settled write has stored `current`, so rejected saves, however many are issued in one tick, leave it for the next save, urgent ones included; if only the copy is rejected and `current` is stored, the text stays pending, through the re-read of an ordinary save too, and the next save of any kind writes it again, so it is lost only if the page closes first (deferred-work.md). Limit, deferred: that retry in an urgent save, after backups 1 to 3 all rejected a write, can write over a good backup 1 that was never shifted (the same class as Story 7.2's urgent-save limit, with storage already failing on every key). Backup 1 holds the text as a failed slot, as a reload finds it, and 7.2 reads a failed backup 1 as "no backup 1", so the next ordinary rotation replaces it. In the session that kept it, the interval counts from when it was kept, so it lasts at least `BACKUP_MIN_INTERVAL_MS`; after a reload the next save replaces it, and so does the first forced save (Move on, import) after the one that kept it, whose new save is written to backup 1 as Story 7.2 says. Whether it should last longer (a dedicated key) is an owner decision. There is no new screen: the all-keys-failed screen and the import preview say the text is copied first.
- **Forced rotation** (before a Move on that will act, an import) writes the new save to backup 1 as well as `current` after shifting the older backups down, so backup 1 is the exact state about to be replaced, not the autosave up to 30 s before. The Move on case is `runtime.onCheckpoint` with `beforeAction`, which fires on the state settled to now before `apply`; the autosave dry-runs `core.apply` and rotates only when the Move on would act (a refused one returns the same state). The `beforeMoveOn` event, delivered after the move, triggers an ordinary save of the new location. Story 7.4 calls `autosave.saveNow('import')`. A migration is not saved through `saveNow`: it runs on load, before a runtime exists, so `store.load()` writes its backup itself (9.3). Story 7.4 removed the `'migration'` reason from `SaveReason`: nothing called it.
- **Triggers.** A 30 s timer, `hidden` and `pagehide` (after the runtime has settled and stamped `highWater`), and the forced cases above. A runtime that is stopped, not yet started, or halted by a core failure is never saved. A failed save is reported and the game goes on. A forced save (`moveOn`, `import`) with the runtime stopped attempts nothing: it reports a `SaveWriteError` with no failed keys and does not raise the "not being saved" notice (Story 7.6).
- **`highWater`.** The envelope stores `runtime.getSaveInput().highWater`: the runtime's `highWater` plus the monotonic time played live since it last moved (ADR-9), which differs only after a wall reading that was behind. A load therefore settles the gap that was not already played, with no extra field in the envelope.
- **Load.** Order `current`, `backup:1..3`; the first that decodes wins, and a backup shows "Restored from backup N (saved <time>)". A key that cannot be read counts as failed, not as empty. If every present key fails the app starts no runtime and writes nothing; the player chooses a new game, and Story 7.4 adds import to the screen (`LoadFailed`'s `importSlot`, owner decision OD3a). A `newer-version` save, or a key that cannot be read, stops the search (no fall back to an older backup, which the next autosave would then write over a save that may be sound). The screen shows each slot's `message` only. `bootGame` creates the runtime with the save's state and `highWater`, so the first `start()` settles the absence once (draining `pending` first, as every settle does) and moves `highWater` on; the autosave is armed before `start()` and the runtime keeps no buffer for events raised while nothing listens (OD2).
- **Stopped runtime.** `dispatch` on a stopped runtime still settles the wall gap to now and applies, as Story 6.2's assumption 4 has it; the autosave does not save for it. `minigameReadyAt` is floored at 0 by a settle, so absences cannot push it towards -Infinity.
- **Debug.** `debugHooks.resetHighWater()` moves `highWater` to the wall clock now and sets `debugUsed`.

### 9.3 Migration chain

```ts
// core/save/migrations/index.ts
export const migrations: Record<number, Migration> = { 1: v1ToV2, 2: v2ToV3, 3: v3ToV4 } // Migration = { input: schema of N, up: N -> N+1 }
```

- Each migration is a **pure function from version N payload to N+1 payload**, with its own valibot schema for its *input* version kept beside it (`v1.schema.ts`, `v2.schema.ts`). The chain runs `N -> N+1 -> ... -> current`, then validates against the current schema.
- **Fixtures:** every released `schemaVersion` keeps a committed fixture `tests/fixtures/saves/v<N>.json`, produced by a real run. CI test: each fixture migrates to current, validates, loads, and `step`s a minute without throwing. A PR that changes the payload shape without adding a migration and a new fixture fails this test (the current-version fixture must equal what `initialState` + 1 s of play serialises to, modulo timestamps).
- The pre-migration envelope is backed up first (forced rotation), so a bad migration is recoverable.
- Defaults for new fields are added **in the migration**, never by a `?? default` at the read site.

**As built (Story 7.3, `core/save/migrations`, `runtime/save-store.ts`).**
- **The chain.** `migrations/index.ts` holds `SCHEMA_VERSION` (1), `migrations` (empty: version 1 is the first schema and no earlier save exists), `migration(inputSchema, up)` and `migratePayload(chain, from, payload)`. A step is `{ input, up }`; `input` is valibot, written for that version only and never widened later. `migratePayload` checks each step's input, hands `up` a deep-frozen copy (a step that writes to its input fails instead of changing what the caller holds) and validates every output by the next step's input; the current reader validates the last. A missing step, an input mismatch or a throw is `SaveError('migration')` with a message that names the step and carries no stack and nothing the step threw (a failed input check adds valibot's short message and the key path, clipped). A version above the chain's is `newer-version`. A unit test requires one step for every version below `SCHEMA_VERSION`, so a bump without a step fails `make unit`.
- **The seam.** `decode` runs the chain after the checksum, which covers the payload as it was saved, and before `readPayload`, so an old save is read as strictly as a new one and a missing field is still a refusal. `meta.schemaVersion` stays the version the save was written at; `core.save.schemaVersion` is the version this build writes. `createCore(config, handlers, hooks, entitlements, chain)` takes a chain so a test can run a migration before the game has a second schema version.
- **Backup before migrating.** `store.load()` puts the raw text of a `current` that needs migrating into backup 1 (older backups shifted down first, `current` never written) before it returns the migrated save, unless backup 1 already holds that text (a reload before the first autosave). A migrated backup needs no copy: it is one. If the copy cannot be stored, the load fails with a `storage` failure and the old save stays on disk, because the first autosave would otherwise write the migrated game over a save with no backup. A broken migration is an ordinary failed slot: `current` is untouched and the next backup loads with the "Restored from backup N" notice, or the all-keys-failed screen shows the cause.
- **A retune is a schema change.** A change to the config that a saved value could break (a lowered `maxLevel`, a raised `baseCost` or `costGrowth`, a changed band fraction, a location added after a finished region's last one, which `endOfSlice` saves would otherwise refuse) bumps `SCHEMA_VERSION` even when the payload keeps its shape, and its step rewrites the value, with a new fixture. `configHash` never gates a load and is not what triggers a step. An item `baseCost` or `ITEM_COST_GROWTH` retune invalidates no saved value (the reader checks nothing against item costs), so it needs no step; a Franchise `baseCost` or `costGrowth` retune does, through Shares spent. The clamps and repairs listed in 9.1 stay where they are (a player paid for a level or a bonus), and what is refused stays refused until a step exists to move it. A generated family's `base` or `step` (Story 8.4) is one too: a saved count above what its counter reaches under the new constants is refused, so raising either after a version has shipped needs a migration that clamps `familyCounts` (before then, the fixture is regenerated).
- **Fixtures.** `tests/fixtures/saves/v<N>.json` is made by `npm run fixture:save` (`scripts/make-save-fixture.mjs`, recipe in `src/sim/save-fixture.ts`): a 7,000-second run of the harness's `active` bot over the shipped config (it holds a win, conquered places, a pending before-you-go boost and Dividend and Franchise levels), then `core.save.encode`. No v1 save had been released when the recipe was widened, so `v1.json` was regenerated with `--overwrite`; the script refuses to replace a file otherwise, because the fixture of a released version is frozen. `src/sim/save-fixtures.test.ts` loads every fixture through the whole load and plays a minute. Its shape checks are: the fixture has no null or empty field except `boundaries` (no handler owns a saved boundary kind yet, so a real run holds none, and a separate test pins a saved boundary to exactly `at` and `kind`); `serializeState` of the decoded fixture equals its payload, so a nested field gained, lost or renamed fails with the strict reader; and the fixture's shape (keys, kinds of values, tuple lengths, not values) covers that of `initialState` plus a second of play, where only the fresh state's unset fields stand for populated ones. A payload change without a migration and a new fixture fails `make unit`. `tests/fixtures/saves/synthetic/` is a made-up v0, v1, v2 chain for the machinery tests until a second real version exists.
- **What is and is not proven today.** The real chain is empty (`migrations` is `{}`), so no real migration runs yet: the fixture tests and the "chain then reader" tests of Story 7.3 AC 1 and AC 3 hold for the machinery and the one real version only, and the synthetic chain and a one-step chain over the real v1 payload stand in. A test swaps a one-step chain into the default core's `migrations` to show the production core uses that record. A step's `input` schema must be strict (`v.strictObject`): a loose one strips the keys it does not list before `up` runs. A `current` that failed only its migration is rotated into backup 1 before the first autosave replaces it, after a backup loads or a new game is started from the all-keys-failed screen (9.2, fix `damaged-current-backup`).

### 9.4 Export and import

- **Text:** `SC1:` followed by base64url of the UTF-8 envelope JSON. `SC1` is the export format version, independent of `schemaVersion`. Compression is deliberately omitted: `CompressionStream` is missing from older WebViews, and a save is a few kilobytes.
- **File:** the same envelope JSON as `sausage-clicker-<date>.json` (Blob and `<a download>`; Capacitor share sheet in Phase 4 through a port).
- **Import is untrusted input (ASVS V2, V5).** Pipeline: size check (reject over 1,048,576 characters) -> decode -> `JSON.parse` -> reject any `__proto__`/`constructor` key -> envelope schema (valibot, strict objects, bounded numbers, bounded string lengths and array sizes) -> migrate -> payload schema -> semantic checks (known item IDs, levels within caps, `Big` fields finite and non-negative) -> **preview** ("Dimension 2, Seaside, saved 3 days ago. Replace your current game?") -> forced backup -> commit. No `eval`, no `Object.assign` of parsed data into live objects, and no HTML interpolation of any imported string.
- **As built (Story 7.4, `core/save/transfer.ts`, `app/transfer.ts`, `ui/ImportSave.tsx`).**
  - **Pipeline.** `core.save.importText(input)` is size check on the input as given (over 1,048,576 characters is `too-large`, before any decoding), unwrap (`SC1:` base64url, strict: no padding, no `+` or `/`, no stray bits, fatal UTF-8; whitespace inside a pasted code is dropped; text starting with `{` is a file and is taken as it is; any other start is `format`), then `decode`, which checks size again, parses with the forbidden-key reviver (`__proto__`, `constructor`, `prototype` at any depth), the strict envelope, the checksum, the migration chain, the payload schema and the semantic checks of Story 7.1 (known item and franchise IDs, levels, `Big` fields finite and not negative). `exportText(state, meta)` is `SC1:` plus `encode`. The export wrapper is written by hand in `transfer.ts` because core uses no `btoa` or `Buffer`.
  - **Envelope strings.** `gameVersion` must match `^[0-9A-Za-z][0-9A-Za-z._+-]{0,63}$` and `configHash` `^[0-9a-f]{1,64}$`, on read and on write. The refusal message says what is allowed and does not echo the value. The preview shows `gameVersion`.
  - **Preview and commit (`app/transfer.ts`).** `prepareImport` returns the preview (dimension, region and location names from the config, saved time, game version) or the refusal message with "Your game has not been changed." It writes nothing and does not touch the running game. `commitToGame` calls `autosave.saveNow('import')` (the forced rotation: backup 1 is the replaced game), stops if that did not store, then stops the autosave and the runtime and writes the imported state to `current` with `savedAt` the clock now and the imported game's own `highWater`; the page then reloads, so the imported game boots through the ordinary load path (offline settling included). `savedAt` is now so that backup spacing is normal. `commitToFailed` is the same write on the all-keys-failed screen, where there is no game to keep: the imported game replaces the damaged `current`, as the first save of a new game would. `sc:settings` is neither read nor written.
  - **Refusal text.** A refusal names the field (a key that is not a plain word is shown as "a field with an odd name") and says in fixed words whether it is missing, of the wrong kind, or outside what the game allows; the schema library's text and the received value are never shown. `prepareImport` adds "Export it again from the other game." unless the message already says how to fix it.
  - **Failed-screen import rotates the damaged text.** `commitToFailed` takes no forced backup of a game (there is none), but its write goes through `store.write`, which rotates the failed `current` text into backup 1 before the imported game replaces it (9.2, fix `damaged-current-backup`, owner decision 2026-12-22).
  - **Saved time.** The preview shows the absolute date and time (`toLocaleString`); the "saved 3 days ago" above is an example string, and the acceptance criterion says "saved time".
  - **No dimension in the save yet.** The payload has no dimension field before Phase 2, so the preview shows "Dimension 1" from a constant in `app/transfer.ts`; the dimension reset adds the field with a migration and the preview reads it then.
  - **Unsafe patterns are lint errors** (`eslint.config.js`, `no-restricted-syntax`, all of `src`): `Object.assign`, `__proto__`, `document.write`, with the existing `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `dangerouslySetInnerHTML`, `eval` and `new Function`. `tests/lint/rules.test.ts` has a case for each. Imported strings reach the screen only as Preact text children.
  - **Where it shows.** Export (show the text, copy it, download `sausage-clicker-<UTC date>.json`) and import sit under the placeholder shell, and the import control is `LoadFailed`'s `importSlot`. The state of both lives in `app/transfer-controller.ts`; the components take it as props (no hooks).
- **Diagnostics ("Copy diagnostics"):** `{ gameVersion, schemaVersion, configHash, userAgent, debugUsed, highWater, savedAt, saveExport }` as text. It contains no personal data. Players are told in the UI that it includes their save.
  - **As built (Story 7.6, `app/diagnostics.ts`, `app/problems.ts`).** The text is indented JSON of those eight fields (the user agent cut to 300 characters; `saveExport` is the SC1 export text, from the same snapshot as `savedAt` and `highWater`) plus `errors`, the last ten error messages the shell recorded (a message only, never a stack, each cut to 300 characters, a repeat of the last dropped; the scrubbing works on at most 1,200 characters of the message, and replaces web and other addresses, `www.` hosts, file paths and e-mail addresses with a marker; a `SyntaxError` keeps its name alone, because `JSON.parse` quotes the text it choked on, which can be what the player pasted). The button copies it; if the clipboard refuses, the text is shown in a read-only box. The section says it includes the save, the game and browser version and recent errors, and that the errors are scrubbed of addresses, paths and e-mail addresses but nothing else is checked. It holds no settings and no other stored key.
  - **Shell errors (owner decision OD3e).** An error that reaches the shell (an uncaught error, an unhandled rejection, a listener or autosave error from the runtime, a render that throws) shows a fixed plain message with no error text and no stack, and its message goes to `errors`. A refused autosave (`SaveWriteError`) shows its own persistent alert, "your game could not be saved on this device", which clears when a save stores. A render that throws, or props that cannot be built, replaces the page with the plain message (the runtime and autosave keep running; stopping them is Story 10.1). Boot failure and fatal-error routing are Story 10.1.

## 10. Debug panel and build flags

- Vite `define: { __DEBUG__: mode is development, e2e or test }`, plus a CI-only release build. `app/main.ts` does `if (__DEBUG__) await import('../debug')`, so a release build tree-shakes the whole directory.
- **The debug panel does not live in `core`.** It cannot be a core action, because core ships in release. `runtime` exposes `debugHooks` (`src/runtime/debug-hooks.ts`; `skip(seconds, mode)`, `grantCash(Big)`, `setLevel(id, level)`; built as Story 3.3, with no `replaceState`; `resetHighWater()` was added in Story 7.2) only when `__DEBUG__` is true. `skip` goes through `settleOffline` (honest about caps) or `step` (full rate), selectable.
- Any debug use sets `state.debugUsed = true`, which is saved and shown in diagnostics, so playtest feedback can be trusted or discounted.
- **Release check:** `scripts/check-release-bundle.mjs` builds with `--mode production` and fails if the output contains the sentinels `__SC_DEBUG_PANEL__` (a string inside the panel module) and `__SC_DEBUG_HOOKS__` (the marker on the runtime's debug hooks). Runs in `make lint`.
- Dev builds show a visible "DEBUG BUILD" strip.

## 11. Mini-games (D-9)

```ts
// minigames/types.ts  (DOM-free)
interface MiniGame<S = unknown> {
  readonly id: string
  readonly maxDurationMs: number                       // <= 30_000, asserted at registration
  readonly hint: { primary: string; keys: string }     // text for accessible instructions
  init(seed: number, opts: { timeScale: number }): S   // timeScale >= 1 implements Relaxed timing
  step(s: S, dtMs: number, input: readonly GameInput[]): S
  isFinished(s: S): boolean
  score(s: S): number                                  // monotone: higher is never worse
}
type GameInput =
  | { kind: 'action'; name: 'primary' | 'left' | 'right' | 'up' | 'down' | 'confirm' | 'cancel' }
  | { kind: 'select'; index: number }                  // number keys, tapping option N
  | { kind: 'point'; x: number; y: number }            // normalised 0..1, within the play area
```

- **Time only moves through `step(dtMs)`.** The host never calls a mini-game with wall-clock time, so **pause on blur is trivial and exact**: the host stops stepping on `Lifecycle.onHidden` or window `blur`, and resumes with a "Paused" overlay and a resume button (no time lost, nothing exploitable).
- **Duration limit is host-enforced, not trusted to the game:** the host accumulates `dtMs`, and when it reaches `maxDurationMs * timeScale` it finishes the session whatever `isFinished` says. The registry asserts `maxDurationMs <= 30000` at startup, which is a test, not a convention.
- **Seeded:** the host draws `seed` from the `minigame` RNG stream; the harness and tests pass a literal. The same `(seed, input script)` replays to the same score, which tests rely on.
- **Input abstraction** lives in `ui/input/`: pointer events (mouse and touch unified through Pointer Events, with `touch-action: none` on the play area), keyboard (arrows or A/D, Space, Enter, digits) and an on-screen button set for touch. All three map to `GameInput`. A mini-game never reads a DOM event, and every mini-game is fully playable from `action`/`select` alone, so keyboard-only completion is a requirement the registry tests (a scripted keyboard-only run completes each game).
- **Score to reward band:** bands are data (`data/minigames.ts`: `[{ band: 'bad', minScore: 0 }, ...]`), resolved by `core.bands.resolveBand(gameId, score)` (built in `core/rewards` by Story 6.3; the customers of Epic 8 call it), then `reward = adEquivalent * MINIGAME_REWARD_CAP * bandFraction`. The mini-game never knows rewards exist; the core pays them and applies the cooldown. The minimum band is always paid (the lowest `minScore` is 0).
- **Session lifecycle:** `idle -> playing <-> paused -> finished`. A closed or reloaded tab mid-game abandons the session, pays nothing and starts no cooldown. Sessions are not saved.
- **Relaxed timing** (GDD A-12): `timeScale` stretches mini-game duration and the customer stay time. The scaled duration is allowed to exceed 30 s in that mode, which is the intended exception and is documented in the registry assertion.
- **Registry:** `minigames/registry.ts` lists games with their unlock rule (config), so adding a game is one directory, one data entry and one registry line.
- **Arcade** uses the same host with `rewards: 'none'`; the host cannot pay in that mode (the `claim` action is not offered).

## 12. Testing strategy (maps to `docs/standards/testing.md`)

| Layer | Tool | Scope | Make target |
|---|---|---|---|
| Unit | Vitest (node environment) | `core`, `runtime` with fake ports, `minigames`, `sim`, `ui/format` | `unit` |
| Property | Vitest + `fast-check` | big codec, save round trip, offline equivalence, click cap, step-size invariance | `unit` |
| Component | Vitest + `@testing-library/preact` (jsdom) | selected UI | `unit` |
| Static | `tsc --noEmit` strict, ESLint, dependency-cruiser, format check, size check, release-bundle check | | `lint` |
| Balance | Harness CLI with Phase targets, fixed seeds | `integration` (no database exists, see §15) |
| End-to-end and accessibility | Playwright (+ `@axe-core/playwright`) | boot, buy, win, move on, save/reload, import/export, keyboard-only play, performance run | `integration` |

Key invariants as tests: **step-size invariance** (stepping 1 x 60 s equals 600 x 100 ms within 1e-9, between purchase-free boundaries); **determinism** (same seed, config and actions give identical state); **core purity** (deep-freeze state in tests and assert no mutation); **no hidden globals** (lint). ATDD per `AGENTS.md`: the acceptance criteria become tests before the code.

## 13. Balance harness (D-11)

### 13.1 Shape

`src/sim/` is a library; `src/sim/cli.ts` is a thin argument parser over it. It imports the real `core` and `data`, plus `platform/memory`. It does not import `runtime` (no wall clock) or `ui`.

```
node src/sim/cli.ts run \
  --profile idle,active,baseline   # one or more
  --seeds 1-5                      # RNG seeds; all must pass
  --phase 1                        # selects data/targets/phase1.ts and config (dimensionUnlockRegion)
  --set KEY=value ...              # config overrides, validated
  --config overrides.json
  --max-sim-days 14                # stop a run that has not finished by then; counts as a stall failure (Story 3.2)
  --phase-exit                     # Phase 1 exit run: a requiredAtPhase1Exit stage that is not-yet-available fails (H-1)
  --out report.json  --md report.md  --summary   # --summary appends to $GITHUB_STEP_SUMMARY
node src/sim/cli.ts compare a.json b.json        # delta table between two --out files (Story 3.2); informational, exit 0
```

Node 26 runs TypeScript directly through type stripping, so the CLI needs no build or `tsx`. This requires `erasableSyntaxOnly` (no enums, namespaces or parameter properties) and `.ts` extensions in relative imports, and Vite and Vitest accept both. **Verify at P1-E3 start**; if it causes friction, fall back to `tsx` as a pinned devDependency.

### 13.2 Virtual time

Event-driven, not tick-driven. The bot asks `derive` for the time to afford its target (`(cost - cash) / income`), jumps there with one exact `core.step`, buys, and repeats. Wall-clock cost is proportional to the number of decisions (thousands per virtual day), not virtual seconds. Maximum jump is `HARNESS_MAX_JUMP = 5 s` (a balance key, Story 3.1) while customers or rival events are possible, so their timers are honoured at their own boundaries (the core handles that, §6.2).

Known limit (Story 3.1): an active profile waits at least `1/clicksPerSecond` between decisions, so a purchase can be delayed by up to one click interval.

### 13.3 Bot policies

```ts
interface BotPolicy { decide(view: DerivedView, t: number, rng: Rng): Action[] }
```

- **`paybackPolicy` (default):** (`sim/policy.ts`; it chooses from `core.buyable(state)`, what `buy` accepts in the current region, plus Grill Master; `MILESTONE_LOOKAHEAD` is a balance key.) Buys the purchase with the lowest payback time, `cost / Δincome`. `Δincome` includes the next milestone multiplier when the levels needed to reach it are within `MILESTONE_LOOKAHEAD` (otherwise milestone-gated items are never chosen). A candidate whose `Δincome` is not positive is skipped; a non-finite one is a harness fault (exit 3).
  - Built in Story 3.1: items and Grill Master by payback, clicking through the bucket.
  - Built in Story 4.2: Move on. The bot presses it `moveOnDelaySeconds` after a win (`sim/run.ts`), records a `location` stage at each win (id `region.location`, `reachedAtSec` the win time, `durationSec` the time since arriving), and stays in the last location of the region. The income-curve check restarts at each Move on (owner decision 2026-12-18).
  - Built in Story 4.3: the report lists each location the bot left with its `peakShare`, seconds held and dominance (`stats.conquered`, and a "Dominance" table in the Markdown). The final location of the region is never left; its record is made at the win (Story 4.4), so the table lists it too, held 0 s.
  - Built in Story 4.4: a run lasts until `state.endOfSlice` (the final location of region 1 won) and at least `INCOME_CURVE_HORIZON_S`, so the income curve is still read to its horizon; `--max-sim-days` caps it, and a run cut off by the cap has not finished (`no-stall` fails). A caller with no cap gets 14 days. A `region` stage (id the region number, `reachedAtSec` the final win, `durationSec` the time since the run began) is recorded at the final win. `RunOptions.endTime` still fixes a window for tests. Idle's stall ratio is measurable (four locations to compare).
  - Built in Story 4.5: the run plays with `attention` true, so rival events start and seeds now give different reports (the golden test re-runs all five seeds; the same seed twice is still identical). `stats.events` counts the events started, in all and by type, and the report has a "Rival events" table. Idle never counters them; since Story 4.6 the profiles that click counter them through the real bucket, and `stats.events.countered` and the report's "Rival events" table show events countered against started. The harness runs the runtime's `finishPending` step (`settle` in `sim/run.ts`: carried `pending` time is stepped to zero, at most 100 passes, else it throws) after every step and before every `core.apply`, so it models the same clock as `dispatch`. The income-curve check reads `derived.incomeBeforeEvents`, so an event that cuts income is not a fall (D25), while a real fall still fails it, and the payback policy values a purchase on the same figure. The debug skip bound `MAX_DEBUG_SKIP_SECONDS` is 1e6 s (11.6 days) so a full skip fits `MAX_PENDING_PASSES` passes with events recurring. The closing loop throws when 100 hops leave the clock where it was, so a core whose `step` stops advancing time cannot spin to the decision limit. Jumps stay capped at `HARNESS_MAX_JUMP` while the game is open (events are possible), so a 14-day run that never ends takes about 240,000 hops.
  - Built in Story 5.1: the payback policy and the income-curve check read the total income before events (`incomeBeforeEvents`, dividends included), so the bot values an item at what it adds to dividend-paying income. Each sample carries `dividendIncome` and `dividendShare` (dividends over total income before events).
  - Built in Story 5.2: dividend upgrades compete with the items on the same payback (`cost / Δincome`, the gain being what one more step adds to dividend-paying income); a pick carries `dividend: { region, location }` and the run buys it with `buyDividend`, counted under `stats.purchases.dividend` (not as an item). The recorder emits one `dividend` stage per region over the D21 window (every location of a region but its first and last): `value` is dividend income over total income summed over the window's time, so income-weighted (owner to confirm), and `reachedAtSec` is the Move on that leaves the window's last location. A region of fewer than three locations has none. The `moveOn` stage is built by `sim/pair.ts` from two runs (below).
  - Built in Story 5.4: the policy (`sim/policy.ts`) spends Shares on Franchise upgrades before any Cash purchase, since nothing else spends Shares: among the affordable upgrades the lowest payback (cost in Shares over income gained per second) wins. Handbook's gain is what one more level adds to income plus the profile's clicks; Float's is one level's gift (a minute of previous income) spread over `LOCATION_MAX_SECONDS`, and nothing in a region's last location; Sharper Tongs and Open Late add no income the bot can value, so it never buys them (owner to confirm). A pick carries `franchise: id`, the run buys it with `buyFranchise`, counted under `stats.purchases.franchise` (not as an item), and `stats.franchise` holds the levels held at the end. Report version 6: samples carry `sharesEarned`, and the Markdown's Shares section shows held, earned, the end rate and the levels; `compare` shows end Shares held and earned and the levels bought.
  - Built in Story 6.5: a profile with a `nightShift` pattern (`baseline`: one hour of play, then twelve away; placeholders, owner-accepted 2026-12-22) competes a Night Shift level with the other purchases on payback, the level's gain being the Cash it adds to one absence of the pattern per second of the cycle. A pick carries `nightShift: true`, the run buys it with `buyNightShift`, counted under `stats.purchases['night-shift']` (not as an item). At the GDD price a level repays in 98,526 s of the `baseline` cycle and 150,000 s of the `mixed` one (pinned by test, Story 6.6) against under 40,000 s for a region 1 item, so the shipped baseline buys none and reports as `active` does; a test starts a late-game state to show the purchase and a cheaper config to show one inside region 1. Pending: customers (Epic 9). Until they land, the bot does not buy or react to them. "Customers or events possible" is `state.attention || boundaries.length > 0` (Story 4.5), since the first event boundary appears only after the first step.
  - Built in Story 6.6: `mixed` and `longAbsence` carry an `absence` (`sessionSeconds`, `awaySeconds`, `repeat`, and `atFirstWin`; placeholder lengths) in `sim/profiles.ts`. The run is cut into sessions of game time; at each absence the driver finishes pending time, claims the boost with `beforeYouGoBand`, hides the game (`setAttention` off), calls `settleOffline`, reopens it, and returns to the loops, where the welcome-back x2 is claimed with `miniGameBand` as for `active`. A settle that changes the location, the records, the end of the slice or whether a win is held is a harness fault (A-1). Absences do not lengthen the window: it is game time. `Recorder` keeps a wall clock (game time plus time away) for stage times, because the settle moves `arrivedAt` and `win.heldSince` back while `time` stays; Move on's delay reads the shifted `heldSince` on purpose, since credited seconds count as time held (A-6). Report version 7 adds `offline` (per absence: left at, away, credited, Cash and Shares earned, the boost band and its added Cash, the x2 paid, share before, after and lost; totals; time to region complete on both clocks), only on a profile that has absences. The two profiles are in the `offline` target group with `no-stall` alone (D22, no pass range); `npm run sim:nightly` runs them over seeds 1 to 5 and the per-PR run does not. `longAbsence` sets `atFirstWin` instead of a session: it leaves once, at the end of the step in which the first location's win is held (a step is at most `MAX_CLICKS_PER_BATCH` / 8 s of game time), and the driver holds Move on until it has left (Move on clears the win and share is 0 at the next location), so it departs at a share of about 0.95 and the absence costs a measurable share (about 0.03 against 0.005 when it left after 30 minutes). `atFirstWin` cannot repeat, and its `sessionSeconds` is validated but does not time the departure; the trigger is the one length of a `longAbsence` that is no longer a placeholder (the three days are). The bot values a Night Shift level over a repeated absence by that absence's lengths (`nightShiftPattern`); a single absence has no cycle, so `longAbsence` buys none.
- **Move on:** at the win plus `moveOnDelaySeconds` (profile setting; built in Story 4.2), so the dominance reward is testable (delay 0 vs 600 s). `active` has delay 0 and `activeHeld` waits `DOMINANCE_TIME_CAP` (a profile value of `dominanceCap` reads the constant, so `--set` moves both ends). The `move-on-delay` target compares region 1 completion with and without the wait. The region stage exists since Story 4.4. **Built in Story 5.2 (owner decision OD3, 2026-12-21):** a profile with `pairedWith` (`activeHeld`, paired with `active`) is run with the partner on the same seed (`cli.ts` reuses the partner's run when it is in the list, else runs it), and `moveOnStage` (`sim/pair.ts`) adds the `moveOn` stage to the held run: `value` is the held region 1 time over the `active` region 1 time, absent if either run has no region stage. The held run is in the `held` target group: judged only on `move-on-delay` (min 0.9, tolerance widened to 0.81) and the stall rule (`stall-ratio`, `no-stall`), not on the timing targets, because it waits on purpose; the `moveOn` stage is required at a Phase 1 exit only of that group.
- **Clicking:** `clickBatch` at the profile's rate through the real bucket, so `clicksPerSecond: 12` is truncated to `CLICK_CAP` exactly as in the game.
- **Events and customers:** the active profile counters events by clicking: its clicks go through the real bucket (`clickBatch`) and fill the counter (section 6.4), so no separate budget is modelled; it also takes free rewards, and takes bigger rewards through a "mini-game" resolved by a scripted band (`miniGameBand` in the profile), since the harness does not play games. Idle ignores both.
- Policies are pluggable. A future "greedy click spammer" or "never moves on" policy tests exploits and stalls.

### 13.4 Profiles

```ts
{ name, clicksPerSecond, countersEvents, takesFreeCustomers, miniGameBand | 'never',
  absence?: { sessionSeconds, awaySeconds, repeat, atFirstWin? },   // 'mixed' and 'longAbsence' exercise settleOffline
  moveOnDelaySeconds, usesAdBoost: false /* payer profile in Phase 4 */, entitlements: [] }
```

Profiles: `idle` (0 clicks/s, no events), `active` (8 clicks/s), `baseline` (the non-paying, ad-free profile every target must pass: `active` with no ads, `entitlements: []`, and the Night Shift pattern of Story 6.5; its report is still identical to `active` at the shipped price), `activeHeld` (`active` with a Move on delay of `DOMINANCE_TIME_CAP`; uses the `active` targets; built in Story 4.3) and `longRun` (`active`; no targets of its own; `milestone-1000-reachable` is a visible row on `idle`, `active` and `baseline`, `not-yet-available` until later regions exist) are built (Stories 3.1, 3.2 and 4.3). `longAbsence` (active until the first location is won, then 3 days away, then active again; measures the share lost to `RIVAL_OFFLINE_RATE`) and `mixed` (active for 20 min, away 8 h, repeated; the basis for the "1 to 2 days of mixed play" target) are built (Story 6.6). `payer` arrives in Phase 4 and the baseline must still pass alongside it.

### 13.5 Report (versioned)

Built in Story 3.2 as `reportVersion` 2, bumped to 3 by the Epic 4 post-epic fixes (`stats.events.counterSeconds`, below), to 4 by Story 5.1 (each sample carries `dividendIncome`, encoded like `income`, and `dividendShare`, the dividends' part of total income before events, 0 with no income) and to 5 by Story 5.3 (each sample carries `shares`, the Shares held, and `sharesPerSecond`, both encoded; the Markdown gains a Shares section; a non-finite Shares figure is a harness fault): `targets` carry `nominal`, `effective`, `actual`, `status` (`pass`, `fail`, `not-yet-available`) and a detail; `stageStatus` lists every stage in `data/targets/phase1.ts` as `reached` or `not-yet-available`; `reasons` explains a fail; `stats.formulas` counts how often each Epic 2 formula was exercised. `compare` refuses to mix versions and does not compare `meta.node`.

**Version 7 (Story 6.6)** adds `offline` to the report of a profile with absences (`mixed`, `longAbsence`; the key is absent from every other report) and puts stage times on the wall clock (game time plus time away), which changes nothing for a profile without an absence.

**Version 8 (Story 8.1)** adds `stats.achievements` to every run: `unlocked`, `total` (the config's list), `ids`, and the counters at the end of the run (`clicks`, `eventsCountered`, `customersServed`, `locationsConquered`, and the encoded `cashEarned`, `sharesEarned` and `highestIncomePerSecond`); the Markdown gains an Achievements section. The shipped list was empty in Story 8.1, so the counts read 0 of 0; from Story 8.2 they read the hand-made list (eleven), and the golden report moved (see testing.md).

**Version 9 (Story 8.4)** adds `stats.achievements.families`: `total` (the family unlocks at the end of the run) and `byFamily` (the count of each family, in config order), and the Achievements Markdown gains a Family unlocks column. The golden report moved (see testing.md).

```jsonc
{
  "reportVersion": 9,
  "meta": { "gameVersion", "configHash", "node", "seed", "profile", "phase", "maxSimDays": 14, "phaseExit": false },
  "stages": [ { "kind": "firstPurchase|incomeCurve|location|region|dividend|moveOn|milestone1000", "id": "1.2",
                "reachedAtSec": 812.4, "durationSec": 400.1, "ratioToPrevious": null, "value": 0.23 } ],
  "stageStatus": [ { "kind": "location", "status": "reached|not-yet-available", "requiredAtPhase1Exit": true } ],
  "samples": [ { "t", "cash": "1e12", "income": "5e3", "grillMaster": 0, "share": 0.42, "dividendIncome": "1e3", "dividendShare": 0.06,
                "shares": "160", "sharesPerSecond": "0.04" } ],
  "stats": { "decisions", "purchases", "clicks", "endTime", "stoppedEarly", "refusedClicks",
             "formulas": { "items": { "count": 420, "of": 1 }, "signatureEffects": { "count": 5, "of": 5 } },
             "events": { "started": 18, "countered": 18, "byId": { "rain-shower": 6 },
                         "counterSeconds": { "mean": 14.2, "max": 31.5,
                                             "byId": { "rain-shower": { "count": 6, "mean": 11.8, "max": 15.5 } } } },
             "conquered": [ { "region": 0, "location": 0, "peakShare": 0.97, "secondsHeld": 600, "dominance": 0.8,
                              "startDividendPct": 0.052, "dominanceBonus": 0.4 } ],
             "achievements": { "unlocked": 0, "total": 0, "ids": [],
                               "counters": { "clicks": 0, "eventsCountered": 0, "customersServed": 0, "locationsConquered": 0,
                                             "cashEarned": "0e0", "sharesEarned": "0e0", "highestIncomePerSecond": "0e0" },
                               "families": { "total": 0, "byFamily": { "cash-earned": 0 } } } },
  "targets": [ { "id": "first-location-win", "description", "type": "range", "unit": "s",
                 "status": "pass|fail|not-yet-available",
                 "nominal": { "min": 300, "max": 900 }, "effective": { "min": 270, "max": 990 },
                 "actual": 612, "detail": "" } ],
  "reasons": [ "target stall-ratio failed: outside the effective bounds" ],
  "failures": [ "stopped early: income is zero" ],
  "verdict": "pass|fail"
}
```
`ratioToPrevious` is reserved and always null today; `value` is a measured quantity a stage carries besides time (dividend share, move-on ratio). `startedAt` is left out so the determinism self-check can compare whole reports. An unbounded stall ratio (a zero-length previous stage) is reported as `Number.MAX_VALUE`, because JSON would turn `Infinity` into null.
`stats.events.counterSeconds` (version 3) is the seconds from an event's start to the click that countered it, as `mean`, `max` and the same per event type with a `count`, over the events that clicks countered; `null` and `{}` when none was. It is how a `counterFactor` retune is measured: a clicking player should lose a real part of each event, not a blink. While a clicking profile can meet an event the harness steps at most `EVENT_SLICE_SECONDS` (0.25 s, `sim/driver.ts`) at a time and ends a step where an event starts, and a batch is dated at the end of its step, so each figure is late by at most 0.25 s (hops of up to `HARNESS_MAX_JUMP` read 1 to 2.5 s long, which is why the slicing exists). A win that a counter's click makes between steps is followed by Move on at once, and its location stage is recorded first. The Markdown "Rival events" table prints the mean and max and the mean by type. Events that expire uncountered are `started - countered` and are not in these figures.
`samples` carry `share` (market share against the current location's rival, Story 4.1; an additive field when it was added; the version was later bumped to 3 for `stats.events.counterSeconds`). `compare` shows the end share and the Markdown report has a Market share section. A report that carries an `offline` section (the nightly profiles `mixed` and `longAbsence`) also gets eight `offline ...` rows in `compare` (absences, away seconds, share lost, Cash earned away, boost Cash, welcome bonus x2, region complete on the wall and the game clock) when either side has it; a pair without it gains no row, so the per-PR summary and the golden compare are unchanged. `samples` are logarithmically spaced (a day of play stays under about 500 points). Big values are `encodeBig` strings.
`failures` lists the reasons a run is `fail` that are not a target: today, a run that stopped buying early, whatever the targets say (Story 3.1 owner decision; the run also exits 1). `reasons` lists failed targets and, in an exit run, stages not yet available; the verdict is `fail` when either list is non-empty, and the Markdown `Failures` section prints both.

### 13.6 Pass/fail and CI

Targets are data in `data/targets/` (GDD "Balance targets", marked placeholder until test design with the owner), each a typed rule: a range, a ratio limit (stall detection: stage duration at most 3x the previous comparable stage) or a band over a window (dividends 10 to 40% across every location of a region except its first and last, D21). A run that exceeds `--max-sim-days` fails with the stall rule (`no-stall`). The stall ratio is the balance key `STALL_RATIO`, which `phase1.ts` reads for the `stall-ratio` target. One `TOLERANCE` (0.10, relative) widens each bound outwards at evaluation. The effective stall limit is therefore `STALL_RATIO` x 1.1 = 3.3 (the report shows the nominal and effective limit).

Balance keys the targets read, so an override (`--set`) changes the target and the report prints the bound that was applied:

| Key | Shipped | Used by |
|---|---|---|
| `STALL_RATIO` | 3 | `stall-ratio` (maximum duration over the previous comparable stage) |
| `INCOME_CURVE_FIRST_PURCHASE_S` | 60 | `income-curve` (latest first purchase; placeholder) |
| `LOCATION_MAX_SECONDS` | 5400 | `location-attainable` (longest arrival-to-win; placeholder) |

The schema puts no ceiling on these (owner decision, Story 3.2): `src/data/data.test.ts` pins the shipped values only. `milestone-1000-reachable` is listed in `targets` as `not-yet-available` (never failing, not required at the Phase 1 exit) until a producer exists; `move-on-delay` waits for Epic 5. In an exit run (`--phase-exit`) a `stall-ratio` that could not be measured (fewer than two stages of one kind) fails the run, as does any required stage that is not-yet-available.

| Exit code | Meaning |
|---|---|
| 0 | every target passed for every profile and seed, and no run stopped buying early |
| 1 | at least one target failed, or a run stopped buying early (the report says which) |
| 2 | usage or config error (bad flag, invalid override, schema failure) |
| 3 | harness fault (exception, non-finite value in state, determinism self-check failed) |

- CI runs `node src/sim/cli.ts run --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5 --md report.md --summary` (the argument list lives in `scripts/ci-sim-args.mjs`). It does not pass `--phase-exit`: the owner decided on 2026-12-21 (OD4(d)) to keep it off (OD4(d)). The exit run itself works on the shipped config since Story 5.2 (every required stage has a producer); switching it on is the owner's change to the workflow arguments, owned by the owner decision in `deferred-work.md`. A non-zero exit fails the `integration` check.
- A **determinism self-check** runs the first seed twice and fails with code 3 if the reports differ, which catches accidental `Math.random`, `Date.now` or iteration-order bugs.
- Reports are uploaded as a CI artefact. A committed golden `tests/fixtures/reports/phase1.json` is compared **with a tolerance** for information (a `compare` summary in the job output), never as a gate, because pacing changes on purpose and `Math.pow` differs across engines.
- Targets are also asserted inside Vitest for a small scripted scenario (a 3-location mini-config), so `make unit` catches a broken policy without running a full harness.

## 14. Assumptions made

| ID | Assumption | Where |
|---|---|---|
| A-1 | No offline wins or purchases; Auto-buy runs only while the game is running (owner decision) | §2, §8 |
| A-2 | Open tabs run at 100% whether or not visible; customers and events are suppressed while hidden; away means a wake-up gap over `BACKGROUND_MAX_GAP_SECONDS` (owner decision, the 120 s figure is a placeholder) | §2, §7.2 |
| A-3 | The rival advances at `RIVAL_OFFLINE_RATE` (0.1, owner figure) of the whole absence, independent of the offline cap (owner decision) | §2, §8 |
| A-4 | Settings are device-level and not exported with a save | §9.1 |
| A-5 | Mid-game customer and event state is dropped on reload; mini-game sessions are not resumable | §9.1, §11 |
| A-6 | Dominance time counts credited offline seconds | §8.2 |
| A-7 | Click bucket burst of 2 (`CLICK_BURST`) | §6.4 |
| A-8 | Phase 1 bundle limit of 150 kB gzip | §7.4 |

## 15. Security architecture (ASVS 5.0.0 Level 2)

The product is a static client with no accounts, no backend and no network calls after load. Chapter titles were taken from the standard's repository listing for 5.0 (`OWASP/ASVS`, `5.0/en`), and requirement text must be fetched from it when stories cite IDs.

| Chapter | Status | Reason |
|---|---|---|
| V1 Encoding and Sanitization | **applies** | Imported save strings and generated names reach the DOM. Preact escapes text by default; `dangerouslySetInnerHTML` and `innerHTML` are banned by lint |
| V2 Validation and Business Logic | **applies** | Save import is untrusted input (§9.4); click cap and offline caps are business-logic limits enforced in core |
| V3 Web Frontend Security | **applies** | Static site: CSP, `X-Content-Type-Options`, `Referrer-Policy`, no third-party scripts. Headers are set by the host, and `public/_headers` states them (the owner applies them) |
| V4 API and Web Service | n/a | No API or web service exists |
| V5 File Handling | **applies** | Save file import. Size, type and content are validated before use; the file is read as text and never executed or stored |
| V6 Authentication | n/a | No accounts or logins |
| V7 Session Management | n/a | No sessions, cookies or tokens |
| V8 Authorization | n/a | Single local user, no resources of others. Paid unlocks come from the store entitlement, not the save (Phase 4) |
| V9 Self-contained Tokens | n/a | No tokens |
| V10 OAuth and OIDC | n/a | No identity provider |
| V11 Cryptography | n/a | No secrets or sensitive data to protect; the CRC32 is corruption detection, not a security control. Revisit if Phase 4 stores anything signed |
| V12 Secure Communication | **applies** | Served over HTTPS only; no mixed content; the only network traffic is the static assets. Enforced at the host |
| V13 Configuration | **applies** | Debug panel excluded from release (§10, with a bundle check); dependencies pinned by lockfile; no secrets in the repository or the build |
| V14 Data Protection | **applies (light)** | Local data holds game progress only. The diagnostics copy includes a save and a user agent and says so. No telemetry. Phase 4 adds the ad-consent data and a privacy policy |
| V15 Secure Coding and Architecture | **applies** | Dependency inventory and activity check (break_infinity noted in §4.2), untrusted parse paths isolated in `core/save`, lint bans of `eval`, `new Function` and `innerHTML` |
| V16 Security Logging and Error Handling | **applies (light)** | No server logs. Errors are caught at the shell, shown without stack traces to players and kept in the diagnostics copy. Nothing sensitive is logged |
| V17 WebRTC | n/a | No WebRTC |

Phase 4 reopens V8, V11 and V14 for ads, consent and purchases.

## 16. Accessibility architecture (WCAG 2.2 A and AA, per `docs/standards/accessibility-web.md`)

- Every control is a native `<button>`, `<input>` or tab (`role="tablist"` pattern), reachable and operable by keyboard; the key map is a single table in `ui/input/keymap.ts` (GDD A-12 is a proposal for the UX document).
- Timing (WCAG 2.2.1): customer stay time and mini-game duration scale by `timeScale` from the Relaxed timing setting (§11); customers can be dismissed or opened by keyboard and are announced through a polite `aria-live` region.
- The share bar has a numeric label and `role="progressbar"`; colour is never the only signal.
- `prefers-reduced-motion` and the Reduced motion setting both disable CSS animation (§7.3).
- Playwright runs `axe` on every tab, and a keyboard-only end-to-end test plays a location to the Move on button.

## 17. Project structure and epic mapping

| Epic | Module(s) | Decisions |
|---|---|---|
| P1-E1 Core engine | `core/{big,rng,config,state}`, `core/ports`, `runtime`, `platform/{web,memory}` | D-2, D-3, D-4, D-5, D-8, D-12 |
| P1-E2 Items, Grill Master, milestones | `core/economy`, `data/items.ts` | D-10 |
| P1-E3 Harness, debug panel, CI | `sim/`, `debug/`, `data/targets/`, `Makefile`, CI | D-11, §10, §13 |
| P1-E4 Rival, share, events | `core/rival`, `data/regions.ts` | §6.2, §8.2 |
| P1-E5 Location prestige, dividends, shares, tree | `core/{prestige,economy}` | |
| P1-E6 Offline | `core/offline`, `runtime/lifecycle.ts` | D-5, D-6, §8 |
| P1-E7 Saves, settings, formatting | `core/save`, `platform/web/storage.ts`, `ui/format`, `ui/settings` | D-7, §9 |
| P1-E8 Achievements | `core/achievements`, `data/achievements.ts` | §6.6 |
| P1-E9 Customers, mini-games | `core/customers`, `minigames/` | D-9, §11 |
| P1-E10 UI shell | `ui/`, `app/` | D-1, §7.3, §16 |
| P2-E3 Permanent tree (Auto-buy) | `core/economy` (Auto-buy as a step boundary, §6.2) | A-1 |
| Phase 4 | `platform/capacitor`, `AdProvider`, `Entitlements` | §5.2 |

**Epic ordering note:** P1-E3 (harness) comes before rival and prestige work, but the harness needs a rival to produce share targets. Build the harness against items and clicks first (pure income curves), then add stages as the later epics land. The CLI's stage list is data-driven for this reason.

## 18. Toolchain and workflow changes proposed

For the owner, because `AGENTS.md` forbids agent edits under `.github/workflows/`.

- **`toolchain.env`:** `NODE`, `BMAD`, `BMAD_TEA` and `BMAD_GDS` kept. `PYTHON`, `POSTGRESQL` and `DEBIAN` removed after the owner applied the CI change (the product uses no Python, PostgreSQL or container image).
- **`ci.yaml`:** drop the PostgreSQL service container. `make integration` is defined as "harness plus Playwright", needs no database, and `migrate` and `seed` become documented no-ops (they exit 0 with "no database in this product", which is a defined contract here, not a stub of a test). Note the standards file says every target must never pass without running tests; `migrate` and `seed` run nothing by design and the standard needs an owner-approved exception.
- **`dependabot.yml`:** add the `npm` ecosystem at `/`.
- **Hosting headers:** `public/_headers` (or the host's equivalent) for the CSP and related V3 headers.
- **New dependencies for the PR notes:** `preact`, `break_infinity.js` (inactive since 2023-02), `valibot`, devDependencies `vite`, `@preact/preset-vite`, `vitest`, `fast-check`, `@testing-library/preact`, `jsdom`, `@playwright/test`, `@axe-core/playwright`, `eslint` and plugins, `dependency-cruiser`, `typescript`, and `break_eternity.js` (conformance suite only).
- **Toolchain additions** (support lifecycle, for the owner's catalogue): none beyond Node 26. Vite, TypeScript and Preact are libraries managed by Dependabot.

## 19. Architecture decision records

**ADR-1 Preact over Svelte and plain DOM.** See §3. Reversible because `ui/` is a thin layer over a store.
**ADR-2 break_infinity over break_eternity.** See §4. Chosen on speed and size; the staleness risk is contained by a facade and a conformance suite.
**ADR-3 Core steps any `dt` exactly.** A fixed 100 ms tick is a shell concern, not a core one. One function serves the live loop, throttled background timers, offline equivalence tests and the harness, so they cannot drift apart.
**ADR-4 Open tabs keep running; away is a wake-up gap.** The owner wants the game left open 24/7 in the background. Exact stepping makes browser timer throttling harmless, and the only offline trigger is a gap that proves the page was not running. Customers and events pause while hidden. The cost is that `settleOffline` and `step` must agree, which an equivalence test enforces.
**ADR-5 Data modules are TypeScript, not JSON.** Type-checked IDs and room for the reasons comments.
**ADR-6 Debug outside core.** A debug action in core would ship in release; a runtime hook behind `__DEBUG__` does not.
**ADR-7 Time-spaced backups.** Three backups of 30 s autosaves cover 90 seconds and protect nothing.
**ADR-8 Settings are not part of the save.** Importing a friend's save should not reset your preferences.
**ADR-9 The clock guard stops accidents, not editors (owner, 2026-12-22).** See §8.3 "Decided". A reading more than `CLOCK_JUMP_MAX_DAYS` from `highWater` in either direction re-anchors it with no credit, so a wrong clock or a year-long absence can no longer lock out offline credit for good. Seconds stepped live after a set-back are not credited again. Forward edits within the bound are accepted, one capped absence each, because the game is local, saves are editable and nothing costing money depends on the guard. Settling a sleep that happened while the clock read behind waits for a measurement of `performance.now` through sleep on the target browsers.

---

_Generated through the GDS Game Architecture workflow, compressed to a single pass at the owner's request (decisions listed in the brief, fixed constraints from seed §10). Date: 2026-12-11._
