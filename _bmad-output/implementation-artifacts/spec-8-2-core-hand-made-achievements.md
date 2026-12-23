---
title: 'Story 8.2: Core hand-made achievements'
type: 'feature'
created: '2026-12-23'
baseline_commit: '9f76ccbfa47014c1c1f98bb9a8ceec8e1a959080'
status: 'in-review'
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

- `SCHEMA_VERSION` stays 2: unlocked ids were already a stored list (`achievements`), no field is added, removed, renamed or re-typed, and no saved value's range changes (an unlisted id is still refused; the shipped ids are new members of the list, not a shape change). No migration step and no new version. `v2.json` is regenerated: the recipe's run now unlocks achievements, so the fixture would otherwise hold none. `v2.json` is on `main` (Story 8.1, #88) but v2 has not been deployed (the deploy waits for the owner's approval and earlier ones were cancelled), so it is treated as unreleased. Owner-to-confirm: if v2 ships before this merges, revert the regenerated file and add a new fixture instead.
- The `ITEM_COST_GROWTH` retune (1.07 to 1.0735) does not change `SCHEMA_VERSION`: the payload shape is unchanged, an item level stays valid at any cost, and the reader checks no saved value against item costs (only the Franchise's Shares spent). A save is read against the new curve from its next purchase.
- Thousand Island is four achievements (`thousand-island-<item>`), the four items of region 1. The items of regions 2 and 3 are not listed (the GDD gives no wider scope; Phase 1 plays region 1).
- `endOfSlice` reads the saved flag in place of the `regionComplete` event so a region won before the achievement existed still unlocks. `absence` reads the settle's `awaySeconds`; not retroactive.
- Balance (OD3b): with the bonus applying, `active` and `baseline` finished region 1 at 2,849 to 2,884 s (bound 3,240 s with tolerance) because the last location's win sits on a knife-edge: one achievement moves it 12 s, two move it about 1,000 s, and `ACHIEVEMENT_BONUS` of 0.02 or more does the same. Rival levers alone saturated near 3,200 s (orchestrator probes), so the economy lever `ITEM_COST_GROWTH` 1.07 to 1.0735 was used, the smallest value that clears every target, the 0.5 to 1.5% events-cost test and the unrounded 0.1 dividend floor on all five seeds (scan: 1.0725 dividend 0.094, 1.073 dividend 0.096 and events cost 1.52 to 1.85% on two seeds, 1.074 bimodal region time and events cost 6%). Numbers in the PR.
- A run's first action now runs the win check when it unlocks something (Story 8.1 behaviour, first visible with a shipped list). Two test setups built a state "far past the win" and relied on no check running; they now hold the achievements that state earns (assertions unchanged).

## Spec Change Log

## Review Triage Log

**Build's own review (bmad-build step 4, 2026-12-23).** Layers that ran, as independent subagents (general-purpose, Sonnet, high effort): Blind Hunter, Edge Case Hunter, Verification Gap. The Acceptance Auditor is not a layer of bmad-build's review; the acceptance mapping was checked by hand (each of the six epics.md blocks has a test, listed in the PR). The independent `bmad-code-review` pass (four layers, with the Auditor's verdict) is recorded by that pass. The Verification Gap reviewer ran 14 mutants in a throwaway copy.

| # | Layer | Finding | Verdict, disposition |
|---|-------|---------|---------|
| 1 | Blind | Triage log empty, spec status | medium, patched: this log; the status commit comes after the independent review (AGENTS.md) |
| 2 | Blind, Edge | "eight" achievements against eleven entries | low, patched: comment and test titles say eleven or the hand-made list; the spec intent keeps the GDD's "eight core achievements" with Thousand Island counted once |
| 3 | Blind, Gap | v1 load test weakened to `arrayContaining` | medium, patched: asserts the exact list (`hot-off-the-grill`, `mustard-keen`, `fete-worse-than-death`, `dividend-day`) |
| 4 | Blind, Edge | Claim that `v2.json` is not on `main` is false | medium, patched: comment, notes and deferred-work say it is on `main` and not deployed; owner-to-confirm in the PR |
| 5 | Blind | Retune under-justified, numbers not in the diff | low, patched: comment and notes carry the numbers and the scan; GDD value left for the owner to confirm |
| 6 | Blind, Gap | AC6 test checks `idle` only, three ids | medium, patched: idle pinned at three and an active run asserted to pass every target with its four ids; the four profiles over five seeds stay with `make integration` and the golden test |
| 7 | Blind, Edge, Gap | "unlocks exactly its own" asserts `toContain` only | medium, patched: exact list per row |
| 8 | Blind | Architecture 6.7 stale (empty list, "does not yet refuse", "four kinds") | medium, patched |
| 9 | Blind | `WHOLE_COUNTERS` a string list parallel to `COUNTER_NAMES` | low, patched: a record keyed by `CounterName` |
| 10 | Blind, Edge | Item level threshold not checked for reachability | low, rejected: the check was built and refused the config overrides that `run.test.ts` uses to make a stage unreachable (a huge `ITEM_COST_GROWTH`), so it would block testing a retune for an achievement nobody can mistype; an item level is checked for a known item only |
| 11 | Blind | Back in Business unlockable by moving the clock | false for this story: every offline credit has the same property and the clock guard (Story 6.2) is its protection; no new surface |
| 12 | Blind | `withWin` / `awayFor` parameters coupled in `settleAchievements` | low, not patched: the 8.1 entry (finding 16, owner unassigned) already records it; `awayFor` is optional and read only by `absence` |
| 13 | Blind | Two test setups hard-code shipped ids | low, rejected: the comments say why, and a renamed id fails them loudly |
| 14 | Blind | Test title says three locations, data has four | low, patched |
| 15 | Edge | `SCHEMA_VERSION` decision for the growth retune unstated | low, patched: stated in the notes (no bump: shape and valid ranges unchanged) |
| 16 | Gap | Absence tests cannot tell the reported absence from credited seconds (mutant survived) | medium, patched: a test with the cap below the threshold (mutant now fails); the two older tests retitled |
| 17 | Gap | `step` not covered by the not-retroactive test | low, rejected: `awayFor` flows only through the settle, so `step` cannot reach it |

**Independent review (bmad-code-review, 2026-12-23, Sonnet, high effort).** Layers that ran, as independent subagents: Blind Hunter, Edge Case Hunter, Verification Gap, Acceptance Auditor. Auditor verdict: PASS WITH FINDINGS. 18 mutants run, 12 killed and 6 survived (findings 1 and 2). Two reviewers briefly mutated the real checkout by mistake and reverted it; `git status` was clean afterwards. Resolve & fix pass (2026-12-23) mutation-checked its new tests with 13 mutants, all killed.

| # | Sev | Finding | Disposition |
|---|-----|---------|-------------|
| 1 | Medium | Refusal rows assert only `/achievements/`, so path-key mutants survived | patched: each row names the path and a message fragment |
| 2 | Medium | `locationsConquered` whole-number rule and multi-region count unpinned | patched: threshold 0.5 row and a two-region test that accepts the total and refuses one more |
| 3 | Medium | Idle first-location-win 1,840 to 1,908 s, above nominal 1,800 s, inside TOLERANCE (seed 5 within 72 s of 1,980 s) | deferred, owner decision: recommend accept, code kept; deferred-work entry and PR comment |
| 4 | Medium | Level 1000 costs about 26 times more; level-1000 reachability and first-region-complete margin (2.4% over nominal minimum) unchecked | deferred, owner: story 8.3 |
| 5 | Low | `ITEM_COST_GROWTH` comment holds stale numbers (3,674 to 3,705 s; golden is 3,688.6 to 3,697.9 s) | patched: comment keeps the decision and trap; numbers live here and in the PR |
| 6 | Low | "neighbour" in a test title | patched |
| 7 | Low | "eight" achievements over eleven entries in the test file header and AC1 | patched |
| 8 | Low | "does not unlock on ... a step" never called `step` | patched: asserts `core.step` |
| 9 | Low | Architecture 6.7 counter list lacks `grillMasterLevel` | patched |
| 10 | Low | Architecture row 83 quotes 1.07 and about 1e29 | patched: 1.0735 and about 6e30 times the base cost |
| 11 | Low | Two sim tests hard-code held ids | deferred, owner: story 8.3 |
| 12 | Low | Back in Business test cannot tell `awaySeconds` from credited seconds with the 8 h cap | patched: a shipped-config test with a 1 h cap (mutant killed) |
| 13 | Low | Hot Off the Grill threshold inline; comment restates a number | patched: `hotOffTheGrillLevel` key, comment cut to the reason |
| 14 | Low | Vacuous "Cash earned and Shares counters" test | patched: deleted |
| 15 | Low | Unlock-on-load outbox, `at` and revision unpinned; no note on retroactive unlock events | patched: decode test; deferred, owner: epic 10 (toast UI) for the note |
| 16 | Low | `compare.ts` `unlockedCount` compares counts only | deferred, owner: unassigned |
| 17 | Low | Item level threshold above reachable accepted | dismissed: already recorded (build finding 10) |
| 18 | Low | No accepting row for fractional Big-valued counters; comment wording | patched: accepting rows; wording dismissed |
| 19 | Low | Triage log lacked the independent pass | patched: this table |
| 20 | Low | `testing.md` says nightly profiles unlock Back in Business, unpinned | deferred, owner: epic 9 |
| 21 | Nit | epics.md note omits that Dividend Day and Not Today, Chippy read saved counters | patched |
| 22 | Nit | Thousand Island and Mustard Keen count the current location run | patched: architecture 6.7 and `src/data/achievements.ts` |

Questions settled by the resolve pass: Q1 regeneration of `v2.json` kept (v2 unreleased; owner to hold the #88 deploy until #89 merges); Q2 architecture 9.3 says item cost retunes invalidate no saved value and Franchise ones do (patched); Q3 owner-to-confirm (accept, tolerance); Q4 owner-to-confirm, GDD, seed and architecture updated to 1.0735 (patched); Q5 a `src/sim` test pins the eleven shipped ids (patched); Q6 resolved, per location run (patched in docs).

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
