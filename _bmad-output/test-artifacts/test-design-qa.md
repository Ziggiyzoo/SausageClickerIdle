---
workflowStatus: 'completed'
totalSteps: 5
stepsCompleted: ['step-01-detect-mode', 'step-02-load-context', 'step-03-risk-and-testability', 'step-04-coverage-plan', 'step-05-generate-output']
lastStep: 'step-05-generate-output'
nextStep: ''
lastSaved: '2026-12-12'
workflowType: 'testarch-test-design'
inputDocuments:
  - _bmad-output/test-artifacts/test-design-architecture.md
  - _bmad-output/planning-artifacts/epics.md
  - _bmad-output/planning-artifacts/game-architecture.md
  - docs/design/sausage-clicker-seed.md
---

# Test Design for QA: Sausage Clicker, Phase 1

**Purpose:** what to test, at which level, in what order, and the pass and fail thresholds. Risk IDs (R-nn) and blockers (B-n, H-n) are defined in `test-design-architecture.md`.

**Date:** 2026-12-12
**Status:** Owner-confirmed balance targets; coverage plan ready for ATDD

---

## Executive summary

**Scope.** All ten Phase 1 epics. There is no database and no server, so there is no API tier. Tests are unit and property tests (Vitest, fast-check), component tests (Testing Library), the balance harness, and Playwright end-to-end with axe.

**Highest risks.** R-01 economy maths, R-03 offline equivalence, R-05 clock guard, R-06 migrations, R-07 import, R-08 backups, R-09 click cap, R-10 determinism, R-11 step-size invariance, R-14 vacuous harness.

**Method.** Formula code gets a property test against a plain reference implementation, written first (ATDD, `AGENTS.md`). A new test must be seen failing before it passes.

## Not in scope

- Phase 2 onwards: dimension prestige, permanent tree, twists, Condiment Timing, Arcade, investor and rival spy customers.
- "First dimension 1 to 2 days of mixed play" (a Phase 2 target).
- Phase 2 is planned in `test-design-architecture-phase-2.md`, `test-design-qa-phase-2.md` and `test-design/SausageClickerIdle-phase-2-handoff.md` (2026-12-31).
- Ads, entitlements, payer profile (Phase 4).
- Real-device performance beyond the owner's one-off iPhone SE check at exit.
- Load or API testing: there is no server.

---

## Confirmed balance targets (owner, 2026-12-12)

These turn seed section 11 into automated pass and fail checks. The harness evaluates them in CI. Story 3.2 holds them as data in `data/targets/phase1.ts`, and no value appears as a literal in `src/sim`.

**Tolerance rule.** Each target stores its **nominal** bounds and one `tolerance` of 0.10, relative, applied outwards at evaluation: a lower bound `lo` passes at `lo * (1 - tolerance)` and an upper bound `hi` at `hi * (1 + tolerance)`. Reports print the nominal bounds, the effective bounds and the measured value. Tolerance absorbs seed variance and cross-engine `Math.pow` differences, not design drift. **[D35, owner, 2026-12-26]** A result between the nominal and the effective bound passes CI but is reported as `pass (tolerance)`. A PR that newly produces one, or moves a value further past its nominal bound, lists it with before and after numbers and needs an owner decision. A balance change is not done while a per-PR profile passes only on the tolerance for a seed. The label is built (the post-Epic-9 balance fix, `reportVersion` 10): the status is `pass (tolerance)` in the report, the Markdown and the golden report, and the run verdict stays `pass`. A regression band (below) carries `tolerance` 0: it already has its own 25% margin.

### Active and baseline profiles

The non-paying, ad-free `baseline` profile is `active` with no ads and no entitlements, so it uses these same targets (NFR9).

| Target ID | What is measured | Nominal | Effective (tolerance 10%) | Unit | Type |
|---|---|---|---|---|---|
| `first-location-win` | Time from start to the first location won | 300 to 900 | 270 to 990 | s | range |
| `first-region-complete` | Time from start to the final location of region 1 won | 3600 to 10800 | 3240 to 11880 | s | range |
| `stall-ratio` | Each stage duration over the previous comparable stage (location to location, region to region) | at most 3 | at most 3.3 | ratio | ratio limit |
| `dividend-band` | Dividend share of total income across every location of a region except its first and last (D21) | 0.10 to 0.40 | 0.09 to 0.44 | fraction | band over a window |
| `no-stall` | Run reaches the end of region 1 within `--max-sim-days` | finishes | finishes | n/a | stall failure |

### Idle profile (owner: same bounds, upper doubled)

| Target ID | Nominal | Effective | Unit |
|---|---|---|---|
| `first-location-win` | 300 to 1800 | 270 to 1980 | s |
| `first-region-complete` | 3600 to 21600 | 3240 to 23760 | s |
| `stall-ratio` | at most 3 | at most 3.3 | ratio |
| `dividend-band` | 0.10 to 0.40 | 0.09 to 0.44 | fraction |
| `no-stall` | finishes | finishes | n/a |

### Epic 3 income-curve check and offline profiles (D22)

Before the rival exists (Epic 3), the harness has no stage to time. These checks let Epic 3 close and keep `mixed` and `longAbsence` honest. All bounds are placeholders for the owner.

| Target ID | What is measured | Bound | Profiles |
|---|---|---|---|
| `income-curve` | Income per second is finite and non-decreasing to `INCOME_CURVE_HORIZON_S`, judged per location (it restarts at each Move on and is read before timed event effects, owner decision 2026-12-18); every Epic 2 formula is exercised (counted in the report); first purchase within `INCOME_CURVE_FIRST_PURCHASE_S` | pass/fail | `idle`, `active` |
| `location-attainable` | Each location of region 1 is won within `LOCATION_MAX_SECONDS` (5400 s placeholder) of arriving, so the rival's ceiling (D23) is always reachable | at most `LOCATION_MAX_SECONDS` | `idle` |
| `offline-profiles` | `mixed` and `longAbsence` finish with no stall, no non-finite state and no location won while away; the report shows share lost and time to region complete. **Regression bands (owner, 2026-12-26; set by the post-Epic-9 balance fix):** target ids `regression-region-complete` (game-clock seconds, the report's "Region complete, game"; the wall clock is mostly time away) and `regression-end-income` (the "End income" column), each the range over seeds 1 to 5 widened by 25% on each side and rounded outwards to three figures: `mixed` 1,800 to 3,000 s and 523,000 to 2,630,000 per second; `longAbsence` 2,280 to 3,900 s and 129,000 to 562,000 per second (owner placeholders; re-derived by the same rule for issue #133, owner to confirm: `mixed` end income was 523,000 to 1,740,000, `longAbsence` 2,270 to 3,890 s and 130,000 to 566,000. The `mixed` end-income max rose only because seed 2's last sample fell inside a Food critic's x2 boost, read after boosts, while that seed's income before events fell 24%, from 1,388,858 to 1,050,464; the owner decided on 2026-12-30 that Phase 2 re-sets the bands and reads end income before events). They catch movement and are not design targets; moving one follows D35 | finishes, and inside the regression bands once set | `mixed`, `longAbsence`, run nightly |

### Move on is encouraged (owner, 2026-12-12)

Staying in a location should make progress hard, and dominance is only a small reward. The harness runs `active` with `moveOnDelaySeconds` of 0 and `activeHeld` with `DOMINANCE_TIME_CAP` at every location (Story 4.3 built both runs and the dominance each reports; the `move-on-delay` ratio itself needs the region stage of Story 4.4).

| Target ID | What is measured | Nominal | Effective (tolerance 10%) | Type |
|---|---|---|---|---|
| `move-on-delay` | Region 1 completion time with a wait of `DOMINANCE_TIME_CAP` (600 s placeholder) at each win, over the time with no wait | at least 0.90 (waiting may finish at most 10% faster) | at least 0.81 | ratio limit |

Runs per PR on seeds 1 to 5 with the other targets. If dominance ever pays more than this allows, the check fails and the owner retunes the dominance constants.

### Level-1000 reachability (R-02), not testable in Phase 1

| Target ID | Definition | Status |
|---|---|---|
| `milestone-1000-reachable` | The cheapest item (Bun Tray) reaches level 1000 in a late location of a long multi-location run: `longRun` plays `active`, moves on at the win threshold (delay 0) through every available location, up to `--max-sim-days 14` | **`not-yet-available` in Phase 1.** Region 1 has four locations and no permanent tree, so the stage cannot be produced. The row appears on the `idle` and `active` profiles; `longRun` carries no targets in Phase 1 (owner decision), so it shows nothing there. `requiredAtPhase1Exit` is false for it. |

Owner decision: keep the target, measure it in a long multi-location run, because staying put must stay hard. It becomes live when later regions and the permanent tree exist (Phase 2 and 3). It is a tracked risk (R-02), not a Phase 1 gate. It is not disabled or weakened. Nothing runs it until the harness can produce the stage, and the stage list is data-driven for this reason.

The placeholders would still fail it. Retune `ITEM_COST_GROWTH` or the milestone values before the stage goes live.

Evidence for the failure, from the placeholders (Bun Tray, cumulative cost and marginal payback of one more level, milestone multipliers included):

| Level | Cumulative cost | Marginal payback |
|---|---|---|
| 100 | 1.2e5 | about 32 min |
| 250 | 3.2e9 | about 8 days |
| 500 | 7.0e16 | about 4.6e4 days |
| 1000 | 3.5e31 | about 1.1e13 days |

### Rules for every target

- A stage the harness cannot yet produce is `not-yet-available`. It does not fail until its epic lands, and from the Phase 1 exit run it **does** fail (H-1).
- All five CI seeds must pass. One failing seed fails the run.
- Targets are tuned by changing config and re-running, never by editing the evaluator.

---

## Dependencies and test blockers

| ID | Item | Needed by |
|---|---|---|
| B-1 | Resolved: equivalence test uses a second core with `RIVAL_GROWTH * RIVAL_OFFLINE_RATE`; no production hook | Story 6.1 |
| B-2 | Resolved: dividends are a separate line, not part of `currentLocationIncome` | Story 5.1 |
| B-3 | Resolved: `longRun` is `active`, moves on at the win threshold, plays through every available location, up to 14 days; it carries no targets in Phase 1, and the `milestone-1000-reachable` row is `not-yet-available` on `idle` and `active` until the producer exists | Story 3.2 |

**Test infrastructure to build once, early (Epic 1 and 3):**

- `platform/memory` adapters: in-memory storage, manual clock, manual frame scheduler, manual lifecycle.
- A **fault-injecting storage adapter** that fails after the Nth write (R-08).
- A reference implementation module for the economy formulas, used only by tests (R-01).
- A three-location mini-config for scenario tests inside `make unit`.
- Synthetic save fixtures v0, v1, v2 (H-2).
- Hostile-import fixtures: prototype keys, 1 MiB plus one byte, HTML strings, `NaN` and negative `Big`, unknown item IDs.

---

## Risk assessment (summary)

See `test-design-architecture.md` for the full register. High priority (score 6 or more): R-01, R-02, R-03, R-05, R-06, R-07, R-08, R-09, R-10, R-11, R-14, R-19. Medium and low: R-04, R-12, R-13, R-15, R-16, R-17, R-18.

## Entry criteria

- The story's acceptance criteria are written as tests first and seen failing.
- Blockers for the story are resolved (see above).
- `scripts/toolchain-check.sh` and `make lint unit` pass locally before each push.

## Exit criteria (Phase 1, from the phase map)

- Harness passes for idle, active, baseline and activeHeld on seeds 1 to 5; `move-on-delay` is `not-yet-available` until its producer exists. `milestone-1000-reachable` is `not-yet-available` and is tracked under R-02.
- All unit and end-to-end tests pass; save round-trip and migration tests pass.
- No P0 or P1 test failing, skipped or disabled.
- axe: zero violations on every Phase 1 tab (matches Stories 10.2, 10.3 and 10.6); keyboard-only run reaches Move on.
- Owner completes the internal playthrough of region 1 and the iPhone SE check.

---

## Test coverage plan

Priority: **P0** blocks the core and carries a score of 6 or more with no workaround. **P1** important or score 4 to 5. **P2** secondary. **P3** optional. Level: U unit, P property, C component, H harness, E end-to-end.

### P0: economy and determinism (R-01, R-09, R-10, R-11)

| ID | Scenario | Lvl | Risk | Story |
|---|---|---|---|---|
| P0-01 | Item cost equals `BASE_COST * ITEM_COST_GROWTH^level` against the reference for levels 0 to 5000 and for bulk buys, with no loss beyond the contract tolerance | P | R-01 | 2.1 |
| P0-02 | Milestone tier: for every level 1 to 5000, only the highest tier applies (10 to 90 Small, 100 Big not Small, 1000 Huge not Big or Small, 1100 Big, 2000 Huge) | P | R-01 | 2.4 |
| P0-03 | `milestoneMultiplier` equals `MILESTONE_SMALL^nSmall * MILESTONE_BIG^nBig`; a bulk jump over several milestones counts every one; each Big also multiplies income by `MILESTONE_BIG_GLOBAL` | P | R-01 | 2.4 |
| P0-04 | Click value equals the GDD formula, including the `CLICK_INCOME_SHARE` term and its x2 signature effect | U, P | R-01 | 2.2, 2.5 |
| P0-05 | Dividends add and never multiply: any set of conquered locations gives `sum(pct) * base`, order-independent, never above `DIVIDEND_CAP` per location | P | R-01 | 5.1, 5.2 |
| P0-06 | Dividends do not feed their own base (B-2) | U | R-18 | 5.1 |
| P0-07 | Big-number codec: `decodeBig(encodeBig(x))` equals `x` exactly for generated values from 1e-300 to 1e100000, and `core/big` contract suite passes on both libraries | P | R-01, R-12 | 1.2 |
| P0-08 | Click cap: `apply` at 10,000 clicks/s for a simulated minute counts at most `CLICK_CAP * 60 + CLICK_BURST` | U | R-09 | 2.3 |
| P0-09 | A click with no token leaves state unchanged: no Cash, no counter, no achievement progress | U | R-09 | 2.3 |
| P0-10 | `clickBatch` equals the same clicks at evenly spaced times; after idling, a burst counts at most `CLICK_BURST` | P | R-09 | 2.3 |
| P0-11 | Runtime advances the core to "now" before each click; 1000 key events/s under a fake clock stay at or below `CLICK_CAP` per second | U (runtime) | R-09 | 1.7, 2.3 |
| P0-12 | Determinism: same seed, config and action list give an identical state, across 100 generated action scripts | P | R-10 | 1.5 |
| P0-13 | Named streams: adding a draw on one stream leaves every other stream's sequence unchanged | U | R-10 | 1.4 |
| P0-14 | Step-size invariance: one 60 s step equals 600 steps of 100 ms within 1e-9 between purchase-free boundaries | P | R-11 | 1.5 |
| P0-15 | `MAX_BOUNDARIES_PER_STEP` carry: a step with more than 500 boundaries finishes the remainder on the next call and reaches the same state | U | R-11 | 1.5 |
| P0-16 | Core purity: states are deep-frozen in tests and no transition mutates its input | P | R-10 | 1.5 |

### P0: offline (R-03, R-05)

| ID | Scenario | Lvl | Risk | Story |
|---|---|---|---|---|
| P0-17 | Equivalence: `settleOffline` agrees with `step` over the same duration (purchases off, rival time scaled, attention off) within relative 1e-9 on Cash and share, across generated states and durations to 30 days. Uses the scaled-growth second core (B-1). | P | R-03 | 6.1 |
| P0-18 | Rate and cap: `credited = min(awaySeconds, offlineCap)`; Cash and Shares rise by `income * offlineRate * credited`; at 7.9 h, 8 h and 40 h the gain matches the closed form and `capped` is set only past the cap | U, P | R-03 | 6.1 |
| P0-19 | Rival advances by `RIVAL_OFFLINE_RATE * awaySeconds` for the whole absence, independent of the cap | U | R-03 | 6.1 |
| P0-20 | No wins, no losses offline: after any absence nothing is bought, no win check runs, no location changes state, a won location stays won, `shareAfter <= shareBefore` (owner decision A-1) | P | R-04 | 6.1 |
| P0-21 | No RNG is consumed by `settleOffline` (stream words unchanged) | U | R-10 | 6.1 |
| P0-22 | Clock moved backwards (by up to `CLOCK_JUMP_MAX_DAYS`) gives zero offline time and `highWater` is not lowered; offline credit resumes only once the clock passes `highWater`, less the seconds stepped live meanwhile (ADR-9) | U | R-05 | 6.2 |
| P0-23 | `highWater` never decreases under any sequence of readings except by a re-anchor to a reading more than `CLOCK_JUMP_MAX_DAYS` behind (property); a reading more than `CLOCK_JUMP_MAX_DAYS` away either way re-anchors with no credit (ADR-9, owner 2026-12-22) | P | R-05 | 6.2 |
| P0-24 | Load always settles the gap since `highWater` offline, whatever its length, unless it is beyond `CLOCK_JUMP_MAX_DAYS` (re-anchor, no credit; ADR-9); a wake-up gap within `BACKGROUND_MAX_GAP_SECONDS` steps at full rate | U (runtime) | R-05 | 6.2 |
| P0-25 | A throttled hidden tab waking once a minute for an hour earns the same as an hour at full rate | U (runtime) | R-03 | 6.2 |

### P0: saves (R-06, R-07, R-08)

| ID | Scenario | Lvl | Risk | Story |
|---|---|---|---|---|
| P0-26 | Every committed fixture `v<N>.json` migrates to current, validates, loads and steps a minute without throwing | U | R-06 | 7.3 |
| P0-27 | Current fixture equals `initialState` plus 1 s of play serialised, modulo timestamps; changing the payload shape without a migration fails this | U | R-06 | 7.3 |
| P0-28 | Synthetic chain v0 to v1 to v2 runs in order, each step pure, defaults set in the migration; a throwing migration leaves the original save untouched and offers the backup (H-2) | U | R-06 | 7.3 |
| P0-29 | Export then import is the identity over generated states (`SC1:` text and file) | P | R-07 | 7.4 |
| P0-30 | Hostile imports are rejected before any state change: over 1 MiB, bad base64, `__proto__` and `constructor` keys, unknown item IDs, levels beyond caps, non-finite or negative `Big`, oversize strings and arrays, newer `schemaVersion` | U (table) | R-07 | 7.4 |
| P0-31 | Imported strings never reach the DOM as HTML (component test with `<img onerror>` in a name) and `innerHTML` is a lint failure | C | R-07 | 7.4, 10.x |
| P0-32 | Crash injected after each write step always leaves a valid `current` or a valid backup | U | R-08 | 7.2 |
| P0-33 | Backup rotation is time-spaced: shifts only when `current` and `backup:1` were saved at least `BACKUP_MIN_INTERVAL` apart, either way; forced rotation before migration, import and Move on; three backups kept | U | R-08 | 7.2 |
| P0-34 | Corrupt `current` falls back to `backup:1` to `:3` in order with a restore notice; all failing offers import or new game and never overwrites the corrupt keys | U | R-08 | 7.2 |

### P0: harness integrity (R-14, R-19)

| ID | Scenario | Lvl | Risk | Story |
|---|---|---|---|---|
| P0-35 | Determinism self-check: seed 1 run twice gives identical reports; a deliberately injected `Math.random` makes the harness exit 3 | H | R-10, R-14 | 3.1 |
| P0-36 | A deliberately broken bot policy fails the three-location mini-config scenario in `make unit` | U | R-14 | 3.2 |
| P0-37 | Stall rule: a stage longer than the ratio times its predecessor exits 1; a run past `--max-sim-days` counts as a stall failure | H | R-14 | 3.2 |
| P0-38 | At the Phase 1 exit run, any `requiredAtPhase1Exit` stage that is `not-yet-available` fails (H-1) | H | R-14 | 3.2 |
| P0-39 | Exit codes: 0 pass, 1 target failed, 2 usage or config error, 3 harness fault including non-finite state | H | R-14 | 3.1 |

### P1

| ID | Scenario | Lvl | Risk | Story |
|---|---|---|---|---|
| P1-01 | Idle and active profiles meet every confirmed target on seeds 1 to 5 | H | R-13 | 3.2, 4.4 |
| P1-02 | Baseline profile meets every active target | H | R-13 | 3.2 |
| P1-03 | `move-on-delay`: waiting 600 s at each win finishes region 1 at most 10% faster than moving on at once (ratio at least 0.90, effective 0.81) | H | R-02 | 3.2, 4.3 |
| P1-04 | Win check runs after every income change and records `peakShare` and `heldSince`; share is `yourIncome / (yourIncome + rivalIncome)` from the closed form | U, P | R-01 | 4.1, 4.2 |
| P1-05 | Dominance formula: `shareScore`, `timeScore`, `startDividendPct` and `dominanceBonus` match the GDD at the clamp edges | P | R-01 | 4.3 |
| P1-06 | Rival events: counter ends at `counterFactor * incomePerSecond`; pays nothing; none while hidden or offline; seeded | U | R-10 | 4.5, 4.6 |
| P1-07 | Move on resets Cash, items and Grill Master; keeps dividends, Shares, tree, achievements | U | R-01 | 4.2, 5.1 |
| P1-08 | Dividend upgrade price is `DIVIDEND_UPGRADE_SECONDS * income * DIVIDEND_UPGRADE_GROWTH^k`, capped at `DIVIDEND_CAP` | P | R-01 | 5.2 |
| P1-09 | Shares per second by tier and dominance; Franchise tree purchases deduct Shares and apply once | U | R-01 | 5.3, 5.4 |
| P1-10 | Welcome-back summary fields, x2 claim once only, cooldown honoured, before-you-go applies to the next absence only, Night Shift priced in hours of income | U | R-03 | 6.3 to 6.5 |
| P1-11 | Autosave triggers: 30 s, hidden, `pagehide`, Move on, import, migration, successful welcome-back, before-you-go or customer reward claim | U (runtime) | R-08 | 7.2, fix #147 |
| P1-12 | Number formats: named through centillion, `aa` to `zz`, `Aa` to `Zz`, scientific fallback, logarithmic; settings stored separately from the save | U | R-01 | 7.5, 7.6 |
| P1-13 | Achievements: bonus additive, survives resets; Thousand Island once per item; generated thresholds `FAMILY_BASE * FAMILY_STEP^n`; hidden jokes | U, P | R-01 | 8.x |
| P1-14 | Mini-game host: time moves only via `step`; the 30 s limit is host-enforced; pause on hide; same `(seed, input script)` gives the same score; lowest band always paid; scripted keyboard-only completion | U | R-10 | 9.3, 9.4 |
| P1-15 | Customers: seeded, none while hidden or offline, type weights, free and bigger rewards never pay permanent progress | U | R-10 | 9.1, 9.2, 9.5 |
| P1-16 | Offline 8 h benchmark under 1 s | U (benchmark) | R-16 | 6.1 |
| P1-17 | Debug panel absent from the production bundle (sentinel check) and any use sets `debugUsed` | U, script | R-15 | 3.3 |
| P1-18 | Keyboard-only run plays a location to Move on; axe clean on every tab; share bar `role="progressbar"` with numeric label | E | R-17 | 10.4, 10.6 |
| P1-19 | Save, reload and import round trip in a real browser; settings survive a save import | E | R-07 | 10.x |
| P1-20 | Auto-counter adds `AUTO_COUNTER_RATE * clickValue * counterStrength` per second, bypasses the click bucket, earns no click income and stacks with player clicks | U | R-09 | 8.5 |
| P1-21 | `endOfSlice` survives save and load, `regionComplete` fires once, and the final location is recorded as conquered at the win | U | R-01 | 4.4 |
| P1-22 | Web storage adapter runs `localStorage.setItem` synchronously before returning its promise and calls `navigator.storage.persist()` once | U (spy) | R-08 | 1.6 |
| P1-23 | Keyboard shortcuts (digits, `B`) fire only with play-area focus and can be switched off (WCAG 2.1.4) | C, E | R-17 | 10.4 |

### P2

| ID | Scenario | Lvl | Story |
|---|---|---|---|
| P2-01 | Reduced motion by setting and by `prefers-reduced-motion`; Relaxed timing scales customer stay and mini-game duration | C, E | 10.x, 9.3 |
| P2-02 | Bundle under 150 kB gzip; 4x CPU throttle and Slow-4G proxy run | script, E | 10.7 |
| P2-03 | Welcome-back and end-of-slice screens render the rival gap and offer keep-playing | C | 10.5 |
| P2-04 | Copy diagnostics content and the absence of personal data | U | 7.6 |
| P2-05 | Generated region names and family thresholds past n = 1000 stay finite | P | 8.4 |

### P3

- Golden-report `compare` output reads correctly (informational, never a gate).
- Cosmetic tab and layout checks across viewport sizes.

---

## Execution strategy

| When | What | Target time |
|---|---|---|
| Every push (local) | `scripts/toolchain-check.sh`, `make lint unit` (all U, P, C tests, lint, size and bundle checks) | under 3 min |
| Every PR (CI `test`) | `make lint unit` | under 5 min |
| Every PR (CI `integration`) | Harness `--profile idle,active,baseline,activeHeld --seeds 1-5`, then Playwright (axe, keyboard run, save round trip) | under 15 min |
| Nightly | `mixed` and `longAbsence` profiles, and `longRun` once later regions exist, fast-check at 10x runs, performance proxy | under 60 min |
| Phase 1 exit | Everything above plus the owner's playthrough and iPhone SE check | manual |

Property test run counts: 100 per run locally and in PR, 1000 nightly. A failing seed is printed and added as a fixed regression case.

## Effort estimate

Ranges, for one person writing tests alongside stories: P0 about 39 scenarios, 3 to 5 weeks; P1 about 19, 2 to 3 weeks; P2 and P3, 1 week. Test infrastructure (fault-injecting storage, reference formulas, fixtures, mini-config) about 1 week, front-loaded into Epics 1 and 3.

## Tooling

Vitest (node and jsdom), fast-check, `@testing-library/preact`, Playwright with `@axe-core/playwright`, the harness CLI. No Pact, no k6, no database. Playwright utilities and Pact helpers enabled in TEA config are not needed here.

## Interworking and regression

Any change to a formula, config value or payload shape reruns the full P0 set and the harness. A balance change must attach the harness `compare` table to the PR.
