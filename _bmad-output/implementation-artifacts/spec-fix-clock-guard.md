---
title: 'Clock guard: re-anchor far readings and stop the set-back double count'
type: 'bugfix'
created: '2026-12-22'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/game-architecture.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The clock guard ignores, for good, a wall-clock reading more than `CLOCK_JUMP_MAX_DAYS` from `highWater`. A player back after more than a year, a save older than that, or a clock that read far in the future and was then corrected therefore earns no offline credit again. A wall clock set back and then corrected also credits twice: the interval is played live at full rate while the clock reads behind, and the same interval is settled offline again once the clock passes `highWater`. (Epic 6 retro F11, action item 8.)

**Approach:** Build the owner's decisions of 2026-12-22, recorded in architecture §8.3 "Decided" points 1 and 2 and ADR-9.
1. A finite reading more than `CLOCK_JUMP_MAX_DAYS` from `highWater`, ahead or behind, re-anchors `highWater` to the reading and credits nothing. This applies on both the wake-up path and the load path.
2. The runtime keeps the monotonic seconds it has stepped live since `highWater` last moved. Those seconds are taken off the wall gap before `isAway`, and the count resets whenever `highWater` moves.

Point 3 (the sleep case) waits for a measurement on the target browsers. Point 4 (forward edits) is accepted and needs no code.

</frozen-after-approval>

## Implementation Notes

- Decisions are recorded in architecture §8.3 "Decided" and ADR-9. Inputs were the `deferred-work.md` entries owned by `fix clock-guard (before story 7.2)`; they are now `resolved:`.
- P0-23 ("highWater never decreases") is narrowed on purpose. `highWater` now never decreases except by a backward re-anchor of more than `CLOCK_JUMP_MAX_DAYS`. The property test and `test-design-qa.md` change to say so.
- Boundary choice: a reading exactly `CLOCK_JUMP_MAX_DAYS` behind keeps `highWater`, matching the existing rule that exactly that far ahead is accepted. Only "more than" re-anchors.
- Files: `src/core/offline/guard.ts` (`read` takes `steppedSeconds`; re-anchor both ways), `src/runtime/runtime.ts` (`steppedSinceAnchorMs`, `moveHighWater`), `src/core/offline/guard.test.ts`, `src/app/wakeup.test.ts`; docs in architecture 7.2 and 8.3, `test-design-qa.md` (P0-22 to P0-24), `test-design-architecture.md` (R-05), `deferred-work.md`.
- Time run live before a loaded game's first `start()` counts too, so `wakeup.test.ts` "leaves the loaded gap for start()" now credits 300 s, not 301 s: the same rule, applied on the load path.
- Surprise: a test meant to show the count surviving a failed settle cannot work, because `start()` after a halt adopts the wall clock and drops the absence (a known, accepted Epic 6 retro item for Story 7.2). The test was dropped, not weakened.

## Review Triage Log

Blind Hunter (one layer, the one-shot route's only reviewer):

- Load path still says "whatever its length" (architecture 7.2 table and bullet, P0-24) — medium, real: stale against ADR-9. Patched.
- 7.2 and 8.3 add an amendment instead of restating the rule (signature, old rule leading, pseudocode) — low, real. Patched: the rules now read as built.
- The Story 7.2 load entry tells the loader to reject far `highWater` values — medium, real: contradicts the re-anchor. Patched with an amendment line on that entry.
- The live count is not saved, so set back, play, save, correct and reload still double counts — medium, real, not caused by this change (no save exists yet). Deferred, owner story 7.2.
- The property never varies `steppedSeconds` — low, real. Patched: a property over readings near `highWater`, seen failing on the old code.
- The re-anchor tests do not show that nothing is settled or that the rival stays put — low, real. Patched: a wrapped `settleOffline` is never called on either path, and `arrivedAt` is unchanged on load.
- The counter comment's invariant is wrong (it also grows on equal or non-finite readings, and counts carried time) — low, real. Patched the comment. Counting carried `accMs` is correct: that time is stepped on the next wake.
- No test for a NaN wall clock that recovers — low, real. Patched: a test, seen failing on the old code.
- The spec lacks Code Map, I/O matrix and acceptance sections — false: the one-shot route drops them by design. The criterion-to-test mapping goes in the PR.
- The spec cites a deferred owner that no longer exists — low, real. Patched the wording.
- R-05 and P0-22 still describe the old behaviour — low, real. Patched.
