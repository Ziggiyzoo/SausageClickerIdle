---
title: 'Close the harness test gaps from the pre-Epic-8 TEA review (items 52b, 46, 37) and the runtime-split wake flake'
type: 'bugfix'
created: '2026-12-23'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '3c24a89'
context:
  - '{project-root}/.orchestrator/reports/pre8-tea-review.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The pre-Epic-8 TEA review (owner decision Q12) found four test gaps in the harness: `sim compare` ignores the `offline` section (item 52b); no test drives a `longAbsence` absence through the runtime's wake-up, bounds the month settle in time, or pins that `nightShift` wins over a repeating absence in `nightShiftPattern` (item 46); item 37 (harness guards) is done in code but still open; and `runtime-split.test.ts` "arms one frame, not two..." fails about 2 runs in 40 under load.

**Approach:** Add the missing tests, red first where they add a capability (52b) and mutation-checked where they pin existing behaviour. `compare` gains offline rows. Find the flake's root cause; a test bug is fixed without loosening its assertion, a runtime nondeterminism is a bug and gets a reproducing test first. Item 37 gets no code: its evidence is recorded and the item closed. Prose and status only for the rest.

## Boundaries & Constraints

**Always:** `compare` stays information only and a per-PR pair (no `offline` on either side) gains no row. No `src/core` or `src/runtime` change unless the wake-up test finds a divergence. No golden, `SCHEMA_VERSION` or config change.

**Never:** Loosen a bound, tolerance or assertion; add a dependency; edit `.github/workflows/`.

</frozen-after-approval>

## Code Map

- `src/sim/compare.ts` `metrics`, new `offlineFigures` -- reads `Report.offline` (`OfflineStats`, `src/sim/types.ts`) defensively; Big strings through `decodeBig`/`toNumber` as `endShares` does.
- `src/sim/compare.test.ts` -- new `describe('the offline section ...')`.
- `src/sim/offline-benchmark.test.ts` -- month time bound beside the 8 hour one and the call-count test.
- `src/sim/night-shift-policy.test.ts`, `src/sim/profiles.ts` `nightShiftPattern` -- precedence test.
- `src/app/offline-wakeup-path.test.ts` (new) -- spies on `core.applyResult` and `settleOffline` while `runOne` plays `PROFILES.longAbsence`, then replays the absence through `createRuntime` on the memory platform.
- `src/app/runtime-split.test.ts`, `src/runtime/wake-up.ts` `onFrame`/`onTimer` -- the flaky test and the guards it pins.
- `src/sim/targets.ts`, `src/sim/cli.ts` `partnerOf` -- item 37's code (commit 8907319), not changed.

## Tasks & Acceptance

**Execution:**
- [x] `src/sim/compare.test.ts` -- seven tests in the red commit, eight after review, naming rows that did not exist -- 52b
- [x] `src/sim/compare.ts` -- eight `offline ...` rows when either side has the section -- 52b
- [x] `src/sim/offline-benchmark.test.ts` -- month bound, 2 ms best of nine -- 46 part 2
- [x] `src/sim/night-shift-policy.test.ts` -- explicit pattern beats a repeating absence -- 46 part 3
- [x] `src/app/offline-wakeup-path.test.ts` -- wake-up route equals the driver's direct settle -- 46 part 1
- [x] `src/app/runtime-split.test.ts` -- toggling subscribers act once; assert no reported error -- flake
- [x] spec, `deferred-work.md`, architecture 13.5, `testing.md`, `sprint-status.yaml` -- records and the status commit -- 52b, 46, 37

**Acceptance Criteria:**
- Given two reports whose `offline` sections differ, when compared, then each differing total shows as a row with its change; given none, then no `offline` row; given one side only, a hollow section or a Big past double range, then n/a and no crash.
- Given a 30 day absence, when settled, then the best of nine runs is under 2 ms, and a per-second loop of at least `Math.sqrt` weight in `settle.ts` fails that test; cheaper arithmetic and a loop over the credited seconds (8 h cap) are invisible to it, and the call-count test (every `bigOps` function plus `derive`, equal for 1 h, 8 h and 30 days) is the deterministic guard.
- Given a profile with both `nightShift` and a repeating absence, then `nightShiftPattern` returns the `nightShift`; the swapped-operand mutant fails it.
- Given `longAbsence` seed 1 at its first win, when the absence goes down the runtime's wake-up (claim, hide, +72 h, show, Move on, x2 claim), then the offered summary and the resulting state equal the driver's.
- Given the runtime-split wake tests, when run 100 times under 8-way load, then none fails.

## Implementation Notes

- 52b: rows are named `offline absences`, `offline away (s)`, `offline share lost`, `offline cash earned away`, `offline boost cash`, `offline welcome bonus (x2)` and `offline region complete, wall (s)` / `game (s)`. `parseReports` is not changed: a hollow `offline` reads as n/a, so a wrong file is a row of n/a, not a crash. The red commit's one fixture (`'0'`) was not a valid Big encoding (`0e0` is); the green commit fixes the fixture, the rows were the cause of the red.
- 46 part 2 (owner brief: never a loose bound): the TEA review expected a 1 s bound to be too loose for plain-number loops. Measured: closed form about 0.25 ms; a bare `acc += Math.sqrt(i)` loop over 2.6 M seconds adds about 5 ms. A 5 ms bound passed that mutant in 2 of 3 runs, so the bound is 2 ms on the best of nine runs (a scheduler pause hits one run, not nine). The 8 hour test keeps D14's 1 s. A loop over the credited seconds (capped to 8 h) is invisible to any time bound; the call-count test guards it.
- 46 part 1: no divergence between the two routes (summary and state equal; `revision` and the undrained outbox are normalised, as the runtime drains the outbox and applies `setAttention` itself). The harness moves on before it claims the x2, so the test does the same. Mutants killed: wall gap minus one, dropping the welcome-back offer, an extra stepped second in the highWater credit. Dropping the hide's `setAttention` does not change the outcome here (`settleOffline` drops the event either way); other tests kill it.
- Item 37: closed in code by commit 8907319 (TEA review section 6, both guards mutation-confirmed: disabling the non-exit guard fails 8 tests in `targets.test.ts` and `cli.test.ts`, disabling the partner guard fails 2 in `cli.test.ts`). The held income-curve check was decided against (OD3, 2026-12-21, `testing.md`); `--phase-exit` in CI stays off (OD4(d)), a workflow change for the owner. No code here.
- Flake root cause: the test's subscriber hid and showed the page on every publish; each of those dispatches `setAttention`, which publishes and calls the subscriber again, so it recursed (about 800 calls) until a `RangeError` (stack overflow) that the store's listener catch swallowed. If the overflow landed after a hide, a timer was left armed (`timers.pending()` 1); after a show, a frame. Which one depends on the stack depth reached, which varies with JIT state and load. Reproduced deterministically by running the scenario after burning a varying number of stack frames: a few starting depths in 120 end with a timer armed (even call counts). A test bug, not a runtime fault: no real clock, random source or promise is involved. The second toggling test had the same shape and is fixed too. No runtime re-entrancy guard added: a subscriber that toggles visibility on every publish would loop in any implementation.

## Review Triage Log

Build's own review (bmad-build step 4): three context-free sonnet subagents at high effort ran as separate reviewers, Blind Hunter, Edge Case Hunter and Verification Gap (this skill has no Acceptance Auditor layer). It is not the independent `bmad-code-review` pass, which the next stage runs. Findings and dispositions:

- The `offline absences` row was only tested with zero absences, so a constant 0 survived (Verification Gap, Blind Hunter): medium, real. Patched: a test with 1 and 3 absences; the constant-0 mutant now fails it.
- The `reportError` assertion cannot catch the recursion it guards (Blind Hunter): false. The store's listener catch calls `reportError`, and a probe showed it receiving the `RangeError`, so the assertion would have failed on the old test.
- The 2 ms bound depends on the machine (all three): medium, accepted. Measured 0.25 ms against 5 ms for the cheapest loop, best of nine; the first CI run is the check on a slower runner. Raising it past about 4 ms would stop catching the plain-number loop, so it is not loosened; owner-to-confirm in the PR.
- `driveDirect()` ran at collection time (Blind, Edge): low, real. Patched to `beforeAll` with a 60 s timeout.
- The toggling tests would hold vacuously if the subscriber never ran (Edge): low, real. Patched: both assert `toggled`.
- Comments restating the code in `offline-wakeup-path.test.ts` (Blind, Edge): low, real. Patched, two removed.
- The precedence test bundled three assertions (Blind): low, real. Patched into two tests; the swapped-operand mutant fails the first.
- The spec said "architecture 13.6" but the sentence is in 13.5 (Blind): low, real. Spec corrected.
- Tasks ticked before the status commit and an empty log (Blind): by design; the status commit follows this review and this log is the record.
- Item 37 has no record in the diff (Blind): false. The spec's Implementation Notes record the evidence and the status commit closes the item.
- The residual gap (a loop over the credited seconds) sits in a `resolved:` line (Blind): low, rejected. It is a known limit with its guard named, not an open defect.
- `mixed` is not driven through the wake-up (Blind): rejected. The item names one `longAbsence` absence.
- `before` is captured on a refused claim; the x2 claimed before Move on would run the region out (Edge): low, rejected. The test asserts a boost in the summary, so a refusal fails loudly, and the shipped profile claims after Move on.
- `Direct` field comments restate the fields (Edge): low, real. Patched.

Independent review (`bmad-code-review`, PR #84): four reviewer layers ran as separate sonnet subagents at high effort: Blind Hunter, Edge Case Hunter, Verification Gap and Acceptance Auditor, plus 13 mutants. Acceptance Auditor verdict: the acceptance criteria are met and no finding is high; the review report states no further verdict wording, and its two criteria findings (1 and 9) were wording overclaims, patched. Findings and dispositions:

1. Medium, patched: the 2 ms test catches only a loop of at least `Math.sqrt` weight, so its title, the spec criterion and the deferred line overclaimed. Reworded all four; the bound stays, and is not raised or deleted.
2. Medium, patched: the call-count test spied only `add`, `mul` and `fromNumber`. It now spies every function export of `core/big` plus `derive`, equal for 1 h, 8 h and 30 days. A `gt` loop over the credited seconds passed the old test and fails the new one.
3. Low, patched: the file header called the 30 day check wide-margin; it now says the 1 s and 8 hour checks are and the 2 ms check is deliberately tight.
4. Low, deferred (`owner: unassigned`): flake risk of the 2 ms bound on Windows or a loaded runner, fallback decided (call-count alone, never above about 4 ms), also stated in the test comment.
5. Low, patched: the top-level `vi.setConfig({ testTimeout })` in `offline-wakeup-path.test.ts` removed.
6. Low, patched: the wake-up test compares the whole summary with `toEqual`, so `sharesEarned` and `rate` are covered; a mutant on each fails it.
7. Low, patched: the `driveDirect` comment keeps only the stop signal.
8. Low, patched: the comment moved beside the deliberate `offline` cast in `compare.ts`.
9. Low, patched: "seven in the red commit, eight after review".
10. Low, PR text: item 37 closed on OD4(d) with the `--phase-exit` switch-on date left to the owner; item 46 replays one captured absence, not a whole profile run.
11. Low, dismissed: the toggled latch in `runtime-split.test.ts` does not weaken it; the root cause holds and the mutants fail it.
12. Low, deferred (`owner: unassigned`): the store's listener catch routes a subscriber stack overflow only to `reportError`.
13. Low, patched: a table test for a non-record, a `wallSeconds`-only and a string `playSeconds` `regionComplete` asserts n/a on the broken side only; two mutants fail it.
14. Low, deferred (`owner: unassigned`): no compare test on a real `longAbsence` report and no CLI test of `sim compare` on nightly files.
15. Info, dismissed: the `absences` row compares the length only, as designed.
16. Info, deferred (`owner: unassigned`): the build's follow-ups (other stage times, `counterSeconds`, `stats.formulas`, `mixed` through the wake-up).

Owner-to-confirm items: the 2 ms bound (kept, per the owner's "go with the recommended answer"); item 37 closed on OD4(d); item 46 read narrowly (one captured absence), with a deferred entry for the whole-profile run.

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit`, `npm run test:e2e`, `make integration` -- expected: pass, golden unmoved
- `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5` and `npm run sim:nightly` -- expected: pass (harness touched)
