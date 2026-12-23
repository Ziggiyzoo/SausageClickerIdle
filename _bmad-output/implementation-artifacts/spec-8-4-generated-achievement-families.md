---
title: 'Story 8.4: Generated achievement families'
type: 'feature'
created: '2026-12-23'
baseline_commit: 'e34724c6b6d61c6aa247c145fd72dda910e24b15'
status: 'in-progress'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The achievement list ends at the hand-made entries, so a long run stops paying out. Serves FR38, G1, G2 (epics.md, Story 8.4). Balance-affecting (marked with the balance sign). Changes the payload: `SCHEMA_VERSION` 3 to 4.

**Approach:** Seven families, each a counter plus `base` and `step` read from config: total Cash earned, highest income per second, total clicks, locations conquered, rival events countered, customers served, total Shares earned (`sharesEarned`). Threshold `n` (from 0) is `base * step^n`. A counter that crosses thresholds unlocks every one it crossed and pays `ACHIEVEMENT_BONUS` for each; the bonus counts the hand-made unlocks plus the sum of the family counts. The save holds one unlocked count per family and the counters; generated ids, names and thresholds are recomputed and never enter the stored `achievements` list.

## Boundaries & Constraints

**Always:**
- Cash family `base` 1e6 and `step` 1000 are the existing `FAMILY_BASE` and `FAMILY_STEP` (GDD). The other six are config keys in `data/achievements.ts` (owner decision OD2, placeholders): highest income per second 1e3 / 1000; total clicks 1000 / 10; locations conquered 5 / 2; rival events countered 100 / 10; customers served 50 / 10; total Shares earned 1e3 / 1000.
- Evaluation starts from the stored count and finds the new count by a logarithm, corrected by an exact compare; the work is bounded by the thresholds newly crossed, never by the total, and the events raised per family per evaluation are capped, so a crafted save cannot make a load run unbounded.
- Names come from per-family pools in `src/data` and are pure functions of `(family, index)`.
- `SCHEMA_VERSION` 4: `migrations[3]` sets every family count to 0 (the step has no config, so it cannot know the thresholds), and the load's first evaluation catches the counts up to what the saved counters justify, paying each threshold once because the bonus is read from the stored count. `tests/fixtures/saves/v4.json` from `npm run fixture:save`; `v1` to `v3` are never regenerated.
- The reader refuses a family id the config does not list and a count above what the saved counters justify.

**Never:** Change `ACHIEVEMENT_BONUS`, targets, `TOLERANCE`, formulas, or the OD1 thresholds. Write generated ids into `achievements`. Build the achievements screen (Epic 10) or the bulk-buy and auto-counter consumers (8.5). Edit `.github/workflows/`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error Handling |
|----------|--------------|----------|----------------|
| Threshold | family base b, step s | threshold n is `b * s^n`, n from 0 | N/A |
| Cross one | counter reaches `base` | count 1, +1 bonus, one event | N/A |
| Cross several | counter jumps over three thresholds | count 3, +3 bonus, three events | N/A |
| Below base | counter under `base` | count 0 | N/A |
| Huge counter | Cash earned 1e200000 from count 0 | count by log, events capped | bounded work |
| Evaluate twice | same state | no change, no second payment | N/A |
| Bonus | 2 hand-made and families 3 + 1 | multiplier `1 + 6 * ACHIEVEMENT_BONUS` | N/A |
| Save | family counts | `familyCounts` only; no generated id in `achievements` | N/A |
| Load v3 save | counters justify thresholds | migrated to 0, first evaluation unlocks them once; a second load changes nothing | N/A |
| Bad save | unknown family, count above what counters justify, fractional or negative | refused | `SaveError('invalid')` |
| Config | family with `step` 1 or less, no names, unknown counter, duplicate id | refused with the path | `ConfigError` |
| Harness | four CI profiles, seeds 1-5 | family count reported, every target passes | N/A |

</frozen-after-approval>

## Code Map

- `src/core/config/schema.ts` -- `families` array (id, name, counter, base, step, names) and its cross-checks; `COUNTER_NAMES` minus `grillMasterLevel` for families.
- `src/data/achievements.ts` -- `FAMILY_CONSTANTS`, name pools, `families`; `src/data/index.ts` adds it to the config; `src/core/config/fixture.ts` gets `families: []`.
- `src/core/achievements/counters.ts` (new, the readers moved out of `achievements.ts`), `families.ts` (new, pure `threshold`, `crossed`, `name`), `achievements.ts` (evaluate, `families(state)`).
- `src/core/state/types.ts`, `state.ts` (`familyCounts`), `derive.ts` (bonus count and memo key), `src/core/index.ts` (loop ends on `familyCounts` too).
- `src/core/save/payload.ts`, `migrations/index.ts` (`SCHEMA_VERSION`, `migrations[3]`), new `migrations/v3.schema.ts`; `src/sim/save-fixture.ts` (`MAP_FIELDS`), `tests/fixtures/saves/v4.json`.
- `src/sim/run.ts`, `report.ts`, `compare.ts` (family count; report version 9), `tests/fixtures/reports/phase1.json`.
- Tests: `src/core/achievements/families.test.ts` (new), `src/core/save/families-save.test.ts` (new), `src/sim/families.test.ts` (shipped config), plus the schema-version pins (`save.test.ts`, `save-fixtures.test.ts`, `hidden-save.test.ts`, `achievements-save.test.ts`, `tests/e2e/settings.spec.ts`).

## Tasks & Acceptance

**Execution:**
- [ ] Tests first in their own `test:` commit (red for the right reason).
- [ ] Config, data, core families, state, derive, save payload, `migrations[3]`, `v4.json`.
- [ ] Harness report, before and after, retune only within OD3 / OD3b if a target fails, golden regenerated with the exact "what moved" statement.
- [ ] Docs (architecture 6.6, 6.7, 9; testing.md; epics.md as built), deferred-work entries owned by 8.4 closed or re-owned, spec and sprint status.

**Acceptance Criteria:** the six Given/When/Then blocks of epics.md Story 8.4, each mapped to a test in the PR.

## Implementation Notes

(filled in at the end)

## Spec Change Log

## Review Triage Log

## Design Notes

**Owner-to-confirm readings** (documents silent; simplest reading taken):
- Name pools are placeholders (five names per family, then the pool repeats with a lap number).
- The cap on events raised per family per evaluation (a load or a settle that crosses many at once) is an implementation limit; the count and the bonus are exact.
- The generated unlock event carries the id `family:<family-id>:<n>`.
- A v3 save catches up on its first evaluation instead of in `migrations[3]`.

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit` -- expected: pass
- `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`, `npm run sim:nightly`, `make integration` -- expected: pass
- `npm run test:e2e` -- expected: pass (the Copy diagnostics e2e pins the schema version)
