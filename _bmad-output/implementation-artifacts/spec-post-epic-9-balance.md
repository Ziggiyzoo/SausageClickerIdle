---
title: 'Post-Epic-9 region-1 balance fix'
type: 'bugfix'
created: '2026-12-26'
status: 'in-progress'
baseline_commit: '7434afd3fa2a47733cb6fc703953d31186ef8aff'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26.md'
  - '{project-root}/docs/standards/testing.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Story 9.5's bigger rewards left `active` region 1 under its nominal 3,600 s on every seed and `idle`'s first win over its nominal 1,800 s on every seed; both pass only on the 10% tolerance (OD16). The events-cost test judges noise (seeds 1 to 5, per seed), and the nightly profiles `mixed` and `longAbsence` have no bound beyond `no-stall`. Serves G2 and PRD M1 to M3 (sprint change proposal 2026-12-26, P4 and P5).

**Approach:** Retune only the knobs owner decision OD1 and D34 allow (`CUSTOMER_BULK_BIG_SECONDS` from 900 toward 300, the Food critic's `CUSTOMER_CRITIC_BIG_*`, `RIVAL_REGION_BASE` near 45) until every per-PR timing target passes on its nominal bounds over seeds 1 to 20; build the `pass (tolerance)` label (D35); judge the events cost over 20 seeds (D33); add nightly regression bands (P5); regenerate the golden report; update the documents.

## Boundaries & Constraints

**Always:** Tests first, committed red. Every changed constant, bound and test is listed in the PR with before and after values and is owner-to-confirm. `SCHEMA_VERSION` stays 4: no saved field, cap or `maxLevel` changes, and the changed constants are config, not payload. `REPORT_VERSION` bumps 9 to 10 (a target's `status` gains a value, and the offline profiles gain targets). The released `v4.json` fixture is untouched. Harness targets and tolerances (`TOLERANCE`, `profiles` bounds of the existing targets) do not move.

**Never:** Move any rival or economy knob other than those above (`RIVAL_REGION_STEP`, `RIVAL_LOCATION_STEP`, `RIVAL_LIMIT_RATIO`, `RIVAL_GROWTH`, `EVENT_INTERVAL`, event data, `ITEM_COST_GROWTH`, milestones, `START_CASH`). Weaken a target or a test. Edit `.github/workflows/`. If no setting within those knobs meets the done criteria, stop and report the best candidates.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Inside nominal | measured value within the nominal bound | status `pass` | N/A |
| Tolerance only | value between nominal and effective bound | status `pass (tolerance)`, run verdict `pass`, listed in the Markdown | N/A |
| Outside effective | value beyond the effective bound | status `fail`, verdict `fail` | N/A |
| Regression band hit | `mixed` or `longAbsence` region time or end income inside its band | status `pass` | N/A |
| Regression band missed | the value is outside the band, or region 1 was not completed | status `fail`, verdict `fail`, `sim:nightly` exits 1 | failure line names the band |
| Events cost | `active`, seeds 1 to 20, cost against the same run with `EVENT_INTERVAL` 1e12 | mean 0.5 to 1.5%, no seed above 4% | test fails naming the seed |

</frozen-after-approval>

## Code Map

- `src/data/balance.ts` -- the three constants; comments name the reason for each move.
- `src/data/targets/phase1.ts` -- `profileGroups` (`mixed` and `longAbsence` leave group `offline`), `targetsFor`, `Target` (gains an optional `tolerance`), `Measure`. Bounds of existing targets stay.
- `src/sim/targets.ts` -- `evaluate`, `measure`, `TargetStatus`, `RunFacts`; `widen` and `within` are reused.
- `src/sim/report.ts` -- `buildReport` feeds the new facts (region play seconds from `result.offline`, end income from the last sample, as the table's "End income" column); `REPORT_VERSION`; `toMarkdown` prints the status as is.
- `src/sim/compare.ts` -- reads `status` as a string; no change expected.
- `src/sim/run.test.ts` -- the events-cost test (seeds 1 to 5) moves to the new file.
- `scripts/ci-sim-args.mjs`, `scripts/nightly-sim.mjs` -- comments only ("report-only").
- `tests/fixtures/reports/phase1.json` -- regenerate with the command in `docs/standards/testing.md`.
- Documents: GDD `gdd.md` (D31 row, Balance constants table, Rival events cost band, Balance harness) and `decision-log.md` (D31, D33 to D35 `Built` notes); `spec-9-5-bigger-customer-rewards-through-the-mini-game.md` As-built note; `docs/standards/testing.md`; `_bmad-output/test-artifacts/test-design-qa.md`; `deferred-work.md`; `sprint-status.yaml`; PRD M1 and M2 "How measured" if the proposal's text is not already in.

## Tasks & Acceptance

**Execution:**
- [ ] `src/sim/targets.test.ts` -- add red tests for the label, the per-target tolerance and the regression measures
- [ ] `src/sim/region-1-balance.test.ts` -- new: nominal bounds over seeds 1 to 20 for `idle`, `active` and `baseline`; D33; `activeHeld` move-on on seeds 1 to 5
- [ ] `src/sim/nightly-bands.test.ts` -- new: bands equal the seeds 1 to 5 range widened by 25%; the shipped runs sit inside them; a moved value fails
- [ ] `src/sim/targets.ts`, `src/data/targets/phase1.ts`, `src/sim/report.ts` -- build the label, the tolerance override and the two regression measures
- [ ] `src/data/balance.ts` -- retune (numbers in Implementation Notes)
- [ ] `src/sim/run.test.ts` -- remove the per-seed events-cost test (moved)
- [ ] golden report, documents, `deferred-work.md`, `sprint-status.yaml` -- as the Code Map says

**Acceptance Criteria:**
- Given seeds 1 to 20, when `idle`, `active` and `baseline` run, then every timing target (`first-location-win`, `first-region-complete`, `stall-ratio`, `dividend-band`, `location-attainable`) is inside its nominal bound and none reports `pass (tolerance)` (`region-1-balance.test.ts`: "nominal bounds").
- Given seeds 1 to 20, when `active` runs with and without events, then the cost averages 0.5 to 1.5% and no seed exceeds 4% (D33; `region-1-balance.test.ts`: "events cost").
- Given `activeHeld` on seeds 1 to 5, then `move-on-delay` passes (`region-1-balance.test.ts`: "move-on").
- Given a value between the nominal and the effective bound, then the status is `pass (tolerance)` and the verdict stays `pass` (`targets.test.ts`; `report.test.ts` for the Markdown).
- Given `mixed` and `longAbsence` on seeds 1 to 5, then each target is inside its band and a value outside it fails the run, so `sim:nightly` exits 1 (`nightly-bands.test.ts`).
- Given the golden report regenerated, then the Review guide lists what moved, and `SCHEMA_VERSION` is 4 (`save-fixtures.test.ts`, unchanged).

## Implementation Notes

## Spec Change Log

## Review Triage Log
