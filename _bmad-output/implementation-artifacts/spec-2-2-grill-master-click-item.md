---
title: 'Story 2.2: Grill Master click item'
type: 'feature'
created: '2026-12-16'
baseline_commit: '81e01af6379caa3569251f31f95d997921a30e08'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Cash comes only from idle income; there is no active-play action and no Grill Master. Serves FR5, G1 (epics.md, Story 2.2).

**Approach:** Add a `click` action to `apply` that pays the derived `clickValue`, bumps a plain click counter and raises a `click` event. Grill Master's level is plain state, bought through the existing `buy` action under the reserved id `grill-master`, priced `GRILL_MASTER_BASE_COST * ITEM_COST_GROWTH^L`. `derive` returns `clickValue` and the Grill Master cost.

## Boundaries & Constraints

**Always:** `clickValue = CLICK_FLAT * (1 + CLICK_FLAT_PER_LEVEL * L) * clickMultipliers + CLICK_INCOME_SHARE * incomePerSecond`, with `clickMultipliers` fixed at 1 until Story 2.4. Tunables from config only; `Big` only; states deep-frozen and pure. Level and click counter are plain numbers in state and in `serializeState`; `clickValue` is never stored. A click changes no derived input, so it does not bump the revision; a Grill Master buy does.

**Never:** The click cap or token bucket (Story 2.3: until then every click counts), milestones, event counters or any rival-event effect (Epic 4), UI, save reading. A click must not touch events.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Click | any state | cash += clickValue, clicks +1, one `click` event at `state.time` | N/A |
| Buy Grill Master | cash >= cost | cash -= cost, level +1, revision +1, `buy` event, `owned` unchanged | N/A |
| Cannot afford | cash < cost | same state object, `insufficient` | no throw |
| Item id `grill-master` in config | config load | rejected as a reserved id | ConfigError |

</frozen-after-approval>

## Code Map

- `src/core/state/types.ts` -- add `grillMaster`, `clicks` to `GameState`; `clickValue` to `Derived`.
- `src/core/state/state.ts` -- `initialState` zeros; `serializeState` includes both.
- `src/core/state/derive.ts` -- compute `clickValue`; add `GRILL_MASTER_ID` cost to `itemCosts`; memo key adds `grillMaster`.
- `src/core/state/apply.ts` -- `click` action; `buy` handles the Grill Master id through the same path.
- `src/core/config/schema.ts` -- reserve the id; `src/core/index.ts` exports it.
- `src/core/state/click.test.ts` -- new acceptance tests; `src/core/config/config.test.ts` for the reserved id.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/state/click.test.ts` -- acceptance tests first, seen failing
- [x] `src/core/config/schema.ts`, `src/core/config/config.test.ts` -- reserve `grill-master` id
- [x] `src/core/state/{types,state,derive,apply}.ts`, `src/core/index.ts` -- implement
- [x] `src/data/data.test.ts` -- no change needed: the shipped item ids avoid `grill-master`, and config validation now rejects the id
- [x] `_bmad-output/planning-artifacts/game-architecture.md` -- note state fields and derived `clickValue`

**Acceptance Criteria:**
- Given Grill Master at level L, when I derive, then `clickValue` equals the formula.
- Given a click, when applied, then Cash rises by `clickValue`, `clicks` rises by one and a `click` event is raised.
- Given a Grill Master buy, then the items' cost formula applies with `GRILL_MASTER_BASE_COST`, through `buy`.
- Given the state serialised, then click counters are plain data and no derived value is stored.
- Given a click with no rival event, then nothing about events changes.

## Implementation Notes

- Red run: 9 `click.test.ts` tests were seen failing (no `grillMaster`, `clickValue` or `click` action) before the code; the reserved-id config test was added with the schema change. The stale-memo test (10th) was added afterwards and confirmed to fail with the `hit.grillMaster === state.grillMaster` memo condition removed from `derive.ts`.
- `state.test.ts` key-list and `"type"` assertions updated for the two new saved fields (`clicks` contained the substring the old check forbade; the new check still forbids a serialised event).
- Architecture 6.1 gained a Grill Master and clicks bullet.
- Epic's "token available": every click counts until Story 2.3 adds the bucket.

## Spec Change Log

## Review Triage Log

| Finding | Verdict | Evidence |
|---|---|---|
| Derive memo `grillMaster` key untested | medium, patch | Test added with equal revision and `owned` |
| Reserved-id test checks path only | low, patch | Message assertion added |
| `not.toContain('click')` loosened | low, patch | Now `not.toContain('"click"')` |
| click/buy use empty entitlements | false | Same as `step` and Story 2.1; no entitlement affects value yet; 2.4 revisits |
| Non-finite time / NaN level validation | defer | Save validation is Story 7.1 (already in deferred-work) |
| Flat part computed in doubles | false | Level is a count below 2^53 and config values fit doubles; result is wrapped in Big before use |
| Grill Master buy event has no item id | low, defer | Payloads are added by the consuming story (types.ts comment) |
| Derive overwrites a colliding id | false | Schema rejects the id; tested |
| Dead `level` on Grill Master branch, double spread | false | Cheap, no behaviour effect |
| AC5 with an event present; property fragile if per-level is 0 | false | No events exist before Epic 4; fixture value is positive |
| Hard-coded fixture numbers | false | Fixture is deliberately decoupled from shipped data |
| Spec bookkeeping, architecture doc | patch | Done in this change |

## Design Notes

Grill Master is not in `owned` so item income, and the later location-reset rules, stay separate. Its cost lives in `itemCosts` under `grill-master` so one `buy` path prices everything. The epic's "token available" is vacuous until Story 2.3 adds the bucket; 2.3 puts the gate in front of the same code.

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: pass
- `make lint unit` -- expected: pass
