---
title: 'Story 10.9: Phase 1 exit verification'
type: 'chore'
created: '2026-12-27'
baseline_commit: '1f112c6dea3348ffd06eeb7e99a2e4b98d1acf4d'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/standards/testing.md'
  - '{project-root}/docs/standards/accessibility-web.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Phase 1 ends when the owner knows whether the loop is fun, and the exit criteria (phase map; epics.md Story 10.9; PRD M1 to M4; D33, D35, D37; Open Items 9 to 14) have never been run together on the shipped build. The documents may also lag the behaviour Stories 10.1 to 10.8 built. Serves G1, G2, NFR9, NFR10.

**Approach:** Run every exit check on nominal bounds and record each result with its numbers and a PASS, FAIL or OWNER verdict in one exit report. Add machine checks where the exit rules (H-1, D35) have no test on the shipped data. Check the cited ASVS and WCAG IDs against ASVS 5.0.0 and WCAG 2.2. Bring the GDD, architecture and epics up to the as-built behaviour. Carry the owner's playthrough checklist unticked.

## Boundaries & Constraints

**Always:** No balance constant, target, tolerance or bound moves and the golden report is unchanged (OD2). `SCHEMA_VERSION` stays 4: nothing in a save changes. A failing exit criterion is recorded with numbers, likely cause and options as an owner decision, never fixed here. Docs record as-built facts only; a change that looks like a requirement change is flagged for the owner.

**Never:** Tick any item of the playthrough, iPhone SE or screen-reader checklists (OD4); edit `.github/workflows/` (OD8); loosen a target or test to pass; add a dependency; change `src/` behaviour.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Exit run | `idle`, `active`, `baseline`, `activeHeld` (paired with `active`), seeds 1 to 5, `phaseExit` on | verdict pass; every stage with `requiredAtPhase1Exit` and in the profile's group `reached`; `move-on-delay` pass; no `pass (tolerance)`; every measured target inside its nominal bound | the failing seed, target and measured value are in the assertion message |
| Required stage missing | a profile whose producer made no stage | the exit run fails (H-1) | covered by `src/sim/targets.test.ts`, unchanged |
| ID not in the standard | a cited ASVS or WCAG ID absent from 5.0.0 or 2.2, or named for another requirement | listed in the report; corrected in the docs only where one reading is unambiguous | otherwise listed for the owner |

</frozen-after-approval>

## Code Map

- `src/data/targets/phase1.ts` -- the targets, `stageDefs` (`requiredAtPhase1Exit`, `groups`); read, not changed.
- `src/sim/targets.ts` -- `evaluate`, the exit rule (`phaseExit`); read, not changed.
- `src/sim/region-1.testing.ts`, `region-1-{idle,active,baseline,events-cost}.test.ts` -- the 20-seed nominal checks and D33; cited, not changed.
- `src/sim/nightly-bands.test.ts` -- the `mixed` and `longAbsence` bands; cited.
- `src/sim/phase-1-exit.test.ts` -- new: the exit run on the CI profile set.
- `_bmad-output/implementation-artifacts/phase-1-exit-report.md` -- new: verdicts, ID check, owner list, checklist.
- `deferred-work.md` -- the entries owned by this story and by the 10.8 note; `epics.md`, GDD, architecture -- as-built updates.

## Tasks & Acceptance

**Execution:**
- [x] `src/sim/phase-1-exit.test.ts` -- failing test first (own `test:` commit), then see it fail under a mutation
- [x] Run the harness, `--phase-exit`, the events-cost test, `sim:nightly`, the full suites, `make integration`; record numbers
- [x] ASVS 5.0.0 and WCAG 2.2 ID check against the published text
- [x] `phase-1-exit-report.md`, the owner checklist, the deferred entries, the doc updates

**Acceptance Criteria (test or evidence that checks each):**
- AC 1, `idle`, `active`, `baseline` pass first location win, first region complete, stall and dividend band on nominal bounds, no `pass (tolerance)` -> `src/sim/phase-1-exit.test.ts` (seeds 1 to 5, exit mode) and `region-1-{idle,active,baseline}.test.ts` (seeds 1 to 20); `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`.
- AC 2, events cost and nightly bands -> `region-1-events-cost.test.ts` (mean 0.98%, worst 3.37%), `nightly-bands.test.ts`, `npm run sim:nightly`.
- AC 3, unit, e2e, save round-trip and migration pass -> `make lint unit`, `npm run test:e2e`, `make integration` (the save and migration suites are in `make unit`).
- AC 4, playthrough checklist and the keyboard-only Sausage Catch run -> the report and the PR, unticked (owner-to-confirm, OD4).
- AC 5, docs match behaviour -> the doc updates listed in the report and the PR.
- AC 6, `move-on-delay` passes and no required stage is `not-yet-available` -> `src/sim/phase-1-exit.test.ts`, `--phase-exit` run.
- AC 7, ASVS and WCAG IDs checked -> the report (Open Item 11).
- AC 8, deferred open items listed for the owner -> the report and the PR.

## Implementation Notes

**SCHEMA_VERSION: no bump.** This story changes no payload field, cap, `maxLevel`, band or location, no file under `src/data`, and the golden report is untouched (OD2).

**Readings (owner to confirm, OD10).**
1. "`make integration` for `idle`, `active` and `baseline` on seeds 1 to 5": `make integration` runs the CI profile set without `--phase-exit`, so the exit rules (H-1) are checked by the new `src/sim/phase-1-exit.test.ts`, which reads the same four profiles on seeds 1 to 5 as an exit run on the shipped config, and by a `--phase-exit` CLI run recorded in the report. `ci-sim-args.mjs` and the golden report are not changed (a `phaseExit` flip would change the golden's `meta`).
2. "No `pass (tolerance)` unless the owner has recorded an exception (D35)": no exception mechanism exists, so the test allows none. An owner exception would be recorded by changing the test, in a PR the owner approves.
3. "The cited IDs are checked": every ID in the planning documents, `docs/standards`, the story specs and the code comments under `src` and `tests`, against the published ASVS v5.0.0 text and the W3C WCAG 2.2 list, for both existence and fit. No mismatch, so no document correction was needed (report section 5).
4. "Behaviour changed during the phase": a GDD-vs-`balance.ts` constants check (52 values) found them equal, and the as-built paragraphs of Stories 10.1 to 10.8 were read against the text around them. The stale lines found are listed in the report (section 7). No requirement text changed.
5. The performance run (`npm run perf`) is not re-run: `git diff 1f112c6..HEAD --stat -- src scripts tests` (1f112c6 is the Story 10.8 head) lists only `src/sim/phase-1-exit.test.ts` and `src/sim/region-1.testing.ts`, so no render-path code changed, and the run takes 10 minutes. Its figures are cited from the Story 10.8 spec.
6. The owner's items (playthrough C1 to C24, iPhone SE O1, screen reader O2) are in the report and the PR unticked. The agent cannot judge fun, pacing or reachability by hand (OD4).

**Mutation checks of the new test** (committed tree, under `.orchestrator/mutation.lock`, restored with `git checkout`, `git diff --exit-code` clean): `RIVAL_REGION_BASE` 45 to 50 (killed by the nominal-bound case), the `active` dividend band floor 0.1 to 0.125 (killed by the nominal-bound case), `withMoveOn` returning the run unpaired (killed by four cases: exit verdict, required stages, targets, `move-on-delay`); `milestone1000` marked `requiredAtPhase1Exit` (added after review, killed by the exit-verdict and required-stage cases). After the independent review: `run.ts` returning a non-null `fault` (killed by every case, at the `fault` assertion) and `milestone1000` marked required (killed by the exact-equality assertion on the required kinds, which `arrayContaining` did not catch).

**Red first.** `test:` commit before the helper change: the exit-run case failed because `reportOf` built every report with `phaseExit: false`; the other four cases passed on the shipped data from the start, which is the point of a verification test (they were shown to fail by the mutations above).

**Changed existing code (listed for the PR):** `src/sim/region-1.testing.ts` `reportOf` gains an optional fourth argument `phaseExit` (default `false`), so every existing caller is unchanged. No existing test's bound, tolerance, count, seed or setup moved.

**Test time (local).** `make lint unit` 171 s (soft budget 120 s; Story 10.8: 168 s). The new file takes about 17 s in a parallel worker; its `testTimeout` is 60 s (the lazy report build runs in the first case).

## Spec Change Log

- **2026-12-27, independent review finding 1 (owner to confirm).** The Story 10.9 acceptance criterion in `epics.md` says `make integration` passes the exit rules with no `pass (tolerance)`. `make integration` runs the CI profile set without `--phase-exit` (`scripts/ci-sim-args.mjs`), so it cannot enforce the required-stage rule (H-1). Reason: turning `--phase-exit` on there changes the golden report's `meta` (OD2: the golden must not change). Substitute: `src/sim/phase-1-exit.test.ts` (same four profiles, seeds 1 to 5, as an exit run on the shipped config) and a recorded `--phase-exit` CLI run. Reading 1 in Implementation Notes states it; the PR lists it for the owner to confirm.
- **2026-12-27, independent review finding 1 (owner to confirm).** The `V2.2.1` ASVS notation in `docs/standards/security.md` and two code comments is left as it is (ASVS 5.0.0 writes `2.2.1`). Reason: the spec corrects an ID only where it is unambiguous, the form is a notation and not a wrong ID, and the files are the owner's. Listed in report section 5, note 1, for the owner.

## Review Triage Log

**Build's own review:** the build checked its diff against the matrix and every acceptance criterion (all met or, for AC 4, owner-to-confirm under OD4); Blind Hunter, Edge Case Hunter and Verification Gap ran below as the build's review. No Acceptance Auditor layer exists in this build skill version (`bmad-build` has three layers); the independent `bmad-code-review` pass (four layers) is left to the review agent.

**Review of the diff at `3f0b3cd..0eb0245` (2026-12-27).** Layers that ran, as subagents on Sonnet at high effort, not solo: Blind Hunter (9 findings listed as 15 items), Edge Case Hunter (9), Verification Gap (no gap; 5 other notes). Dispositions. The build log recorded the layer totals (Blind 9, Edge 9, Verification Gap no gap and 5 notes) but not a layer per row; the Layer column was attributed by the Story 10.9 resolve pass from each finding's nature, and the two Verification Gap notes not listed here were not itemised in the build log:

| # | Layer | Finding | Verdict | Disposition |
|---|---|---|---|---|
| 1 | Blind Hunter | WCAG 2.5.8 (spec 10.6) missing from the report's list and count | low | patch: added, count 40 to 41 |
| 2 | Blind Hunter | Test hard-codes `active` as the partner | low | patch: reads `PROFILES[profile].pairedWith` |
| 3 | Edge Case Hunter | Test hard-codes 0.9 and does not guard a null `actual` | low | patch: asserts non-null and uses `outsideNominal` |
| 4 | Edge Case Hunter | `profileGroups[profile]!` could pass vacuously | low | patch: asserts the group is defined |
| 5 | Edge Case Hunter | Reports rebuilt per case | low | patch: built once |
| 6 | Blind Hunter | Profiles and seeds not derived from `CI_SIM` | false | `CI_SIM` is a `.mjs` script constant; `tests/make/ci-files.test.ts` only checks that the docs quote `CI_SIM`; the profile list is pinned at `tests/make/nightly.test.ts:15` and the seeds by the golden fixture, so a change there fails those first (the residual is the deferred entry from independent finding 15) |
| 7 | Edge Case Hunter | A `pass` target with a non-numeric `actual` escapes `outsideNominal` | false | every target the profiles carry is numeric except `no-stall` and the milestone, which are `n/a` by design; a missing measure is `not-yet-available` and listed in `bad` |
| 8 | Blind Hunter | Review Triage Log and sprint status empty or inconsistent | medium | patch: this log; `sprint-status.yaml` to `review` |
| 9 | Edge Case Hunter | E5 PASS before the integration row was filled; tasks ticked early | low | patch: filled (integration 342 s, golden unchanged) |
| 10 | Verification Gap (note) | Mutation checks did not reach a non-`moveOn` required stage (H-1) | medium | patch: added mutation, `milestone1000` marked required, killed by the exit-verdict and the required-stage cases |
| 11 | Edge Case Hunter | Margins list incomplete (events cost 3.37%, stall 2.50) | low | patch: added |
| 12 | Blind Hunter | ID check says "fit" and "none" but notes a loose fit and the `V2.2.1` notation | low | patch: wording separates "no mismatch" from the two listed notes |
| 13 | Blind Hunter | e2e and integration soft-budget overruns unexplained | low | patch: sentence added |
| 14 | Edge Case Hunter | Deferred counts do not reconcile; "three added" | low | patch: breakdown sentence; the three re-owned entries are named |
| 15 | Edge Case Hunter | `V2.2.1` is unambiguous, so should be corrected | false | the spec says correct "where unambiguous"; the standards file and code comments are the owner's and the form is a notation, not a wrong ID, so it is listed for the owner (report section 5, note 1) |
| 16 | Blind Hunter | `reportOf` trailing boolean after a defaulted parameter | low | rejected: one caller, and the fix is more complexity than the harm |
| 17 | Blind Hunter | Dated results in the GDD and architecture go stale | low | rejected: they are as-built records like the other dated paragraphs; the report holds the numbers |
| 18 | Edge Case Hunter | ACs 4, 5, 7 met by documents or an unticked list; the GDD-versus-code check is not committed | medium | AC 4 is owner-to-confirm by decision (OD4); a docs-versus-config test is recorded as a deferred entry (`owner: unassigned`) |
| 19 | Blind Hunter | `mixed` figure "about 35%" and the stale 2,100 s in the original deferred summary | low | patch: "35 to 37%"; the original summary is history and the new `re-owned:` line supersedes it |
| 20 | Verification Gap (note) | Checklist lacks rows for the nightly band design, the Food critic `bad` score and closing Open Items 11 and 14 | low | patch: owner item O7 |
| 21 | Verification Gap (note) | `perf` claim not backed by a diff check | low | patch: the diff command and its result are in Implementation Notes 5 |

**Independent review (`bmad-code-review` at `b4f68a5`, 2026-12-27).** Layers that ran: Blind Hunter, Edge Case Hunter, Verification Gap (no gap) and Acceptance Auditor, as subagents (sonnet, high effort), not solo. Auditor verdict: ACCEPT WITH PATCHES. No correctness or numerical finding. The reviewer dropped one Blind claim (the `idsOf`/`activeHeld` loop re-running sims; `runOf` caches). The reviewer's independent re-run of the harness (with `--phase-exit`) and `npm run sim:nightly` matched the report exactly; events cost, unit, e2e and integration were taken from the build. 13 mutants: 11 killed; survivors were the evaluate exit-rule block disabled (killed by `src/sim/targets.test.ts`, covered) and `reportOf` default `true` (equivalent on shipped data).

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | Spec Change Log lacks the `make integration` / `--phase-exit` deviation and the `V2.2.1` leave-as-is decision; Review Triage Log lacks the independent pass and a layer per build row | medium | patch: both Spec Change Log entries added; this independent entry; Layer column on the build table |
| 2 | GDD Balance harness text "so `DIVIDEND_CAP` and `DIVIDEND_STEP` stand" is a design decision (Open Item 14 still open) | medium | patch: reworded to "inside the band" |
| 3 | `deferred-work.md` "re-owned: owner decision 2026-12-27" lines read as owner decisions | medium | patch: reworded to "re-owned by the Story 10.9 build to `owner decision`, for the owner" (three entries) |
| 4 | Both owner-to-confirm readings not named in the report section 8 and the PR | medium | patch: report section 8 subsection; PR "Owner to confirm" |
| 5 | `epics.md` Open Items 11 and 14 status cells are prose | low | patch: status "Open, result recorded", results moved to the next-action column |
| 6 | E7 and E9 PASS without saying the checks are one-off | low | patch: "PASS (agent-checked, one-off, owner to confirm)" |
| 7 | Deferred counts (417, "three added") do not reconcile | low | patch: exact counts and the counting method in report section 6 |
| 8 | C15 wording (Space), O7 before O6, Float purchase counts | low | patch: C15 reworded, O6 before O7, counts added to C12 |
| 9 | Story 6.2 `performance.now` entry owned by "phase 1 exit check" | low | patch: `owner: owner decision` with a note pointing at O4 |
| 10 | `game-architecture.md` "Story 10.3, below" should be "above" | low | patch |
| 11 | Exit test does not assert the runs are fault-free and uses `arrayContaining` for the required kinds | low | patch: `fault` null for each profile and partner, exact sorted equality; mutation-checked (a faulted run fails every case; `milestone1000` marked required fails the equality case) |
| 12 | Restating comments in the exit test | low | patch: partner comment dropped, held-group note moved into the assertion message |
| 13 | `testTimeout` 240 s for a file of about 17 s | low | patch: 60 s (a new file's setup, listed in the PR) |
| 14 | Row 6 of the build table cites the wrong test for the pinned profile set and seeds | low | patch: citation corrected above |
| 15 | Exit test hard-codes `PROFILE_NAMES` and `SEEDS` instead of importing `CI_SIM` | low | defer: `deferred-work.md`, `owner: unassigned` |
| 16 | `reportOf` default `phaseExit` left `false` | dismiss | equivalent on shipped data; unchanged for existing callers |
| 17 | PR body lacks the events-cost 3.37% vs 4% and `activeHeld` stall 2.50 vs 3 margins | dismiss | they are in the report; added to the PR body anyway |

Review questions: Q1 and Q2 (`make integration` substitute; no D35 exception mechanism) and Q3 (dated as-built results) are owner-to-confirm in the PR, recommended: accept, accept, keep. Q4 (about 35 older deferred entries without an `owner:` line, pre-rule and closed) is not in this diff: a follow-up for the post-epic retrospective, no change.


## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: pass
- `make lint unit` -- expected: pass
- `npm run test:e2e` -- expected: pass
- `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5` and `npm run sim:nightly` -- expected: Overall verdict pass
- `make integration` -- expected: pass, golden report unchanged
