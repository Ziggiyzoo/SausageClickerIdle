---
runScope: 'system-level'
runKey: 'system'
workflowStatus: 'completed'
totalSteps: 5
stepsCompleted: ['step-01-detect-mode', 'step-02-load-context', 'step-03-risk-and-testability', 'step-04-coverage-plan', 'step-05-generate-output']
lastStep: 'step-05-generate-output'
nextStep: ''
lastSaved: '2026-12-31'
inputDocuments:
  - _bmad-output/planning-artifacts/prd.md
  - _bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/gdd.md
  - _bmad-output/planning-artifacts/game-architecture.md
  - _bmad-output/planning-artifacts/epics.md
  - _bmad-output/implementation-artifacts/deferred-work.md
  - _bmad-output/test-artifacts/test-design-architecture.md
  - _bmad-output/test-artifacts/test-design-qa.md
  - docs/standards/testing.md
  - docs/standards/security.md
  - docs/standards/accessibility-web.md
  - src/data/targets/phase1.ts
  - scripts/ci-sim-args.mjs
  - _bmad/tea/config.yaml
  - resources/knowledge/adr-quality-readiness-checklist.md
  - resources/knowledge/nfr-criteria.md
  - resources/knowledge/test-levels-framework.md
  - resources/knowledge/risk-governance.md
  - resources/knowledge/test-quality.md
  - resources/knowledge/playwright-cli.md
---

# Test design progress: system level, Phase 2

This checkpoint replaces the completed Phase 1 run (2026-12-12). That run's outputs are unchanged and stay in force for Phase 1: `test-design-architecture.md`, `test-design-qa.md` and `test-design/SausageClickerIdle-handoff.md`. Its checkpoint is in git history.

## Step 1: mode

- Mode: system-level. The scope is Phase 2 as a whole (Epics 11 to 16, FR49 to FR83), and the GDD, PRD, architecture and Phase 2 epics all exist. The step prefers system-level when both planning and epics are present.
- Inputs present: PRD (`prd.md`, M5 to M8, C1, C2), GDD and decision log, `game-architecture.md`, and `epics.md` with its Phase 2 epics (PR #138, not yet merged; this branch is stacked on it).
- Output naming (defaulted, owner said to take the recommended option): Phase 2 outputs go to `test-design-architecture-phase-2.md`, `test-design-qa-phase-2.md` and `test-design/SausageClickerIdle-phase-2-handoff.md`. Code cites the Phase 1 files by name (`src/data/targets/phase1.ts`, `src/sim/targets.test.ts`, `scripts/ci-sim-args.mjs`), so they are not overwritten.

## Step 2: context

- Config: `tea_use_playwright_utils` true, `tea_use_pactjs_utils` true, `tea_pact_mcp` mcp, `tea_browser_automation` auto, `test_stack_type` auto, which detects as `frontend` (Playwright config, Preact; no backend manifest). There is no Pact artefact or broker, so no contract-testing fragment applies. Browser exploration is for epic-level runs only and was not done.
- Fragments: `adr-quality-readiness-checklist.md`, `nfr-criteria.md`, `test-levels-framework.md`, `risk-governance.md`, `test-quality.md` (system-level, required) and `playwright-cli.md` (browser automation `auto`).
- Stack: TypeScript strict, Vite, Preact, break_infinity behind `core/big`, valibot, Vitest (186 files, 4,477 tests), Playwright 1.66.1 with `@axe-core/playwright`, the Node harness, Cloudflare Pages. No backend, no database.
- Phase 2 scope: FR49 to FR83, NFR14 to NFR26, AR18 to AR26, UX-DR10 to UX-DR20 (`epics.md`); M5, M6, C1, C2 (harness) and M7, M8 (owner, from the playtest).
- D50 targets (GDD Balance harness): first dimension on `mixed` (86,400 to 172,800 s of wall clock); the stall rule, `location-attainable` (idle) and the dividend band for regions 2 and 3; `DIM2_REGION1_RATIO` (0.5) for `active` at Ascend delay 0 for each twist; each twist passes the stall rule through dimension 2's region 1; region 1's targets hold with the investor and spy (C1).
- Owner decisions already taken (PRD open questions 3, 5, 6): M5 is nightly and exit only; test design starts from the D50 values and A1, and a changed value goes to the owner; Night Shift first purchase, C2 and dimension 2's region-1 time per twist are report-only; the nightly bands are re-set on the Phase 2 config with end income read before events; level 1000 is not a Phase 2 target.
- Measured today (shipped config, this machine): the per-PR `--phase 1` run (4 profiles, seeds 1 to 5, with the self-check) takes 20.7 s, and one run about 1.5 s. The nightly `--phase 1` run takes 7.9 s. `mixed` completes region 1 at exactly 60,000 s of wall clock and 2,400 s of play on every seed 1 to 5, the moment its third session starts, so its pace moves in whole 30,000 s cycles (20 min play plus 8 h away). `idle` region 1 takes 9,060 to 9,147 s (seeds 1 and 2), its longest location 2,963 to 2,982 s against `LOCATION_MAX_SECONDS` 5,400; `active` region 1 takes 3,773 to 3,805 s, stall ratio up to 1.90.
- Gap: `game-architecture.md` has no Phase 2 sections (`epics.md` Open Item 19, open).

## Step 3: testability and risk

### Testability concerns (actionable first)

1. **TC-1, the Ascend reset is not enumerable yet (blocker B-4).** AR25 gives `DIMENSION_SCOPE_KEYS` one registry, but allows fields the reset "wipes beside the registry", and FR58 lists about 20 fields to reset or keep, plus FR61's lifetime counters and FR62's per-dimension peak. A field added later with no class silently survives or is silently wiped. Needed: every key of `GameState` and of the save payload is classed exactly once (dimension-scoped, kept, derived, transient), and a type-level or runtime exhaustiveness test fails `make unit` on an unclassed key. Owner: Story 12.2 (and 12.1, which adds the `dimension` group).
2. **TC-2, the `--phase 1` run must measure the shipped config.** C1 (PRD: "on the Phase 2 config") is checked through `--phase 1` in Stories 15.4 and 15.5. Today `--phase` only selects targets (`src/sim/cli.ts`, `src/sim/targets.ts` imports `phase1.ts` directly) and there is no `dimensionUnlockRegion` key yet. Story 11.1/11.2 must keep `--phase 1` on the shipped config with only the stop point (region 1's final win) differing, or C1 measures a game nobody plays. Test: the `--phase 1` and `--phase 2` runs of one seed agree on every region-1 stage time to the second.
3. **TC-3, twist runs fork at the Ascend (H-5).** FR79 compares dimension 2's region 1 per twist with dimension 1's for `active` at Ascend delay 0. Running dimension 1 once per twist doubles cost and lets the comparison drift if a twist run's dimension 1 ever differs. `GameState` is plain data (AR7) and RNG state is serialised (AR5), so the harness can snapshot at the Ascend and run one branch per twist from the same state. Test: both branches share dimension 1's stage times exactly.
4. **TC-4, regions 2 and 3 need start states (H-7).** Unit tests for items 5 to 8, the tier-up, the signature effects (only reachable by test setup: Open Item 28), the Ascend, twists and the tree need valid states at region 2, region 3 and dimension 2 without playing there. Needed: one test-setup builder (valid per the save schema, synthetic) and a Phase 2 mini-config (three short regions, Ascend, dimension 2's region 1) that runs in `make unit` in seconds, like Phase 1's mini-config scenario (R-14).
5. **TC-5, phase-exit requiredness is Phase 1 only (H-6).** `requiredAtPhase1Exit` and `failsIfAbsent` are read by `phase-1-exit.test.ts`, `targets.test.ts` and `stages.test.ts`. Phase 2 needs the same guard per phase, or a regions-2-and-3 stage that never appears (`not-yet-available`) is a silent pass.
6. **TC-6, M5 is quantised.** `mixed` (20 min play, 8 h away) completes region 1 at exactly 60,000 s on every seed 1 to 5. The unlock can only land at a session start or inside a session, so the wall clock moves in 30,000 s steps and seed variance is close to nil: seeds 1 to 5 behave as one sample, and a small tune can jump the result by 17% of the band. Needed in the report: the session index of the Ascend unlock and the game-clock time beside the wall clock (FR77 already asks for both clocks).
7. **TC-7, customers and spies in tests.** The investor and spy draw from the seeded customer stream (FR74, FR75). Tests force them through config overrides (`--set`, test config: `RIVAL_SPY_CHANCE` 1, `CUSTOMER_WEIGHT_INVESTOR` alone), not by hunting for a seed.
8. **TC-8, WebKit is not in CI.** NFR26 (Story 16.3) needs the owner's workflow change (Open Item 23). Until then, iPhone SE emulation in Playwright is Chromium device emulation only.

### What is already strong

- Pure deterministic core (NFR7): seeded sfc32 streams, no `Date` or `Math.random` in `core/` (lint), the harness self-check runs seed 1 twice and exits 3 on a difference.
- Step-size invariance property and `MAX_BOUNDARIES_PER_STEP` carry (R-11), which Story 14.3's Auto-buy boundary extends (one 600 s step equals 100 ms steps, its AC).
- Save envelope, migrations chain and released-version fixtures (`v1.json` to `v4.json`, `save-fixtures.test.ts`), and the AGENTS.md save-change rule.
- Hostile-import table tests (R-07) that NFR20's new fields extend.
- Harness: exit codes 0 to 3, versioned JSON report, comparison fixture, `pass (tolerance)` label (D35), nightly bands (`nightly-bands.test.ts`), events-cost unit test over seeds 1 to 20 (`region-1-events-cost.test.ts`, D33), offline benchmark (`offline-benchmark.test.ts`).
- Cheap harness: per-PR `--phase 1` 20.7 s, nightly 7.9 s, one run about 1.5 s; release bundle 72.3 kB of the 150 kB gzip budget (`check-release-bundle.mjs`, measured today).
- axe on every tab and a keyboard-only run (R-17); release bundle sentinel check for the debug panel (R-15).

### ASRs

| ASR | Requirement | Status |
|---|---|---|
| ASR-1 | One exhaustive dimension-reset classification (AR25, FR58, FR61, FR62) | ACTIONABLE (B-4) |
| ASR-2 | Auto-buy is a closed-form boundary, step-size invariant, never in an offline settle, first saved non-event boundary (AR19, A-1) | ACTIONABLE |
| ASR-3 | `--phase 2` selects `phase2.ts` and runs to the Ascend unlock or through dimension 2's region 1; per-PR profiles via `ci-sim-args.mjs`, `mixed` via `nightly-sim.mjs` (AR24, FR77) | ACTIONABLE |
| ASR-4 | Save payload grows (dimension group, tree, Auto-buy switch, peak income, lifetime counters) with migrations and fixtures; an older build refuses a newer save (AR20, NFR22, FR81) | ACTIONABLE |
| ASR-5 | Effective offline rate clamped at `OFFLINE_RATE_MAX`; catch-up under 1 s at the largest configurable cap (FR65, NFR24, NFR25) | ACTIONABLE |
| ASR-6 | Import validates every new field and rejects the whole import on one failure (NFR20) | ACTIONABLE |
| ASR-7 | Twists are multipliers read through `derive`, no new mechanic (AR18) | FYI: the harness models them for free |
| ASR-8 | Arcade sessions use the host with `rewards: 'none'` (AR23) | FYI |
| ASR-9 | Hosted build ships no debug panel and no secrets (NFR21, AR11) | FYI: existing sentinel check covers it |
| ASR-10 | Architecture has no Phase 2 sections (Open Item 19) | ACTIONABLE: owner decides between an architecture update and per-story recording |

### Risk register (Phase 2; numbering continues from Phase 1's R-19)

| ID | Cat | Risk and grounding | P | I | Score | Mitigation | Owner | When |
|---|---|---|---|---|---|---|---|---|
| R-20 | BUS | **M5 misses its band.** PRD M5: 86,400 to 172,800 s on `mixed`. Measured: region 1 alone takes 60,000 s (two of the band's six possible cycles), so regions 2 and 3 (eight locations) must fit in sessions 3 to 6. Session 7 (180,000 s) is a `pass (tolerance)` only. Levers are narrow: Story 11.2 may tune only items 5 to 8; rival, event and economy knobs are the owner's (D34); offline levers go to the owner with figures (C2). | 2 | 3 | **6** | Story 11.2 records `mixed`'s `--phase 2` time to region 3's end as a report-only reading, so the M5 gap is known an epic early; the report gives the unlock's session index and both clocks; Story 12.4 gates nightly; a miss goes to the owner with seeds 1 to 20 and options | Dev, Owner | 11.2, 12.4 |
| R-21 | BUS | **`DIM2_REGION1_RATIO` fails at the D42 prices.** The GDD says so ("expected to fail"), and Story 14.4 plans a tune of `PT_PRICE_*` and `PT_BRAND_MULTIPLIER` over seeds 1 to 20. | 3 | 2 | **6** | Target goes live at Story 14.4, not before (Dimension currency is unspendable until Epic 14); tune tree constants only; if none pass, owner decision | Dev, Owner | 14.4 |
| R-22 | DATA | **Ascend resets the wrong thing.** FR58 resets about 14 groups and keeps 7; FR61 lifetime counters never fall; FR62 peak income resets but lifetime highest income stays; AR25 allows wipes beside the registry. | 2 | 3 | **6** | B-4 exhaustive classification test; table test per FR58 item; property: two Ascends from random valid states keep every kept field and never lower a lifetime counter | Dev | 12.1, 12.2 |
| R-23 | DATA | **A save breaks across builds.** AR20 adds several payload fields; FR53 changes what a saved end of slice means; NFR22 and FR81 require every later build to load a friend's save and an older build to refuse a newer one. Phase 1's R-06 still applies. | 2 | 3 | **6** | Each save-changing story follows the AGENTS.md rule (bump decision, migration with defaults, new fixture); every released fixture `v1` onward loads in every later build; a test that a payload with a higher `SCHEMA_VERSION` is refused without writing; Story 16.2 re-checks the chain | Dev | 11.1, 12.1, 13.1, 14.1, 14.3, 16.2 |
| R-24 | SEC | **Hostile import of the new fields.** NFR20: dimension number, twist id, tree levels within maximums, Dimension currency finite and not negative, the Auto-buy switch; one bad field rejects the whole import (ASVS V1, V2). | 2 | 3 | **6** | Extend Phase 1's hostile-input table with one row per new field and bound (negative, `NaN`, `Infinity`, over max, unknown id, wrong type, prototype keys); export then import is the identity (property) | Dev | 12.1, 13.1, 14.1, 14.3 |
| R-25 | TECH | **Auto-buy breaks determinism or step-size invariance, or buys offline.** AR19: closed-form boundary, at most `MAX_BOUNDARIES_PER_STEP` per call, never in an offline settle (A-1), the first saved non-event boundary. Phase 1's R-10 and R-11 re-open. | 2 | 3 | **6** | Story 14.3's ACs: one 600 s step equals 100 ms steps; offline settle buys nothing; saved-boundary checks on load (one test per check); Story 14.4: Auto-buy on equals off in the harness | Dev | 14.3, 14.4 |
| R-27 | BUS | **Investor and spy break region 1 (C1) or the events-cost band.** FR74 pays Shares outside the dimension count; FR75's bigger reward ends an event, which is not countered; D33 bounds the events cost for `active` (mean 0.5 to 1.5% over seeds 1 to 20, no seed over 4%); Epic 9 found customer rewards moved region 1 out of its targets twice (D30, D31). Epic 15's ACs check C1 but not D33. | 3 | 2 | **6** | `region-1-events-cost.test.ts` stays in `make unit` and must pass in 15.4 and 15.5 (named in their specs); C1 per PR through `--phase 1`; moved goldens listed with before and after; a miss goes to the owner (D34) | Dev, Owner | 15.4, 15.5 |
| R-29 | OPS | **The Phase 2 harness passes vacuously.** Stories 11.2 to 14.4 add stages epic by epic (the Ascend from 12.4, twists from 13.3, the ratio from 14.4); Phase 1's R-14 lesson. | 2 | 3 | **6** | H-6 per-phase `requiredAtPhaseExit`; `failsIfAbsent` on every regions-2-and-3 stage from 11.2; a mini-config scenario with a deliberately broken policy must fail (H-7) | Dev | 11.2 onward |
| R-26 | PERF | **Offline clamp or catch-up bound misses.** FR65 clamp over base rate, Sleeping Partner, Night Shift, before-you-go, Deckchair and twist; NFR24 catch-up under 1 s at the largest cap (about 32.2 h today). | 2 | 2 | 4 | Property test: effective rate at most `OFFLINE_RATE_MAX` for random combinations at their maximums; offline benchmark run at the cap computed from config, not a hard-coded 32.2 h | Dev | 11.3, 14.1 |
| R-28 | OPS | **CI time grows past its budget.** `make integration` budget 120 s; adding `--phase 2` profiles and twist branches. Measured: per-PR `--phase 1` 20.7 s, one run about 1.5 s. | 2 | 2 | 4 | H-8: Story 11.2 and 13.3 record the integration time before and after; twist branches fork at the Ascend (H-5) | Dev | 11.2, 13.3 |
| R-30 | BUS | **`idle` cannot win a region 2 or 3 location in time.** FR79 `LOCATION_MAX_SECONDS` (5,400). Region 1's longest `idle` location is 2,963 to 2,982 s, and rival bases rise by `RIVAL_REGION_STEP`. | 2 | 2 | 4 | `location-attainable` per location from 11.2; Story 11.2 may tune items 5 to 8 only | Dev | 11.2 |
| R-31 | BUS | **Dividend band fails in regions 2 and 3.** FR79; FR62 changes the dividend price base (Story 12.3); region 1 sits at 0.117 to 0.121 against a 0.10 floor (Open Item 14). | 2 | 2 | 4 | Dividend target on the middle locations of regions 2 and 3 per PR from 11.2; re-run at 12.3 | Dev | 11.2, 12.3 |
| R-32 | TECH | **New draws move unrelated numbers.** The investor joins the customer draw (FR74) and the spy draws from the customer stream (FR75); Phase 1's R-10. | 2 | 2 | 4 | Draws stay on the customer stream only (no new draw on another stream); goldens and fixtures moved by 15.4 and 15.5 are listed; the bot's mini-game default stays Sausage Catch so Phase 1 goldens hold (epics process note) | Dev | 15.2, 15.4, 15.5 |
| R-33 | TECH | **A twist leaks.** FR68: Vegan scales item and Grill Master costs (not dividends or Night Shift) and customer frequency (not spies); Cut-throat scales `RIVAL_GROWTH` and Shares; a twist lasts one dimension. | 2 | 2 | 4 | Table test per multiplier and per exclusion; twist cleared at the next Ascend (B-4 classification) | Dev | 13.1 |
| R-34 | BUS | **Condiment Timing is unfair or inaccessible.** FR70 (key repeat never stops the marker; Relaxed timing; seeded sweet spot), NFR14 (one key or tap, announcements, recorded exceptions). | 2 | 2 | 4 | Unit tests on scoring by distance and bands; key-repeat test; Relaxed scale test; Playwright keyboard-only session with axe | Dev | 15.1 |
| R-37 | DATA | **Friends lose saves during the playtest.** Safari may clear storage after 7 days without a visit (Open Item 21). | 2 | 2 | 4 | Playtest kit asks for regular exports (16.5); 16.2 decides on a `persist` retry; owner check | Owner, Dev | 16.2, 16.5 |
| R-39 | BUS | **New dialogs are not accessible.** NFR16 to NFR19: Ascend confirmation (3.3.4, 3.3.6), twist modal focus (2.4.3, 1.4.1), tier-up and dimension-complete dialogs announced (4.1.3), axe on Dimension and Arcade tabs. | 2 | 2 | 4 | Playwright plus axe per dialog and tab; focus-return test on cancel; screen-reader speech stays owner check O2 | Dev, Owner | 11.4, 12.5, 13.2, 14.2, 15.3 |
| R-35 | BUS | **The Arcade pays something.** FR72: no reward, no cooldown, no counter, no achievement. | 1 | 2 | 2 | Unit test on the host with `rewards: 'none'`: state equal before and after, apart from the open game | Dev | 15.3 |
| R-36 | SEC | **Hosted build exposes the debug panel or a friend's data.** NFR21, NFR23. | 1 | 3 | 3 | Existing sentinel check; NFR23 checklist in 16.5 and 16.6 PRs; fixtures from friends' saves rebuilt from synthetic data | Dev | 16.5, 16.6 |
| R-38 | PERF | **Bundle or frame rate regress.** NFR1, NFR2; new tabs and Condiment Timing. Measured: 72.3 kB of 150 kB. AR26 notes unattributed 280 to 1,700 ms stalls. | 1 | 2 | 2 | Existing size check in `make lint`; `npm run perf` scheduled; AR26 watch | Dev | each UI story |

Re-opened Phase 1 risks: R-01 (items 5 to 8 maths, signature multipliers), R-03 (offline equals online with the clamp, Sleeping Partner and Deckchair), R-06 (save migrations, now R-23), R-07 (import, now R-24), R-10 and R-11 (determinism and step size, now R-25 and R-32), R-13 (verdict flaps, mostly the M5 quantisation in R-20), R-14 (now R-29). R-02 (level 1000) stays owner-held: not a Phase 2 target (PRD open question 6, Open Item 28).

Clarifications (no supporting statement for a risk, so kept out of the register):
- Whether `longAbsence` should Ascend in the nightly run. Recommended: it runs to the Ascend unlock and stops (delay 0, no dimension 2), so its band reads the same stage as `mixed`.
- The PRD gives M5 on seeds 1 to 5 and Story 16.6's exit run uses seeds 1 to 20. Recommended: the gate is seeds 1 to 5 on nominal bounds (A1, M6), and seeds 6 to 20 are reported at the exit; a seed 6 to 20 outside the band is an owner item, not a fail. This matches the Phase 1 exit.

### NFR planning

| NFR | Threshold | Status | Evidence planned |
|---|---|---|---|
| NFR14 Condiment Timing a11y | one key or tap; announcements; Relaxed; Reduced motion; recorded 1.1.1 and 2.1.3 exceptions | Known | Unit and Playwright (keyboard, axe), exception text in Story 15.1 spec |
| NFR15 spy wait | waits until served or dismissed under Customers wait | Known | Unit test with `timeScale` wait |
| NFR16 Ascend confirmation | lists resets, keeps, payout, welcome-back warning; cancellable | Known | Playwright: content and cancel changes nothing |
| NFR17 twist modal | focus in, focus returns on cancel; numbers in text | Known | Playwright focus test, text assertion |
| NFR18 dialogs | announced, keyboard reachable | Known (speech is owner O2) | Playwright role and live-region assertions |
| NFR19 tabs | axe on Dimension and Arcade | Known | Playwright axe per tab |
| NFR20 import | every new field validated, all-or-nothing | Known | Hostile-input table (R-24) |
| NFR21 hosted build | no debug panel, no secrets | Known | `check-release-bundle.mjs` in `make lint` |
| NFR22 saves across builds | load forwards, refuse newer | Known | Fixture chain and refusal test (R-23) |
| NFR23 playtest privacy | no names, contacts, messages, diagnostics text in repo, PRs or CI | Known | PR checklist entry in 16.5 and 16.6 (not machine-checkable) |
| NFR24 offline catch-up | under 1 s at the largest configurable cap | Known; the cap is computed from config | Offline benchmark at the computed cap (R-26) |
| NFR25 balance | Phase 2 targets pass; effective offline rate at most `OFFLINE_RATE_MAX` | Known | Harness (`phase2.ts`), clamp property test |
| NFR26 WebKit emulation | proposed | UNKNOWN until the owner decides (Open Item 23) | Story 16.3 if kept |
| NFR1, NFR2 carried | 60 fps throttled; 150 kB gzip | Known | `npm run perf` (scheduled), bundle check |

### Summary of the highest risks

Eight risks score 6 (R-20 to R-25, R-27, R-29), none 9. The two balance risks are the ones most likely to need the owner: R-20 (M5's quantised band, with narrow levers) and R-21 (the tree prices the GDD already expects to fail). The data risks R-22 to R-24 have clear tests and one blocker (B-4, the exhaustive reset classification). R-27 is the one Epic 15's acceptance criteria miss: the events-cost band (D33) is not named in Stories 15.4 and 15.5, so the test design names it.

## Step 4: coverage plan

Levels: U unit, P property (fast-check), C component, H harness, E Playwright end to end. IDs continue Phase 1's (P0-39, P1-23, P2-05). Requirement-only rows carry `—` as the risk.

### Phase 2 balance targets (draft for `src/data/targets/phase2.ts`; values from D50 and A1, unchanged)

| Target id | Measure | Profiles (group) | Nominal | Tolerance | Tier | Live from | Required at exit |
|---|---|---|---|---|---|---|---|
| `stall-ratio` | Each regions-2-and-3 location's time over the previous location in play order (2.1 against 1.4, 3.1 against 2.4), and region 2 over region 1, region 3 over region 2 | idle, active, baseline | at most `STALL_RATIO` (3) | 0.10 | PR | 11.2 | yes |
| `location-attainable` | Arrival to win, each location of regions 2 and 3 | idle | at most `LOCATION_MAX_SECONDS` (5,400 s) | 0.10 | PR | 11.2 | yes |
| `dividend-band` | Dividend share of income in the middle locations (x.2, x.3) of regions 2 and 3 | idle, active, baseline | 0.10 to 0.40 | as Phase 1's `dividend-band` | PR | 11.2 | yes |
| `no-stall` | Run reaches its stop point within `--max-sim-days` (14) | all | check | none | PR, nightly | 11.2 | yes |
| `first-dimension` (M5) | Wall clock from a new game to the Ascend unlock | mixed | 86,400 to 172,800 s | 0.10, with D35's `pass (tolerance)` label; the exit needs nominal | nightly, exit | 12.4 | yes |
| `twist-stall-ratio` | Per twist, each location of dimension 2's region 1 over the previous one in dimension 2, and 1.1 over dimension 1's 1.1 | active, each twist | at most `STALL_RATIO` (3) | 0.10 | PR | 13.3 | yes |
| `dim2-region1-ratio` | Dimension 2's region-1 time over dimension 1's, Ascend delay 0, per twist | active, each twist | at most `DIM2_REGION1_RATIO` (0.5) | 0.10, D35 label | PR | 14.4 | yes |
| `regression-dimension-complete` | Game-clock time to the Ascend unlock | mixed, longAbsence | seeds 1 to 5 range widened 25% each side, rounded outwards to three figures | 0 | nightly | 12.4 (values computed there) | no (regression band) |
| `regression-end-income` | Income per second at the Ascend unlock, read before events (owner, 2026-12-30) | mixed, longAbsence | same rule | 0 | nightly | 12.4 | no |
| `milestone-1000-reachable` | Kept as a visible `not-yet-available` row | none | none | none | informational | never in Phase 2 | no (R-02, PRD open question 6) |

`--phase 1` keeps `phase1.ts` unchanged and measures region 1 on the shipped config (TC-2): this is C1, per PR, from Story 11.2 on. The first-location-win and first-region-complete targets are not repeated in `phase2.ts` (one gate per fact). The Phase 1 nightly bands keep running on `--phase 1` until Story 12.4 moves the nightly run to `--phase 2` and retires them.

Report-only readings (no verdict): first Night Shift purchase for `baseline` and `mixed` (11.2); every location, region and dimension end on both clocks (11.2, FR77); `mixed`'s `--phase 2` time to region 3's end with its session index, read in Story 11.2's PR and again in each later balance story until 12.4 gates it (R-20); the session index of `mixed`'s Ascend unlock (12.4, TC-6); C2's offline Cash share to the Ascend unlock on `mixed` (12.4); dimension 2's region-1 time per twist beside dimension 1's (12.4, 13.3).

### Coverage matrix

**P0: data integrity, import, determinism and harness integrity**

| ID | Scenario | Lvl | Risk | Req | Story |
|---|---|---|---|---|---|
| P0-40 | Every `GameState` and save-payload key is classed exactly once (dimension-scoped, kept, derived, transient); an unclassed key fails `make unit` (B-4) | U | R-22 | AR25 | 12.1, 12.2 |
| P0-41 | An Ascend resets each FR58 reset item and keeps each kept item, one table row each, including the welcome-back record cleared and the waiting before-you-go boost kept | U | R-22 | FR58 | 12.2 |
| P0-42 | Two Ascends from random valid states never lower a lifetime counter or family count, keep Dimension currency, tree, achievements, settings and the Auto-buy switch, and reset the per-dimension peak income while the lifetime highest income stays | P | R-22 | FR61, FR62 | 12.2, 12.3 |
| P0-43 | Ascend is refused while a reward-route session is open, ends an open Arcade game unpaid, autosaves first; cancelling at the confirmation or the twist step leaves state equal | U | R-22 | FR57, AR21 | 12.2, 13.1 |
| P0-44 | The payout equals the reference `floor(DIM_SCALE * (s / DIM_REFERENCE)^DIM_EXPONENT)` over random `s`; customer-reward and investor Shares never count towards `s` | P | R-22 | FR59, FR74 | 12.1, 15.4 |
| P0-45 | Every released save fixture (`v1.json` to the newest) loads in the current build; each bump ships its migration (defaults set in the step) and its fixture from `npm run fixture:save` | U | R-23 | NFR22, AR20 | 11.1, 12.1, 13.1, 14.1, 14.3, 16.2 |
| P0-46 | A save whose `SCHEMA_VERSION` is newer than the build is refused, nothing is written and the stored save is kept | U | R-23 | FR81 | 16.2 |
| P0-47 | A Phase 1 save at the end of the slice loads with Move on available, and that departure re-scores 1.4's record instead of adding a second | U | R-23 | FR53 | 11.1 |
| P0-48 | Hostile import, one row per new field and bound (dimension number 0, negative, fractional; unknown twist id; tree level over `PT_MAX_LEVEL` or negative; Dimension currency `NaN`, `Infinity`, negative; Auto-buy switch not a boolean; prototype keys) rejects the whole import | U | R-24 | NFR20 | 12.1, 13.1, 14.1, 14.3 |
| P0-49 | Export then import is the identity for random valid Phase 2 states | P | R-24 | NFR20 | 12.1, 14.3 |
| P0-50 | Auto-buy: one 600 s step and 6,000 steps of 100 ms give equal state (1e-9), with the `MAX_BOUNDARIES_PER_STEP` carry | P | R-25 | AR19 | 14.3 |
| P0-51 | Auto-buy buys nothing in an offline settle, and never buys Night Shift, Franchise or tree levels | U | R-25 | FR66, A-1 | 14.3 |
| P0-52 | A saved Auto-buy boundary is refused on load when its `at` is before the saved `time`, when more than `MAX_BOUNDARIES_PER_STEP` are due, or when a once-only kind appears twice (one test each) | U | R-25, R-23 | AR19 | 14.3 |
| P0-53 | Same seed, config and actions give identical state through an Ascend, a twist and dimension 2's region 1; the harness self-check covers a `--phase 2` run | P, H | R-25, R-32 | NFR7 | 12.4, 13.3 |
| P0-54 | The effective offline rate never exceeds `OFFLINE_RATE_MAX` for random combinations of base rate, Sleeping Partner, Night Shift, before-you-go, Deckchair and twist at their maximums | P | R-26 | FR65, NFR25 | 11.3, 14.1 |
| P0-55 | Offline equals online (1e-9 on Cash and share, Phase 1's B-1 method) with the clamp, Sleeping Partner and Deckchair in play | P | R-26 | FR65 | 11.3, 14.1 |
| P0-56 | Per-phase `requiredAtPhaseExit` (H-6): a `--phase 2 --phase-exit` run fails on any required stage that is `not-yet-available`; every regions-2-and-3 stage is `failsIfAbsent` | U | R-29 | FR79 | 11.2 |
| P0-57 | Phase 2 mini-config in `make unit` (H-7): three short regions, Ascend, dimension 2's region 1; targets pass for the payback bot and fail for a too-hard location, a stalled region, a twist that stalls and a ratio over its limit | U, H | R-29 | FR79 | 11.2, 12.4, 13.3, 14.4 |
| P0-58 | `--phase 1` and `--phase 2` of one seed agree on every region-1 stage time (TC-2) | H | R-27, R-29 | C1 | 11.2 |
| P0-59 | The twist branches fork from one dimension-1 state and share its stage times exactly (H-5) | H | R-21, R-29 | FR79 | 13.3 |
| P0-60 | An unknown `--phase` exits 2 with a message | U | R-29 | AR24 | 11.2 |

**P1: balance targets, core Phase 2 behaviour and accessibility**

| ID | Scenario | Lvl | Risk | Req | Story |
|---|---|---|---|---|---|
| P1-24 | `stall-ratio` for regions 2 and 3, `idle`, `active`, `baseline`, seeds 1 to 5 | H | R-20 | FR79 | 11.2 |
| P1-25 | `location-attainable` for every regions-2-and-3 location, `idle`, seeds 1 to 5 | H | R-30 | FR79 | 11.2 |
| P1-26 | `dividend-band` on the middle locations of regions 2 and 3, seeds 1 to 5; re-run after the peak-income price | H | R-31 | FR79, FR62 | 11.2, 12.3 |
| P1-27 | `first-dimension` (M5) on `mixed`, seeds 1 to 5, nightly; the report gives the session index and both clocks | H | R-20 | FR79, M5 | 12.4 |
| P1-28 | Phase 2 regression bands for `mixed` and `longAbsence` (game-clock time to the Ascend unlock; income before events at the unlock), tolerance 0 | H | R-20, R-32 | FR79 | 12.4 |
| P1-29 | `twist-stall-ratio`: `active` through dimension 2's region 1 for each twist, seeds 1 to 5 | H | R-33 | FR79 | 13.3 |
| P1-30 | `dim2-region1-ratio`: `active`, Ascend delay 0, each twist, seeds 1 to 5 | H | R-21 | FR79 | 14.4 |
| P1-31 | Auto-buy on equals Auto-buy off in a harness run | H | R-25 | FR66 | 14.4 |
| P1-32 | Tree prices `PT_PRICE_BASE * PT_PRICE_GROWTH^level` and effects (Brand multiplies, Sleeping Partner and Long Weekend add, max levels) against the reference | P | R-01 | FR64 | 14.1 |
| P1-33 | Twist table: each multiplier and each exclusion (dividends and Night Shift for Vegan, spies for customer frequency); a twist lasts one dimension; dimension 1 has none | U | R-33 | FR68 | 13.1 |
| P1-34 | Tier-up records the departure, raises the tier and unlocks the region's items; after an Ascend only region 1's items until region 2 | U | R-22 | FR50, FR52 | 11.1 |
| P1-35 | Items 5 to 8 signature effects, by test setup: Onion Fryer's Small milestones, Loyalty's dividend multiplier, Deckchair inside the clamp, Pier's Shares multiplier ending at Move on | U, P | R-01, R-26 | FR51 | 11.3 |
| P1-36 | C1: `--phase 1` region-1 targets pass with the investor and the spy, seeds 1 to 5, per PR; moved goldens listed with before and after | H | R-27 | C1, FR79 | 15.4, 15.5 |
| P1-37 | The events-cost test (D33) passes with the investor and the spy: mean 0.5 to 1.5% over seeds 1 to 20, no seed over 4% | U | R-27 | D33 | 15.4, 15.5 |
| P1-38 | Investor: drawn only while the Shares rate is above 0; free and bigger rewards; its Shares excluded from `sharesEarnedThisDimension`; no D18 floor | U | R-27, R-22 | FR74 | 15.4 |
| P1-39 | Spy: chance from the customer stream; stays the shorter of its stay and its event; waits under Customers wait; its bigger reward ends the event uncountered and counts towards no countered achievement; a due customer waits; frequency changes leave the chance alone | U | R-27, R-32 | FR75, NFR15 | 15.5 |
| P1-40 | Condiment Timing: points by distance, bands, a key repeat never stops the marker, Relaxed scale, sweet spot from the session seed | U | R-34 | FR70, NFR14 | 15.1 |
| P1-41 | Each reward route lists every unlocked mini-game; reward, band, cooldown and one-session rule are the same whichever game | U | R-34 | FR71 | 15.2 |
| P1-42 | An Arcade session pays nothing, starts no cooldown and counts towards nothing; a reward session ends an open Arcade game | U | R-35 | FR72, AR23 | 15.3 |
| P1-43 | Ascend confirmation lists resets, keeps, the payout and the welcome-back warning; cancel changes nothing | E | R-39 | NFR16, FR57 | 12.5 |
| P1-44 | Twist modal moves focus in and returns it on cancel; each card states its numbers in text | E | R-39 | NFR17, FR69 | 13.2 |
| P1-45 | Tier-up and dimension-complete dialogs are announced and keyboard reachable | E | R-39 | NFR18 | 11.4, 12.5 |
| P1-46 | axe: zero violations on the Dimension and Arcade tabs and each new dialog | E | R-39 | NFR19 | 12.5, 14.2, 15.3 |
| P1-47 | Keyboard only, from a save built by the real core just before region 3's last win: win, dimension-complete dialog, Ascend, confirmation, twist, dimension 2's region 1 | E | R-22, R-39 | FR56, FR57 | 12.5, 13.2 |
| P1-48 | Offline catch-up under 1 s at the largest cap computed from config, every offline source at its maximum | U | R-26 | NFR24 | 14.1 |
| P1-49 | The import preview reads the saved dimension number | C | R-24 | AR22, FR60 | 12.1 |
| P1-50 | The release bundle holds neither debug sentinel and stays under 150 kB gzip | U | R-36, R-38 | NFR21, NFR2 | 16.5 |

**P2: secondary behaviour and report-only readings**

| ID | Scenario | Lvl | Risk | Req | Story |
|---|---|---|---|---|---|
| P2-06 | The item list shows each item's next milestone and multiplier | C | — | FR55 | 11.5 |
| P2-07 | Region achievements: Stand Up Comic, By the Seaside, Fry Day Feeling inside 5 s, Thousand Island counting items 5 to 8 | U | — | FR54 | 11.6 |
| P2-08 | Sell Up and Ship Out at the first Ascend; dimensions-completed thresholds `FAMILY_DIM_BASE * FAMILY_DIM_STEP^n` | U | R-22 | FR63 | 12.6 |
| P2-09 | Dimension milestones and Order Memory show "Coming in a later update" or "Unlocks at dimension 2" | C | — | FR67, FR72 | 14.2, 15.3 |
| P2-10 | Settings shows the game version; Copy diagnostics gives version, dimension and region and no personal data | U, C | R-36 | FR80, NFR23 | 16.1 |
| P2-11 | Report-only readings are present and carry no verdict: Night Shift first purchase, both clocks, session index, C2, dimension 2's region-1 time per twist | H | R-20, R-21 | FR77, FR79 | 11.2, 12.4, 13.3 |
| P2-12 | Perfect Condiment only from a reward session; Spy Who Loved Me after 10 spies served | U | R-35 | FR73, FR76 | 15.3, 15.5 |
| P2-13 | WebKit at the iPhone SE (3rd generation) size with touch: 320 px layout, reload, hidden-page return, a late save's Move on (only if the owner keeps Story 16.3) | E | R-37 | NFR26 | 16.3 |

**P3:** the `compare` table for `--phase 2` reads correctly (informational); nine-row item list layout at 320 px if Story 16.3 is dropped.

**Not tests (checklist entries in the PR):** NFR23 privacy in 16.5 and 16.6; the FR83 name clash search (16.4); screen-reader speech (owner O2); real-phone speed and device sleep (owner); Safari storage eviction (R-37, playtest kit).

Every risk R-20 to R-39 has at least one row. R-28 (CI time) is a measurement, not a test: Stories 11.2 and 13.3 record `make integration` time before and after (H-8).

### NFR evidence plan

| Category | Evidence for `nfr-assess` |
|---|---|
| Security (NFR20, NFR21, NFR23) | P0-48, P0-49 hostile-import table; P1-50 bundle sentinel check in `make lint`; PR checklist entries for NFR23 |
| Performance (NFR24, NFR1, NFR2) | P1-48 offline benchmark at the computed cap; `check-release-bundle.mjs` output; scheduled `npm run perf` |
| Reliability (NFR22, NFR7) | P0-45, P0-46 fixture chain and refusal; P0-53 determinism; harness self-check |
| Maintainability (AR25, AR26) | P0-40 exhaustive classification; AR26 watch recorded in each spec that grows the watched files |
| Accessibility (NFR14 to NFR19) | P1-40, P1-43 to P1-47 Playwright with axe; recorded exceptions in Story 15.1's spec; owner O2 |
| Balance (NFR25, M5, M6, C1, C2) | Harness JSON reports per PR and nightly; `phase-2-exit-report.md` |
| UNKNOWN | NFR26 until the owner decides Open Item 23 |

### Execution strategy

| When | What | Target time |
|---|---|---|
| Every push (local) | `scripts/toolchain-check.sh`, `make lint unit` (U, P, C, the Phase 2 mini-config, the events-cost test over seeds 1 to 20, the offline benchmark, the bundle check) | as today, about 155 s measured against a 120 s budget (an existing gap, not widened here) |
| Every PR (`integration`) | Build, bundle check, Playwright with axe, `--phase 1` (idle, active, baseline, activeHeld; seeds 1 to 5), `--phase 2` (idle, active, baseline; seeds 1 to 5) from 11.2, and `active`'s twist branches from 13.3, then the report compare | measured at 11.2 and 13.3 (H-8); today's `--phase 1` takes 20.7 s |
| Nightly | `--phase 2` `mixed` and `longAbsence`, seeds 1 to 5, from 12.4 (until then `--phase 1`); scheduled perf run | minutes |
| Phase 2 exit (Story 16.6) | `--phase-exit` for every Phase 2 profile over seeds 1 to 20, the `--phase 1` C1 run, the owner's checks | local run, not in CI |

### Effort (ranges)

P0, 21 scenarios: about 2 to 3 weeks. P1, 27 scenarios: about 2 to 4 weeks. P2 and P3, 8 or so: about 1 week. Infrastructure built once (start-state builder, Phase 2 mini-config, twist fork, per-phase exit flags): about 1 week, front-loaded into Stories 11.2 and 12.1. All written alongside the stories by ATDD.

### Quality gates

- P0 and P1: 100% pass. CI fails on any failing test, and none is skipped or disabled (`AGENTS.md`).
- Balance: every Phase 2 target passes on seeds 1 to 5 on nominal bounds at the exit (M6, A1); a `pass (tolerance)` needs an owner decision (D35); regression bands use tolerance 0.
- High-risk mitigations: B-4 before Story 12.2's code; H-5 to H-8 in the stories named.
- Coverage: no line-coverage percentage (none in Phase 1 either). The gate is that every acceptance criterion maps to a test (ATDD) and every risk to a scenario.
- NFR: each category has an evidence source above; PASS, CONCERNS or FAIL comes from `nfr-assess` later.

## Step 5: outputs

- Execution mode: sequential. The repository allows subagents only for independent review (`CLAUDE.md`), so one agent wrote the three documents in order.
- Written:
  - `test-design-architecture-phase-2.md`: blockers B-4 (reset classification) and B-5 (`--phase 1` on the shipped config, TC-2); H-5 to H-8; eight defaulted choices; the risk register split high, medium and low; NFR testability; mitigation plans; assumptions and dependencies.
  - `test-design-qa-phase-2.md`: the `phase2.ts` target table with effective bounds, the M5 session table, report-only readings, CI profiles and seeds, the risk table with QA coverage, the NFR coverage plan, entry and exit criteria, P0-40 to P0-60, P1-24 to P1-50, P2-06 to P2-13, P3, execution, effort, Appendices A and B.
  - `test-design/SausageClickerIdle-phase-2-handoff.md`: epic gates, story-level additions for every Phase 2 story, risk-to-story mapping.
- Corrections made while writing:
  - Eight risks score 6, not nine.
  - `stall-ratio` and `dividend-band` run on `idle`, `active` and `baseline`, as Phase 1's do.
  - The nightly job runs only `npm run sim:nightly`, and perf has its own schedule.
  - Both 120 s test-time budgets are soft (`docs/standards/testing.md`).
- Checklist (`checklist.md`) checked.
  - No line-coverage percentage, by design, as in Phase 1.
  - The Playwright utilities named in the TEA config are not installed, so Appendix A uses the project's own `@playwright/test` style.
- Found in `epics.md` (PR #138): the Phase 2 additions paragraph (line 216) cites Open Item 18 for the missing architecture sections, where the table numbers that item 19. Left as a follow-up for PR #138.
