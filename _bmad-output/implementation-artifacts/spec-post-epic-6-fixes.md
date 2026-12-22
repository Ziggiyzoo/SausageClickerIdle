---
title: 'Epic 6 post-epic fixes'
type: 'bugfix'
created: '2026-12-22'
status: 'done'
route: 'dispatch'
baseline_commit: '3994873f706dbdc3641e4a37524782313a54cb18'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-6-retro-2026-12-22.md'
  - '{project-root}/.orchestrator/post-epic-6-fixlist.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Epic 6 closed with the owner answering "all recommended" on PRs #59-#64, but docs and comments still say "owner to confirm", two recommended answers are not in the code, the retro found five small defects and one test gap, and the tracking files lag.

**Approach:** One branch, serving no PRD goal of its own (post-epic upkeep of Epic 6, serving G1 and G2 through it): housekeeping H1-H3, then F1 (wording), F2 (a: Sausage Catch band scores 0/10/16/22; b: no welcome-back record for a zero-cash settle), F3 (small fixes), F4 (test gap). The orchestrator's "Not applied" items are PR proposals, not built.

## Boundaries & Constraints

**Always:** Tests first for F2, F3 and F4, seen failing before the code. No dependency or lockfile change. No change to harness targets, tolerances or e2e assertions. Regenerate the golden report only if its config hash changes, and say why.

**Never:** Change the boost-spending threshold (retro F8); build the clock-guard answers of PR #60 (not applied, measurement first); touch `.github/workflows/`; retune balance.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Zero-cash settle | absence above the minimum, income 0 | summary returned, no `welcomeBack` record, runtime queues no offer | N/A |
| Cap below minimum | `OFFLINE_CAP_HOURS` credits < `WELCOME_BACK_MIN_SECONDS`, absence above it | boost kept and no record | N/A |
| Bad boost fraction | `beforeYouGo.fraction` not finite or outside 0..1 | derive throws `StateError` | `StateError` |
| Zero Night Shift pattern | `sessionHours + awayHours = 0` | `nightShiftPayback` returns null | N/A |
| EMPTY_ENTITLEMENTS | `.add`, `.delete`, `.clear` | throws | `TypeError` |

</frozen-after-approval>

## Code Map

- `src/core/offline/settle.ts` -- record only when credited and cash > 0 (F2b); `Math.min(awaySeconds, cap)` at line 39 (F4).
- `src/runtime/runtime.ts` -- `settleAway` queues an offer by its own test; take it from `state.welcomeBack`; stale comment at ~92 (F1).
- `src/data/minigames.ts` -- band `minScore` values (F2a).
- `src/core/state/derive.ts` -- `SECONDS_PER_HOUR` (F3), boost fraction check.
- `src/core/state/night-shift.ts`, `src/sim/profiles.ts`, `src/sim/policy.ts` -- other `SECONDS_PER_HOUR` copies; zero pattern.
- `src/core/index.ts` -- `normalizeLoaded` boost copy; `src/core/state/context.ts` -- `EMPTY_ENTITLEMENTS`.
- Docs: GDD (lines 317, 331, 727), decision-log D16, epics 6.4/6.5, game-architecture, `docs/standards/testing.md`, `deferred-work.md`, `sprint-status.yaml`, `AGENTS.md`.

## Tasks & Acceptance

**Execution:**
- [x] H1-H3 -- sprint status, command table, deferred-work re-owning
- [x] F2a, F2b, F3, F4 -- test then code, as the matrix says
- [x] F1 -- replace "owner to confirm" wording with the decisions; fix runtime.ts comment

**Acceptance Criteria:**
- Given the shipped data, when bands are read, then scores are 0/10/16/22.
- Given a zero-cash settle, when it runs, then no record exists and no offer is queued.
- Given the cap-below-minimum config, when `Math.min(..., cap)` is removed, then a test fails.
- Given `grep -rni "owner to confirm\|pending owner\|owner-to-confirm" src docs _bmad-output/planning-artifacts`, then no hit refers to an Epic 6 item (Epic 5 and earlier hits stay; the historical story specs keep their headings).

## Implementation Notes

- Tests were seen failing before the code for F2a, F2b (core and runtime), the boost fraction, the stray boost key, EMPTY_ENTITLEMENTS and `SECONDS_PER_HOUR`. F4's test passes on the shipped code by design; it fails when `Math.min(awaySeconds, cap)` is removed from `settle.ts` (checked by hand, then restored). The zero Night Shift pattern test also passes before the guard (Big's 0 / 0 happens to give a zero gain), so the guard is explicit and the test is a pin, not a red-first test.
- F2b: the runtime queues an offer only when `state.welcomeBack.summary` is the settle's summary, so the settle is the one place that decides. `src/app/debug.test.ts` "skip offline offers the welcome-back summary" started from a game with no income; it now starts from one that earns (the behaviour it checks is unchanged).
- F2a changes the config hash; only `configHash` moved in `tests/fixtures/reports/phase1.json` (pacing identical, checked with a before and after run).
- Owner answers on PR #60 (clock guard) are recommended but not built here (fix list "Not applied" item 8; the PR's own Q4 asks for a measurement first). Recorded in `deferred-work.md`.
- `SECONDS_PER_HOUR` lives in `src/core/state/franchise.ts` beside `SECONDS_PER_MINUTE` and is exported from `core/index.ts`; the sim's `profiles.ts` re-export is gone.

## Spec Change Log

## Review Triage Log

Three independent reviewers ran as subagents (`general-purpose`, `sonnet`, `high`): Blind Hunter, Edge Case Hunter, Verification Gap. Verification Gap ran 6 of about 15 planned mutants (M1 to M6 all killed) before it was told to report.

| Finding | Verdict | Route and evidence |
|---|---|---|
| Zero-cash settle leaves an older record (Blind, Edge) | low | patch: tests pin it in the core (`welcome-back.test.ts`) and the runtime (`welcomeback.test.ts`); same as a too-short absence, and better than the old worthless replacement |
| Verification Gap: stale-record offer not pinned | medium | patch: runtime test added; mutant `welcomeBack !== null` now fails it |
| Boundary fractions 0 and 1 not tested (Blind) | low | patch: `derive.test.ts` accepts both |
| `FrozenSet` bypass via `Set.prototype.add.call` (Blind, Edge) | low | patch: comment says "through its own methods"; no further guard |
| Band/fraction mismatch not checked in `derive` (Edge) | low | rejected: derive has no band table and the fix list asks only for the fraction |
| Negative or non-finite pattern hours (Edge) | low | rejected: a profile typo, a guard adds branches for no reachable case |
| `time-units.test.ts` is a source scan, cwd-relative, misses other names or `3600` literals (Blind, Edge, Verification Gap) | low | deferred in effect: other tests scan `src/...` the same way; the value assertions remain |
| Resolved entries keep `owner: epic 9`; `owner: TEA test review` (Blind) | false | the file already keeps `owner:` beside `resolved:`; H3 asks for `TEA test review` |
| Offer decided by object identity (Blind) | false | `welcomeback.test.ts` pins the offered summary is the record's; the comment says so |
| Spec incomplete, grep scope, unsourced "owner-accepted" (Blind, Edge) | medium | patch: tasks ticked, notes and this log filled, AC4 scoped; the source is PR comments #59 to #64, named in the PR body |
| "121 s" wording (Edge) | low | patch: deferred entry now says longer than `BACKGROUND_MAX_GAP_SECONDS` |
| Diff looks truncated, golden missing (Blind) | false | the review diff excluded the golden report and sprint status on purpose |
| Dated approval text in comments (Blind) | low | rejected: the fix list asks for the decision in the comment |

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit`, `npm run test:e2e`, `make integration`, `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`, `npm run sim:nightly`
