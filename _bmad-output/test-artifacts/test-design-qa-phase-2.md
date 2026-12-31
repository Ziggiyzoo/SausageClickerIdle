---
workflowStatus: 'completed'
totalSteps: 5
stepsCompleted: ['step-01-detect-mode', 'step-02-load-context', 'step-03-risk-and-testability', 'step-04-coverage-plan', 'step-05-generate-output']
lastStep: 'step-05-generate-output'
nextStep: ''
lastSaved: '2026-12-31'
workflowType: 'testarch-test-design'
inputDocuments:
  - _bmad-output/test-artifacts/test-design-architecture-phase-2.md
  - _bmad-output/planning-artifacts/prd.md
  - _bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/gdd.md
  - _bmad-output/planning-artifacts/epics.md
  - _bmad-output/test-artifacts/test-design-qa.md
  - src/data/targets/phase1.ts
  - scripts/ci-sim-args.mjs
---

# Test Design for QA: Sausage Clicker, Phase 2

**Purpose:** what to test in Phase 2, at which level, in what order, and the pass and fail thresholds. Risk IDs (R-nn), blockers (B-n) and high-priority items (H-n) are defined in `test-design-architecture-phase-2.md`.

**Date:** 2026-12-31
**Status:** Draft for owner review. Balance values are D50's and A1's, unchanged; every choice was defaulted to the recommendation (owner, 2026-12-26).

---

## Executive summary

**Scope.** Epics 11 to 16 (FR49 to FR83, NFR14 to NFR26). There is still no server, so there is no API tier. Tests are unit and property tests (Vitest, fast-check), component tests (Testing Library), the balance harness, and Playwright end to end with axe.

**Highest risks.**

- Balance: R-20 (M5's band), R-21 (`DIM2_REGION1_RATIO`) and R-27 (investor and spy against C1 and D33).
- Data: R-22 (the Ascend reset), R-23 (saves across builds) and R-24 (hostile import).
- Engine and harness: R-25 (Auto-buy) and R-29 (a vacuous harness).

**Coverage summary.**

| Priority | Scenarios | IDs |
|---|---|---|
| P0 | 21 | P0-40 to P0-60 |
| P1 | 27 | P1-24 to P1-50 |
| P2 | 8 | P2-06 to P2-13 |
| P3 | 2 | listed |

IDs continue from Phase 1's P0-39, P1-23 and P2-05.

**Method.** ATDD, as in Phase 1. Each story's acceptance criteria become tests first, and each test is seen failing before it passes (`AGENTS.md`). Formula code gets a property test against a plain reference.

## Not in scope

- Phase 3 onwards: Shares spending, dimension milestones' effects, more twists, monetisation (Phase 4).
- Level 1000 as a target. `milestone-1000-reachable` stays a visible `not-yet-available` row (R-02, PRD open question 6, Open Item 28). Signature effects are tested by test setup.
- M7 and M8, which the owner reads from the playtest.
- Real-device speed, device sleep and screen-reader speech, which are owner checks.
- Load or API testing: there is no server.

---

## Dependencies and test blockers

| ID | Item | Needed by |
|---|---|---|
| B-4 | Exhaustive classification of every `GameState` and payload key, with a check that fails `make unit` on an unclassed key | Story 12.1, before 12.2's code |
| B-5 | `--phase 1` runs the shipped config; only the stop point differs | Story 11.1, tested in 11.2 |
| H-5 | Twist branches fork from one snapshot at the Ascend | Story 13.3 |
| H-6 | Per-phase `requiredAtPhaseExit` replaces `requiredAtPhase1Exit` | Story 11.2 |
| H-7 | Start-state builder and Phase 2 mini-config | Stories 11.2, 12.1 |
| — | Open Item 19 (architecture update) records B-4 and B-5 (done 2026-12-31: architecture 20.3 and 20.10) | Before sprint planning (recommended) |
| — | Open Item 23 (WebKit workflow change, owner) | Story 16.3 |

**Test infrastructure to build once, early (Stories 11.2 and 12.1):**

- A test-only **start-state builder** that gives a valid state (per the save schema, synthetic data) at any region of dimension 1 or 2, with a twist and tree levels set. It is also used to reach the signature effects at level 1000.
- A **Phase 2 mini-config**: three short regions, the Ascend and dimension 2's region 1, run in `make unit` in seconds.
- **Twist fork** in the harness (H-5) and the per-phase exit flags (H-6).
- **Hostile-import rows** for each new field (see P0-48).
- **Config overrides** that force the investor and the spy (`RIVAL_SPY_CHANCE` 1, `CUSTOMER_WEIGHT_INVESTOR` alone), so no test hunts for a seed (TC-7).
- **Save fixtures** from `npm run fixture:save` for each schema bump. Released fixtures are never regenerated.

---

## Phase 2 balance targets (draft for `src/data/targets/phase2.ts`)

Values from D50 and A1, unchanged. The tolerance rule is Phase 1's: a nominal bound, one relative `tolerance`, applied outwards. A result between the nominal and the effective bound is `pass (tolerance)` (D35) and needs an owner decision. Regression bands carry tolerance 0.

| Target id | What is measured | Profiles | Nominal | Effective | Tier | Live from |
|---|---|---|---|---|---|---|
| `stall-ratio` | Each location of regions 2 and 3 over the previous one in play order, across tier-ups (2.1 over 1.4, 3.1 over 2.4); region 2 over region 1 and region 3 over region 2 | idle, active, baseline | at most 3 (`STALL_RATIO`) | at most 3.3 | PR | 11.2 |
| `location-attainable` | Arrival to win, each location of regions 2 and 3 | idle | at most 5,400 s (`LOCATION_MAX_SECONDS`) | at most 5,940 s | PR | 11.2 |
| `dividend-band` | Dividend share of income in the middle locations (x.2, x.3) of regions 2 and 3 | idle, active, baseline | 0.10 to 0.40 | 0.09 to 0.44 | PR | 11.2 |
| `no-stall` | The run reaches its stop point within `--max-sim-days` (14) | all | finishes | finishes | PR, nightly | 11.2 |
| `first-dimension` (M5) | Wall clock from a new game to the Ascend unlock | mixed | 86,400 to 172,800 s | 77,760 to 190,080 s | nightly, exit | 12.4 |
| `twist-stall-ratio` | For each twist: each location of dimension 2's region 1 over the previous one there, and 1.1 in dimension 2 over 1.1 in dimension 1 | active, one branch per twist | at most 3 | at most 3.3 | PR | 13.3 |
| `dim2-region1-ratio` | Dimension 2's region-1 time over dimension 1's, Ascend delay 0, for each twist | active, one branch per twist | at most 0.5 (`DIM2_REGION1_RATIO`) | at most 0.55 | PR | 14.4 |
| `regression-dimension-complete` | Game-clock time to the Ascend unlock | mixed, longAbsence | set at 12.4 by the band rule | same, tolerance 0 | nightly | 12.4 |
| `regression-end-income` | Income per second at the Ascend unlock, read before events (owner, 2026-12-30) | mixed, longAbsence | set at 12.4 by the band rule | same, tolerance 0 | nightly | 12.4 |
| `milestone-1000-reachable` | Informational row | none | none | none | none | never in Phase 2 |

**Band rule** (Phase 1's): the range over seeds 1 to 5, widened by 25% on each side and rounded outwards to three figures. Bands catch movement; they are not design targets.

**Rules for every target**

- `--phase 1` keeps `phase1.ts` unchanged and measures region 1 on the shipped config (B-5). That run is C1, per PR, from Story 11.2. `phase2.ts` does not repeat `first-location-win` or `first-region-complete`.
- The Phase 1 nightly bands keep running on `--phase 1` until Story 12.4 moves the nightly run to `--phase 2` and retires them.
- A stage the harness cannot yet produce is `not-yet-available` until its story lands. From then on it is `failsIfAbsent`, and every stage in the table except the last is required at the Phase 2 exit (H-6).
- All five CI seeds must pass. Targets are tuned by changing config and re-running, never by editing the evaluator. Story 11.2 may tune items 5 to 8 only; rival, event and economy knobs are the owner's (D34).
- The Phase 2 exit (Story 16.6) gates on seeds 1 to 5 on nominal bounds (M6, A1). Seeds 6 to 20 are reported; one outside a band is an owner item, not a fail.

**M5 is quantised.** `mixed` plays 1,200 s and is away 28,800 s, so session k covers (k − 1) × 30,000 s to that plus 1,200 s. Nothing is won offline (A-1), so the Ascend unlock lands inside a session.

| Session | Wall clock | Verdict |
|---|---|---|
| 3 | 60,000 to 61,200 s | fail (region 1 alone ends here today) |
| 4 to 6 | 90,000 to 151,200 s | pass |
| 7 | 180,000 to 181,200 s | `pass (tolerance)`, owner decision |
| 8 or later | 210,000 s or more | fail |

Seeds 1 to 5 behave almost as one sample, so the report gives the session index and both clocks beside the verdict.

**Report-only readings (no verdict):**

- First Night Shift purchase for `baseline` and `mixed` (11.2).
- Every location, region and dimension end on both clocks (11.2, FR77).
- `mixed`'s `--phase 2` time to region 3's end, with its session index. It is read in Story 11.2's PR and in each later balance story until 12.4 gates M5 (R-20).
- The session index of `mixed`'s Ascend unlock (12.4).
- C2, the offline Cash share to the Ascend unlock on `mixed` (12.4).
- Dimension 2's region-1 time for each twist beside dimension 1's (12.4, 13.3).

**CI profiles and seeds.**

| Run | Phase | Profiles | Seeds | From |
|---|---|---|---|---|
| Per PR (`CI_SIM` in `scripts/ci-sim-args.mjs`) | 1 | idle, active, baseline, activeHeld | 1 to 5 | today |
| Per PR | 2 | idle, active, baseline | 1 to 5 | 11.2 |
| Per PR | 2 | active, one branch per twist | 1 to 5 | 13.3 |
| Nightly (`NIGHTLY_SIM`) | 1 | mixed, longAbsence | 1 to 5 | today, until 12.4 |
| Nightly | 2 | mixed, longAbsence (to the Ascend unlock) | 1 to 5 | 12.4 |
| Exit (Story 16.6, local) | 1 and 2 | every profile | 1 to 20 | 16.6 |

---

## Risk assessment (summary)

The full register is in `test-design-architecture-phase-2.md`.

| ID | Score | Risk | QA test coverage |
|---|---|---|---|
| R-20 | 6 | M5 misses its band | P1-27, P2-11 (session index, region 3 reading from 11.2) |
| R-21 | 6 | `DIM2_REGION1_RATIO` fails | P1-30, P0-59 |
| R-22 | 6 | Ascend resets the wrong thing | P0-40 to P0-44, P1-34 |
| R-23 | 6 | Save breaks across builds | P0-45 to P0-47, P0-52 |
| R-24 | 6 | Hostile import | P0-48, P0-49, P1-49 |
| R-25 | 6 | Auto-buy | P0-50 to P0-53, P1-31 |
| R-27 | 6 | Investor and spy vs C1 and D33 | P0-58, P1-36 to P1-39 |
| R-29 | 6 | Vacuous harness | P0-56 to P0-60 |

| ID | Score | Risk | QA test coverage |
|---|---|---|---|
| R-26 | 4 | Offline clamp and catch-up | P0-54, P0-55, P1-48 |
| R-28 | 4 | CI time | Measured in 11.2 and 13.3 PRs (H-8) |
| R-30 | 4 | `idle` location attainable | P1-25 |
| R-31 | 4 | Dividend band | P1-26 |
| R-32 | 4 | New draws move numbers | P0-53, P1-28, P1-39 |
| R-33 | 4 | Twist leaks | P1-29, P1-33 |
| R-34 | 4 | Condiment Timing | P1-40, P1-41 |
| R-37 | 4 | Safari storage eviction | Playtest kit checklist (16.5), P2-13 |
| R-39 | 4 | Dialog accessibility | P1-43 to P1-47 |
| R-36 | 3 | Hosted build exposure | P1-50, P2-10, NFR23 checklist |
| R-35 | 2 | Arcade pays | P1-42, P2-12 |
| R-38 | 2 | Bundle and frame rate | P1-50, scheduled `npm run perf` |

## NFR test coverage plan

PASS, CONCERNS or FAIL comes from `nfr-assess` once evidence exists; this plan does not assign it.

| Category | Requirement and threshold | Planned validation | Tool and level | Evidence | Priority |
|---|---|---|---|---|---|
| Security | NFR20 import all or nothing; NFR21 no debug panel; NFR23 no personal data | P0-48, P0-49; P1-50; PR checklist | Vitest U, P; `check-release-bundle.mjs` | Test results; checklist in 16.5 and 16.6 PRs | P0, P1 |
| Performance | NFR24 catch-up under 1 s at the largest cap; NFR1 60 fps; NFR2 150 kB gzip | P1-48; scheduled perf; bundle check | Vitest; `npm run perf`; `make lint` | Benchmark output; perf report; bundle size | P1 |
| Reliability | NFR22 saves load forwards, newer refused; NFR7 determinism | P0-45, P0-46, P0-53 | Vitest; harness self-check | Fixture chain results; exit code 3 never seen | P0 |
| Maintainability | AR25 one reset registry; AR26 file-size watch | P0-40; AR26 note in each spec that grows a watched file | Vitest | Classification test | P0 |
| Accessibility | NFR14 to NFR19, WCAG 2.2 AA | P1-40, P1-43 to P1-47 | Playwright with axe | axe results; exceptions in Story 15.1's spec; owner check O2 | P1 |
| Balance | NFR25; M5, M6, C1; C2 report-only | P1-24 to P1-31, P1-36, P1-37 | Harness | JSON reports per PR and nightly; `phase-2-exit-report.md` | P1 |

**Missing:** NFR26 (WebKit) has no threshold or evidence source until the owner decides Open Item 23.

## Entry criteria

- The story's acceptance criteria are written as tests first and seen failing.
- The story's blockers above are resolved.
- The deferred-work entries owned by the story have been read.
- `scripts/toolchain-check.sh` and `make lint unit` pass before each push.

## Exit criteria (Phase 2, Story 16.6)

- Every Phase 2 target passes on seeds 1 to 5 on nominal bounds (M6), M5 included. Seeds 6 to 20 are reported.
- `--phase 1` passes on the shipped config with the investor and spy (C1).
- No `pass (tolerance)` without an owner decision; no required stage `not-yet-available`.
- P0 and P1 pass at 100%; no test failing, skipped or disabled.
- B-4, B-5 and H-5 to H-8 are in place in the stories named.
- Coverage: every acceptance criterion maps to a test (ATDD) and every risk to a scenario or checklist entry. There is no line-coverage percentage, as in Phase 1.
- Each NFR category has its evidence source (NFR test coverage plan); the verdict is `nfr-assess`'s.
- axe: zero violations on every tab and new dialog; the keyboard-only run completes an Ascend.
- The owner's checks and the playtest (M7, M8) are recorded by the owner.

---

## Test coverage plan

**P0, P1, P2 and P3 are priorities, not execution timing.** When each test runs is under "Execution strategy".

**Criteria:** **P0** covers data integrity, import, determinism and harness integrity, where a score of 6 has no workaround. **P1** covers balance targets, core Phase 2 behaviour and accessibility. **P2** covers secondary behaviour and report-only readings. **P3** is optional.

**Levels:** U unit, P property (fast-check), C component, H harness, E Playwright end to end. A `—` risk means the row covers a requirement only.

### P0

| ID | Scenario | Lvl | Risk | Req | Story |
|---|---|---|---|---|---|
| P0-40 | Every `GameState` and save-payload key is classed exactly once (dimension-scoped, kept, derived, transient); an unclassed key fails `make unit` (B-4) | U | R-22 | AR25 | 12.1, 12.2 |
| P0-41 | An Ascend resets each FR58 reset item and keeps each kept item, one table row each, including the welcome-back record cleared and a waiting before-you-go boost kept | U | R-22 | FR58 | 12.2 |
| P0-42 | Two Ascends from random valid states never lower a lifetime counter or family count; keep Dimension currency, tree, achievements, settings and the Auto-buy switch; reset the per-dimension peak income while the lifetime highest stays | P | R-22 | FR61, FR62 | 12.2, 12.3 |
| P0-43 | The Ascend is refused while a reward-route session is open, ends an open Arcade game unpaid and autosaves first; cancelling at the confirmation or the twist step leaves state equal | U | R-22 | FR57, AR21 | 12.2, 13.1 |
| P0-44 | The payout equals `floor(DIM_SCALE * (s / DIM_REFERENCE)^DIM_EXPONENT)` against the reference over random `s`; customer-reward and investor Shares never count towards `s` | P | R-22 | FR59, FR74 | 12.1, 15.4 |
| P0-45 | Every released save fixture (`v1.json` to the newest) loads in the current build; each bump ships its migration (defaults set in the step) and its fixture | U | R-23 | NFR22, AR20 | 11.1, 12.1, 13.1, 14.1, 14.3, 16.2 |
| P0-46 | A save whose `SCHEMA_VERSION` is newer than the build is refused; nothing is written and the stored save is kept | U | R-23 | FR81 | 16.2 |
| P0-47 | A Phase 1 save at the end of the slice loads with Move on available, and that departure re-scores 1.4's record instead of adding a second | U | R-23 | FR53 | 11.1 |
| P0-48 | Hostile import, one row per new field and bound: dimension number 0, negative or fractional; unknown twist id; tree level over `PT_MAX_LEVEL` or negative; Dimension currency `NaN`, `Infinity` or negative; Auto-buy switch not a boolean; prototype keys. Each rejects the whole import | U | R-24 | NFR20 | 12.1, 13.1, 14.1, 14.3 |
| P0-49 | Export then import is the identity for random valid Phase 2 states | P | R-24 | NFR20 | 12.1, 14.3 |
| P0-50 | Auto-buy: one 600 s step and 6,000 steps of 100 ms give equal state (1e-9), with the `MAX_BOUNDARIES_PER_STEP` carry | P | R-25 | AR19 | 14.3 |
| P0-51 | Auto-buy buys nothing in an offline settle, and never buys Night Shift, Franchise or tree levels | U | R-25 | FR66, A-1 | 14.3 |
| P0-52 | A saved Auto-buy boundary is refused on load when its `at` is before the saved `time`, when more than `MAX_BOUNDARIES_PER_STEP` are due, or when a once-only kind appears twice (one test each) | U | R-25, R-23 | AR19 | 14.3 |
| P0-53 | Same seed, config and actions give identical state through an Ascend, a twist and dimension 2's region 1; the harness self-check covers a `--phase 2` run | P, H | R-25, R-32 | NFR7 | 12.4, 13.3 |
| P0-54 | The effective offline rate never exceeds `OFFLINE_RATE_MAX` for random combinations of base rate, Sleeping Partner, Night Shift, before-you-go, Deckchair and twist at their maximums | P | R-26 | FR65, NFR25 | 11.3, 14.1 |
| P0-55 | Offline equals online (1e-9 on Cash and share, Phase 1's B-1 method) with the clamp, Sleeping Partner and Deckchair in play | P | R-26 | FR65 | 11.3, 14.1 |
| P0-56 | Per-phase `requiredAtPhaseExit` (H-6): a `--phase 2 --phase-exit` run fails on any required stage that is `not-yet-available`; every regions-2-and-3 stage is `failsIfAbsent` | U | R-29 | FR79 | 11.2 |
| P0-57 | Phase 2 mini-config in `make unit` (H-7): targets pass for the payback bot and fail for a too-hard location, a stalled region, a twist that stalls and a ratio over its limit | U, H | R-29 | FR79 | 11.2, 12.4, 13.3, 14.4 |
| P0-58 | `--phase 1` and `--phase 2` of one seed agree on every region-1 stage time (B-5) | H | R-27, R-29 | C1 | 11.2 |
| P0-59 | The twist branches fork from one dimension-1 state and share its stage times exactly (H-5) | H | R-21, R-29 | FR79 | 13.3 |
| P0-60 | An unknown `--phase` exits 2 with a message | U | R-29 | AR24 | 11.2 |

### P1

| ID | Scenario | Lvl | Risk | Req | Story |
|---|---|---|---|---|---|
| P1-24 | `stall-ratio` for regions 2 and 3: `idle`, `active`, `baseline`, seeds 1 to 5 | H | R-20 | FR79 | 11.2 |
| P1-25 | `location-attainable` for every location of regions 2 and 3: `idle`, seeds 1 to 5 | H | R-30 | FR79 | 11.2 |
| P1-26 | `dividend-band` on the middle locations of regions 2 and 3, seeds 1 to 5; re-run after the peak-income price | H | R-31 | FR79, FR62 | 11.2, 12.3 |
| P1-27 | `first-dimension` (M5) on `mixed`, seeds 1 to 5, nightly; the report gives the session index and both clocks | H | R-20 | FR79, M5 | 12.4 |
| P1-28 | Phase 2 regression bands for `mixed` and `longAbsence` (game-clock time to the Ascend unlock; income before events at the unlock), tolerance 0 | H | R-20, R-32 | FR79 | 12.4 |
| P1-29 | `twist-stall-ratio`: `active` through dimension 2's region 1 for each twist, seeds 1 to 5 | H | R-33 | FR79 | 13.3 |
| P1-30 | `dim2-region1-ratio`: `active`, Ascend delay 0, each twist, seeds 1 to 5 | H | R-21 | FR79 | 14.4 |
| P1-31 | Auto-buy on equals Auto-buy off in a harness run | H | R-25 | FR66 | 14.4 |
| P1-32 | Tree prices `PT_PRICE_BASE * PT_PRICE_GROWTH^level` and effects (Brand multiplies; Sleeping Partner and Long Weekend add; max levels) against the reference | P | R-01 | FR64 | 14.1 |
| P1-33 | Twist table: each multiplier and each exclusion (dividends and Night Shift for Vegan, spies for customer frequency); a twist lasts one dimension; dimension 1 has none | U | R-33 | FR68 | 13.1 |
| P1-34 | Tier-up records the departure, raises the tier and unlocks the region's items; after an Ascend only region 1's items until region 2 | U | R-22 | FR50, FR52 | 11.1 |
| P1-35 | Items 5 to 8 signature effects, by test setup: Onion Fryer's Small milestones, Loyalty's dividend multiplier, Deckchair inside the clamp, Pier's Shares multiplier ending at Move on | U, P | R-01, R-26 | FR51 | 11.3 |
| P1-36 | C1: `--phase 1` region-1 targets pass with the investor and the spy, seeds 1 to 5, per PR; moved goldens listed with before and after | H | R-27 | C1, FR79 | 15.4, 15.5 |
| P1-37 | The events-cost test (D33) passes with the investor and the spy: mean 0.5 to 1.5% over seeds 1 to 20, no seed over 4% | U | R-27 | D33 | 15.4, 15.5 |
| P1-38 | Investor: drawn only while the Shares rate is above 0; free and bigger rewards; its Shares excluded from `sharesEarnedThisDimension`; no D18 floor | U | R-27, R-22 | FR74 | 15.4 |
| P1-39 | Spy: chance from the customer stream; stays the shorter of its stay and its event; waits under Customers wait; its bigger reward ends the event uncountered and counts towards no countered achievement; a due customer waits; frequency changes leave the chance alone | U | R-27, R-32 | FR75, NFR15 | 15.5 |
| P1-40 | Condiment Timing: points by distance, bands, a key repeat never stops the marker, Relaxed scale, sweet spot from the session seed | U | R-34 | FR70, NFR14 | 15.1 |
| P1-41 | Each reward route lists every unlocked mini-game; reward, band, cooldown and the one-session rule are the same whichever game | U | R-34 | FR71 | 15.2 |
| P1-42 | An Arcade session pays nothing, starts no cooldown and counts towards nothing; a reward session ends an open Arcade game | U | R-35 | FR72, AR23 | 15.3 |
| P1-43 | The Ascend confirmation lists resets, keeps, the payout and the welcome-back warning; cancel changes nothing | E | R-39 | NFR16, FR57 | 12.5 |
| P1-44 | The twist modal moves focus in and returns it on cancel; each card states its numbers in text | E | R-39 | NFR17, FR69 | 13.2 |
| P1-45 | Tier-up and dimension-complete dialogs are announced and keyboard reachable | E | R-39 | NFR18 | 11.4, 12.5 |
| P1-46 | axe: zero violations on the Dimension and Arcade tabs and each new dialog | E | R-39 | NFR19 | 12.5, 14.2, 15.3 |
| P1-47 | Keyboard only, from a save built by the real core just before region 3's last win: win, dimension-complete dialog, Ascend, confirmation, twist, dimension 2's region 1 | E | R-22, R-39 | FR56, FR57 | 12.5, 13.2 |
| P1-48 | Offline catch-up under 1 s at the largest cap computed from config, every offline source at its maximum | U | R-26 | NFR24 | 14.1 |
| P1-49 | The import preview reads the saved dimension number | C | R-24 | AR22, FR60 | 12.1 |
| P1-50 | The release bundle holds neither debug sentinel and stays under 150 kB gzip | U | R-36, R-38 | NFR21, NFR2 | 16.5 |

### P2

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

### P3

- The `compare` table for `--phase 2` reads correctly (informational, never a gate).
- The nine-row item list layout at 320 px in Chromium emulation, if Story 16.3 is dropped.

### Not tests (checklist entries in the PR)

- NFR23 privacy in the 16.5 and 16.6 PRs.
- The FR83 name clash search (16.4).
- Screen-reader speech (owner check O2), real-phone speed and device sleep (owner).
- Safari storage eviction (R-37), covered by the playtest kit.
- CI time (R-28): Stories 11.2 and 13.3 record `make integration` time before and after (H-8).

Every risk R-20 to R-39 has at least one row or checklist entry.

---

## Execution strategy

Run everything per PR unless it is slow or needs time away. The harness is cheap, so only `mixed` and `longAbsence`, which model hours away, run nightly.

| When | What | Target time |
|---|---|---|
| Every push (local) | `scripts/toolchain-check.sh`, `make lint unit`: U, P and C tests, the Phase 2 mini-config, the D33 events-cost test over seeds 1 to 20, the offline benchmark, the bundle check | Soft budget 120 s (`docs/standards/testing.md`); about 155 s measured, an existing overrun that Phase 2 must not widen |
| Every PR (`integration`) | Build, bundle check, Playwright with axe, `--phase 1` (idle, active, baseline, activeHeld), `--phase 2` (idle, active, baseline) from 11.2, `active`'s twist branches from 13.3, then the report compare; seeds 1 to 5 | Soft budget 120 s; measured at 11.2 and 13.3 (H-8). `--phase 1` takes 20.7 s today |
| Nightly (`nightly.yaml`) | `npm run sim:nightly`: `--phase 2` `mixed` and `longAbsence`, seeds 1 to 5, from 12.4 (`--phase 1` until then) | Minutes |
| Scheduled (`perf.yaml`) | `npm run perf`, the 10-minute throttled session | As today |
| Phase 2 exit (Story 16.6) | `--phase-exit` for every profile over seeds 1 to 20, the `--phase 1` C1 run, the owner's checks | Local run, not in CI |

`scripts/ci-sim-args.mjs` holds one phase per run today. Story 11.2 extends it, or `scripts/integration.mjs`, to run both phases; neither is a workflow file.

## Effort estimate

Ranges for one developer writing tests alongside the stories:

- P0, 21 scenarios: about 2 to 3 weeks.
- P1, 27 scenarios: about 2 to 4 weeks.
- P2 and P3, 10 scenarios: about 1 week.
- Infrastructure built once (start-state builder, mini-config, twist fork, per-phase exit flags): about 1 week, front-loaded into Stories 11.2 and 12.1.
- Total: about 6 to 9 weeks of test work, spread across the 30 stories rather than added after them.

## Implementation planning handoff

Story mapping, epic gates and the risk-to-story table are in `test-design/SausageClickerIdle-phase-2-handoff.md`.

## Tooling

Vitest (node and jsdom), fast-check, `@testing-library/preact`, Playwright with `@axe-core/playwright`, and the harness CLI. No Pact, no k6 and no database. The Playwright utilities and Pact helpers enabled in the TEA config are not installed in this project and are not needed; the project's own helpers in `tests/e2e/support/` stand in, as in Phase 1.

## Interworking and regression

- Any change to a formula, config value or payload shape re-runs the full P0 set and both harness phases.
- A balance change attaches the harness `compare` table to its PR.
- A change to an existing test's bound, tolerance, time, count, seed or setup is listed in the PR with its before and after values (`AGENTS.md`).
- Phase 1's P0 to P2 scenarios stay in force; Phase 2 adds to them.

## Defaulted choices (owner to confirm)

Choices 1 to 8 are in `test-design-architecture-phase-2.md`. This document adds three target definitions, also defaulted:

- `stall-ratio` runs across tier-ups in play order, so 2.1 is compared with 1.4 and 3.1 with 2.4.
- `dividend-band` reads the middle locations (x.2 and x.3), as Phase 1's band excludes each region's first and last (D21).
- `twist-stall-ratio` compares 1.1 in dimension 2 with 1.1 in dimension 1, and each later location with the one before it in dimension 2.

---

## Appendix A: tagging and code example

Tests name their scenario and risk in the `describe` title, as Phase 1's do (for example `src/core/offline/guard.test.ts`: `clock guard: highWater only falls by a re-anchor (P0-23, R-05)`). There are no Playwright tags; priority is not used to select runs.

An end-to-end test in the project's style, for P1-43 (illustrative only; Story 12.5 writes the real one). `seedSave` is the helper pattern from `tests/e2e/end-of-slice.spec.ts`, and `readyToAscend` comes from the H-7 start-state builder.

```ts
import { test, expect } from '@playwright/test'
import { axeViolations } from './support/axe.ts'

test.describe('Ascend confirmation (P1-43, R-39)', () => {
  test('lists what resets and what stays, and cancel changes nothing', async ({ page }) => {
    await seedSave(page, readyToAscend)
    await page.goto('/')
    const before = await page.evaluate(() => localStorage.getItem('sc:save:current'))

    await page.getByRole('tab', { name: 'Dimension' }).click()
    await page.getByRole('button', { name: 'Ascend' }).click()
    const dialog = page.getByRole('dialog', { name: /Ascend/ })
    await expect(dialog).toContainText('Resets')
    await expect(dialog).toContainText('Keeps')
    expect(await axeViolations(page, '[role="dialog"]')).toEqual([])

    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden()
    expect(await page.evaluate(() => localStorage.getItem('sc:save:current'))).toBe(before)
  })
})
```

## Appendix B: knowledge base references

- `risk-governance.md`: scoring, gates and mitigation ownership.
- `probability-impact.md`: the 1 to 3 scales.
- `test-levels-framework.md`: the U, P, C, H and E levels.
- `test-priorities-matrix.md`: P0 to P3 criteria.
- `nfr-criteria.md` and `adr-quality-readiness-checklist.md`: the NFR plan.
- `test-quality.md`: deterministic, isolated tests with explicit assertions.
- `playwright-cli.md`: browser automation (not used for exploration at system level).
