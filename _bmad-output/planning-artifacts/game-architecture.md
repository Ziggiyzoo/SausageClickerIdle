---
title: 'Game Architecture'
project: 'SausageClickerIdle'
date: '2026-12-11'
version: '1.0-draft'
status: 'draft: awaiting owner review'
gdd: '_bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/gdd.md'
epics: '_bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/epics.md'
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
| D-5 | Hidden tab | A hidden tab is *away*: the loop stops and the gap is settled through the offline path on return (**assumption A-2**) | P1-E6 |
| D-6 | Offline | Closed form for income and the rival; bounded stepped simulation only when the state changes during the absence | P1-E6 |
| D-7 | Saves | Versioned envelope, migration chain with fixtures, 3 backups spaced by time, `SC1:` base64 export, schema-validated import | P1-E7 |
| D-8 | Layout | `core`, `data`, `runtime`, `minigames`, `sim`, `platform`, `ui`, `debug`, `app`, with lint-enforced import rules | all |
| D-9 | Mini-games | Pure `MiniGame` state machines driven by host-supplied `dt` and normalised input; host enforces the duration limit | P1-E9 |
| D-10 | Click cap | Token bucket on simulation time, inside `core` | P1-E2 |
| D-11 | Harness | Node CLI over the real core; event-driven virtual time; pluggable bot policies; versioned JSON + Markdown report; exit codes for CI | P1-E3 |
| D-12 | Validation library | valibot (config, save import) | P1-E1, E7 |

## 2. Open gaps for the owner

Two items the seed and GDD do not settle. Each has a default so work is not blocked; the default is what the architecture assumes.

**A-1. "A win can happen offline" contradicts the offline model.** Offline, purchases do not happen, so your income is constant while the rival's grows on its curve. Your share can only *fall* during an absence. A location can therefore be won offline only if something buys while you are away: the Phase 2 permanent-tree **Auto-buy**.
- *Default:* the architecture supports offline purchasing through the stepped path (D-6), used only when Auto-buy is owned. Phase 1 has no offline wins, which is consistent with having no Auto-buy.
- *Owner decision needed:* confirm that reading, or say the sentence meant something else (for example, that the share is evaluated against offline-scaled income).

**A-2. Hidden tabs.** The seed defines "offline" only as being away. Browsers throttle hidden tabs hard (Chrome's intensive throttling can reduce timers to one wake-up a minute), so a game cannot honestly tick in the background.
- *Default:* hidden means away. The tab is saved when hidden, and on return the gap is settled as offline progress (50% rate, capped). The grace period is `BACKGROUND_GRACE_SECONDS` in config, default `0`. One code path, identical across browsers and the Capacitor WebView, and no customers or rival events while hidden.
- *Consequence for friends:* leaving the game in a background tab pays 50%, not 100%. If that feels wrong in playtest, set the grace to a few minutes, or change the policy to credit hidden time at full rate up to a cap. Both are config and one function in `runtime/`.

**A-3. How far the rival advances during an absence.** *Default:* by the *credited* offline seconds (after the cap), not the real elapsed time. A three-day absence otherwise multiplies the rival by about `e^103` and the location becomes unwinnable. This is an interpretation of "the rival keeps growing while you're away".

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
| Items: `1.07^level` to level 1000, per milestone-multiplier stack | about `1e29` per item cost, `1e60` combined output terms |
| Region steps: `RIVAL_REGION_STEP^region` and generated `1.15^n` | `n = 1000` generated regions is about `1e61`; rival `14^1000` is about `1e1146` |
| Three prestige layers: multiplicative stacks, twists, Dimension currency `sqrt` growth | well under `1e100000` for any plausible run |
| `exp(RIVAL_GROWTH * t)` over 8 h offline | `e^11.5`, trivial |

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
- **Serialisation:** `encodeBig`/`decodeBig` in `core/big/codec.ts`, a string `"<mantissa>e<exponent>"` carrying full double precision. A property test asserts `decodeBig(encodeBig(x))` is exactly equal. Never use `toString()` for saves: it rounds.
- **Determinism trap:** `Math.pow`, `Math.exp` and `Math.log` are not guaranteed bit-identical across JS engines. The harness is bit-reproducible only on the same Node build. CI pins Node with `toolchain.env` (`NODE=26`). Golden-report comparisons use a tolerance (§13.6), never byte equality across machines.
- **Display** (`ui/format/`) is not in `core`. Number formats (named, scientific, logarithmic) are pure functions `format(Big, settings) -> string`, unit tested including the centillion, `aa` to `zz`, `Aa` to `Zz` and scientific fallbacks.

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
    offline/       closed form + bounded stepped settle
    customers/     spawn, offers, reward resolution
    achievements/
    save/          envelope, migrations/, codec, validate
    ports/         adapter INTERFACES (types only)
    index.ts       createCore(config) -> { step, apply, derive, settleOffline, ... }
  data/            all tunables: balance.ts, items.ts, regions.ts, achievements.ts,
                   customers.ts, twists.ts, targets/ (harness pass criteria)
  runtime/         imperative shell, still DOM-free: store, loop, autosave, lifecycle
  minigames/       MiniGame interface, registry, sausage-catch/, condiment-timing/
  sim/             harness library: bots, profiles, metrics, report, targets, cli.ts
  platform/        adapter implementations: web/, memory/ (tests), capacitor/ (Phase 4)
  ui/              Preact: tabs, components, format/, input/, minigame views
  debug/           debug panel (dynamically imported behind __DEBUG__)
  app/             composition root: main.ts, build flags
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

Seed §10 names storage, clock, RNG, ad provider and entitlements. The shell also needs two small ports, both in `core/ports`:
- `Lifecycle`: `onHidden`, `onVisible`, `onPageHide`. Web: Page Visibility API and `pagehide`. Capacitor: App `appStateChange`.
- `FrameScheduler`: `request(cb)` and `cancel`. Web: `requestAnimationFrame` with a `setInterval` fallback; tests: manual stepping.

| Port | Shape | Web build |
|---|---|---|
| `StorageAdapter` | `read(key)`, `write(key, value)`, `remove(key)`, all `Promise` | `localStorage` |
| `Clock` | `wallNow(): number` (epoch ms), `monotonicNow(): number` | `Date.now`, `performance.now` |
| `RngFactory` | `fromSeed(seed): Rng` | sfc32 |
| `AdProvider` | `isAvailable()`, `showRewarded(): Promise<'rewarded'|'dismissed'|'failed'>` | **absent** |
| `Entitlements` | `owned(sku): boolean`, `restore(): Promise<void>` | owns nothing |
| `Lifecycle`, `FrameScheduler` | as above | browser |

**Storage trap.** The `Promise` shape is for Capacitor (`@capacitor/preferences` or SQLite replaces `localStorage`, which iOS can purge under storage pressure). The web implementation must perform the `localStorage.setItem` **synchronously** inside `write` before returning its promise, because `pagehide` handlers cannot await. The web adapter also calls `navigator.storage.persist()` once.

**Entitlement trap** (seed §8). Paid unlocks are never written to the save. `derive(state, ctx)` takes `ctx.entitlements: ReadonlySet<string>`, populated by the shell from `Entitlements.owned` at start and after `restore()`. Editing a save cannot grant an unlock.

## 6. Core design

### 6.1 State and API

```ts
const core = createCore(config)             // closure over the validated config
core.step(state, dt, rng): GameState        // seed signature, config closed over
core.apply(state, action, rng): GameState   // buy, click, moveOn, ascend, claim, ...
core.derive(state, ctx): Derived            // income/s, share, costs; pure, memoised
core.settleOffline(state, away, rng): { state, summary }
```

- `GameState` is plain data (no classes, no functions, no `Date`), `Big` fields included. Transitions return new objects and share unchanged subtrees. At 10 Hz with about 20 items this costs nothing; the harness does not step at 10 Hz (§13).
- **Derived values are never stored.** `derive` recomputes income, share and costs from state, memoised on a per-state revision counter that purchases, milestones and boost changes bump. The same function serves UI, bot and tests, so they cannot disagree.
- **Events for the outside world** (audio hooks, toasts, achievement pop-ups) go to `state.outbox: GameEvent[]`, which is transient, excluded from saves, and drained by `runtime` via `drainOutbox(state)`. The pure signature is preserved and the hooks that Phase 5 audio needs exist from day one.
- **All time is simulation time.** The core never reads a clock. `state.time` (seconds) advances only through `step`. Timers (customers, events, boosts, cooldowns) are stored as absolute simulation times.

### 6.2 Exact integration between boundaries

Income is piecewise constant: it changes only at purchases, milestone crossings, boost starts and ends, event starts and ends, and customer effects. `step(state, dt)` therefore:
1. finds the next scheduled boundary `b` inside `[0, dt]` (customer spawn or expiry, event start or end, boost expiry, cooldown end);
2. integrates cash, shares and the rival exactly across the interval (`cash += income * Δ`; the rival is evaluated from its closed form);
3. fires the boundary, recomputes income, re-evaluates the win check, repeats until `dt` is spent.

Consequences: any `dt` is valid, so the live loop (100 ms), the harness (seconds) and offline (minutes) all use the same function, and results do not depend on step size apart from the placement of player actions.

**Win check runs after every income change, not on a timer.** Your share only *rises* at the instant income rises (a purchase or boost), then decays as the rival grows, so share peaks right after income changes. The check therefore runs in `apply` after any action that changes income, and at each boundary inside `step`. It records `peakShare`, and `heldSince` when the threshold is first crossed. (This is what makes A-1 true: with no purchases, share cannot newly cross the threshold.)

### 6.3 Seeded RNG

- **Algorithm:** sfc32, four 32-bit words, seeded through splitmix32 from a 32-bit seed. Small, fast, no dependency, and its statistical quality is well beyond what the game consumes.
- **Named streams.** `rng.stream('events' | 'customers' | 'minigame' | 'generation' | 'bot')` derives an independent generator from `hash(runSeed, name)`. Adding a draw in one system does not shift any other system's sequence, which keeps harness comparisons stable across unrelated changes.
- **Serialisable.** Each stream's four words are saved in `state.rng`. A reload continues the sequence, so a saved run stays reproducible. The `Rng` argument to `step` is the stream bundle bound to `state.rng`, and the core writes the advanced words back into the returned state.
- `Math.random` is a lint error everywhere under `src/`.

### 6.4 Click cap (D-10)

- A token bucket on simulation time lives in state: `clicks.tokens`, refilling at `CLICK_CAP` per second up to `CLICK_BURST` (default 2, placeholder), so a cap of 15 per second cannot be spent as a 15-click burst after idling.
- `apply({ type: 'click' })` first spends a token; with none, the click is ignored: no cash, no counter progress, no achievement count. The UI still plays feedback.
- **The runtime advances the core to "now" before applying a click**, so token accounting uses simulation time, not event arrival time. A held key and a script that fires 1000 events per second both produce at most `CLICK_CAP` counted clicks per second.
- Click frenzy and the street performer's boost change `clickCapMultiplier` (a timed effect), read through `derive`.
- Harness bots dispatch `{ type: 'clickBatch', count, window }`, which resolves through the same bucket. A unit test asserts that a batch equals the same clicks dispatched one by one at evenly spaced times.
- Enforced with a test that drives `apply` directly at 10,000 clicks per second for a simulated minute and asserts the counted total is at most `CLICK_CAP * 60 + CLICK_BURST`.

### 6.5 Data and config

- `data/*.ts` export typed objects (`satisfies GameConfig`). They are TypeScript, not JSON, because type checking catches a misspelt item ID at `tsc` time, and comments can record why a number is what it is. All tunables in GDD "Balance constants" live here.
- `createCore` validates the config with valibot once (non-negative costs, milestone tiers ordered, every item referenced by a region exists, probabilities in [0, 1]) and throws `ConfigError` with the failing path. Invalid config is a boot failure, never a silent default.
- **Overrides for the harness:** `--set RIVAL_REGION_STEP=12` and `--config overrides.json` deep-merge onto the shipped config, then validate. Used for balance experiments without editing files.
- `configHash` (a hash of the canonical JSON of the final config) is stamped into saves and reports, so a report states exactly which numbers produced it.

### 6.6 Generated content

Generated regions, achievement family thresholds and twist combinations are pure functions of `(index, config, rng stream 'generation')`, not stored lists. Save data holds only counters (`generatedRegionsBeaten`), and content is recomputed on load. Name pools live in `data/`.

## 7. Runtime: tick loop, rendering, background

### 7.1 Live loop

```
frame(now):                                   // FrameScheduler callback
  gap = monotonic.now - lastFrame
  if gap > AWAY_GAP_SECONDS:  settleGap(gap)  // see 7.2; main thread was frozen or tab was hidden
  else: acc += gap
        n = 0
        while acc >= TICK_MS and n < MAX_STEPS_PER_FRAME: state = core.step(state, TICK, rng); acc -= TICK; n++
        if acc >= TICK_MS: state = core.step(state, acc, rng); acc = 0   // catch up in one exact step
  publish snapshot if (now - lastPublish >= PUBLISH_MS or action dispatched)
```

- `TICK_MS = 100`, `MAX_STEPS_PER_FRAME = 10`, `PUBLISH_MS = 100`, `AWAY_GAP_SECONDS = 5` (all config). Because `step` is exact for any `dt`, a stall is absorbed by one larger step rather than a spiral of death. No state is lost and no catch-up simulation is needed for jank.
- The gap uses the **monotonic** clock, never `Date.now`, so system clock edits do not move live play.
- **Actions** (`click`, `buy`) are applied between steps: the runtime first steps to the current time (so the bucket is correct), then calls `apply`, then publishes immediately. Input never waits for the 10 Hz publish.

### 7.2 Hidden tab, freezes and wake-ups (D-5, A-2)

| Event | Behaviour |
|---|---|
| `visibilitychange` to hidden, `pagehide`, Capacitor `pause` | Cancel the frame request, autosave now (synchronous write), stamp `lastSeenWall` and `lastSeenMono` |
| Return to visible | Compute away time (below), settle it through `settleOffline`, show the welcome-back summary if it credits at least `WELCOME_BACK_MIN_SECONDS` (default 60), restart the loop |
| Frame gap above `AWAY_GAP_SECONDS` while visible (laptop lid, long freeze) | Same as returning: the gap is settled |

Away time, using the clock guard (§8):
```
wallGap  = clock.wallNow - highWater
monoGap  = clock.monotonicNow - lastSeenMono         // valid only if the page was never frozen/discarded
away     = wallGap < 0 ? 0 : wallGap                 // backwards wall clock credits nothing
away     = max(0, away - BACKGROUND_GRACE_SECONDS)
```
After a reload (no monotonic reference) only `wallGap` is available. `highWater` advances to `max(highWater, wallNow)` and **never decreases**, so winding the clock back and forward cannot be farmed (§8.3).

### 7.3 Rendering

- `runtime/store.ts` exposes `getSnapshot()`, `subscribe(fn)` and `dispatch(action)`. The snapshot is `{ state, derived }`; `derived` is computed once per publish, not per component.
- `ui/useGame(selector)` subscribes with `useSyncExternalStore`-style semantics (a 10-line custom hook on Preact hooks; no `compat`). Selectors return primitives or referentially stable objects, so a component re-renders only when its slice changes.
- Per-frame effects (click burst, share bar tween, floating numbers) are CSS animations triggered by class toggles, not React-style state. `prefers-reduced-motion` and the in-game Reduced motion setting both remove them.
- Lists use stable keys by item ID. The share bar and the numeric label update at the publish rate, and the numeric label is the accessible value (`role="progressbar"` with `aria-valuenow`), satisfying "colour is never the only signal".
- No `rAF` runs when hidden, and no work runs when nothing changed (publish is skipped if the revision counter is unchanged).

### 7.4 Performance budget

The GDD targets (D14: 60 fps over 10 minutes active on a mid-range phone browser from 2020 or later, load under 3 s on 4G, 8 h offline under 1 s) are the targets, and the **mobile device is the reference** (owner decision, 2026-12-11). CI cannot run a phone, so it gates on a proxy: desktop Chromium under Playwright with 4x CPU throttling and Slow-4G emulation. A real mid-range Android phone from 2020 or later is checked by hand at Phase 1 exit against a short checklist (10-minute active session, frame rate from the browser's performance overlay, cold load on mobile data). The owner names the phone before that check, and the proxy throttle is recalibrated against it. Budget guards in the architecture: bundle under 150 kB gzip for the web build (Preact about 4 kB, break_infinity about 12 kB gzip, valibot a few kB, game code), checked by a `size-limit`-style script in `make lint`.

## 8. Offline progress

### 8.1 Algorithm (D-6)

`core.settleOffline(state, awaySeconds, rng)`:

1. `credited = min(awaySeconds, offlineCap)`, where the cap and rate come from `derive` (base, permanent tree, Night Shift, before-you-go boost, twist). `awaySeconds` has already passed the clock guard.
2. **Closed-form path (default).** With no income change expected during the absence:
   - `cash += income * offlineRate * credited`, counting dividends as a component of `income`;
   - the rival time advances by `credited` (A-3), so `rivalIncome` and share are evaluated from the closed form at the new time, with no iteration;
   - active timed effects (a boost with 20 s left) are applied as segments `(duration, multiplier)`, not simulated.
3. **Stepped path (only if state changes during the absence).** Used when Auto-buy is owned (the Phase 2 permanent tree; A-1). The core runs `step` in coarse chunks of `max(OFFLINE_MIN_STEP = 60 s, credited / OFFLINE_MAX_STEPS)` with `OFFLINE_MAX_STEPS = 2000`, applying the Auto-buy policy at each chunk. This bounds the cost at 2000 `step` calls regardless of the cap: a 24 h cap runs in 43 s chunks. The 1 s target is checked by a benchmark test.
4. No customers, no rival events, no new achievements from clicks. Counters that offline legitimately advance (total cash earned) are credited so achievement families still progress.
5. Returns a `summary` (`creditedSeconds`, `cashEarned`, `capped: boolean`, `locationsWon`, `rate`), which the welcome-back screen renders. The ×2 bonus and before-you-go boost are claimed by `apply` actions after the player plays a mini-game; the settle itself never waits on UI.

**Equivalence test:** for random states with no auto-buy, the closed-form path and the stepped path agree within a relative error of 1e-9 on cash and share. This is the proof that the shortcut is a shortcut and not a different game.

### 8.2 Closed form of the rival

`rivalIncome(t) = RIVAL_BASE * exp(RIVAL_GROWTH * t)`. Because income is constant over an absence, `share(t) = I / (I + R(t))` is monotone decreasing, so the first win time, if it exists, is where `share` crosses the threshold, and is solvable directly: `t* = ln(I * (1 - θ) / (θ * R0)) / RIVAL_GROWTH`. The harness and the offline path use this to place the win exactly; if `t*` falls before the current time and the share is already above the threshold, the win already happened. `heldSince` and the dominance time score use credited seconds after the win (the player keeps holding the location while away).

### 8.3 Clock-backwards guard (the seed's rule)

- Saves store `highWater`, the largest wall-clock reading ever recorded (epoch ms).
- On load or resume: `away = max(0, now - highWater)`. If `now < highWater`, away is **0** and `highWater` is **not** lowered. Offline credit resumes when the wall clock passes `highWater` again.
- Trade-off recorded: a clock accidentally set far into the future then fixed leaves the player earning no offline credit until real time catches up. That is bounded harm. Weakening the guard to avoid it reopens the "set the clock back and forth" exploit. If this bites a friend, the diagnostics copy shows `highWater` and the debug panel can reset it.
- `highWater` is also bounded: if a reading is more than `CLOCK_JUMP_MAX_DAYS` (default 365) past the previous `highWater`, it is treated as a bad clock and ignored.
- Live play uses the monotonic clock, so editing the system clock while the game is open does nothing.
- This is not tamper-proof (local saves are editable by design, seed §8). It exists to stop accidents and trivial exploitation, not to defend against a determined editor, and no value that costs real money depends on it.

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

`payload` holds: `run` (seed, RNG stream words, `time`), `dimension` (index, twist, currency), `map` (region, location, win state, peak share, `heldSince`), `economy` (cash, items, Grill Master), `dividends`, `shares` and Franchise tree levels, permanent tree levels, `achievements` (unlocked IDs, family counters), `counters` (clicks, customers served, events countered, totals), `offline` (Night Shift, before-you-go flag), `cooldowns`, and `debugUsed` (true once the debug panel has touched the run).

**Not saved:** the active customer, the active rival event (dropped on reload; no events offline, GDD), click tokens, the outbox, derived values, entitlements, generated content, mini-game sessions.

**Settings are device-level**, in their own key `sc:settings` with their own tiny version, not in the payload, so importing a friend's save never changes your number format, reduced-motion or sound choice.

### 9.2 Keys and write protocol

| Key | Content |
|---|---|
| `sc:save:current` | latest envelope |
| `sc:save:backup:1` to `:3` | rolling backups, 1 newest |
| `sc:settings` | device settings |

- **Autosave** every 30 s, on hidden, on `pagehide`, and before Ascend, Move on, import and migration.
- **Backup rotation is time-spaced, not per-write.** Rotating on every 30 s autosave would make three backups cover 90 seconds, which restores nothing useful. Rule: before overwriting `current`, if `current` is at least `BACKUP_MIN_INTERVAL` (default 10 minutes) older than `backup:1`, shift `2->3`, `1->2`, write `current -> 1`. Forced rotations also happen before a migration, an import and an Ascend.
- **Write order:** write the backup shift first, `current` last. A crash mid-sequence leaves a valid `current` or a valid backup, never neither.
- **Load order:** try `current`; on checksum, parse or schema failure, try `backup:1..3` in order; on success, show "Restored from backup N (saved <time>)". If all fail, offer import or a new game and **never overwrite** the corrupt keys until the player chooses (they stay in storage and in the diagnostics copy).
- A save with a `schemaVersion` newer than the build is refused, never downgraded, and the message names the version.

### 9.3 Migration chain

```ts
// core/save/migrations/index.ts
export const migrations: Record<number, (old: unknown) => unknown> = { 1: v1ToV2, 2: v2ToV3 }
```

- Each migration is a **pure function from version N payload to N+1 payload**, with its own valibot schema for its *input* version kept beside it (`v1.schema.ts`, `v2.schema.ts`). The chain runs `N -> N+1 -> ... -> current`, then validates against the current schema.
- **Fixtures:** every released `schemaVersion` keeps a committed fixture `tests/fixtures/saves/v<N>.json`, produced by a real run. CI test: each fixture migrates to current, validates, loads, and `step`s a minute without throwing. A PR that changes the payload shape without adding a migration and a new fixture fails this test (the current-version fixture must equal what `initialState` + 1 s of play serialises to, modulo timestamps).
- The pre-migration envelope is backed up first (forced rotation), so a bad migration is recoverable.
- Defaults for new fields are added **in the migration**, never by a `?? default` at the read site.

### 9.4 Export and import

- **Text:** `SC1:` followed by base64url of the UTF-8 envelope JSON. `SC1` is the export format version, independent of `schemaVersion`. Compression is deliberately omitted: `CompressionStream` is missing from older WebViews, and a save is a few kilobytes.
- **File:** the same envelope JSON as `sausage-clicker-<date>.json` (Blob and `<a download>`; Capacitor share sheet in Phase 4 through a port).
- **Import is untrusted input (ASVS V2, V5).** Pipeline: size check (reject over 1 MiB) -> decode -> `JSON.parse` -> reject any `__proto__`/`constructor` key -> envelope schema (valibot, strict objects, bounded numbers, bounded string lengths and array sizes) -> migrate -> payload schema -> semantic checks (known item IDs, levels within caps, `Big` fields finite and non-negative) -> **preview** ("Dimension 2, Seaside, saved 3 days ago. Replace your current game?") -> forced backup -> commit. No `eval`, no `Object.assign` of parsed data into live objects, and no HTML interpolation of any imported string.
- **Diagnostics ("Copy diagnostics"):** `{ gameVersion, schemaVersion, configHash, userAgent, debugUsed, highWater, savedAt, saveExport }` as text. It contains no personal data. Players are told in the UI that it includes their save.

## 10. Debug panel and build flags

- Vite `define: { __DEBUG__: mode !== 'production' }`, plus a CI-only release build. `app/main.ts` does `if (__DEBUG__) await import('../debug')`, so a release build tree-shakes the whole directory.
- **The debug panel does not live in `core`.** It cannot be a core action, because core ships in release. `runtime` exposes `debugHooks` (`replaceState`, `skip(seconds)`, `grantCash(Big)`, `setLevel`) only when `__DEBUG__` is true. `skip` goes through `settleOffline` (honest about caps) or `step` (full rate), selectable.
- Any debug use sets `state.debugUsed = true`, which is saved and shown in diagnostics, so playtest feedback can be trusted or discounted.
- **Release check:** `scripts/check-release-bundle.sh` builds with `--mode production` and fails if the output contains the sentinel `__SC_DEBUG_PANEL__` (a string inside the panel module). Runs in `make lint`.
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
- **Score to reward band:** bands are data (`data/minigames.ts`: `[{ band: 'bad', minScore: 0 }, ...]`), resolved by `core/customers` (`resolveBand(gameId, score)`), then `reward = adEquivalent * MINIGAME_REWARD_CAP * bandFraction`. The mini-game never knows rewards exist; the core pays them and applies the cooldown. The minimum band is always paid (the lowest `minScore` is 0).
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
  --max-sim-days 14                # abort a run that has not finished (counts as a stall failure)
  --out report.json  --md report.md  --summary   # --summary appends to $GITHUB_STEP_SUMMARY
node src/sim/cli.ts compare a.json b.json        # delta table between two reports
```

Node 26 runs TypeScript directly through type stripping, so the CLI needs no build or `tsx`. This requires `erasableSyntaxOnly` (no enums, namespaces or parameter properties) and `.ts` extensions in relative imports, and Vite and Vitest accept both. **Verify at P1-E3 start**; if it causes friction, fall back to `tsx` as a pinned devDependency.

### 13.2 Virtual time

Event-driven, not tick-driven. The bot asks `derive` for the time to afford its target (`(cost - cash) / income`), jumps there with one exact `core.step`, buys, and repeats. Wall-clock cost is proportional to the number of decisions (thousands per virtual day), not virtual seconds. Maximum jump is `HARNESS_MAX_JUMP = 5 s` while customers or rival events are possible, so their timers are honoured at their own boundaries (the core handles that, §6.2).

### 13.3 Bot policies

```ts
interface BotPolicy { decide(view: DerivedView, t: number, rng: Rng): Action[] }
```

- **`paybackPolicy` (default):** buys the purchase with the lowest payback time, `cost / Δincome`, where `Δincome` includes the next milestone multiplier when the cost to reach it is within `MILESTONE_LOOKAHEAD` levels (otherwise milestone-gated items are never chosen). Buys dividend upgrades by the same rule, Franchise upgrades and Night Shift by payback in seconds of income.
- **Move on:** at the win threshold plus `moveOnDelaySeconds` (profile setting), so the dominance reward is testable (delay 0 vs 600 s).
- **Clicking:** `clickBatch` at the profile's rate through the real bucket, so `clicksPerSecond: 12` is truncated to `CLICK_CAP` exactly as in the game.
- **Events and customers:** the active profile counters events (a click budget is spent on the counter) and takes free rewards, and takes bigger rewards through a "mini-game" resolved by a scripted band (`miniGameBand` in the profile), since the harness does not play games. Idle ignores both.
- Policies are pluggable. A future "greedy click spammer" or "never moves on" policy tests exploits and stalls.

### 13.4 Profiles

```ts
{ name, clicksPerSecond, countersEvents, takesFreeCustomers, miniGameBand | 'never',
  session: 'continuous' | { onMinutes, awayHours },    // 'mixed' play exercises settleOffline
  moveOnDelaySeconds, usesAdBoost: false /* payer profile in Phase 4 */, entitlements: [] }
```

Shipped: `idle` (0 clicks/s, no events), `active` (8 clicks/s), `mixed` (active for 20 min, away 8 h, repeated; the basis for the "1 to 2 days of mixed play" target) and `baseline` (the non-paying, ad-free profile every target must pass: `active` with no ads, `entitlements: []`). `payer` arrives in Phase 4 and the baseline must still pass alongside it.

### 13.5 Report (versioned)

```jsonc
{
  "reportVersion": 1,
  "meta": { "gameVersion", "configHash", "node", "seed", "profile", "phase", "startedAt" },
  "stages": [ { "kind": "firstPurchase|location|region|dimension", "id": "1.2",
                "reachedAtSec": 812.4, "durationSec": 400.1, "ratioToPrevious": 1.4 } ],
  "samples": [ { "t", "cash": "1e12", "shares", "dimCurrency", "income", "dividendShare": 0.23 } ],
  "targets": [ { "id": "first-location-win", "description", "expect": { "min": 300, "max": 900 },
                 "actual": 612, "unit": "s", "pass": true } ],
  "verdict": "pass|fail"
}
```
`samples` are logarithmically spaced (a day of play stays under about 500 points). Big values are `encodeBig` strings.

### 13.6 Pass/fail and CI

Targets are data in `data/targets/` (GDD "Balance targets", marked placeholder until test design with the owner), each a typed rule: a range, a ratio limit (stall detection: stage duration at most 3x the previous comparable stage) or a band over a window (dividends 10 to 40% across the middle third of a region). A run that exceeds `--max-sim-days` fails with the stall rule.

| Exit code | Meaning |
|---|---|
| 0 | every target passed for every profile and seed |
| 1 | at least one target failed (the report says which) |
| 2 | usage or config error (bad flag, invalid override, schema failure) |
| 3 | harness fault (exception, non-finite value in state, determinism self-check failed) |

- CI runs `node src/sim/cli.ts run --phase 1 --profile idle,active,baseline --seeds 1-5 --md report.md --summary`. A non-zero exit fails the `integration` check.
- A **determinism self-check** runs the first seed twice and fails with code 3 if the reports differ, which catches accidental `Math.random`, `Date.now` or iteration-order bugs.
- Reports are uploaded as a CI artefact. A committed golden `tests/fixtures/reports/phase1.json` is compared **with a tolerance** for information (a `compare` summary in the job output), never as a gate, because pacing changes on purpose and `Math.pow` differs across engines.
- Targets are also asserted inside Vitest for a small scripted scenario (a 3-location mini-config), so `make unit` catches a broken policy without running a full harness.

## 14. Assumptions made

| ID | Assumption | Where |
|---|---|---|
| A-1 | Offline wins need offline purchasing (Auto-buy) | §2, §8 |
| A-2 | A hidden tab is away; default grace 0 | §2, §7.2 |
| A-3 | The rival advances by credited offline seconds | §2, §8 |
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
| P2-E3 Permanent tree (Auto-buy) | `core/offline` stepped path | A-1 |
| Phase 4 | `platform/capacitor`, `AdProvider`, `Entitlements` | §5.2 |

**Epic ordering note:** P1-E3 (harness) comes before rival and prestige work, but the harness needs a rival to produce share targets. Build the harness against items and clicks first (pure income curves), then add stages as the later epics land. The CLI's stage list is data-driven for this reason.

## 18. Toolchain and workflow changes proposed

For the owner, because `AGENTS.md` forbids agent edits under `.github/workflows/`.

- **`toolchain.env`:** keep `NODE`, `BMAD`, `BMAD_TEA`, `BMAD_GDS`. The product uses no Python, PostgreSQL or container image, so `PYTHON`, `POSTGRESQL` and `DEBIAN` can be removed. They are **not removed in this change** because `ci.yaml` reads `POSTGRESQL` through `toolchain-check.sh --get`; removing the line before the workflow is changed may break CI.
- **`ci.yaml`:** drop the PostgreSQL service container. `make integration` is defined as "harness plus Playwright", needs no database, and `migrate` and `seed` become documented no-ops (they exit 0 with "no database in this product", which is a defined contract here, not a stub of a test). Note the standards file says every target must never pass without running tests; `migrate` and `seed` run nothing by design and the standard needs an owner-approved exception.
- **`dependabot.yml`:** add the `npm` ecosystem at `/`.
- **Hosting headers:** `public/_headers` (or the host's equivalent) for the CSP and related V3 headers.
- **New dependencies for the PR notes:** `preact`, `break_infinity.js` (inactive since 2023-02), `valibot`, devDependencies `vite`, `@preact/preset-vite`, `vitest`, `fast-check`, `@testing-library/preact`, `jsdom`, `@playwright/test`, `@axe-core/playwright`, `eslint` and plugins, `dependency-cruiser`, `typescript`, and `break_eternity.js` (conformance suite only).
- **Toolchain additions** (support lifecycle, for the owner's catalogue): none beyond Node 26. Vite, TypeScript and Preact are libraries managed by Dependabot.

## 19. Architecture decision records

**ADR-1 Preact over Svelte and plain DOM.** See §3. Reversible because `ui/` is a thin layer over a store.
**ADR-2 break_infinity over break_eternity.** See §4. Chosen on speed and size; the staleness risk is contained by a facade and a conformance suite.
**ADR-3 Core steps any `dt` exactly.** A fixed 100 ms tick is a shell concern, not a core one. One function serves the live loop, offline and the harness, so they cannot drift apart.
**ADR-4 Hidden means away.** One offline code path, no dependence on throttled timers, identical across browsers and WebViews. The cost is 50% income in a background tab; configurable.
**ADR-5 Data modules are TypeScript, not JSON.** Type-checked IDs and room for the reasons comments.
**ADR-6 Debug outside core.** A debug action in core would ship in release; a runtime hook behind `__DEBUG__` does not.
**ADR-7 Time-spaced backups.** Three backups of 30 s autosaves cover 90 seconds and protect nothing.
**ADR-8 Settings are not part of the save.** Importing a friend's save should not reset your preferences.

---

_Generated through the GDS Game Architecture workflow, compressed to a single pass at the owner's request (decisions listed in the brief, fixed constraints from seed §10). Date: 2026-12-11._
