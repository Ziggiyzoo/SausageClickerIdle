---
title: 'longAbsence departs once its share is measurable'
type: 'bugfix'
created: '2026-12-22'
status: 'done'
route: 'oneshot'
baseline_commit: 'ce16275091a5b2f43ffdf2b7b63289a644259a80'
review_loop_iteration: 0
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The report-only `longAbsence` profile (Story 6.6) leaves after a 30 minute placeholder session, holding a share of about 0.007, so the three day absence loses only about 0.005 share and the profile measures almost nothing.

**Approach:** Owner decision 2026-12-22 (PR #65 owner question 2, recommendation accepted): depart once the share is large enough to measure, for example after the first location is won. `longAbsence` stays report-only (D22), stays out of the per-PR `integration` profiles and keeps the three day absence.

</frozen-after-approval>

## Requirements and tests

Serves FR46 (the harness's `mixed` and `longAbsence` profiles), goal G2 (the whole economy is modelled by the harness) and NFR10 (balance; no target is loosened, `longAbsence` stays report-only); it changes a report-only profile, not shipped behaviour. Criterion to test, all in `src/sim/offline-profiles.test.ts`: leaves at the first win while it is held ('a longAbsence run', 'leaving at the first win (driver)'); share at departure at least the win threshold and a share lost above 0.02 on every nightly seed ('passes on every nightly seed'); a timed profile never holds Move on ('holds Move on for a first-win absence only'); a driver that never leaves fails within a bounded run; an absence at the first win cannot repeat ('refuses an absence the harness cannot take').

Red-first evidence: the first test commit failed 4 of 41 tests, but its timestamp equals the fix commit's. `bmad-build` was invoked after the change was built, so the commit order was reconstructed and is not a true red-then-green history. Later tests were added after the fix and were checked by mutation instead.

## Implementation Notes

- Departure rule as built: `Absence.atFirstWin` (profile data, `src/sim/profiles.ts`). The player leaves once, at the end of the step in which a win is first held (`state.win !== null`; up to `MAX_CLICKS_PER_BATCH` / 8 s after the win), before Move on. The driver (`src/sim/driver.ts`, `departureHeld`) holds Move on and stops an advance at that point, because Move on clears the win and share is 0 at the next location. `atFirstWin` cannot repeat; `sessionSeconds` is validated but does not time the departure.
- Result (nightly seeds 1 to 5): departure at 377 to 401 s, share at departure 0.951 to 0.960, share lost 0.025 to 0.033 (was 0.005 to 0.006). `mixed` and the per-PR profiles are unchanged; the golden report is unchanged.
- Tests: `src/sim/offline-profiles.test.ts` (definition, run, and driver tests). Mutation-checked: removing the Move on hold, the advance stop, the repeat refusal, or the trigger each fails a test.
- Review: bmad-build's three reviewers ran as subagents (Blind Hunter, Edge Case Hunter, Verification Gap; general-purpose, sonnet, high). Verification Gap mutation-checked 10 mutants: 8 killed or hung, 2 equivalent. As a fix PR the spec is `done` from the start, as `spec-a1-share-rounding.md`.
- Docs: Story 6.6 in `epics.md`, architecture 13.4, `docs/standards/testing.md`, the 6.6 spec, and the `deferred-work.md` placeholder-lengths entry (the `longAbsence` part).

## Review Triage Log

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| BH: `driverOn(atFirstWin)` false branch unused | low | patch | parameter dropped |
| BH: type allows `atFirstWin` with `repeat`; union would be tidier | low | rejected | the driver refuses it and a test pins the refusal; a union is a wider change |
| BH: post-return win and other seeds untested | medium | patch (seeds) | the run fault `changed the place or the win while away` is already asserted null; the all-seeds test now asserts one absence and share lost above 0.02 on seeds 1 to 5 |
| BH: awkward cases (win at start, endOfSlice, move-on delay above 0) | low | rejected | `longAbsence` has delay 0 and leaves in region 1 location 1; a start that holds a win leaves at once by design |
| BH: nested ternary | low | rejected | cosmetic |
| BH: #64 item 8 vs #65 question 2 | false | rejected | the entry named the open question; the owner answered it on #65 |
| BH: duplicated figures | low | rejected | rounded figures with their source named; 0.005 to 0.006 is the old range |
| BH: spec untracked | medium | patch | committed |
| BH: no report version note | false | rejected | report shape is unchanged (`offline` section as before); the per-PR golden is unchanged |
| EC: held win with an early stop leaves Move on held | low | rejected | an early stop already fails the run; the decision loop never reaches the policy with a win held (probe: a policy that stops once a win is held still takes the absence) |
| EC: departure is at the end of the step, not the win | low | patch | comment reworded; the run test pins `leftAtSec` to the win time to 6 places |
| EC: win never reached, silently no absence | medium | patch | the all-seeds test asserts one absence per seed |
| EC: `start` already holds a win | low | rejected | leaves at once by the rule as recorded; only tests use `start` |
| EC: `sessionSeconds` "not read" but validated | low | patch | comment says validated but unused |
| VG: two survivors | none | equivalent | drain order and a skipped sample, not claimed |
