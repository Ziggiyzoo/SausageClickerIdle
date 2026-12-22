---
title: 'Story 6.1: Offline settle in closed form'
type: 'feature'
created: '2026-12-22'
baseline_commit: '2e4f9209dec33a810b1676159275a0835d4e840e'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 1
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A player who leaves earns nothing and the rival stands still. Serves FR22, FR23, G1 (epics.md, Story 6.1; ASVS 2.3.2). Balance-affecting; the first story of Epic 6. It also closes the deferred-work entry owned by this story: the settle must credit Shares and `sharesEarned` as it credits Cash.

**Approach:** `core.settleOffline(state, awaySeconds)` returns `{ state, summary }` in constant time with no RNG. `credited = min(away, cap)`; Cash and Shares rise by their per-second rate times `offlineRate` times `credited`. `offlineRate` and the cap in seconds join `Derived` from `OFFLINE_RATE` and `OFFLINE_CAP_HOURS`. The rival advances by `RIVAL_OFFLINE_RATE x awaySeconds` by moving `arrivedAt` back; share is evaluated once.

## Boundaries & Constraints

**Always:** No purchase, no win check, no customer or event spawn, no click or RNG use, `location`, `region` and `win` kept (A-1). A won location stays won and the credited seconds count towards time held (A-6). An active timed effect applies as a `(duration, multiplier)` segment. `shareAfter <= shareBefore`. Bad input (NaN, negative, infinite, non-number) throws `StateError`. The equivalence reference is a second core with `RIVAL_GROWTH x RIVAL_OFFLINE_RATE`, stepping the whole absence in one call; no production hook exists for it.

**Never:** Away detection, clock guard or runtime wiring (6.2), the welcome-back claim (6.3), the before-you-go boost (6.4), Night Shift (6.5), harness profiles (6.6), save-load wiring (7.2, OD3), any dependency, any change to `.github/workflows/`, targets, `TOLERANCE` or formulas.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Short absence | away under the cap | credited = away, `capped` false, Cash and Shares up by rate x offlineRate x away | N/A |
| Long absence | away over the cap | credited = cap, `capped` true, rival still moves by 0.1 x the whole away | N/A |
| Zero | away 0 | state values unchanged, summary of zeros | N/A |
| Won location | `win` set | still set, `heldSince` moved back by credited, nothing conquered or moved on | N/A |
| Timed effect | `yours` event with time left | income segment at the multiplier for the time left, then 1; event dropped after | N/A |
| Rival event | `rival` event with time left | no cash change; dropped; share read from the curve alone | N/A |
| Shares | conquered records | `shares` and `sharesEarned` both rise by sharesPerSecond x rate x credited | N/A |
| Bad away | NaN, negative, infinite, string | refused | `StateError` |
| Pending time | `pending` above 0 | `pending`, `time` and boundaries (bar rival events) untouched | N/A |

</frozen-after-approval>

## Code Map

- `src/core/offline/settle.ts` (new) -- `createSettle(config, derive, rival)`; the closed form.
- `src/core/state/derive.ts`, `types.ts` -- add `offlineRate` and `offlineCapSeconds` to `Derived` (constant per config today; Night Shift, boost and twist fold in later).
- `src/core/index.ts` -- add `settleOffline` to `Core`, export `OfflineSummary`.
- `src/core/rival/rival.ts` -- `income`, `share` read `state.time - state.arrivedAt`; reuse, do not change. `rival/win.ts` never runs from settle.
- `src/core/state/moveon.ts`, `state.ts` -- `EVENT_BOUNDARY_KINDS` and `bumpRevision` for dropping the event.
- `src/core/state/step.ts` -- reference for the equivalence test (attention off, no boundaries).
- `src/data/balance.ts` -- `OFFLINE_RATE` 0.5, `OFFLINE_CAP_HOURS` 8, `RIVAL_OFFLINE_RATE` 0.1; unchanged unless a harness target fails (OD4).
- `_bmad-output/planning-artifacts/game-architecture.md` §8, `deferred-work.md` (close the Story 5.3 entry), `docs/standards/testing.md` only if the harness paragraph needs it.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/offline/settle.test.ts` -- tests first for every AC and matrix row, seen failing -- ATDD
- [x] `src/core/state/types.ts`, `derive.ts` -- `offlineRate`, `offlineCapSeconds` -- config through derive
- [x] `src/core/offline/settle.ts`, `src/core/index.ts` -- the settle and its core entry -- the story
- [x] `deferred-work.md`, `game-architecture.md` -- close the entry, record the decisions -- same-PR docs rule

**Acceptance Criteria:**
- Given an absence, when settled, then `credited = min(away, cap)` and Cash and Shares rise by rate x `offlineRate` x credited, dividends counted in income, with both figures read through `derive`.
- Given the reference core and the same absence in one `step` (purchases off, attention off), when compared, then Cash (over credited seconds, scaled by the rate) and share agree within 1e-9 relative.
- Given any absence, when settled, then `rivalDt = RIVAL_OFFLINE_RATE x away`, share is evaluated once, `shareAfter <= shareBefore` and `region`, `location`, `win` are unchanged.
- Given an 8 h absence, when timed, then it completes in under 1 s; given the settle, then no RNG state moves.
- Given the result, then `summary` carries `awaySeconds`, `creditedSeconds`, `cashEarned`, `sharesEarned`, `capped`, `rate`, `shareBefore`, `shareAfter`.

## Implementation Notes

Files: `src/core/offline/settle.ts` (new), `settle.test.ts`, `src/sim/offline-benchmark.test.ts` (the 8 h budget lives in `sim` because core may not read a clock), `Derived.offlineRate` and `offlineCapSeconds` (`types.ts`, `derive.ts`), `Core.settleOffline` (`index.ts`). The harness report is identical before and after (no profile calls the settle until Story 6.6).

Owner-to-confirm assumptions (the epic is silent; simplest reading taken):
1. A running rival event is applied as a segment and then dropped with its boundaries (no events run offline; sim time does not move, so keeping it would replay it).
2. `shareBefore` and `shareAfter` are both measured without the running event, so `shareAfter <= shareBefore` holds for any event.
3. The rival moves by shifting `arrivedAt` back, and dominance time by shifting `win.heldSince` back by the credited seconds (A-6); `time` stays put.
4. `pending` and non-event boundaries are left for `step`; the settle revision bumps once.
5. "Total-earned counters advance" (architecture 8.1) covers `sharesEarned` only; no cash-total counter exists until Epic 8.
6. Bad input (NaN, negative, infinite, non-number, or an absence the rival clock cannot hold) throws `StateError`, like `step`.
7. The runtime's debug `skip(..., 'offline')` still throws; wiring is Story 6.2.

## Review Triage Log

Three reviewer subagents ran (general-purpose, sonnet, high): blind hunter, edge-case hunter, verification-gap. The spec stays `in-review`; the `done` status commit follows the owner-facing review (AGENTS.md).

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| Settle derives with an empty entitlement set | low | defer | Same as `step` and `checkWin`; no entitlement changes offline figures yet. Deferred to story 6.5. |
| `SECONDS_PER_HOUR` exported and wedged under `DeriveHooks`' comment | low | patch | Made private and moved above the comment. |
| `shareBefore` excludes a running event, so it can differ from the share last shown | medium | defer | Owner-to-confirm 2; Story 6.3 shows it. |
| Event-with-no-time-left test promised two cases, checked one | low | patch | Test now covers `endsAt` equal to and below `time`. |
| Equivalence reference shifts `arrivedAt` | false | none | Architecture §8.1 "As built" states it; the shift is exact arithmetic (growth x rate x t0/rate). |
| Benchmark asserts `capped` false and a wall-clock budget | low | patch | `capped` assertion dropped (it would break on an OD4 retune of the cap); the 1 s budget is the AC. |
| Spec status and sprint-status disagree | low | patch | Sprint key set to `review` by the sync. |
| Non-finite config-derived rate or cap | false | none | Config validation rejects non-finite and out-of-range values; the later folds are those stories' to guard. |
| Dropped event chain has no re-arm test | low | patch | Test: step with attention on after the settle schedules `eventStart`. |
| AC numbers in test titles do not match the spec | low | patch | Titles say "Story 6.1"; the AC mapping is in the PR. |
| NaN `endsAt` or multiplier on an event | false | none | The event is never saved, so only a hand-built state can carry it; `derive` already yields NaN there. |
| `endOfSlice` should earn nothing | false | none | `step` keeps earning in the final location; the settle is the same game. |
| Zero-length settle drops the running event | medium | patch | Zero returns the state unchanged; tested with an event running. |
| `pending` above 0 is not added to the event's time left | low | none | Rejected: needs a branch for a state `step` will drain first; pending is kept as is (matrix row). |
| `heldSince` moved before arrival | false | none | A-6 counts credited seconds as held; dominance clamps held time. |
| Settling the same interval twice double-credits | medium | defer | Story 6.2's wake-up must call once per absence. |
| "Share evaluated once" read as one call | false | none | AC means the closed form, not a stepped loop. |
