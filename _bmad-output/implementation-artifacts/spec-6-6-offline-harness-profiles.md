---
title: 'Story 6.6: Offline harness profiles'
type: 'feature'
created: '2026-12-22'
baseline_commit: 'ef7761f85f8813658e1c4bd0641b0097aaf79b4e'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** No harness run has an absence, so the offline settle, the welcome-back x2 (6.3), the before-you-go boost (6.4) and the Night Shift (6.5) are never seen in a report, and nobody can see what a long break costs in share. Serves FR46, G2, NFR10 (epics.md, Story 6.6). Balance-affecting. Owner decisions OD1 (the `mixed` claim and boost criteria of 6.3 and 6.4 are met here), OD2 (a command for the nightly tier, the workflow proposed in the PR) and D22 (no pass range) apply.

**Approach:** Profiles gain `absence` data. `mixed` (20 min of active play, 8 h away, repeated) and `longAbsence` (leaves at the first win, 3 days away once; first built as 30 min, changed by the owner decision of 2026-12-22 in the `fix/long-absence-departure` PR) leave through the real `settleOffline`, claim the boost before each absence and the x2 on each return, and report each absence, the share it cost and the time to region complete. `npm run sim:nightly` runs them; the per-PR run does not.

## Boundaries & Constraints

**Always:** Absences are game time, so they never lengthen a run's window. A settle that wins a location, or changes the place, the records or the end of the slice, is a harness fault (A-1). Reports of profiles with no absence are unchanged but for `reportVersion`. Lengths are profile data.

**Never:** Targets or tolerance, balance values, `RIVAL_OFFLINE_RATE`, `.github/workflows/` (the nightly job is proposed in the PR), a pass range for the new profiles (D22), a dependency, `src/ui`, `src/debug`, `src/app`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| mixed | 20 min play, 8 h away, repeated | one record per absence; x2 and boost claimed each time; verdict pass | N/A |
| longAbsence | first win held, 3 days once | one record: share before, after, lost; capped credit | N/A |
| Offline win | a settle that wins a location | run fault "won while away" | fault, not a crash |
| Bad profile | a repeating session of 0, or a non-positive or non-finite time away | refused when the driver is built | throws |
| After an absence | stage times, arrival, dividend window | wall clock (play plus away); Move on due once credited seconds cover the delay (A-6) | N/A |
| Live context | the entitlement set changes mid-run | every derive call gets the current set | N/A |

</frozen-after-approval>

## Code Map

- `src/sim/profiles.ts` -- `Absence`, `mixed`, `longAbsence`, `nightShiftPattern`.
- `src/sim/driver.ts` -- `takeAbsence`, `absenceDue`, `nextAbsenceAt`, records, offline-win check.
- `src/sim/run.ts` -- sessions loop in `runOne`, `RunResult.offline`; `endAt` stops at the next absence.
- `src/sim/recorder.ts` -- wall clock (`noteAway`, `wallNow`, `regionPlaySeconds`); context read per use.
- `src/sim/report.ts`, `types.ts` -- version 7, `offline`, "Offline absences" Markdown.
- `src/data/targets/phase1.ts` -- `offline` group with `no-stall` only.
- `src/sim/policy.ts` -- `nightShiftPayback` extracted and exported; pattern from `nightShiftPattern`.
- `scripts/ci-sim-args.mjs`, `scripts/nightly-sim.mjs`, `package.json` -- `sim:nightly`.
- Not changed: `src/core` (tests only), the four CI profiles' behaviour, `.github/workflows/`.

## Tasks & Acceptance

**Execution:**
- [x] Tests first: `offline-profiles`, `absence-clock`, `live-context`, settle, benchmark, `night-shift-policy`, `tests/make/nightly`.
- [x] Profiles, driver, run, recorder, report, targets, policy, nightly script.
- [x] Golden regenerated (version only); `testing.md`, architecture and `deferred-work.md` updated.

**Acceptance Criteria (test):**
- `mixed` and `longAbsence` defined, lengths as data -- `offline-profiles.test.ts` (definitions).
- `mixed` claims x2 with a scripted band -- same file ("claims the welcome-back x2", "claims the x2 once on return").
- `mixed` claims the boost before each absence and the report shows the added earnings -- same file ("claims the before-you-go boost").
- `longAbsence` reports share before and after and the cost of `RIVAL_OFFLINE_RATE` -- same file (longAbsence run).
- No location is won while away -- same file ("no location is won while away", six tests, plus the settle-clears-a-win case).
- They finish without stall, non-finite state or offline win and report share lost and time to region complete; per-PR run keeps four profiles -- same file ("report of an offline profile"), `tests/make/nightly.test.ts` (wiring only: arguments, npm script, stale reports removed).

## Implementation Notes

Owner to confirm: (1) lengths: `mixed` 20 min / 8 h (architecture 13.4), `longAbsence` leaves at the first win (first built as a 30 min placeholder session, which lost only about 0.005 share; owner decision 2026-12-22; 3 days from the epic). (2) `longAbsence` claims x2 and boost as `active` does. (3) "Cost of RIVAL_OFFLINE_RATE" is the share lost over the absence at the configured rate; a full-rate comparison is not built. (4) Report version 7, stage times on the wall clock. (5) The Night Shift evidence: neither profile buys a level in region 1 (payback 150,000 s of the `mixed` cycle, 98,526 s of the `baseline` one, pinned by test); `baseline`'s pattern is left as it was. (6) `mixed` completes region 1 in about 2,100 s of play against about 3,860 s for `active`: one 8 h absence, credited after 1,200 s of play at half rate, dwarfs the play; no target judges it. (7) Move on's delay counts credited seconds as held (A-6). Proposed nightly workflow: see the PR.

## Spec Change Log

- 2026-12-22 (fix PR `agent/fix/long-absence-departure`): the frozen Intent text and I/O matrix above were edited under the owner decision on #65 question 2 (the `longAbsence` departure), not renegotiated by an agent.
- 2026-12-22 (fix PR `agent/fix/long-absence-departure`, owner decision on #65 question 2): `longAbsence` leaves at the first win instead of after a 30 minute session. Rule: the profile's `absence.atFirstWin` is true; the driver leaves once, the first time a win is held (`state.win !== null`), and holds Move on until it has left. Share before the absence is then about 0.95 (the win threshold) and the share lost about 0.03, against 0.007 and 0.005. Still report-only (D22), still out of the per-PR run, still 3 days away.

## Review Triage Log

All three reviewers ran as separate subagents (Blind Hunter, Edge Case Hunter, Verification Gap; general-purpose, sonnet, high effort).

| Finding | Verdict | Route / evidence |
|---|---|---|
| BH: `beforeYouGoClaims` hard-coded 0 | low | patch: the base result now reads `driver.boosts()`; a test bounds it by absences and absences + 1 |
| BH: duplicate `restoreRng` import | low | patch: merged |
| BH: cooldown test only repeats the claim count | low | patch: renamed to what it shows (x2 claimed although the boost started the shared cooldown) |
| BH: nightly test duplicates runs | patched in review 2 | `tests/make/nightly.test.ts` now checks the wiring only and no longer re-runs the ten nightly sims |
| BH: catch in the run loop hides a stack | low | rejected: a thrown core error is still reported as the fault message; a fix adds branches |
| BH: version bump, unreviewed files | false | bump is intentional (spec Implementation Notes 4); the golden diff is `reportVersion` only |
| BH: `longAbsence` cannot buy Night Shift | low | by design (no cycle to value over); noted in the architecture "Built in Story 6.6" |
| BH: benchmark lost its time bound, spies leak | medium | patch: restore in `finally`; the 8 h under 1 s test stays; call counts kill a looped mutant |
| BH: payback test magic numbers | low | rejected: the closed form is in the spec and the test comment; a retune should fail loudly |
| BH: `seconds()` rounds to 6 digits | low | patch: one decimal place |
| BH: welcomeBonus attribution fragile | false | a claim only follows the settle that appended its record, and a later absence appends a new record before any claim |
| BH: CLI default would include the profiles | false | `--profile` defaults to `idle,active` (`args.ts:51`) |
| BH: report-only cannot see drift | low | `sim compare` of `offline` is deferred-work (owner: unassigned) |
| BH: placeholder lengths no owner entry | medium | already added to deferred-work (owner decision) |
| EC: stoppedEarly then more absences | low | patch: the segment loop stops |
| EC: x2 claim without a record or bonus | low | rejected: attribution is best effort and the count is `welcomeBackClaims` |
| EC: `createDriver` throws before the try | false | the CLI maps any thrown error to exit 3, and a test pins the throw |
| EC: setAttention after the settle could win | false | `setAttention` runs no win check |
| EC: arrival or win dated after a settle | false | `track` runs before each absence and after each Move on, so neither is first seen after a settle |
| EC: claim counted when the settle throws | low | rejected: the run is already a fault |
| EC: script cwd | false | `integration.mjs` has the same cwd rule |
| EC: no reason for "not complete" | low | rejected: stoppedEarly and fault are in the report already |
| VG: run totals unasserted | medium | patch: totals equal the per-absence sums (test added) |
| VG: Markdown cells unasserted | medium | patch: exact row text test added |
| VG: four of five offline-win conditions untested | medium | patch (better than the filed defer): table-driven forged settles for location, region, records, end of slice |

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit`, `make integration`, `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`, `npm run sim:nightly` -- expected: all pass.

### Review 2 (independent review of the PR; four reviewers, 34 mutants)

No blocker. Eighteen patches applied (commit "fix: harden the offline harness after review of Story 6.6"): the settle-clears-a-win, arrival-after-absence, attention-after-return and live `rival.share` mutants now have tests; an early-stopped offline run closes out to the end of its window; a repeating session too short for the clock faults instead of looping; `regionComplete` counts from the run's start; the nightly script removes stale reports; comments and docs corrected (one 8 h absence, not two, precedes region completion). Deferred: a time bound on the benchmark and the `nightShiftPattern` precedence test (deferred-work.md, owner: unassigned). Dismissed: boost counted when a settle faults, stale offer attribution, `boostBand` on a very short absence, two equivalent mutants (M11, M28), mixed seed 1 winning at the return wall time.
