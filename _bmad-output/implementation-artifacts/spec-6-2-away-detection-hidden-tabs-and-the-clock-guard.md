---
title: 'Story 6.2: Away detection, hidden tabs and the clock guard'
type: 'feature'
created: '2026-12-22'
baseline_commit: '27fd615a94a4cfba420ba65cbe7663f625829bf3'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** An open tab must keep earning in full and a closed or sleeping game must earn the offline rate, and a player must not be able to mint offline time by editing the clock. Serves FR24, FR28, G1 (epics.md, Story 6.2; ASVS 2.2.1, 2.3.2). Balance-affecting.

**Approach:** One wake-up path in the runtime reads the wall clock through a pure `core.clockGuard`: a wall gap within `BACKGROUND_MAX_GAP_SECONDS` steps the monotonic gap at full rate; a larger one runs `core.settleOffline`. `highWater` is held by the runtime, never decreases, is ignored past `CLOCK_JUMP_MAX_DAYS`, and is stamped on hidden and `pagehide`. The debug panel's offline skip calls the settle.

## Boundaries & Constraints

**Always:** Live stepping uses the monotonic clock only. A settle replaces stepping for its wake-up. `highWater` never decreases. A wall reading that is not finite credits nothing (ASVS 2.2.1). Config keys `WELCOME_BACK_MIN_SECONDS` (60) and `CLOCK_JUMP_MAX_DAYS` (365) come through the config schema. Events are paused while hidden (`attention` false).

**Never:** The welcome-back screen or claim (6.3, Epic 10), the boost (6.4), Night Shift (6.5), harness profiles (6.6), wiring `highWater` into a real save load or autosave (7.2, owner decision OD3), customers (Epic 8), enabling Reset highWater, any dependency, any change to `.github/workflows/`, targets, `TOLERANCE` or formulas.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Open tab | wall gap at most the limit, visible or hidden | monotonic gap stepped at full rate; nothing settled | N/A |
| Away | wall gap above the limit | `settleOffline(wallGap)`; monotonic gap dropped; summary offered if credited at least the minimum | a failed settle halts and rethrows |
| Load | `highWater` given, first start | gap since it settled whatever its length | non-finite `highWater` refused |
| Backwards clock | wall before `highWater` | away 0; `highWater` unchanged | N/A |
| Far jump | wall more than `CLOCK_JUMP_MAX_DAYS` ahead | ignored; `highWater` unchanged | N/A |
| Bad reading | NaN or infinite wall | ignored, loop carries on | N/A |
| Hidden or `pagehide` | wall moved since the last wake | wake first, then `highWater` stamped | N/A |
| Start in a background tab | `Lifecycle.isHidden()` true | 1 s timer, attention off | N/A |
| Debug offline skip | seconds 0 to 1e6 | `settleOffline(seconds)` after the usual catch-up; the skip itself moves no clock and not `highWater` | out of range refused |

</frozen-after-approval>

## Code Map

- `src/core/offline/guard.ts` (new) -- `createClockGuard`: `read`, `isAway`, `offersWelcomeBack`; `core.clockGuard`.
- `src/runtime/runtime.ts` -- `catchUp` (every wake path), `settleAway`, `stamp`, `getHighWater`, `onWelcomeBack`, `highWater` dependency, hidden-at-start, offline debug skip.
- `src/core/ports/lifecycle.ts`, `src/platform/{web,memory}/lifecycle.ts` -- `isHidden()`.
- `src/core/config/schema.ts`, `fixture.ts`, `src/data/balance.ts` -- the two keys.
- `src/debug/DebugPanel.tsx` -- the mode radios are live; Offline enabled.
- Tests: `src/core/offline/guard.test.ts`, `src/app/wakeup.test.ts`, `src/app/debug.test.ts`, `tests/e2e/debug.spec.ts`.

## Tasks & Acceptance

**Execution:**
- [x] Config keys, port query and clock guard with their tests, seen failing first -- the pure rules
- [x] `src/app/wakeup.test.ts` then `runtime.ts` -- wake-up, load, guard, stamps, hour replay
- [x] Debug panel and hooks, unit and e2e -- the option disabled in Story 3.3
- [x] `deferred-work.md`, `game-architecture.md` 7.2, golden report (config hash only) -- same-PR docs rule

**Acceptance Criteria:** the nine criteria of Story 6.2 in `epics.md`; the PR carries the mapping to tests.

## Implementation Notes

Owner-to-confirm assumptions (the epic is silent; simplest reading taken):
1. `highWater` lives in the runtime, not in `GameState` (it is a save envelope field, architecture 9.1). It is `null` until the first wall reading on a new game.
2. `highWater` moves to the wall reading on every wake-up, not only on hidden and `pagehide`; otherwise a throttled hidden tab would look away after two minutes. Hidden and `pagehide` additionally wake first, so an absence found there is settled before the stamp.
3. A reading more than `CLOCK_JUMP_MAX_DAYS` ahead is ignored for as long as it stays ahead, so a player away longer than that gets nothing (deferred-work, owner decision).
4. A restart of one runtime (`stop` then `start`) only stamps `highWater` and drops the stopped gap, as Story 1.7 did; only a loaded `highWater` is settled, and only at the first start.
5. The offline debug skip offers a welcome-back summary like a real absence; the skip itself moves neither clock nor `highWater` (the catch-up before it is an ordinary wake).
6. The golden report is regenerated for the config hash alone (two new keys); every pacing figure is identical.
7. The old runtime test pinning that the wall clock is never read was reworded: the guard reads it now. A backwards or far edit still moves nothing.
8. `onWelcomeBack(listener)` is the offer; 6.3 may replace it with a store field.

Failure paths (`docs/standards/failure-paths.md`): a throwing welcome-back listener is reported, other listeners still run; a failed settle rebuilds the rng from the state, halts and rethrows; stop then start drops the gap and a loaded `highWater` is settled once; non-finite wall readings are ignored and a non-finite `highWater` is refused; a settle with `pending` above 0 finishes it first. Not applicable: a failed mid-loop step (no loop).

## Review Triage Log

Three reviewer subagents ran (general-purpose, sonnet, high): blind hunter, edge-case hunter, verification-gap. The spec stays `in-review`; the `done` status commit follows the owner-facing review (AGENTS.md).

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| Failed settle not pinned to leave highWater unmoved | medium | patch | Assertion added to the settle-failure test. |
| Load path untested for a save older than `CLOCK_JUMP_MAX_DAYS` | medium | patch | Test added: nothing credited, `highWater` kept. |
| A dispatch before the first start moves highWater and swallows a loaded gap | medium | patch | `catchUp` leaves highWater alone while a load is pending; test added and seen failing without the line. |
| "Reaches the minimum exactly" test compared two constants | low | patch | Rewritten with a cap equal to the minimum and one second above it. |
| Zero credited seconds offered with a minimum of 0 | low | patch | `offersWelcomeBack` requires more than 0; tested. |
| Welcome-back listener added after `start()` misses a load-time summary | low | patch | Documented on the type: subscribe before `start()`. |
| Forward-edit boundary (limit minus one, limit) not pinned | low | patch | Trade-off test added. |
| Debug skip claimed to move no clock though `debugChange` catches up first | low | patch | Wording says the skip itself; the catch-up is an ordinary wake. |
| Architecture 8.3 not updated for the permanent bound | low | patch | "As built" bullet added. |
| Permanent jump bound: no production re-anchor, Reset highWater is dev-only | medium | defer | Architecture 8.3 says "ignored"; owner decision entry in `deferred-work.md`. |
| Wall clock moved back before a long sleep steps the monotonic gap at full rate | medium | defer | Architecture 7.2 table says so; owner decision entry. |
| First wall reading of a new game far from true time pins highWater | low | defer | Folded into the permanent-bound entry. |
| `clock.wallNow()` throwing in `start()` or `catchUp` does not halt | low | none | The web clock is `Date.now`, which cannot throw; a fix adds a branch for an unreachable case. |
| Queued offers not flushed when a later step throws | low | none | The runtime has halted; a fix adds a branch with no defined recovery. |
| `stamp()` throwing in the pagehide handler escapes | low | none | The hidden and visible handlers behave the same since Story 1.7. |
| `settleAway` zeroes `accMs` on a debug skip, losing sub-tick time | false | none | `debugChange` runs `catchUp(exact)` first, which clears `accMs`. |
| e2e thresholds (cash 100, time 60 s) are brittle | low | none | The margins are wide (income is about 1e3 per s at level 10; 60 s against probes milliseconds apart). |
| `WELCOME_BACK_MIN_SECONDS` has no cross-key validation | low | none | Adds a rule between keys for a placeholder; the key is inert on wake-up only because the shipped limit exceeds it. |
| Phase1.json and the spec missing from the diff | false | none | Left out on purpose: the golden is a regenerated snapshot and the spec goes only to the edge-case layer. |
