---
title: 'Story 2.5: Signature effects at level 1000'
type: 'feature'
created: '2026-12-16'
baseline_commit: '1c8cf55df7ea8842f7cd08c2c8ec1a8966b434ca'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Level 1000 (Huge) adds nothing, so the rarest milestone has no payoff. Serves FR8, G1, G2 (epics.md, Story 2.5).

**Approach:** Each Phase 1 item and Grill Master, at level 1000 or more, switches on one signature effect, a multiplier or rate change read from config and surfaced in `derive`. Bun Tray multiplies all income by `SIG_BUN_GLOBAL`; Second Griddle doubles the effective click income share; Condiment Station halves the customer interval; Tea Urn halves rival event duration and impact; Grill Master multiplies `counterStrength` by `SIG_GM_COUNTER`. Below 1000 every value is neutral.

## Boundaries & Constraints

**Always:** Values from config. Derived values stay out of state. Effects not consumed yet (customer interval, event duration and impact, counter strength) are exposed on `Derived` for Epics 4 and 9.

**Never:** The level-1000 achievement, Epic 4 and 9 consumers, region 2 and 3 item signatures, `milestone` event payloads.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Below threshold | each item at 999 | all signature values neutral (1) | N/A |
| Bun Tray 1000 | owned 1000 | income x `SIG_BUN_GLOBAL` on top of milestones | N/A |
| Griddle 1000 | owned 1000 | click share is `CLICK_INCOME_SHARE * 2` | N/A |
| Condiment, Urn, Grill Master 1000 | level 1000 | interval x0.5; duration and impact x0.5; `counterStrength` x `SIG_GM_COUNTER` | N/A |
| Above 1000 | level 2000 | same single effect, not stacked | N/A |

</frozen-after-approval>

## Code Map

- `src/core/state/signature.ts` (new) -- `createSignatures(config)` returns one function `(owned, grillMaster)` giving `{incomeMultiplier, clickShareMultiplier, customerIntervalMultiplier, eventDurationMultiplier, eventImpactMultiplier, counterStrength}`; threshold from the `huge` tier.
- `src/core/state/derive.ts` -- applies Bun and Griddle effects; adds `customerIntervalMultiplier`, `eventDurationMultiplier`, `eventImpactMultiplier`, `counterStrength`.
- `src/core/state/types.ts` -- `Derived` fields. `src/core/config/schema.ts`, `fixture.ts`, `src/data/balance.ts`, `data.test.ts`, GDD constants table -- new keys `SIG_GRIDDLE_SHARE` (2), `SIG_CONDIMENT_INTERVAL` (0.5), `SIG_URN_EVENT` (0.5).
- `src/core/state/signature.test.ts` -- acceptance tests.
- `game-architecture.md` -- derive description.

## Tasks & Acceptance

**Execution:**
- [x] Acceptance tests first, seen failing
- [x] Config keys, `signature.ts`, derive and types
- [x] Architecture and GDD notes; sprint status

**Acceptance Criteria:**
1. Bun Tray at 1000 multiplies all income by `SIG_BUN_GLOBAL`.
2. Second Griddle at 1000 doubles the effective click income share (`SIG_GRIDDLE_SHARE`).
3. Condiment Station at 1000 halves the customer interval multiplier.
4. Tea Urn at 1000 halves event duration and impact multipliers.
5. Grill Master at 1000 multiplies `counterStrength` by `SIG_GM_COUNTER`.
6. Below 1000 every signature value is neutral (1).
7. Effects are config multipliers; tests set levels directly in state and a config override changes the result.

## Implementation Notes

- Owner confirmed the choices below on 2026-12-16; see `deferred-work.md` ("Owner decisions, Epic 2 retro").
- "At level 1000" means level >= 1000, once, not per multiple of 1000.
- The threshold is the `huge` tier's `every`, not a separate constant.
- Item ids are fixed in core (like `GRILL_MASTER_ID`); the epic's "doubled" and "halved" are new config keys (GDD constants table updated).
- `counterStrength` on `Derived` is the multiplier (neutral 1); Epic 4 supplies the base.
- Config keys hold multipliers, so "doubled" and "halved" are defaults, not fixed.
- The `configHash` pin changed deliberately (new balance keys).
- The fixture holds only two items; Griddle tests add the item.
- The Bun factor applies to income, so it reaches the click share but not the flat click part, matching Story 2.4's global factor.

- Epic 2 retro fix (`spec-epic-2-retro-fixes.md`, F14): config validation rejects a config missing `bun-tray`, `condiment-station`, `second-griddle` or `tea-urn` (path `items`), bounds `SIG_CONDIMENT_INTERVAL` and `SIG_URN_EVENT` to (0, 1], and requires `CLICK_INCOME_SHARE * SIG_GRIDDLE_SHARE <= 1`. The test fixture now holds all four items, so its pinned hash changed.

## Spec Change Log

## Review Triage Log

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| AC7 override skipped Bun and Griddle | medium | patched | override test now sets both and asserts the ratios |
| Above-1000 no-stack untested for Bun, Griddle | medium | patched | level-2000 test |
| Griddle test was vacuous (fixture has no Griddle item, income 0) | high | patched | test config adds the item; red when the effect is removed |
| Threshold literal vs `huge.every` | low | patched | test with huge.every 500 |
| Filler `GRILL_MASTER_ID` assertion, per-effect independence, 1001 boundary | low | patched | removed or added |
| Hardcoded item ids unchecked against config | low | deferred | follow-up, deferred-work.md |
| SIG_* values not bounded (e.g. interval above 1) | low | deferred | owner to confirm whether bounds are wanted |
| Product `CLICK_INCOME_SHARE * SIG_GRIDDLE_SHARE` above 1 | false | none | 0.02 with placeholders; no stated ceiling in the epic |
| huge.every non-positive | false | none | schema validation already rejects it |

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: pass
- `make lint unit` -- expected: pass
