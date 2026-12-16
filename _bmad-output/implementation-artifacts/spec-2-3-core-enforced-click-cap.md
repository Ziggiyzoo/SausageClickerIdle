---
title: 'Story 2.3: Core-enforced click cap'
type: 'feature'
created: '2026-12-16'
baseline_commit: '22d5da126eabb93caa1d279f0e609ec40074afd0'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Every click counts, so auto-clickers and held keys distort balance and achievements. Serves FR6, AR8, NFR7; ASVS 2.3.2, 2.4.1 (epics.md, Story 2.3).

**Approach:** A token bucket on simulation time gates `click`: refill `CLICK_CAP * clickCapMultiplier` per second up to `CLICK_BURST`, one token per counted click. A click with no token leaves the state identical. `clickBatch` resolves through the same bucket. The runtime already steps to now before `dispatch`, so held keys are capped by simulation time.

## Boundaries & Constraints

**Always:** Tunables from config (`CLICK_BURST` is new, minimum 1). Pure, deep-frozen state. `clickCapMultiplier` is read through `derive`, fixed at 1 until a later epic. The bucket is not saved.

**Never:** UI feedback, click frenzy or street-performer effects, achievements, auto-counter (bypasses the bucket, Story 8.5), save loading.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Idle then burst | 100 clicks at one instant | `CLICK_BURST` count | N/A |
| No token | click | same state object, result `capped` | no throw |
| Batch | count over window ending now | equals same clicks one by one at even spacing | bad count or window throws `StateError` |

</frozen-after-approval>

## Code Map

- `src/core/config/schema.ts`, `src/data/balance.ts`, `src/core/config/fixture.ts` -- `CLICK_BURST`.
- `src/core/state/{types,state,derive,apply}.ts` -- `clickTokens`, `clickTokenAt`, `clickCapMultiplier`, bucket, `clickBatch`, `capped`.
- `src/core/state/cap.test.ts`, `src/app/runtime.test.ts` -- acceptance tests (core, and through `runtime.dispatch`).

## Tasks & Acceptance

**Execution:**
- [x] Acceptance tests first, seen failing (core and runtime)
- [x] Implement config key, bucket, batch, derive field
- [x] Update 2.2 test that clicked at one instant; pinned config hash and key list; architecture 6.4

**Acceptance Criteria:**
- Burst after idle counts at most `CLICK_BURST`; refill is `CLICK_CAP` per second (cap.test AC1).
- No token: state identical (AC2).
- 10,000 clicks per second for a minute: at most `CLICK_CAP * 60 + CLICK_BURST` (AC3).
- `clickBatch` equals spaced single clicks (AC4).
- 1000 key events per second through `runtime.dispatch` stay at the cap (runtime.test, closes the 2.2 follow-up).
- `clickCapMultiplier` defaults to 1 via `derive` (AC6).

## Implementation Notes

- Owner confirmed the choices below on 2026-12-16; see `deferred-work.md` ("Owner decisions, Epic 2 retro").
- Red run: cap.test fails before code (`CLICK_BURST` and bucket absent); the runtime tests were also seen failing with the token check forced true.
- Bucket stored as `clickTokens` at `clickTokenAt` and refilled lazily from `state.time`; `step` is untouched and clicks do not bump the revision.
- A `1e-9` slack on the token test absorbs float rounding; it cannot raise the long-run total.
- `clickBatch` window ends at `state.time`; count capped at 1,000,000 as a payload bound. Not in the epic text: the window direction and the bound are my decisions. Confirmed by the owner.
- A loaded save (Story 7.1) must set `clickTokenAt` to the loaded time and start with a full bucket.
- Story 2.2's "clicks accumulate" test now spaces its clicks one second apart.
- Self-review only (no independent reviewer subagent, per repo rule to work serially).

## Spec Change Log

## Review Triage Log

| Finding | Verdict | Evidence |
|---|---|---|
| Batch with window reaching before `clickTokenAt` | handled | Bucket time clamps to `max(t, at)` |
| Huge batch count hangs core | patch | `MAX_BATCH` throws |
| Quadratic cost in `clickTrain` (outbox copied and frozen per click; 8,000 clicks took 476 ms) | patch | Events built in one pass, one `deepFreeze`; 50,000-click test failed first (22.9 s), now under 1 s |
| Last batch click lands a few ulps after `state.time` | patch | Click time clamped to `max(state.time, clickTokenAt)`; rounding test failed first (`clickTokenAt` 0.3000000000000001 > 0.30000000000000004) |
| No test for a window reaching before `clickTokenAt` | patch | Tests added for capped identity and for `clickTokenAt` never decreasing; the second fails if the `Math.max(.., at)` clamp is removed |

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: pass
- `make lint unit` -- expected: pass
