---
title: 'Story 8.4: Generated achievement families'
type: 'feature'
created: '2026-12-23'
baseline_commit: 'e34724c6b6d61c6aa247c145fd72dda910e24b15'
status: 'done'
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
- [x] Tests first in their own `test:` commit (red for the right reason).
- [x] Config, data, core families, state, derive, save payload, `migrations[3]`, `v4.json`.
- [x] Harness report, before and after, retune only within OD3 / OD3b if a target fails, golden regenerated with the exact "what moved" statement.
- [x] Docs (architecture 6.6, 6.7, 9; testing.md; epics.md as built), deferred-work entries owned by 8.4 closed or re-owned, spec and sprint status.

**Acceptance Criteria:** the six Given/When/Then blocks of epics.md Story 8.4, each mapped to a test in the PR.

## Implementation Notes

- `SCHEMA_VERSION` 3 -> 4: the payload gains `familyCounts` (unlocked thresholds by family id). `migrations[3]` sets `{}` in the step: it has no config, so it cannot know the thresholds, and a copy of the constants in the step would drift from the config. The load's first evaluation (the save's `finish` hook) raises each count to what the saved counters justify, which pays each threshold once (the bonus reads the stored count, never adds per unlock; a test loads a v3-style save twice and compares). The reader refuses an unlisted family and a count above `crossedBy` of the saved counter (with the Shares slack). `v3.json` and earlier are untouched; `v4.json` comes from `npm run fixture:save`.
- Count by logarithm: `crossedBy` takes `floor((log10(value) - log10(base)) / log10(step)) + 1` and corrects it with exact compares against `thresholdOf`, so a counter of 1e3000000001 is found in a few operations. Events are raised for the newest 64 thresholds only (`MAX_EVENTS_PER_FAMILY`), because a crafted save could otherwise raise billions on load.
- Balance (OD3, OD3b): no retune. Every target passes on all four profiles over seeds 1 to 5, and `npm run sim:nightly` passes. The golden report moved (see the PR for the exact statement). `active` and `baseline` complete region 1 in 3,383 to 3,385 s, below the nominal 3,600 s minimum and above the tolerance bound of 3,240 s; owner to confirm (an alternative: raise the highest-income and total-clicks bases to 1e5). `move-on-delay` rose from 0.969-1.003 to 1.044-1.049. The three-location mini-config in `scenario.test.ts` holds no families either, for the reason it holds no achievements.
- Report version 9: `stats.achievements.families` (`total`, `byFamily`), a Family unlocks column and a `compare` row.

## Spec Change Log

- 2026-12-25 (post-Epic-8 fix, branch `agent/post-epic-8`): the owner took the alternative the build proposed (P0 #91 Q1) in part. The frozen OD2 value for total clicks (1000 / 10) became 1e5 / 10 in `FAMILY_CONSTANTS`, before v4 shipped; highest income per second stays 1e3 / 1000. Raising both bases to 1e5, as first applied, failed the owner's band on the cost of events to `active` (0.5 to 1.5% of region 1 time, owner decision 2026-12-21; seed 4 gave 0.399%), so the owner chose "clicks only" on 2026-12-25. With that config `active` and `baseline` complete region 1 in 3,632 to 3,646 s (3,383 to 3,385 s as built), `move-on-delay` is 0.971 to 0.976 (1.044 to 1.049 as built), events cost `active` 0.74 to 1.14%, and `idle` is unchanged. The frozen text above and the build's own notes (Implementation Notes, triage rows I-3 and I-23) record the build as it was and are not rewritten. `SCHEMA_VERSION` stays 4 (no field changed and v4 was never released, so no migration clamps `familyCounts`); `tests/fixtures/saves/v4.json` and the golden report were regenerated. Also in that fix: `settleAchievements` stops after `MAX_SETTLE_ROUNDS` (64) rounds (review finding 14).

## Review Triage Log

**Build's own review (bmad-build step 4, 2026-12-23).** Layers that ran, as independent subagents (general-purpose, Sonnet, high effort): Blind Hunter, Edge Case Hunter, Verification Gap. The first launch was killed by a usage limit and all three were relaunched. The Acceptance Auditor is not a layer of bmad-build's review; the acceptance mapping is in the PR. The independent `bmad-code-review` pass (four layers, with the Auditor's verdict) is recorded by that pass. The Verification Gap reviewer ran 24 mutants; 5 findings (rows 1, 6, 8, 9, 10).

| # | Layer | Finding | Verdict, disposition |
|---|-------|---------|---------|
| 1 | Blind, Edge, Gap | `Fete Favourite` is a UK spelling in a code string | low, patched |
| 2 | Blind | The reader's slack also applied to whole-number counters (999,999,999 clicks reached a 1e9 threshold) | low, patched: slack for Big counters only; two tests, mutation-checked |
| 3 | Blind, Edge | The comment "fits the 64" was false at a 48-character id | low, patched: the earlier 64-character id cap on generated ids and its comment are gone (generated ids are events and never saved) |
| 4 | Blind, Edge | `crossedBy` could loop for a step barely above 1 or a count past 2^53 | medium, patched: step floor 1.01 in the schema, estimate and loops clamped to the largest safe integer; tests for refusal, a sweep at every threshold and a counter of 1e9000000000000000 |
| 5 | Blind, Edge | A retune of a family base or step refuses saves holding more than the new thresholds | medium, patched in docs: architecture 9.3 lists it as a schema change; deferred entry to the owner (decide before v4 ships) |
| 6 | Blind, Gap | The event-cap test pinned neither the exact 64 nor which ones | low, patched: exact 64 / 65 boundary test, mutation-checked |
| 7 | Blind, Edge | Weak tests: 1000^100 "without a loop", mislabelled round-trip and stored-id tests, vacuous offline-settle assertion | low, patched: removed or retitled; settle test checks the exact event and a second settle |
| 8 | Gap | No test that a family unlock re-runs the evaluation (income cascade) | medium, patched: cascade test, mutation-checked. The second case (a win through a family bonus) is not added: the loop is the same one the hand-made unlocks use, covered by Story 8.1 |
| 9 | Gap | The down-correction loop in `crossedBy` has no test | low, patched: sweep test at and just under thresholds; the independent review showed the branch is reachable (base 1, step 1.01, a value just under threshold 58) and its test is row I-7 |
| 10 | Gap | The slack in the reader was unexercised | low, patched: a Big counter just under its threshold (inside the relative 1e-9 slack) loads |
| 11 | Blind, Edge | Restating comments (`thresholdOf`, `generatedName`, `raise`, `types.ts`, `NAMES`) | low, patched: trimmed |
| 12 | Blind | `generated` local shadows the `generated` function | low, patched: renamed `raised` |
| 13 | Edge | `generated(id, n)` accepted n above 2^53 | low, patched: `Number.isSafeInteger` |
| 14 | Blind | Empty family or pool names pass the schema | low, patched: non-empty strings, refusal rows |
| 15 | Edge | Worst case 7 x 64 events in one evaluation | low, deferred: owner decision (deferred-work entry on the cap) |
| 16 | Blind | `held.testing.ts` returns silently when it does not settle, and recomputes the count linearly | low, patched: it throws; the linear loop was replaced by `crossedBy` in the independent pass (row I-17) |
| 17 | Blind, Edge | Four of seven families are unreached by the per-PR harness (vacuous for them) | deferred: owner epic 9 (existing entry); covered by unit tests |
| 18 | Blind | Balance passes only on the tolerance bound; wording "inside" vs "above" | owner-to-confirm: deferred-work entry with the alternative; wording aligned |
| 19 | Blind | AC-to-test table missing, Triage Log empty | patched: this log; the mapping is in the PR |

**Independent review (`bmad-code-review`, 2026-12-23, PR #91).** Layers that ran, as independent subagents (Sonnet, high effort): Blind Hunter, Edge Case Hunter, Verification Gap (20 mutants) and Acceptance Auditor (verdict: PASS WITH FINDINGS; AC6 partly met, the harness reaches 3 of 7 families). The golden report reproduced byte for byte. Dispositions by the resolve and fix pass; mutation checks of the new tests are in the PR.

| # | Finding | Disposition |
|---|---------|-------------|
| I-1 | derive memo check on `familyCounts` deletable | patched: derive.test.ts case, mutation-checked (killed) |
| I-2 | "one ulp" wording; slack 1e-9 relative; BIG_COUNTERS untested | patched: wording in architecture, spec and payload comment; test parametrised over the three Big counters, inside and outside the slack; widening to 1e-3 and cutting BIG_COUNTERS both killed |
| I-3 | v4.json configHash differed from the config | patched: regenerated with `--overwrite` (v4 unreleased); golden configHash f5f598548315bc42 matches |
| I-4 | Cod Almighty on activeHeld seed 1 (win met at arrival) | patched in docs: deferred entry, owner decision; the 8.3 resolved line corrected |
| I-5 | Architecture 13.5 stuck at version 8 | patched: Version 9 paragraph, sample at 9 with the families block |
| I-6 | 64-event cap missing from 6.7 and 9.1 text; entry overstated 448 | patched: stated in both, entry reworded |
| I-7 | `crossedBy` down-correction loop deletable | patched: test with a value just under threshold 58 of base 1, step 1.01; deleting the loop killed |
| I-8 | "evaluates again after a family unlock" could not fail | patched: compares with `crossedBy` of the final income, and requires more than the first-round count |
| I-9 | Hand-made id in generated form test passes on the id regex | patched: retitled as the regex pin |
| I-10 | Empty-record load test: catch-up hides the input | patched: asserts the number of unlock events raised per input |
| I-11 | Big pow inexact (base 5, step 2, n=37 and 50) | test side patched: plain-number sweep (just over and just under); production side deferred, unassigned |
| I-12 | Family id "constructor" reads the prototype | verified real (`counts['constructor']` is a function and `?? 0` keeps it); patched: schema refuses ids found on `Object.prototype`, test failed first, mutation killed |
| I-13 | "within a few thresholds" false at large exponents | wording patched; rest deferred, unassigned |
| I-14 | No round cap in `settleAchievements`; no step vs bonus cross-check | deferred, unassigned |
| I-15 | Family unlocks column untested | patched: header, separator and total cell asserted; renaming the header killed |
| I-16 | Restating comments | patched: trimmed (FamilyLine, generated, test and helper header) |
| I-17 | `held.testing.ts` uncapped linear loop | patched: uses `crossedBy` |
| I-18 | Lap suffix name collision | deferred, unassigned |
| I-19 | Idle events-countered test cannot fail | patched: removed (the three reached families are covered; disclosed as epic 9 follow-up) |
| I-20 | Triage Log header count and row 3 wording | patched: count 5 with rows named, row 3 reworded |
| I-21 | Architecture rng stream, undefined `n`, 9.3 sample | patched |
| I-22 | AC4 v3 save multiplier not asserted | patched: multiplier asserted after the first and second loads |
| I-23 | Base active/baseline region time 3,383 to 3,385 s; 1e5 alternative | deferred: owner decision (decide before v4 ships); not applied |
| I-24 | 64-event cap not contradicted by an AC | dismissed as behaviour; docs patched (I-6) |

## Design Notes

**Owner-to-confirm readings** (documents silent; simplest reading taken):
- Name pools are placeholders (five names per family, then the pool repeats with the lap number).
- The cap on events raised per family per evaluation (a load or a settle that crosses many at once) is an implementation limit; the count and the bonus are exact.
- The generated unlock event carries the id `family:<family-id>:<n>`.
- A v3 save catches up on its first evaluation instead of in `migrations[3]`.

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit` -- expected: pass
- `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`, `npm run sim:nightly`, `make integration` -- expected: pass
- `npm run test:e2e` -- expected: pass (the Copy diagnostics e2e pins the schema version)
