---
title: 'Keep share from rising on an offline settle (A-1)'
type: 'bugfix'
created: '2026-12-22'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** An offline settle can raise share by one ulp: with 1260 `bun-tray` owned, no win and 22617.768424810703 s away, `shareBefore` is 0.9999999999999999 and `shareAfter` is 1. Owner decision A-1 says an absence never raises share, and the "never raises share (A-1, property)" test fails intermittently on every branch.

**Approach:** Reproduce with the recorded counterexample as a fixed regression case, then fix `shareOf` so share is monotone in the rival's income in floating point. Owner approved the fix on 2026-12-22.

</frozen-after-approval>

## Implementation Notes

- Root cause: `shareOf` computed `yours / (yours + rival)` with the big-number library, whose division multiplies by a rounded reciprocal. With income 1.022260686352241e19, a rival of 26.44 and 100 give 0.9999999999999999 and 1: `yours / total` is not monotone in the rival.
- Fix: `src/core/rival/rival.ts` `shareOf` returns `1 / (1 + rival / yours)`, each step of which rounds monotonically; zero or negative `yours` returns 0 first (the library's division by zero returns zero), and a non-positive rival returns 1. The settle is unchanged, so there is no clamp to hide a real rise.
- Tests: pinned counterexample in `src/core/offline/settle.test.ts` and `src/core/rival/rival.test.ts`, plus a shareOf property (rival grows, share does not rise). All four failed before the fix.
- Effect on the harness: share moves by an ulp in places, and that is not confined to the last digit. In the regenerated golden `tests/fixtures/reports/phase1.json` (seed 2, `active` and `baseline`, entries 6 and 11) first-region-complete and stage 1.3 move by about 0.14 s and 0.12 s, and a sample at t about 58 s moves by 0.74 s with its cash 11.8% different; idle stage times move by up to 2.09e-6 s; seven decision counts change (idle seed 2: 3266 to 3236); click and dominance figures move. Cause traced for seed 2 `active`: the purchases are identical until t about 1280.6 s; a clock drift of about 7e-13 s (first visible as a last-digit difference in a click window at t about 695 s) moves a rival event's expiry across a 0.25 s event slice, so one click batch is split differently and later timing shifts. It is not a payback tie. No balance value, target, tolerance, `stageStatus` or verdict changed; every target still passes.
- Review: bmad-build's single Blind Hunter subagent, then a four-reviewer review of the PR (`review_loop_iteration` records the build loop only). Findings were applied: stale architecture wording, a negative rival now reads as no rival (share 1), `won` dropped from the pinned case, and share monotone in income is covered by a property in `rival.test.ts`, so nothing is deferred.
- Closed the A-1 flake entry in `deferred-work.md` and sprint-status retro item 45. This is a fix PR, so the story-PR status-commit rule does not apply; the spec is `done` from the start.
