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
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Epic 6 closed with the owner answering "all recommended" on PRs #59-#64, but docs and comments still say "owner to confirm", two recommended answers are not in the code, the retro found five small defects and one test gap, and the tracking files lag.

**Fix list** (the orchestrator's triage of the retro, deferred-work and the owner's answers; H = housekeeping, F = fix): H1 sprint status (Epic 6 stories, `epic-6` and the retro done; previous-retro items transitioned); H2 add `npm run sim:nightly`, `test:e2e` and the per-PR harness command to the AGENTS.md table; H3 re-own the Epic 6 deferred entries, `resolved:` where the owner answered; F1 replace "owner to confirm" wording with the decisions and fix the stale runtime comment; F2a Sausage Catch scores 0/10/16/22; F2b no record for a zero-cash settle; F3 one `SECONDS_PER_HOUR`, `derive` checks the boost fraction, `normalizeLoaded` copies band and fraction, a zero Night Shift pattern guard, a frozen `EMPTY_ENTITLEMENTS`; F4 the cap-below-minimum test.

**Approach:** One branch, serving no PRD goal of its own (post-epic upkeep of Epic 6, serving G1 and G2 through it): housekeeping H1-H3, then F1 (wording), F2 (a: Sausage Catch band scores 0/10/16/22; b: no welcome-back record for a zero-cash settle), F3 (small fixes), F4 (test gap). The orchestrator's "Not applied" items are PR proposals, not built. F2a applies PR #61's recommended Sausage Catch scores now, by orchestrator triage, ahead of Epic 9 (PR #61 Q1 had said "no code change now"); Story 9.4 reads them as an input.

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
- `SECONDS_PER_HOUR` and `SECONDS_PER_MINUTE` live in `src/core/state/time-units.ts`, a leaf module (the config schema needs the hour and the state files import the config, so `franchise.ts` would make a cycle); they are exported from `core/index.ts` and the sim's `profiles.ts` re-export is gone.
- The zero Night Shift pattern guard was dropped after review: Big divides by zero to zero, so the gain is not positive and `nightShiftPayback` returns null without it; the test stays as a pin of that outcome.
- Retro F8 (the 121 s boost-spend threshold) is not changed here: the fix list is authoritative and the threshold is a design decision for the owner (gds-gdd). The retro's wording that F8 is "fix now" is superseded by this note; its findings are left as written.
- A waiting boost is spent, and the cooldown stays consumed, by an absence that reaches the minimum but earns no Cash (PR #62 Q4, accepted): pinned in `before-you-go.test.ts`.

## Spec Change Log

## Review Triage Log

Three independent reviewers ran as subagents (`general-purpose`, `sonnet`, `high`): Blind Hunter, Edge Case Hunter, Verification Gap. A second review of the whole PR ran four reviewers (Blind Hunter, Edge Case Hunter, Verification Gap with about 29 mutants, Acceptance Auditor); its patches are in the commits after the first review. Acceptance Auditor verdict: the fix list is met (H1 to H3, F1 to F4); the open points were stale comments, an unpinned guard, two weak tests and tracking-file hygiene, all patched, with two questions left to the owner. Verification Gap ran 6 of about 15 planned mutants (M1 to M6 all killed) before it was told to report.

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
| Dated approval text in comments (Blind) | low | first rejected, then patched on the second review: the comments keep the decision, and the provenance lives in decision-log.md and the commits |

## Verification

**Commands** (results are in the PR description's Review guide):
- `scripts/toolchain-check.sh`, `make lint unit`, `npm run test:e2e`, `make integration`, `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`, `npm run sim:nightly`
