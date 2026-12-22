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
- Fix: `src/core/rival/rival.ts` `shareOf` returns `1 / (1 + rival / yours)`, each step of which rounds monotonically; zero or negative `yours` returns 0 first (the library's division by zero returns zero). The settle is unchanged, so there is no clamp to hide a real rise.
- Tests: pinned counterexample in `src/core/offline/settle.test.ts` and `src/core/rival/rival.test.ts`, plus a shareOf property (rival grows, share does not rise). All four failed before the fix.
- The share moves by an ulp in places, which moves the harness's figures in the last digits (stage times by under a microsecond) and a few bot decision counts; the golden `tests/fixtures/reports/phase1.json` is regenerated with the documented command. No balance value, target or tolerance changed; every target still passes.
- Review (Blind Hunter, independent subagent): architecture 8 line for `core.rival.share` was stale (fixed); golden wording corrected; edge cases (yours 0, no rival, both 0) are already pinned in `rival.test.ts`; share's monotonicity in `yours` (purchases) is not covered by A-1 and is deferred.
- Closed the A-1 flake entry in `deferred-work.md` and sprint-status retro item 45.
