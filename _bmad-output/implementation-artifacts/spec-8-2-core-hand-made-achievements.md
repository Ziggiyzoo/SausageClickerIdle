---
title: 'Story 8.2: Core hand-made achievements'
type: 'feature'
created: '2026-12-23'
baseline_commit: '9f76ccbfa47014c1c1f98bb9a8ceec8e1a959080'
status: 'in-progress'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The achievement framework (Story 8.1) ships an empty list, so nothing is unlocked, the bonus never applies and the QoL unlocks have no source. Serves FR37, G1 (epics.md, Story 8.2). Balance-affecting (marked with the balance sign); no payload change.

**Approach:** Fill `data/achievements.ts` with the eight hand-made achievements of the GDD "Meta-Progression" table (Thousand Island is one per item, four), each threshold a key (owner decision OD1). Add the condition kinds they need, reading saved state wherever state exists. Retune the Phase 1 economy so the harness passes with the bonus applying (owner decision OD3b).

## Boundaries & Constraints

**Always:**
- Thresholds are the GDD values: Mustard Keen Grill Master 25, Not Today, Chippy 50 events, Dividend Day 3 conquered, Back in Business 14,400 s of `awaySeconds` as the settle reports it, Regular Custom 25 customers, Thousand Island level 1000 per item.
- A condition reads saved state where state exists (item level, Grill Master, counters, `endOfSlice`, `conquered.length`), so it holds on a load. Event and absence conditions are not retroactive (recorded limit).
- Fete Worse Than Death carries `bulk-buy`, Not Today, Chippy carries `auto-counter` (data only; Story 8.5 consumes them).
- Table test per achievement: one below the threshold, and at it.

**Never:** Change `ACHIEVEMENT_BONUS`, targets, `TOLERANCE`, formulas or the OD1 thresholds. Add the hidden jokes (8.3) or generated families (8.4). Edit `.github/workflows/`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error Handling |
|----------|--------------|----------|----------------|
| Each hand-made condition | state one below, then at the threshold | unlocks exactly at the threshold | N/A |
| Thousand Island | each of the four items reaches level 1000 | one unlock per item, once | N/A |
| Back in Business | settle with `awaySeconds` 14,399 then 14,400 | unlocks only at or above | a zero-second return never unlocks |
| Regular Custom | `customersServed` 24 then 25 | unlocks at 25 (Epic 9 raises the counter) | N/A |
| Load of a save that already met a state condition | `owned`, `endOfSlice`, `conquered` | unlocks on load | N/A |
| Config | threshold 0 or fractional on a whole counter, `locationsConquered` above the locations, unknown item, absence of 0 s | config refused with the path | `ConfigError` |
| Harness | all four CI profiles, seeds 1-5 | every target passes | N/A |

</frozen-after-approval>

## Code Map

- `src/data/achievements.ts` -- the list and `HAND_MADE_THRESHOLDS`.
- `src/core/config/schema.ts` -- condition kinds `itemLevel`, `endOfSlice`, `absence`, counter `grillMasterLevel`; positive, whole and reachable thresholds.
- `src/core/achievements/achievements.ts` -- `met` switch; `evaluate(..., awayFor)`. `src/core/offline/settle.ts` passes `awaySeconds` to the evaluator; `src/core/index.ts` `settleAchievements`.
- `src/sim/compare.ts` -- "achievements unlocked" row. `src/sim/save-fixture.ts` -- `achievements` is a list of ids of any length in the shape.
- `src/data/balance.ts` -- `ITEM_COST_GROWTH` retune. `tests/fixtures/reports/phase1.json`, `tests/fixtures/saves/v2.json`.
- Tests: `src/core/achievements/conditions.test.ts`, `src/sim/hand-made-achievements.test.ts`, `src/sim/compare.test.ts`, `src/sim/save-fixtures.test.ts`; setup fixes in `src/sim/offline-profiles.test.ts`, `src/sim/night-shift-policy.test.ts`, `tests/make/ci-files.test.ts`.

## Tasks & Acceptance

**Execution:**
- [x] Tests first in their own `test:` commit (red for the right reason).
- [x] Condition kinds, evaluator, settle wiring, data list.
- [x] Harness: retune (OD3b), golden regenerated with the exact "what moved" statement.
- [x] Docs (architecture 6.7, testing.md, epics.md as built), deferred-work (`resolved:` lines), spec and sprint status.

**Acceptance Criteria:** the six Given/When/Then blocks of epics.md Story 8.2, each mapped to a test in the PR.

## Implementation Notes

- `SCHEMA_VERSION` stays 2: unlocked ids were already a stored list (`achievements`), no field is added, removed, renamed or re-typed, and no saved value's range changes (an unlisted id is still refused; the shipped ids are new members of the list, not a shape change). No migration step and no new version. `v2.json` is regenerated: the recipe's run now unlocks achievements, so the fixture would otherwise hold none. v2 has not shipped (the deploy of #88 is pending and was never approved); if it ships before this merges, the owner should decide whether to ship the regenerated file or revert it.
- Thousand Island is four achievements (`thousand-island-<item>`), the four items of region 1. The items of regions 2 and 3 are not listed (the GDD gives no wider scope; Phase 1 plays region 1).
- `endOfSlice` reads the saved flag in place of the `regionComplete` event so a region won before the achievement existed still unlocks. `absence` reads the settle's `awaySeconds`; not retroactive.
- Balance (OD3b): with the bonus applying, `active` and `baseline` finished region 1 at about 2850 s (target bound 3240 s with tolerance) because the last location's win sits on a knife-edge. `ITEM_COST_GROWTH` 1.07 to 1.0735; see the PR for the numbers.
- A run's first action now runs the win check when it unlocks something (Story 8.1 behaviour, first visible with a shipped list). Two test setups built a state "far past the win" and relied on no check running; they now hold the achievements that state earns (assertions unchanged).

## Spec Change Log

## Review Triage Log

## Design Notes

**Owner-to-confirm readings** (documents silent; simplest reading taken):
- Thousand Island is one achievement per item, region 1 only (four).
- Dividend Day is `conquered.length >= 3` (every conquered record pays a dividend, GDD D17).
- Back in Business reads `awaySeconds`, not the credited seconds, so the 8 h offline cap does not hide a long absence.
- The unlock ids use ASCII kebab-case: `fete-worse-than-death`.
- The harness never reaches Regular Custom (no customers until Epic 9), Not Today, Chippy, Back in Business (per-PR profiles have no absence) or Thousand Island (level 1000), so those criteria are met by unit tests only in the per-PR harness; the nightly profiles exercise Back in Business.

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit` -- expected: pass
- `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`, `npm run sim:nightly`, `make integration` -- expected: pass
