---
title: 'Story 2.1: Buy items and earn Cash'
type: 'feature'
created: '2026-12-16'
status: 'done'
baseline_commit: '69b2ad14b590b11679ada6ea72baffd034201577'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The core can step income from `owned` but has no way to buy an item, so Cash cannot be spent and income cannot grow. Serves FR4, G1 (epics.md, Story 2.1).

**Approach:** Add a `buy` action to the core's `apply`. It deducts the derived cost, raises the item's level by one, bumps the revision and raises a `buy` outbox event. A failed buy leaves the state unchanged and reports `insufficient` or `unknown`. Cost and income derivation already exist (Story 1.5) and are pinned by acceptance tests here.

## Boundaries & Constraints

**Always:** Costs come from `derive` (`baseCost * ITEM_COST_GROWTH^L`); no tunable literals outside `src/data`. `Big` only. States stay deep-frozen and pure. Validate the action payload (ASVS 2.2.1): a non-string or non-config item ID is `unknown`; look items up with `Object.hasOwn`, never a bare property read.

**Never:** Multipliers, milestones, click items, bulk buy, UI, or save validation (later stories). No change to the runtime loop. No `rng` parameter on `apply` (buy draws nothing).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Affordable buy | cash >= cost | cash -= cost, level +1, revision +1, one `buy` event at `state.time` | N/A |
| Exact cash | cash == cost | buy succeeds, cash is zero | N/A |
| Too little cash | cash < cost | same state object returned, result `insufficient` | no throw |
| Unknown item | id not in config, `__proto__`, non-string | same state object, result `unknown` | no throw |

</frozen-after-approval>

## Code Map

- `src/core/state/apply.ts` -- `apply(state, action)`; becomes `createApply(config, derive)` so buy can price items.
- `src/core/state/derive.ts` -- `itemCosts` already holds `baseCost * growth^count`; reuse, do not recompute.
- `src/core/state/state.ts` -- `bumpRevision`, `emit` for the event.
- `src/core/state/types.ts` -- `GameEvent` already has `buy`.
- `src/core/index.ts` -- `createCore` builds `apply`; add `applyResult` beside it.
- `src/core/state/{apply,step,derive}.test.ts` -- existing tests; `step.test.ts` uses fast-check.
- `src/data/{items,balance}.ts` -- four region 1 items and `START_CASH` already present; `src/data/data.test.ts` for AC 1.
- `src/runtime/runtime.ts` -- `dispatch` calls `core.apply`; unchanged.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/state/buy.test.ts` -- acceptance tests first (ATDD), seen failing -- one per criterion plus fast-check properties
- [x] `src/data/data.test.ts` -- four region 1 items have `baseCost`/`baseOutput`; `START_CASH` is a balance key
- [x] `src/core/state/apply.ts` -- `createApply`, `buy` action, `ApplyResult` (`ok | insufficient | unknown`) -- apply stays `GameState`-returning; `applyResult` returns `{state, result}`
- [x] `src/core/index.ts` -- wire `apply` and `applyResult`; export types
- [x] `src/core/state/apply.test.ts`, `src/app/runtime.test.ts` -- adapt to the new `apply` construction

**Acceptance Criteria:**
- Given the four region 1 items, when config loads, then each has `baseCost`, `baseOutput` and `START_CASH` is a config key.
- Given an item at level L, when cost is derived, then it equals `baseCost * ITEM_COST_GROWTH^L`.
- Given enough Cash, when `{type:'buy', item}` applies, then cost is deducted, level +1, new state returned, a `buy` event raised.
- Given too little Cash or an unknown ID, when I buy, then the state is unchanged and the result is `insufficient` or `unknown`.
- Given levels, when stepping `dt` with no boundary, then Cash rises by `sum(baseOutput * level) * dt`.
- Given a property test, then cost is strictly increasing in level and an unaffordable buy never changes the state.

## Implementation Notes

- Red run: `buy.test.ts` failed 5 of 8 (`core.applyResult is not a function`) before the code; AC2, AC5 and the cost property already held from Story 1.5.
- Item lookup uses a `Set` of config ids rather than `Object.hasOwn`: it cannot reach the prototype either, and `owned` is still read with `hasOwn`.
- Added a runtime dispatch test for buy; `apply` rejects a null action with a `StateError`; architecture 6.1 lists `applyResult`.

## Spec Change Log

## Review Triage Log

| Finding | Verdict | Evidence |
|---|---|---|
| No runtime dispatch test for buy | medium, patch | Added to `runtime.test.ts` |
| `at` checked only at time 0 | low, patch | AC3 fixture uses `time: 12.5` |
| Null action raises TypeError | low, patch | Guard throws `StateError`, test added |
| START_CASH use by `initialState` untested; no two-buy test | low, patch | Tests added |
| Architecture lacks `applyResult` | low, patch | Line added to architecture 6.1 |
| Set lookup differs from spec's `hasOwn` | false | Set lookup meets the intent (no prototype reach); test covers `__proto__` |
| Items in locked regions can be bought | false | Region gating is not in this story's criteria; later stories own it |
| Buy ignores entitlements | false | `step` uses the same empty context; no entitlement affects cost yet |
| Outbox grows with no consumer; applyResult has no production caller | defer | Recorded in deferred-work; audio and UI consumers come later |
| Hard-coded numbers in tests | false | Fixture is deliberately decoupled from shipped data (fixture.ts) |
| Big-level or 2^53 edge | false | Unreachable in practice |

## Design Notes

Epics says the action "reports" the failure. `Action` stays a plain value and `core.apply` keeps the architecture's `GameState` return, so the report is a second entry point, `core.applyResult`, that `apply` delegates to. A failure returns the identical state object, which keeps `dispatch` a no-op for the runtime.

The Epic 1 retro asked Story 2.1 to settle events raised with no `onEvents` listener. They are still discarded: the first consumer is audio (Phase 5), so no listener is built here. Recorded as a follow-up.

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: pass
- `make lint unit` -- expected: pass
