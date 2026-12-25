---
title: 'Epic 8 post-epic fixes'
type: 'bugfix'
created: '2026-12-25'
status: 'in-review'
baseline_commit: '00a11cf1c8a525b763791639191de22e1c4051b4'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-8-retro-2026-12-23.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Epic 8 closed with three retro follow-ups: region 1 completes 4.4% above the lower bound of `first-region-complete` (the 1e3 and 1000 family bases of highest income per second and total clicks), `settleAchievements` has no round cap, and the sprint tracking needs confirming.

**Fix list** (orchestrator triage P5, items 1 to 3): F1 raise a family base; F2 cap the settle loop; F3 confirm `sprint-status.yaml` and AGENTS.md or CLAUDE.md need no change.

**Approach:** One branch, serving no PRD goal of its own (post-epic upkeep of Epic 8, serving G1 through it). Test first for F1 and F2, seen failing before the code.

**Owner decision 2026-12-25 ("clicks only"):** the total clicks base becomes 1e5 (step 10); the highest income base stays 1e3 (step 1000). The first reading, both at 1e5 (P0 #91 Q1), failed the owner-pinned test that events cost `active` 0.5 to 1.5% of region 1 time (2026-12-21; seed 4 gave 0.399%), and that band is not touched. `SCHEMA_VERSION` stays 4: v4 is unreleased (every deploy since d513067 was cancelled), so `v4.json` and the golden report are regenerated and no migration clamps `familyCounts`.

## Boundaries & Constraints

**Always:** Tests first. No dependency or lockfile change by this work. Every harness target passes on all profiles and seeds; the golden moves only as stated in the PR. A test assertion changes only because the owner decision changed the value.

**Never:** Touch `.github/workflows/`; change targets, `TOLERANCE`, the band test, `ACHIEVEMENT_BONUS`, or any other family constant; release a `SCHEMA_VERSION`; regenerate `v1.json` to `v3.json`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Cascade past the cap | a config whose families each unlock the next on the previous one's bonus, 104 deep | `settleAchievements` stops after `MAX_SETTLE_ROUNDS` (64) rounds, one unlock each, state consistent | N/A |
| Cap is deterministic | the same cascade run twice | identical state and events | N/A |
| Clicks base | 99,999 and 100,000 clicks | 0 and 1 total-clicks thresholds | N/A |
| Income base | 999 and 1e3 income | 0 and 1 highest-income thresholds | N/A |

</frozen-after-approval>

## Code Map

- `src/core/index.ts` -- `MAX_SETTLE_ROUNDS`, `settleAchievements` round loop. Reuse the existing outbox flow; behaviour below the cap is unchanged.
- `src/data/achievements.ts` -- `FAMILY_CONSTANTS`: `total-clicks` base 1e5, `highest-income` stays 1e3. Do not touch the Cash family (`balance.ts`).
- `src/sim/families.test.ts`, `src/core/achievements/families.test.ts` -- pin the bases and the cap.
- `src/sim/auto-counter.test.ts` -- region 1 now completes after 3,600 s, so the twin runs stop at `endTime` 3,600 to stay on the same clicks.
- `tests/fixtures/saves/v4.json` (`npm run fixture:save -- --overwrite`), `tests/fixtures/reports/phase1.json` (`docs/standards/testing.md` regenerate command): regenerated; v1 to v3 untouched.
- Docs: architecture 6.7, `docs/standards/testing.md`, `epics.md` Story 8.4 as-built, spec-8-4 Spec Change Log, `deferred-work.md`, `sprint-status.yaml`.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/achievements/families.test.ts` -- red test for the round cap -- a runaway cascade must terminate
- [x] `src/core/index.ts` -- `MAX_SETTLE_ROUNDS` round guard -- bounds the loop
- [x] `src/sim/families.test.ts` -- pin the bases (1e3 income, 1e5 clicks) and threshold counts -- red first
- [x] `src/data/achievements.ts` -- total clicks base 1e5, highest income 1e3 -- owner decision
- [x] `tests/fixtures`, golden -- regenerate v4 and the golden report -- config hash and numbers moved
- [x] `src/sim/auto-counter.test.ts` -- same `endTime` for both runs -- region 1 outlasts the default stop
- [x] docs and deferred-work -- final numbers and the band conflict -- see Code Map
- [x] `sprint-status.yaml` -- confirm 8-1 to 8-5, `epic-8` and `epic-8-retrospective` are `done`; no AGENTS.md or CLAUDE.md change

**Acceptance Criteria:**
- Given the shipped config, when the CI harness runs, then every target passes and `active` and `baseline` complete region 1 in 3,632 to 3,646 s.
- Given the shipped config, when events run for `active` on seeds 1 to 5, then they cost 0.5 to 1.5% of region 1 time (band test unchanged and green).
- Given a cascade longer than 64 rounds, when achievements settle, then 64 unlock and the result is deterministic.

## Implementation Notes

Build restarted twice (owner pause, then the band conflict). The first build set both bases to 1e5 and stopped on the band test; the owner chose clicks only. Of the two test adjustments made for 1e5, the dividend-stage ulp slack in `run.test.ts` was reverted as no longer needed; the auto-counter `endTime` stays (with the option on, region 1 ends at different times, so the click counts differ by 368 otherwise). No schema change.

## Spec Change Log

## Review Triage Log

**Build's own review (bmad-build step 4, 2026-12-25).** Layers that ran, as independent subagents (general-purpose, Sonnet, high effort): Blind Hunter (8 findings: rows 1, 2, 3, 4, 5, 6, 7, 8), Edge Case Hunter (5 rows: 3, 9, 10, 11, 12), Verification Gap (3 rows: 4, 13, 14; 10 mutants, the real checkout untouched). Rows shared by two layers appear once. The Acceptance Auditor is not a layer of bmad-build's review. Fourteen rows: 5 patched (1, 2, 4, 7 evidence, 13), 9 rejected or false with reasons. The reviewers read the diff of `00a11cf` to HEAD without the generated fixtures and package files.

| # | Layer | Finding | Verdict and disposition |
|---|-------|---------|-------------------------|
| 1 | Blind | New deferred entry says the 145 s margin is "the same as before" | low, real: with the option the margin was 13 s before. patched (entry says 13 s before, 145 s now) |
| 2 | Blind | `FAMILY_CONSTANTS` comment says 4.4% above "the lower bound" | low, real: that is the tolerance bound, and the run sat below the nominal minimum. patched (comment reworded) |
| 3 | Blind, Edge | No test of a capped offline settle or a load | low, rejected: highest income does not advance offline, so no cascade arises there (Verification Gap read the same); the loop is shared and the cap tested through `checkWin` |
| 4 | Blind, VG | Determinism test calls a pure function twice | low, real. patched (two cores built apart compare equal) |
| 5 | Blind | `MAX_SETTLE_ROUNDS` is an exported constant outside config; silent truncation; schema cross-check dropped | low, rejected: design choice the spec records (resolved line in deferred-work names the dropped cross-check) |
| 6 | Blind | Auto-counter event sums are not like for like | false: 69 against 58 with `endTime` 3,600 and with the default stop alike, measured after the fix |
| 7 | Blind | A 1% bonus moving the region 250 s is only deferred; evidence command not the documented one | low, evidence patched (`npm run sim -- ... --auto-counter`); the diagnosis is an owner decision, entry kept |
| 8 | Blind | v4 "never released" unverified; no triage log | false: the owner confirmed v4 is unreleased (deploys cancelled, 9ab8267 held); this log is the record |
| 9 | Edge | Cap reached gives no signal | low, rejected: the comment in `settleAchievements` states it, the next evaluation resumes (tested) |
| 10 | Edge | Cascade test assumes additive bonus | low, rejected: it reads `ACHIEVEMENT_BONUS` from the config and fails loudly if the model changes |
| 11 | Edge | Saves with a total-clicks count made at base 1000 | false: v4 is unreleased and the reader clamps nothing by design; fixtures regenerated |
| 12 | Edge | Band test margin to 0.5% is 0.24 points | false as a defect: the figures (0.74 to 1.14%) are reported in the PR as a thin margin to confirm |
| 13 | VG | The value 64 is not pinned | medium, real. patched (`expect(MAX_SETTLE_ROUNDS).toBe(64)`) |
| 14 | VG | Other: determinism test weak | duplicate of 4 |

**Independent review (bmad-code-review, 2026-12-25).** Four layers ran (Blind Hunter, Edge Case Hunter, Verification Gap, Acceptance Auditor), Sonnet, high effort. Auditor verdict: pass with findings; no binding acceptance criterion violated; the golden "what moved" was reproduced, v1 to v3 fixtures are byte-identical, `configHash` `291f5a5a552c1c3a` matches in `v4.json` and the golden. Verification Gap ran 9 mutants, all killed except those of finding 8. The resolve-and-fix pass (same day) ran no further layers; its mutation checks are noted per row.

| # | Finding | Disposition |
|---|---------|-------------|
| 1 | Low: build-review layer counts did not match the table | patched (counts above corrected) |
| 2 | Medium: independent review not recorded | patched (this section) |
| 3 | Low: resume-after-cap test did not check outbox events | patched (`families.test.ts` asserts `total` unique ids; mutant that drops an outbox entry fails it) |
| 4 | Low: a win stamped in round 64 is not re-evaluated until the next boundary | deferred (unassigned, deferred-work); comment in `settleAchievements` names the limit; no code change per the orchestrator |
| 5 | Low: `settleAchievements` comment gave a stale termination reason | patched (the cap is the guarantee) |
| 6 | Low: `FAMILY_CONSTANTS` comment narrated stale run figures | patched (decision and trap kept, band test named) |
| 7 | Low: `auto-counter.test.ts` comment false for the option run | patched (reason stated, figures dropped) |
| 8 | Low: `is shipped at 64 rounds` never red, `is deterministic` cannot fail | dismissed (the literal pin is deliberate, a figure the architecture states, and was mutant-checked in the build review, row 13; the second test is a duplicate of build row 4) |
| 9 | Low: AC3 table probed only the first threshold of retuned bases | patched (999,999 and 1,000,000 clicks, 999,999 income; mutants on both steps fail) |
| 10 | Low: `v4.json` has no nonzero total-clicks count | deferred (unassigned, deferred-work) |
| 11 | Low: cap entry dated 2026-12-24 against 2026-12-25 elsewhere | dismissed: `f26de53` was committed 2026-12-24T22:54:34Z, the date is right |
| 12 | Low: `testing.md` read as a changelog; "392 s" was a range; retro B4 predicts 5 unlocks | patched in `testing.md` (and the retro keeps its dated record with a one-line update note under B4) |
| 13 | Low: deferred entry "only three of the seven families" contradicted itself | patched (reworded to two) |
| 14 | Low: thin event-cost margin 0.74% vs 0.5% had no deferred entry | patched (entry, owner decision) |
| 15 | Info: a `test:` commit carries comment, deferred and spec changes; red commit failed on a missing export; retro not in Code Map | dismissed |

VG also verified, by mutants that each fail a test: total clicks base back to 1000, highest income at 1e5 (fails the event-cost band), `AUTO_COUNTER_RATE=0` (fails the auto-counter test), dropping the win check between rounds.

## Verification

**Commands:**
- `scripts/toolchain-check.sh` and `make lint unit` -- expected: ok; 3,025 tests pass
- `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5` and `npm run sim:nightly` -- expected: verdict pass
- `make migrate seed integration` -- expected: build, smoke, 116 e2e, harness and golden zero diff
