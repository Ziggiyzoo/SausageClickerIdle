---
title: 'Story 2.4: Milestone tiers'
type: 'feature'
created: '2026-12-16'
baseline_commit: 'b7f63ad8b1713f6784380f9ab23990f7aa4da2c1'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Buying levels has no reward beyond linear output, so the economy lacks the genre's milestone feel. Serves FR7, G1 (epics.md, Story 2.4).

**Approach:** Derive the milestone tier of a level from `milestoneTiers` config (only the highest applies). `derive` multiplies each item's output and the Grill Master flat click part by `MILESTONE_SMALL^nSmall * MILESTONE_BIG^nBig`, and all income by `MILESTONE_BIG_GLOBAL` once per Big milestone reached across items and Grill Master. A buy that crosses a milestone raises a `milestone` event on the same revision.

## Boundaries & Constraints

**Always:** Tunables from config. Counts come from level arithmetic, so a jump across many levels counts every crossed milestone. Derived values stay out of state.

**Never:** Huge (level 1000) signature effects and the 1000 achievement (Story 2.5): a Huge level adds no multiplier here. Location reset, event payloads, bulk-buy UI.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Tier | level 10..90 / 100 / 1000 / 7 / 0 | small / big / huge / none / none | N/A |
| Crossing buy | owned 9 to 10 | `buy` then `milestone` event, revision +1, income uses 1.25 | N/A |
| Plain buy | owned 10 to 11 | `buy` event only | N/A |
| Bulk jump | level 250 | 23 Small, 2 Big counted | N/A |

</frozen-after-approval>

## Code Map

- `src/core/state/milestone.ts` (new) -- `createMilestones(config)`: `tier`, `counts`, `multiplier`, `bigCount`, `crossed`.
- `src/core/state/derive.ts` -- income and `clickValue` use it; `apply.ts` buy emits `milestone` events; `index.ts` exposes `core.milestones`.
- `src/core/state/milestone.test.ts` -- acceptance tests including the fast-check reference model.
- `game-architecture.md` -- derive description.

## Tasks & Acceptance

**Execution:**
- [x] Acceptance tests first, seen failing
- [x] `milestone.ts`, derive and apply changes, `Core.milestones`
- [x] Architecture note

**Acceptance Criteria:**
1. Highest tier only; levels 10 to 90, 100, 1000 give Small, Big, Huge (tier tests, AC1/AC2).
2. `milestoneMultiplier(L)` equals `SMALL^nSmall * BIG^nBig`; each Big adds `BIG_GLOBAL` to all income (derive tests, AC3).
3. A crossing buy raises `milestone` and recomputes income on the same revision (buy tests, AC4).
4. A bulk jump counts every crossed milestone, including the 999/1000/1001 boundary (derive and `crossed` tests, AC5).
5. fast-check: tier and multiplier agree with a per-level reference loop (AC6).
6. Config validation requires tier ids exactly small, big, huge in that order (config test).

## Implementation Notes

- Owner confirmed the choices below on 2026-12-16; see `deferred-work.md` ("Owner decisions, Epic 2 retro").
- The epic writes `milestoneMultiplier(item, L)`; the multiplier is item-independent until Story 2.5 adds per-item signatures, so it takes the level only.
- Grill Master's Big milestones also count towards the global multiplier ("all income" applies to the whole run); the global factor is not applied to the flat click part, only through the income share.
- Entitlements: the follow-up to make click and buy use the runtime's entitlements is not in this story's criteria and no derived value depends on entitlements yet, so `NO_ENTITLEMENTS` stays; recorded in `deferred-work.md`.
- Red run: all 8 acceptance tests failed before the code (`core.milestones` absent). Existing 2.1/2.2/step tests used level 10 and now use level 9 or 11 so they test their own behaviour, not milestones; Story 2.2's level-120 click case now lives in the new tests (Grill Master level 100 and 120 click test).
- A buy from level 999 to 1000 emits `buy` then `milestone` (a Huge crossing) but adds no multiplier until Story 2.5.
- Independent review found no blocking defects; its test-gap items and tier-id validation are applied.
- `clickCapMultiplier` stays 1 (no effect exists to raise it).

## Spec Change Log

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: pass
- `make lint unit` -- expected: pass
