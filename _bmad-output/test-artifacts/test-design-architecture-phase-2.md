---
workflowStatus: 'completed'
totalSteps: 5
stepsCompleted: ['step-01-detect-mode', 'step-02-load-context', 'step-03-risk-and-testability', 'step-04-coverage-plan', 'step-05-generate-output']
lastStep: 'step-05-generate-output'
nextStep: ''
lastSaved: '2026-12-31'
workflowType: 'testarch-test-design'
inputDocuments:
  - _bmad-output/planning-artifacts/prd.md
  - _bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/gdd.md
  - _bmad-output/planning-artifacts/game-architecture.md
  - _bmad-output/planning-artifacts/epics.md
  - _bmad-output/implementation-artifacts/deferred-work.md
  - _bmad-output/test-artifacts/test-design-architecture.md
  - docs/standards/testing.md
  - docs/standards/security.md
  - docs/standards/accessibility-web.md
---

# Test Design for Architecture: Sausage Clicker, Phase 2

**Purpose:** testability gaps, risks and decisions for the owner and developers before Phase 2 is built. It is the contract between test design and engineering on what must be true before the tests can be written.

**Date:** 2026-12-31
**Author:** Master Test Architect (TEA)
**Status:** Owner review pending. Every choice was defaulted to the recommendation (owner, 2026-12-26); they are listed under "Defaulted choices" for the owner to confirm.
**Project:** SausageClickerIdle
**PRD reference:** `prd.md` (M5 to M8, C1, C2, open questions 3, 5 and 6)
**ADR reference:** `game-architecture.md`, which had no Phase 2 sections when this design was written (`epics.md` Open Item 19). AR18 to AR26 in `epics.md` stood in for them. Section 20 of the architecture now records Phase 2 (2026-12-31).
**Companions:** `test-design-qa-phase-2.md` (balance targets, coverage plan, execution) and `test-design/SausageClickerIdle-phase-2-handoff.md` (story mapping). Phase 1's `test-design-architecture.md` and `test-design-qa.md` stay in force for Phase 1.

---

## Executive summary

**Scope:** Phase 2, Epics 11 to 16 (FR49 to FR83, NFR14 to NFR26): regions 2 and 3 with items 5 to 8 and the tier-up, the Ascend and dimension 2's region 1, twists, the permanent tree and Auto-buy, Condiment Timing, the Arcade, the investor and the rival spy, and the hosted build for the friends' playtest. There is still no backend, no database and no network after load.

**Business context (PRD):**

- **M5:** `mixed` reaches the Ascend unlock in 86,400 to 172,800 s of wall clock on seeds 1 to 5, checked nightly and at the Phase 2 exit.
- **M6:** every Phase 2 target passes on seeds 1 to 5 on nominal bounds (A1, D35).
- **C1:** region 1's targets still hold on the Phase 2 config, with the investor and the spy.
- **C2:** the offline Cash share is report-only (A4).
- **M7 and M8** come from the playtest and are the owner's to read, not the harness's.

**Architecture:** AR19 makes Auto-buy a closed-form boundary inside `step`. AR24 adds `--phase 2` to the harness. AR25 puts every dimension-scoped key in one `DIMENSION_SCOPE_KEYS` registry, but allows wipes "beside the registry". AR18 makes twists multipliers read through `derive`.

**Measured today (shipped config):**

- The per-PR `--phase 1` run takes 20.7 s and the nightly run 7.9 s.
- `mixed` completes region 1 at exactly 60,000 s of wall clock on every seed 1 to 5.
- `idle`'s longest region-1 location takes 2,963 to 2,982 s, against a limit of 5,400 s.
- The release bundle is 72.3 kB of the 150 kB gzip budget.

**Risk summary:**

- Total new risks: 20 (R-20 to R-39). 8 score 6, 10 score 3 to 5, 2 score 1 to 2, none scores 9.
- Two blockers: B-4 (the exhaustive reset classification) and B-5 (`--phase 1` on the shipped config).
- Phase 1 risks R-01, R-03, R-06, R-07, R-10, R-11, R-13 and R-14 re-open. R-02 (level 1000) stays owner-held: it is not a Phase 2 target (PRD open question 6).

**What drives the risk.** Phase 2 adds the first reset of the game's state and the first targets measured across a reset. A field the Ascend wipes by mistake, or keeps by mistake, is invisible until a friend loses progress. The balance targets now hang on a 30,000 s session cycle, so M5 can only land in a few places. Both need tests that are designed in, not added later.

---

## Quick guide

### Blockers: decide before the named story starts

| ID | Blocker | Needed by | Recommended owner |
|---|---|---|---|
| B-4 | **Every `GameState` and save-payload key is classed exactly once** as dimension-scoped, kept, derived or transient, and a type-level or runtime exhaustiveness check fails `make unit` on an unclassed key. AR25's "wipes beside the registry" are listed in the same classification, not in code beside it. Without it, a field added in Epics 13 to 15 silently survives or is silently wiped by the Ascend (R-22). | Story 12.1 (adds the `dimension` group), before Story 12.2's code | Architect, Dev |
| B-5 | **`--phase 1` runs the shipped config.** Only the stop point (region 1's final win) differs from `--phase 2`. Today `--phase` only selects targets (`src/sim/targets.ts` imports `phase1.ts` directly) and there is no region-1 stop key. If `--phase 1` used a cut-down config, C1 would measure a game nobody plays (R-27). | Story 11.1 (region 2 becomes playable), tested in Story 11.2 | Architect, Dev |

### High priority: recommendations, defaulted, owner to confirm

| ID | Item | Recommendation | Story |
|---|---|---|---|
| H-5 | FR79 compares dimension 2's region 1 for each twist with dimension 1's, for `active` at Ascend delay 0. Running dimension 1 once per twist doubles the cost and lets the comparison drift. | The harness snapshots the state at the Ascend (plain data, AR7; RNG state serialised, AR5) and runs one branch per twist from it. | 13.3 |
| H-6 | `requiredAtPhase1Exit` and `failsIfAbsent` are Phase 1 only (read by `phase-1-exit.test.ts`, `targets.test.ts`, `stages.test.ts`). | Replace with a per-phase `requiredAtPhaseExit`, so a regions-2-and-3 stage that never appears fails the `--phase 2 --phase-exit` run. | 11.2 |
| H-7 | Unit tests for items 5 to 8, the tier-up, signature effects (reachable only by test setup, Open Item 28), the Ascend, twists and the tree need states at region 2, region 3 and dimension 2. | One test-only start-state builder (valid per the save schema, synthetic data) and a Phase 2 mini-config (three short regions, the Ascend, dimension 2's region 1) that runs in `make unit` in seconds, like Phase 1's mini-config. | 11.2, 12.1 |
| H-8 | CI time grows with `--phase 2` profiles and twist branches (R-28). | Stories 11.2 and 13.3 record `make integration` time before and after in their PRs. | 11.2, 13.3 |

### Defaulted choices (owner to confirm)

1. Phase 2 outputs sit beside Phase 1's (`*-phase-2.md`). Code cites the Phase 1 files by name, so they are not overwritten.
2. M5 and M6 gate on seeds 1 to 5 on nominal bounds, as the PRD says. Story 16.6's exit run over seeds 1 to 20 reports seeds 6 to 20; one outside a band is an owner item, not a fail. This matches the Phase 1 exit.
3. `longAbsence` runs to the Ascend unlock and stops (no dimension 2), so its regression band reads the same stage as `mixed`.
4. M5 carries tolerance 0.10 with D35's `pass (tolerance)` label in the nightly run; the exit needs a nominal pass.
5. The Phase 1 nightly bands keep running on `--phase 1` until Story 12.4 moves the nightly run to `--phase 2`. Story 12.4 then retires them and sets the Phase 2 bands by the Phase 1 rule, with end income read before events.
6. `phase2.ts` does not repeat `first-location-win` or `first-region-complete`: `--phase 1` carries region 1 (C1), one gate per fact.
7. Stories 15.4 and 15.5 name the D33 events-cost test (`region-1-events-cost.test.ts`) in their specs. Epic 15's acceptance criteria name C1 but not D33.
8. The step 5 documents were written by one agent in sequence. The repository's rule is to work serially and spawn subagents only for independent review.

### Info only

- **M5 is quantised (TC-6).** `mixed` plays 20 minutes and is away 8 hours, and nothing is won offline (A-1). The unlock therefore lands in a session, and the wall clock moves in 30,000 s steps. Sessions 4 to 6 (90,000 to 151,200 s) pass nominally. Session 7 (180,000 s) passes only on the tolerance (effective bound 190,080 s). Session 3 is too early. Seeds 1 to 5 behave almost as one sample. The report gives the session index and both clocks.
- **Investor and spy in tests (TC-7).** Tests force them through config overrides (`--set`, test config: `RIVAL_SPY_CHANCE` 1, `CUSTOMER_WEIGHT_INVESTOR` alone), never by hunting for a seed.
- **WebKit (TC-8).** NFR26 needs the owner's workflow change (Open Item 23). Until then iPhone SE (3rd generation) emulation is Chromium device emulation.
- **Open Item 19.** `epics.md` recommends a `gds-game-architecture` update before sprint planning. B-4 and B-5 belong in that update; this design does not wait for it otherwise. Done 2026-12-31: architecture 20.3 records B-4 and 20.10 records B-5, H-5 to H-8 and TC-6.
- Twists are multipliers through `derive` (AR18), the Arcade uses the mini-game host with `rewards: 'none'` (AR23), and the existing bundle sentinel check covers the hosted build (NFR21). No new decisions are needed there.

---

## Risk assessment

**Total:** 20 new risks (8 high, 10 medium, 2 low). Scoring: probability 1 to 3 times impact 1 to 3. A score of 6 or more needs a mitigation and an owner; 9 blocks. IDs continue from Phase 1's R-19.

### High priority (score 6 or more)

| ID | Cat | Risk | P | I | Score | Mitigation | Owner | When |
|---|---|---|---|---|---|---|---|---|
| R-20 | BUS | **M5 misses its band.** Region 1 alone takes 60,000 s, two of the band's six cycles, so regions 2 and 3 (eight locations) must fit in sessions 3 to 6. Story 11.2 may tune only items 5 to 8; rival, event and economy knobs are the owner's (D34). | 2 | 3 | **6** | Report `mixed`'s `--phase 2` time to region 3's end from Story 11.2, an epic before the gate; report the session index and both clocks; gate nightly from 12.4; a miss goes to the owner with seeds 1 to 20 and options | Dev, Owner | 11.2, 12.4 |
| R-21 | BUS | **`DIM2_REGION1_RATIO` fails at the D42 prices.** The GDD expects it to fail before tuning. | 3 | 2 | **6** | Target goes live at 14.4, when Dimension currency can be spent; tune `PT_PRICE_*` and `PT_BRAND_MULTIPLIER` only, over seeds 1 to 20; if none passes, owner decision | Dev, Owner | 14.4 |
| R-22 | DATA | **The Ascend resets the wrong thing.** FR58 resets about 14 groups and keeps 7; FR61's lifetime counters never fall; FR62's per-dimension peak resets but the lifetime highest stays. | 2 | 3 | **6** | B-4; a table test per FR58 item; a property over two Ascends from random valid states | Dev | 12.1, 12.2 |
| R-23 | DATA | **A save breaks across builds.** AR20 adds payload fields; FR53 changes what a saved end of slice means; NFR22 and FR81 need every later build to load a friend's save and an older build to refuse a newer one. | 2 | 3 | **6** | The AGENTS.md save-change rule per story; every released fixture loads in every later build; a newer-version refusal test | Dev | 11.1, 12.1, 13.1, 14.1, 14.3, 16.2 |
| R-24 | SEC | **Hostile import of the new fields** (NFR20; ASVS V1, V2). One bad field must reject the whole import. | 2 | 3 | **6** | One hostile-input row per new field and bound; export then import is the identity | Dev | 12.1, 13.1, 14.1, 14.3 |
| R-25 | TECH | **Auto-buy breaks determinism or step-size invariance, or buys offline** (AR19, A-1). | 2 | 3 | **6** | One 600 s step equals 6,000 steps of 100 ms; an offline settle buys nothing; one load check per saved-boundary rule; Auto-buy on equals off in the harness | Dev | 14.3, 14.4 |
| R-27 | BUS | **Investor and spy break region 1 (C1) or the events-cost band (D33).** Epic 9's customer rewards moved region 1 out of its targets twice (D30, D31). | 3 | 2 | **6** | C1 per PR through `--phase 1`; the D33 test named in 15.4 and 15.5; moved goldens listed with before and after; a miss goes to the owner (D34) | Dev, Owner | 15.4, 15.5 |
| R-29 | OPS | **The Phase 2 harness passes vacuously.** Stages arrive epic by epic (the Ascend at 12.4, twists at 13.3, the ratio at 14.4); Phase 1's R-14. | 2 | 3 | **6** | H-6; `failsIfAbsent` on every regions-2-and-3 stage from 11.2; the mini-config must fail for a deliberately broken policy (H-7) | Dev | 11.2 onwards |

### Medium priority (score 3 to 5)

| ID | Cat | Risk | P | I | Score | Mitigation | Owner | When |
|---|---|---|---|---|---|---|---|---|
| R-26 | PERF | Offline clamp or catch-up bound misses: FR65 over base rate, Sleeping Partner, Night Shift, before-you-go, Deckchair and twist; NFR24 under 1 s at the largest cap (about 32.2 h today) | 2 | 2 | 4 | Clamp property at every source's maximum; benchmark at the cap computed from config | Dev | 11.3, 14.1 |
| R-28 | OPS | CI time grows past its budget as `--phase 2` and twist branches join `integration` | 2 | 2 | 4 | H-8 measurements; H-5 fork | Dev | 11.2, 13.3 |
| R-30 | BUS | `idle` cannot win a region 2 or 3 location inside `LOCATION_MAX_SECONDS` (5,400 s) as rival bases rise by `RIVAL_REGION_STEP` | 2 | 2 | 4 | `location-attainable` per location from 11.2; tune items 5 to 8 only | Dev | 11.2 |
| R-31 | BUS | Dividend band fails in regions 2 and 3; FR62 changes the price base; region 1 sits at 0.117 to 0.121 against a 0.10 floor (Open Item 14) | 2 | 2 | 4 | `dividend-band` per PR from 11.2; re-run at 12.3 | Dev | 11.2, 12.3 |
| R-32 | TECH | New draws (investor, spy) move unrelated numbers (Phase 1's R-10) | 2 | 2 | 4 | Draws stay on the customer stream; moved goldens listed; the bot's mini-game stays Sausage Catch | Dev | 15.2, 15.4, 15.5 |
| R-33 | TECH | A twist leaks: Vegan's exclusions (dividends, Night Shift, spies), Cut-throat's scope, or a twist outliving its dimension (FR68) | 2 | 2 | 4 | Table test per multiplier and exclusion; twist cleared at the next Ascend (B-4) | Dev | 13.1 |
| R-34 | BUS | Condiment Timing is unfair or inaccessible (FR70, NFR14) | 2 | 2 | 4 | Scoring, key-repeat and Relaxed tests; keyboard-only Playwright with axe | Dev | 15.1 |
| R-37 | DATA | Friends lose saves when Safari clears storage after 7 days without a visit (Open Item 21) | 2 | 2 | 4 | Playtest kit asks for regular exports; 16.2 decides on a `persist` retry | Owner, Dev | 16.2, 16.5 |
| R-39 | BUS | New dialogs are not accessible: Ascend confirmation, twist modal, tier-up and dimension-complete dialogs, Dimension and Arcade tabs (NFR16 to NFR19) | 2 | 2 | 4 | Playwright and axe per dialog and tab; focus-return test; speech stays owner check O2 | Dev, Owner | 11.4, 12.5, 13.2, 14.2, 15.3 |
| R-36 | SEC | The hosted build exposes the debug panel or a friend's data (NFR21, NFR23) | 1 | 3 | 3 | Existing sentinel check; NFR23 checklist in 16.5 and 16.6; fixtures from synthetic data only | Dev | 16.5, 16.6 |

### Low priority (score 1 to 2)

| ID | Cat | Risk | P | I | Score | Mitigation | Owner | When |
|---|---|---|---|---|---|---|---|---|
| R-35 | BUS | The Arcade pays something (FR72) | 1 | 2 | 2 | State equal before and after an Arcade session, apart from the open game | Dev | 15.3 |
| R-38 | PERF | Bundle or frame rate regress (NFR1, NFR2); AR26's unattributed 280 to 1,700 ms stalls | 1 | 2 | 2 | Size check in `make lint`; scheduled `npm run perf`; AR26 watch | Dev | each UI story |

### Risk category legend

TECH: architecture and determinism. SEC: security. PERF: performance. DATA: state and save integrity. BUS: player-facing behaviour and balance. OPS: CI and harness.

---

## NFR testability

What the architecture must provide so the NFRs can be checked automatically. PASS, CONCERNS or FAIL comes later from `nfr-assess`.

| NFR | Threshold | Architecture must provide | Planned evidence |
|---|---|---|---|
| NFR14 Condiment Timing | One key or tap; announcements; Relaxed; Reduced motion; recorded 1.1.1 and 2.1.3 exceptions | Sweet spot from the session seed; marker position readable by tests | Unit, Playwright with axe, exceptions in Story 15.1's spec |
| NFR15 spy wait | Waits until served or dismissed under Customers wait | Spy stay on the same `timeScale` path as customers | Unit |
| NFR16 to NFR19 dialogs and tabs | WCAG 2.2 AA; focus in and back; announced; axe clean | A row per new dialog in the focus table (`src/ui/focus.ts`), as `EndOfSlice` and `WelcomeBack` have | Playwright with axe |
| NFR20 import | Every new field validated; all or nothing | Schema bounds from config (`PT_MAX_LEVEL`, twist ids) | Hostile-input table |
| NFR21 hosted build | No debug panel, no secrets | Existing sentinels | `check-release-bundle.mjs` in `make lint` |
| NFR22 saves across builds | Load forwards; refuse newer | Migration step per bump; fixture per released version | Fixture chain, refusal test |
| NFR23 playtest privacy | No names, contacts, messages or diagnostics text in the repo, PRs or CI | Nothing to build | PR checklist in 16.5 and 16.6 |
| NFR24 offline catch-up | Under 1 s at the largest configurable cap | The cap computed from config, not hard-coded | Benchmark at the computed cap |
| NFR25 balance | Phase 2 targets pass; effective offline rate at most `OFFLINE_RATE_MAX` | `phase2.ts`; one clamp in `derive` | Harness reports; clamp property |
| NFR26 WebKit | Proposed | Owner's workflow change (Open Item 23) | Story 16.3, if kept |

**Unknown thresholds:** NFR26 is UNKNOWN until the owner decides Open Item 23. No value is guessed.

---

## Testability concerns and architectural gaps

### Actionable concerns

**Blockers to fast feedback**

| Concern | Impact | Architecture must provide | Owner | Timeline |
|---|---|---|---|---|
| TC-1 (B-4) reset not enumerable | Wrong resets reach friends' saves | One exhaustive key classification with a failing check | Architect, Dev | 12.1 |
| TC-2 (B-5) `--phase 1` on a different config | C1 measures the wrong game | Shared config; only the stop point differs | Architect, Dev | 11.1 |
| TC-5 (H-6) Phase 1-only exit flags | Missing Phase 2 stages pass silently | Per-phase `requiredAtPhaseExit` | Dev | 11.2 |
| TC-4 (H-7) no start states past region 1 | Region 2, 3 and dimension 2 tests need hours of play | Start-state builder and Phase 2 mini-config | Dev | 11.2, 12.1 |

**Improvements needed**

| Concern | Impact | Change | Owner | Timeline |
|---|---|---|---|---|
| TC-3 (H-5) twist branches | Double cost; dimension-1 drift between branches | Fork from a snapshot at the Ascend | Dev | 13.3 |
| TC-6 M5 quantisation | A small tune jumps M5 by a whole cycle | Report the session index and game clock beside the wall clock (FR77) | Dev | 12.4 |
| TC-7 investor and spy are rare | Tests that hunt for seeds break when draws move | Config overrides for the spy chance and investor weight | Dev | 15.4, 15.5 |
| TC-8 WebKit not in CI | NFR26 cannot be automated | Owner adds WebKit to the workflow | Owner | 16.3 |

### Testability assessment summary

**What works well**

- Pure deterministic core (NFR7): seeded sfc32 streams, lint bans `Date` and `Math.random` in `core/`, and the harness runs seed 1 twice and exits 3 on a difference.
- The step-size invariance property and `MAX_BOUNDARIES_PER_STEP` carry (R-11) extend to Auto-buy's boundary.
- Save envelope, migration chain and released fixtures (`v1.json` to `v4.json`), with the AGENTS.md save-change rule.
- Hostile-import tables (R-07) that NFR20's fields extend.
- Harness exit codes 0 to 3, a versioned JSON report, D35's label, nightly bands, the D33 events-cost test over seeds 1 to 20 and the offline benchmark.
- Cheap runs: 20.7 s per PR, 7.9 s nightly, about 1.5 s per run.
- axe on every tab, a keyboard-only run, and the bundle sentinel check.

**Accepted trade-offs**

- M5's seeds 1 to 5 behave almost as one sample (TC-6). Accepted: the report shows the session index, and the exit reports seeds 6 to 20.
- Screen-reader speech, real-phone speed and device sleep stay owner checks.
- Level 1000 is not a Phase 2 target (R-02, PRD open question 6). Signature effects are tested by test setup.

---

## Mitigation plans for high-priority risks

Test scenarios are in `test-design-qa-phase-2.md`. Plans below list what the code must do. Status: all planned.

**R-20: M5 misses its band (6).**
1. Story 11.2 adds a report-only reading of `mixed`'s `--phase 2` time to region 3's end, with its session index.
2. Story 12.4 adds `first-dimension` to `phase2.ts` and moves the nightly run to `--phase 2`.
3. If a reading lands outside sessions 4 to 6, the PR lists it for the owner with seeds 1 to 20 and options (D34).

Owner: Dev, then Owner. Timeline: 11.2, 12.4. Verification: P1-27, P2-11.

**R-21: `DIM2_REGION1_RATIO` fails (6).**
1. The target goes live at Story 14.4, not before.
2. Tune only the tree constants, over seeds 1 to 20.
3. If no price passes, the owner decides.

Owner: Dev, Owner. Timeline: 14.4. Verification: P1-30, P0-59.

**R-22: wrong reset (6).**
1. B-4's classification lands with Story 12.1's `dimension` group.
2. Story 12.2's reset reads the classification and nothing beside it.

Owner: Architect, Dev. Timeline: 12.1, 12.2. Verification: P0-40 to P0-43.

**R-23: save breaks (6).**
1. Each save-changing story states the `SCHEMA_VERSION` decision, ships its migration with defaults set in the step, and adds its fixture.
2. Story 16.2 adds the newer-version refusal.

Owner: Dev. Timeline: per story. Verification: P0-45 to P0-47.

**R-24: hostile import (6).**
1. Import bounds come from config, and the schema validates each new field before anything is written.

Owner: Dev. Timeline: 12.1, 13.1, 14.1, 14.3. Verification: P0-48, P0-49.

**R-25: Auto-buy (6).**
1. Auto-buy's boundary is closed form inside `step` and carries over `MAX_BOUNDARIES_PER_STEP`.
2. `settleOffline` never calls it.
3. Load checks refuse a bad saved boundary.

Owner: Dev. Timeline: 14.3. Verification: P0-50 to P0-52, P1-31.

**R-27: investor and spy vs C1 and D33 (6).**
1. Draws stay on the customer stream.
2. Stories 15.4 and 15.5 name C1 and the D33 test in their specs.
3. Moved goldens are listed with before and after.

Owner: Dev, Owner. Timeline: 15.4, 15.5. Verification: P1-36, P1-37.

**R-29: vacuous harness (6).**
1. H-6's per-phase flag and H-7's mini-config land with Story 11.2.
2. Each later epic marks its new stages `failsIfAbsent`.

Owner: Dev. Timeline: 11.2 onwards. Verification: P0-56, P0-57.

**Residual risk after mitigation:** R-20 and R-21 may still need an owner decision on values; the rest are expected to fall to 3 or below.

---

## Assumptions and dependencies

### Assumptions

1. The D50 values and A1's tolerance are the starting point; a changed value goes to the owner (PRD open question 5).
2. Nothing is won or lost offline (A-1), in dimension 2 as in dimension 1.
3. Twists stay multipliers through `derive` (AR18), with no new mechanic.
4. The harness keeps running on Node type stripping (`src/AGENTS.md`).
5. The Phase 1 test design stays in force for Phase 1. Phase 2 adds to it and changes no Phase 1 target.

### Dependencies

| Dependency | Needed by |
|---|---|
| PR #138 (Phase 2 epics) merged | Sprint planning |
| Open Item 19: architecture update, with B-4 and B-5 recorded (done 2026-12-31, architecture section 20) | Recommended before sprint planning; at the latest Story 11.1 |
| Open Item 18: epic order confirmed (twists before the tree) | Sprint planning |
| Open Item 23: owner's WebKit workflow change, or Story 16.3 dropped | Story 16.3 |

### Risks to the plan

| Risk | Impact | Contingency |
|---|---|---|
| M5 cannot be met with item 5 to 8 tuning alone | Phase 2 exit blocked | Owner decides on rival, event or offline levers with figures (D34, C2) |
| `DIM2_REGION1_RATIO` fails at every tree price | Epic 14 blocked | Owner decides on the ratio or the tree design |
| `integration` time exceeds its budget at 13.3 | Slower PRs | Move the twist branches to nightly, with the owner's agreement |

---

**Next steps for the owner:** confirm B-4, B-5, H-5 to H-8 and the defaulted choices; decide Open Items 19 and 23.

**Next steps for development:** `gds-check-implementation-readiness`, then `bmad-sprint-planning`; build each story by ATDD from `test-design-qa-phase-2.md`.
