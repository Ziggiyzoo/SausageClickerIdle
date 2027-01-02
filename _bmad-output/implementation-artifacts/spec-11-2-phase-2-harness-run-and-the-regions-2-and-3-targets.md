---
title: 'Story 11.2: Phase 2 harness run and the regions 2 and 3 targets'
type: 'feature'
created: '2027-01-02'
baseline_commit: '81fa439931e37b5e80873147fb41b4914f41edb6'
status: 'in-progress'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-11-context.md'
  - '{project-root}/_bmad-output/test-artifacts/test-design-qa-phase-2.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem.** The owner needs to know how regions 2 and 3 play before later stories build the Ascend and dimension 2 on them.

**Approach.** Run the shipped game through region 3 in the harness, gate pacing per PR and report the offline readings. Preserve the region 1 baseline. Serves FR77, FR79, AR24, NFR10 and G2.

## Boundaries & Constraints

- **OD6.** Use the Phase 2 test design's bounds and profiles as written. Preserve Phase 1's rules, nightly bands and report numbers. Story 11.2 measures regions 2 and 3 before items 5 to 8 gain their signature effects in Story 11.3. The M5 and Phase 2 nightly gates belong to 12.4, twist checks to 13.3 and the dimension-2 ratio to 14.4. Level 1000 carries no Phase 2 pacing target. AC1/AC3/AC5 verify the active target and profile sets.
- **Save schema.** No bump to `SCHEMA_VERSION` (v5). Harness reporting and optional base cost/output tuning alter neither the fields nor the valid values of the saved payload. Keep all save fixtures as released on the base. If tuning is needed, use the existing save-fixture round-trip and tier-up tests to verify this, plus the Phase 1 regression in AC2.
- **OD4 / D34 / D35.** Run the shipped values first. If a Phase 2 target misses nominal, report the numbers over seeds 1 to 20 and options, including before and after any tuning. Only the base cost and output of items 5 to 8 may move. A tolerance-only result cannot satisfy this story. Rival, event, economy-wide and milestone settings, `ITEM_COST_GROWTH`, policies and target bounds stay fixed. If permitted tuning cannot bring every applicable target inside nominal, stop at a green commit and report the outstanding AC and the seed results for the owner. Verify with the AC3/AC5 harness evidence and the permitted data diff.
- **OD8.** Wire the second phase through `scripts/ci-sim-args.mjs` and `scripts/integration.mjs`. If a workflow file turns out to need a change, propose the complete file under “Workflow changes needed” in the PR. Verify against `tests/make/targets.test.ts` and the PR diff.

## Acceptance Criteria

| AC | Given / When / Then | Verification |
|---|---|---|
| AC1 | Given the CLI and shipped config, when `--phase 2` runs, then it selects `src/data/targets/phase2.ts`, tiers up after earlier regional wins and stops at the final win of the configured `dimensionUnlockRegion`. Both phases use the same config hash and support the existing overrides. Phase 1 still stops progression at the region 1 final win and keeps its income-curve time floor. | `src/sim/phases.test.ts` (shared config and overrides, both stop rules, cutoff other than 3, Phase 2 stops at the win even before the Phase 1 floor), `src/sim/cli.test.ts` (target dispatch, bad phase). |
| AC2 | Given a Phase 2 run, when a location, region or dimension ends, then JSON and Markdown show elapsed wall and game time at the win, with the absence session index (`null` for profiles without an absence schedule). Wall time includes time away. Region and dimension completion appear once each per reached stage. The dimension-1 end is the unlock win. Rename `stageStatus[].requiredAtPhase1Exit` to `requiredAtPhaseExit` and ship the Phase 2 fields with report version 11. Refresh only `tests/fixtures/reports/phase1.json` and name it in the PR. Preserve all existing Phase 1 numeric readings across the 20 profile/seed combinations, including when tuning. Given both phases run the same seed and profile, every region 1 stage time agrees. | `src/sim/report.test.ts` (both clocks, session, schema and Markdown), `src/sim/compare.test.ts` (v11 compares, v10 refused), `tests/make/ci-files.test.ts` plus a normalised before/after golden diff (exclude schema additions and metadata such as the version and config hash), `src/sim/phases.test.ts` (P0-58/B-5, compare the full set of region 1 stages and times for one seed/profile). |
| AC3 | Given the Phase 2 profiles, when the harness evaluates a run, then it applies the target table below. Each region 2 and 3 stage has `failsIfAbsent`, so a single missing expected location, region or dividend window cannot be masked by another of the same kind. A `--phase 2 --phase-exit` run fails if any stage required for the selected phase and profile is `not-yet-available`. Stages reserved for subsequent stories stay `not-yet-available` until their producers land. | `src/sim/phase-2-targets.test.ts` (P0-56/P0-57, each missing stage, positive payback case and separate negative cases, nominal and tolerance edges) and the shipped Phase 2 run, seeds 1 to 5 (P1-24/25/26). |
| AC4 | Given a Phase 2 `baseline` or `mixed` run, when it reports, then JSON and Markdown show the first successful Night Shift purchase on both clocks, or `null` / “never bought” if there was none. Given Phase 2 `mixed`, the report also makes the region 3 finish readable on both clocks with its one-based session index. These readings carry no target or verdict. | `src/sim/night-shift-policy.test.ts` (purchase, refusal and no purchase, retain only the first success), `src/sim/report.test.ts` (both clock fields, missing reading and no judgement, `mixed` region 3 session), and the shipped Phase 2 `mixed` report (P2-11/R-20). |
| AC5 | Given `make integration`, when it reaches the harness, then it runs Phase 1 `idle,active,baseline,activeHeld` and Phase 2 `idle,active,baseline`, both on seeds 1 to 5. A Phase 2 failure or tolerance-only result makes the gate fail. Keep the Phase 1 golden comparison informational and the Phase 1 nightly arguments in place. Record before/after integration times (H-8). | `tests/make/ci-files.test.ts` (argument contract), `tests/make/targets.test.ts` (both runs, separate output, Phase 2 failure propagation and informational compare), `tests/make/nightly.test.ts`, and the timed integration and nightly runs. |

### Phase 2 targets

| Target | Scope and profiles | Nominal | Effective for reporting |
|---|---|---|---|
| `stall-ratio` | Each location's arrival-to-win duration in regions 2 and 3 over the previous location in play order, including 2.1/1.4 and 3.1/2.4. Also region 2 over 1 and 3 over 2 by arrival-to-final-win duration. `idle,active,baseline`. | ≤ 3 (`STALL_RATIO`) | ≤ 3.3 |
| `location-attainable` | Every location in regions 2 and 3, arrival to win. `idle`. | ≤ 5,400 s (`LOCATION_MAX_SECONDS`) | ≤ 5,940 s |
| `dividend-band` | Dividend share of pre-event income within each region's middle window (x.2 and x.3). `idle,active,baseline`. | 0.10 to 0.40 | 0.09 to 0.44 |
| `no-stall` | Reaches its phase stop within `--max-sim-days`, default 14. Every profile. | Finishes | Finishes |

### I/O & Edge-Case Matrix

| Scenario | Input | Expected result | Test |
|---|---|---|---|
| Invalid phase | Unrecognised `--phase` | Usage message and exit 2 before a run begins. | `src/sim/cli.test.ts` (AC1/P0-60). |
| Incomplete or faulty run | Cap reached before the selected phase stop, or non-finite simulation state | Cap routes through `no-stall` and exits 1. A simulation fault exits 3. | `src/sim/phase-2-targets.test.ts` and `src/sim/cli.test.ts` (AC3). |

</frozen-after-approval>

## Code Map

- `src/sim/phases.ts` owns `PHASES` and `phaseWinCheck`. `cli.ts` resolves the phase before applying overrides to shipped data. `run.ts` and `driver.ts` share the phase win check for time limits and Move on. `run.ts` also has explicit windows used by tests and the save fixture.
- `src/data/targets/phase1.ts` supplies shared types, profile groups and stage definitions. `src/sim/targets.ts` hard-codes Phase 1 stage definitions and mostly checks presence by kind. Reuse the evaluator and give Phase 2 concrete expected region and location identities. The source of stage order is the selected config.
- `src/sim/recorder.ts` already integrates a pre-event dividend window per region and has `notePurchase` and `NIGHT_SHIFT_PURCHASE`. It records one region completion through the stop-rule predicate. Separate regional win recording from the phase stop, use the prior region's duration for ratios, and reuse the driver's absence tracking for session timestamps. Keep `offline.regionComplete` as the region 1 reading used by Phase 1 nightly.
- `src/sim/report.ts` builds the JSON and Markdown. `compare.ts` rejects other report versions. The golden test and compare workflow use the Phase 1 command in `tests/make/ci-files.test.ts` and `docs/standards/testing.md`.
- `src/sim/scenario.test.ts` is the Phase 1 mini-config precedent. `src/data/items.ts` is the only optional production balance surface. `src/sim/tier-up.test.ts` pins base item economics and progression.

## Tasks & Acceptance

Use test-first red/green ATDD. Preserve existing coverage and record test setup or expectation changes with before, after and reason in the PR. Run focused tests here. Reserve full harness sweeps and integration timings for the final task.

- [x] **1. Targets and phase selection.** Define the Phase 2 target and stage data in `src/data/targets/phase2.ts`. Pass the selected data through `src/sim/phases.ts`, `cli.ts` and `report.ts` to `targets.ts`. Keep Phase 1 target groups and definitions semantically equivalent. AC1/AC3, CLI dispatch/refusal tests and evaluator target-data/bound cases.
- [x] **2. Stop rule.** Use the configured final location of the unlock region in `src/sim/phases.ts`, `run.ts` and `driver.ts`. Preserve Phase 1's floor and explicit fixture windows. AC1, short stop/cutoff and override cases in `phases.test.ts`, `run.test.ts` and `cli.test.ts`.
- [x] **3. Progression stages and report v11.** Update `src/sim/recorder.ts`, `types.ts`, `targets.ts`, `report.ts` and `compare.ts`. Record each stage with both clocks and the session, check each expected stage, and emit the renamed exit flag. Refresh `tests/fixtures/reports/phase1.json` for v11, with the full fixture regeneration and numeric diff in task 8. Correct the architecture §13.1 CLI line to match §20.10. AC2/AC3, `report.test.ts`, `compare.test.ts`, `cli.test.ts` and the golden test.
- [x] **4. Phase 2 mini-config and start state.** Define the mini-config with three short regions in `src/sim/phase-2-targets.test.ts`. Add or reuse `src/core/state/start-state.testing.ts` for valid synthetic states in each shipped region and verify encode/decode round-trips in `src/sim/start-state.test.ts`. The Ascend and dimension-2 extension belongs to 12.1 and following stories with their producers. AC2/AC3, mini-config and round-trip checks.
- [x] **5. Mini-config verification.** Add P0-56/P0-57 in `src/sim/phase-2-targets.test.ts`: prove the payback case passes and fail separately on a missing stage, too-hard location, stalled region, tier-crossing ratio over its limit and a failing dividend window masked by an in-band one. Add the P0-58 config-hash and one-seed region 1 parity checks in `src/sim/phases.test.ts`. Later twist mutations extend P0-57 when twists ship. AC1/AC2/AC3.
- [x] **6. Report-only readings.** Capture the first successful Night Shift purchase via `src/sim/recorder.ts` and render in `report.ts` alongside the stage timings for `mixed`. Keep the same output version from task 3. AC4, `night-shift-policy.test.ts` and `report.test.ts`.
- [x] **7. Integration.** Add the phase-2 arguments in `scripts/ci-sim-args.mjs` and run them in `scripts/integration.mjs`. Write to `reports/phase2.json` and `reports/phase2.md`, with summary when available, preserving Phase 1 paths and its compare. Document the gate in `docs/standards/testing.md`. AC5, `tests/make/ci-files.test.ts`, `targets.test.ts` and `nightly.test.ts`.
- [ ] **8. Shipped-values run and optional tuning.** Run the verification commands below, measure `make integration` on the baseline and candidate, regenerate the v11 comparison fixture and check the Phase 1 numeric diff. Record `mixed`, seeds 1 to 5, both clocks, session to region 3 and Night Shift. If any reading falls outside sessions 4 to 6, report `mixed` over seeds 1 to 20 with options (R-20) while leaving it report-only. Apply the frozen balance rule for any nominal target miss. If tuning is needed, touch only `src/data/items.ts` production values, revalidate the respective `tier-up.test.ts` item expectations and run the save-fixture checks. AC2/AC3/AC4/AC5, B-5, H-8, P1-24/25/26 and P2-11.

## Implementation Notes

### Packet 7 shipped-value evidence (2027-01-02)

- **AC2 / B-5.** Regenerated `tests/fixtures/reports/phase1.json` in a temporary directory using the Phase 1 CLI and compared it byte for byte with the v11 fixture already on the branch. All 20 profile/seed reports matched the v10 fixture at `81fa439` after normalising report version, runtime metadata and the v11 progression fields. The Phase 1 sweep and Phase 1 nightly gate both passed.
- **AC3 / P1-24/25/26.** The shipped Phase 2 gate profiles ran over seeds 1–20. All 60 reached the dimension unlock. Every dividend window passed nominal, as did the idle location cap. The stall ratio failed on every row, including the five PR seeds for each profile.

| Profile | Seeds with unbounded stall ratio | Finite stall-ratio misses | Region 2 dividend share | Region 3 dividend share | Slowest-location range (s) |
| --- | --- | --- | --- | --- | --- |
| `idle` | 1–20 | — | 0.2694–0.2705 | 0.3809–0.3815 | 1,631.15–1,711.31 |
| `active` | 1–3, 5–20 | Seed 4, 1,484.18 | 0.2648–0.3013 | 0.3795–0.3937 | — |
| `baseline` | 1–3, 5–20 | Seed 4, 1,484.18 | 0.2648–0.3013 | 0.3795–0.3937 | — |

For idle, 2.1 took 0 s on all 20 seeds, followed by 1,021.29–1,094.85 s at 2.2. For active and baseline seed 4 the largest ratio was 2.4 over 2.3, from 959.277 s over 0.646336 s.

Five exploratory seed-1 configs changed only the base cost and output of items 5–8. Idle 2.1 took 0 s in every probe, even when those items were priced out of play.

| Cost factor | Output factor | Outcome across idle, active and baseline |
| --- | --- | --- |
| 1,000,000 | 0.001 | Unbounded stall ratios on all three profiles. Idle took up to 22,960.61 s per location and its worst dividend window was 0.5176. |
| 10 | 0.1 | Unbounded stall ratios on all three profiles. Idle took up to 21,751.56 s per location and its worst dividend window was 0.5176. |
| 1.25 | 0.8 | Unbounded stall ratios on all three profiles. Idle had a tolerance-only dividend window of 0.4204. |
| 0.1 | 10 | Nominal stall ratios passed. Both dividend windows lasted 0 s and their shares were 0 on all three profiles. |
| 0.01 | 1 | Nominal stall ratios passed. Both dividend windows lasted 0 s and their shares were 0 on all three profiles. |

With a 0 s win at 2.1, the consecutive stall ratios require 2.2 and 2.3 to take 0 s as well, which leaves no income to integrate for the region 2 dividend window. AC3 remains blocked under OD4. The next decision is whether to investigate the zero-duration wins as a harness or transition defect, or hold a `gds-gdd` balance session to consider region-entry and rival pacing. The candidate uses the shipped item values.

- **AC4 / P2-11 / R-20.** Phase 2 `mixed` ran over seeds 1–20. Every run reached region 3 in session 4, with a wall clock of 90,512.5–90,690.4 s and a game clock of 4,112.5–4,290.4 s. Night Shift was never bought in `mixed` or in the 20 `baseline` runs. The mixed readings are report-only.

| Mixed seed | Region 3 wall (s) | Region 3 game (s) | Session | Night Shift |
| --- | --- | --- | --- | --- |
| 1 | 90,588.2 | 4,188.2 | 4 | Never bought |
| 2 | 90,592.5 | 4,192.5 | 4 | Never bought |
| 3 | 90,626.8 | 4,226.8 | 4 | Never bought |
| 4 | 90,626.4 | 4,226.4 | 4 | Never bought |
| 5 | 90,565.5 | 4,165.5 | 4 | Never bought |

- **Verification.** `scripts/toolchain-check.sh` and lint passed. The unit suite passed 4,857 tests and failed the existing unseeded `withCountered` coverage guard at zero in `src/core/save/save-property.test.ts`. See the existing deferred-work entry for the recurrence.
- **AC5 / H-8.** `make integration` passed on the Story 11.1 baseline `81fa439` in 381.083 s. On candidate `3de73e1` it took 430.980 s, 49.897 s longer, and failed at the Phase 2 gate on all 15 profile/seed rows. Both runs passed 623 browser tests and the Phase 1 harness. The candidate Phase 1 integration report matched the v11 fixture byte for byte.

## Spec Change Log

## Review Triage Log

## Design Notes

- Keep the established definition of the dividend window, total pre-event dividend income over total pre-event income, both integrated over the middle locations per region. Each region's window must pass independently. Region duration starts on arrival in that region, while the displayed completion clock starts at launch. The two are separate values. AC2/AC3 check both.
- CLI phase selection is local input validation under P0-60. This story introduces no production ingress, authentication or rendering. Driver faults and pending time use the existing driver drain and fault exit paths, covered by `run.test.ts` and `cli.test.ts`. The test-only builder exercises save validation with synthetic values. Subscriber, browser lifecycle and runtime clock paths are outside the harness changes.

## Verification

- **Always.** Run focused ATDD, `scripts/toolchain-check.sh` and `make lint unit`. Check PR `test` and `integration` on final build and status commits.
- **Balance-affecting.** Run `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5` and `npm run sim -- --phase 2 --profile idle,active,baseline --seeds 1-5`. Run `npm run sim -- --phase 2 --profile mixed --seeds 1-5` with JSON and Markdown for the report-only readings. Run `npm run sim:nightly` and `make integration`. Verify nominal Phase 2 passes on all five PR seeds, existing Phase 1 results and the existing nightly bands. Record the fixture diff and the integration time before and after.
- **UI conditional.** Apply the UI checks if the build touches `src/ui`, `src/app` or `src/debug`.
