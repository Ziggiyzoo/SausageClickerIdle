---
title: 'Story 8.1: Achievement framework and income bonus'
type: 'feature'
created: '2026-12-23'
baseline_commit: 'd5130671bb49ecc6ebf6ef8aa512641c22148078'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The game has no achievements: nothing records a milestone, nothing gives the permanent income bonus, and the counters Epic 8's families need are missing from state and the save. Serves FR36, G1 (epics.md, Story 8.1). Balance-affecting (marked with the balance sign); payload-changing.

**Approach:** A data-driven framework in `core/achievements`: `data/achievements.ts` lists achievements (id, a condition on a named counter or a core event, an optional QoL unlock); the core evaluates them after every action and boundary, stores unlocked ids in state and raises `achievementUnlocked`. `derive` adds `ACHIEVEMENT_BONUS` per unlocked achievement additively. New counters (Cash earned, highest income per second, customers served) join the payload. `SCHEMA_VERSION` goes 1 to 2 with `migrations[1]` and `tests/fixtures/saves/v2.json`. The harness report gains achievement counts. This story ships the framework with an empty shipped list; Story 8.2 supplies the hand-made list (owner decision OD0, the brief).

## Boundaries & Constraints

**Always:**
- Bonus is `1 + n * ACHIEVEMENT_BONUS` with `n` the unlocked count, applied to location income beside the Franchise Handbook (so click income share, dividends and offline credit follow it; the flat click part does not).
- An achievement unlocks once; evaluation follows the action or boundary that changed the counter (apply, each boundary, the end of a step, an offline settle, a load). An offline settle never runs the win check (A-1); it advances Cash and Shares earned, not clicks, events countered or highest income.
- Counters never decrease (relative 1e-12 for Big sums, OD6). Shares counters read `sharesEarned`. Locations conquered is `conquered.length`.
- Move on keeps achievements and counters.
- Defaults live in the migration step; a v1 save has no earlier history, so every new counter starts at its initial value below.
- `SCHEMA_VERSION` 1 to 2 (payload gains `achievements`, `cashEarned`, `highestIncome`, `customersServed`). `v1.json` is unchanged.

**Never:** Ship the 8.2/8.3/8.4 achievements or families. Add the buy-amount or auto-counter behaviour (8.5). Multiply the bonus. Change targets, TOLERANCE or earlier-epic values. Edit `.github/workflows/`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error Handling |
|----------|--------------|----------|----------------|
| Counter condition met | `clicks` reaches threshold | unlocks once; id in state; `achievementUnlocked` with `id` raised; revision bumps | N/A |
| Already unlocked | counter keeps rising | no second unlock or event | N/A |
| Event condition | core event of that type (and id) raised | unlocks | N/A |
| n unlocked | n = 0, 1, 3 | income x (1, 1.01, 1.03) | N/A |
| Move on | achievements and counters held | kept | N/A |
| Offline settle | away 1 h | `cashEarned`, `sharesEarned` up; `clicks`, `eventsCountered`, `highestIncome` unchanged; a Cash total unlock fires, no win | N/A |
| Save and load | state with unlocks and counters | all persist | unknown or repeated achievement id refused (`invalid`) |
| v1 save | `v1.json` | migrates to v2 with `achievements: []`, `cashEarned: 0`, `highestIncome: 0`, `customersServed: 0`; loads; plays a minute | v1 input mismatch is a `migration` refusal |
| Config | achievement with unknown counter, duplicate id, negative threshold, event id on a wrong event | config refused with the path | `ConfigError` |
| Harness | any profile | report carries unlocked count, total and counters | N/A |

</frozen-after-approval>

## Code Map

- `src/core/achievements/achievements.ts` (new): `createAchievements(config, derive)` returns `evaluate(state, ctx, trackIncome)` (raises `highestIncome` unless offline, unlocks, emits, bumps revision; same object when nothing changed) and `unlocked(state, feature)`; the counter readers sit in it.
- `src/core/config/schema.ts`, `fixture.ts`, `index.ts`: `achievements` list (id at most 64 characters), duplicate-id check, event-id rule, `COUNTER_NAMES`, `ACHIEVEMENT_EVENT_TYPES`; `tinyConfig` gets `[]`. `src/data/achievements.ts` (empty list, comment) and `src/data/index.ts`.
- `src/core/state/types.ts`, `state.ts`: new fields, `achievementUnlocked` event (the unused `achievement` type removed), `serializeState`. `derive.ts`: `achievementMultiplier` in `Derived`, memo key.
- `src/core/state/apply.ts` (wrapper `after`, `cashEarned` in click and welcome-back claim), `step.ts` (`cashEarned`, `after` at the end), `offline/settle.ts` (`cashEarned`, evaluate without win or income tracking), `index.ts` (`check` = win then achievements, until stable; `checkWin` runs it; `finish` on load).
- `src/core/save/payload.ts` (v2 reader, id rules), `migrations/index.ts` plus `v1.schema.ts` (strict v1 input) and `migrations[1]`; `SCHEMA_VERSION` 2.
- `src/sim/run.ts`, `types.ts`, `report.ts`: `stats.achievements`, `REPORT_VERSION` 8, Markdown section; `findFault` finite checks. `tests/fixtures/saves/v2.json`, `tests/fixtures/reports/phase1.json`. `recorder.ts`, `compare.ts` and `save-fixture.ts` are unchanged (a compare row is deferred to Story 8.2).
- Docs: architecture 6.7 and 9.1, 13.5, `testing.md` (report version), epics.md 8.1 as built, `deferred-work.md` (owner 8.1 entries).
- Reuse: `winCheck` pattern, `bumpRevision`, `emit`. Not changed: targets, `balance.ts`, workflows.

## Tasks & Acceptance

**Execution:**
- [x] Tests first in their own `test:` commit (red for the right reason).
- [x] Config schema, data file, state fields, evaluator, derive bonus, wiring, counters.
- [x] Payload reader, `migrations[1]`, `SCHEMA_VERSION` 2, `npm run fixture:save` for `v2.json`.
- [x] Harness report counts, golden regenerated with the exact "what moved" statement.
- [x] Docs, deferred-work (close or re-own), spec and sprint status to `review`.

**Acceptance Criteria:** the seven Given/When/Then blocks of epics.md Story 8.1, each mapped to a test in the PR.

## Implementation Notes

- Build order: `test:` commit of the acceptance tests (red: config refused the new key, v2 fixture absent), then the framework, then docs. Files as in the Code Map, plus `src/core/save/migrations/v1.schema.ts` (strict v1 input), `tests/fixtures/saves/synthetic/chain.ts` (`bumpChain` now sits on the real current version, so the seam tests survive any bump) and the pinned config hash in `config.test.ts`.
- `createApply`, `createStep` and `createSettle` take a trailing evaluator. The core builds `settleAchievements(withWin)`: evaluate, and while an unlock happened run the win check (online only) and evaluate again. `check` is win check then that loop; the step's per-boundary check, `checkWin` and the load's `finish` use it. A new `GameState` field set was added to the derive memo test (`achievements` is in the key; the counters are not inputs).
- `SCHEMA_VERSION` decision: 1 -> 2, because the payload gains four fields (`achievements`, `cashEarned`, `highestIncome`, `customersServed`). `migrations[1]` sets `[]`, `0`, `0`, `0` in the step; `v2.json` made by `npm run fixture:save`; `v1.json` byte-identical (a test pins its SHA-256).
- Harness: report version 8 (`stats.achievements`). Shipped list empty, so `unlocked` is 0 of 0 on all 20 golden runs: the harness half of the unlock AC is vacuous and the real unlock paths are covered by `src/core/achievements/achievements.test.ts` and `src/sim/report.test.ts` (test config). Golden moved only in `reportVersion`, `meta.configHash` (the config gained `achievements`), `meta.gameVersion` (0.0.0 to 0.1.0, the package version, which the golden predates) and the new `stats.achievements`; decisions, clicks, stages, samples, targets, verdicts and every income figure are identical on all 20 runs.
- The v2 fixture's `achievements` is empty for the same reason; the fixture shape test names it beside `boundaries` as a field a real run cannot fill yet.

## Spec Change Log

## Review Triage Log

**Build's own review (bmad-build step 4, 2026-12-23).** Layers that ran, as independent subagents (general-purpose, Sonnet, high effort): Blind Hunter, Edge Case Hunter, Verification Gap. The Acceptance Auditor is not a layer of bmad-build's review; the acceptance mapping was checked by hand (each of the seven epics.md blocks has a test, listed in the PR). The independent `bmad-code-review` pass (four layers, with the Auditor's verdict) is recorded below.

| # | Layer | Finding | Verdict, disposition |
|---|-------|---------|---------|
| 1 | Blind | Spec Code Map names `bonus(count)`, `recorder.ts`, `compare.ts`, `save-fixture.ts` and "6.6" that the diff does not have | low, patched: Code Map rewritten to the real files |
| 2 | Blind | `v2.json` and `phase1.json` not in the diff | false: the reviewer's diff excluded the two generated JSON files on purpose (I left them out to keep it small); both are committed |
| 3 | Blind, Edge | An offline settle that unlocks raises `highestIncome`, against the rule that a settle does not advance it | medium, patched: `evaluate(..., trackIncome)` is false offline; test `an offline settle leaves highestIncome behind` |
| 4 | Blind | Test title promises Move on and a rival event it does not run | low, patched: title says what the test does; Move on keeps counters is the AC4 test |
| 5 | Blind | `cashEarned` exclusions (Float gift) and multi-click trains untested | medium, patched: test compares the train's paid and counted Cash and shows Move on's Float is not counted |
| 6 | Blind | `locationsConquered` is `conquered.length`, which a Phase 2 reset may clear | low now, deferred (owner P2-E2): no reset exists in Phase 1 |
| 7 | Blind | Evaluation scans the whole list and outbox; generated families never run out | low now, deferred (owner story 8.4) |
| 8 | Blind | Event-type list hand-copied from the `GameEvent` union and too wide | low, patched: a test pins the list to the union's type names; trimming it is left (8.2 to 8.5 may use any) |
| 9 | Blind, Edge | Reader caps an achievement id at 64 characters, the config does not | medium, patched: config caps at 64; test round-trips a 64-character id and refuses 65 |
| 10 | Blind | Acceptance mapping and review logs missing | patched: mapping in the PR, this log filled |
| 11 | Blind, Gap | Event conditions untested through `step` | medium, patched: test `eventStart` through a step, dated at the boundary (mutation: passing `winCheck` to `createStep` now fails it) |
| 12 | Blind | A duplicate assertion test at the end of the save tests | low, patched: removed |
| 13 | Blind | Architecture report example still shows version 7; `highestIncome` vs `highestIncomePerSecond` | low, patched: example is version 8 with `achievements`; the field name is the state's, the counter name is the config's (architecture 6.7 says so) |
| 14 | Edge | A step that stops at `MAX_BOUNDARIES_PER_STEP` returns without the end-of-call evaluation | low, rejected: each boundary already runs the check, the carried `pending` is stepped by the next call, and a guard adds a branch for a delay of one call |
| 15 | Edge | One long step crossing a Cash threshold early gives the bonus late, so Cash depends on the slicing | low, rejected: documented as owner-to-confirm (unlock dated at the end of the step, at most one step late); the runtime steps in ticks and the harness in bounded hops |
| 16 | Edge | `pending` still set when the end-of-call evaluation runs | false: neither the evaluator nor the win check reads `pending`, and it is reset in the same return |
| 17 | Gap | Unlock, win and next unlock chain in `settleAchievements` unverified (single-round mutant passes) | medium, patched: two-achievement chain test (the mutant now fails) |
| 18 | Gap | `core.achievements.unlocked` untested | low, patched: test |
| 19 | Gap | Spec lists files not changed; literal `2` in two save tests | low, patched (as 1); the literal pins are intended |

**Independent review (`bmad-code-review`, 2026-12-23).** Layers that ran, as independent subagents (Sonnet, high effort): Blind Hunter, Edge Case Hunter, Verification Gap and Acceptance Auditor (verdict: PASS WITH FINDINGS). The reviewers ran about 40 mutants against a budget of 20 (noted, no action). They did not run the suites themselves. Dispositions by the resolve and fix pass; "patched" items are test-first where code or tests changed.

| # | Finding | Disposition |
|---|---------|-------------|
| 1 | Settle `shareAfter` omits an offline unlock's lift | patched (docs and test): the summary describes the absence alone (A-1); test with an unlocking achievement pins `shareAfter <= shareBefore` and a higher share on the returned state; owner-to-confirm, keep the code |
| 2 | No running `yours` event in the highest-income test | patched: test with a x3 `yours` event; mutant `incomePerSecond` fails it |
| 3 | Report counters weakly asserted; `pacing` omits `stats.achievements` | patched: every counter asserted against the final state, `achievementStats` tested with distinct values, `achievements` added to `pacing` |
| 4 | Architecture 7.1 decode paragraph stale | patched: names the achievement evaluation and the revision |
| 5 | Architecture 9.1 "Refused, not clamped" lacks the unlisted id | patched |
| 6 | Event conditions not retroactive | deferred, owner story 8.2; limit recorded in the Design Notes and 6.7 |
| 7 | Locations conquered at win versus Move on | patched (docs and test): reading stated; test pins 0 at the win and 1 after Move on |
| 8 | Threshold schema accepts 0 and fractions; no reachability check | deferred, owner story 8.2 |
| 9 | Save refusal table lacks non-finite, long id and long list rows | patched: rows added (the 64-character and list-length rows are equivalent mutants, because the config's own id cap and the unlisted-id rule refuse the same input) |
| 10 | `findFault` counter check unpinned | patched: unit assertions for each counter |
| 11 | `evaluate` identity comment false | patched |
| 12 | Restating comments (seven places) | patched: deleted or cut to the non-obvious part |
| 13 | Stale "(2)", the empty-list note in the Markdown, "a unlock" | patched |
| 14 | Vacuous checks | patched: the shipped-list uniqueness test and the report tautology removed; the monotonic test asserts the counters advance and the achievement unlocks |
| 15 | No fixture with non-empty achievements | deferred, owner story 8.2 |
| 16 | One boolean for win check and income tracking | deferred, owner unassigned |
| 17 | Click path computes the product twice; no Cash property | deferred, owner story 9.1 |
| 18 | Rival share rises with each unlock | patched (docs and test); owner-to-confirm, keep the code |
| 19 | Triage Log pending | patched: this table |

Questions: 1 owner-to-confirm (keep); 2 resolved (`conquered.length`, GDD D17 and Dividend Day); 3 resolved and noted (story 8.4 deferred entry); 4 owner-to-confirm (not retroactive; Story 8.2 prefers state-derived conditions).

## Design Notes

**Owner-to-confirm readings** (documents silent; simplest reading taken):
- Bonus applies where the Handbook does (location item income; dividends, click share and offline follow; the flat click part does not).
- `cashEarned` counts income, counted clicks, offline credit and the welcome-back x2; not `START_CASH`, the Float in the Till gift or debug grants.
- `highestIncome` is the highest `incomeBeforeEvents` (a rival event does not move it); an offline settle does not advance it.
- A v1 save's earlier play is unknown: `cashEarned` starts at 0; `highestIncome` is 0 and the load's evaluation lifts it to the current income.
- Unlock time is the end of the step or action that found the condition true, late by at most one step.
- An unlock found offline may lift share; the win is recorded at the next boundary or action, never inside a settle (A-1).
- The shipped list is empty, so the harness counts unlocked as 0 of 0; the real unlock paths are tested with a test config.
- `summary.shareAfter` of a welcome-back is the absence's effect alone (A-1: `shareAfter <= shareBefore`); an offline unlock lifts the returned state's share, effective on return. Tested with an unlocking achievement.
- Locations conquered is `conquered.length`: a location counts at Move on, or at the win for a region's last location; a won-not-moved-on location is not yet counted. No payload field; Dividend Day (Story 8.2) reads the same records.
- The rival's share rises with each unlock, because the bonus feeds the income the share is read from. Owner-to-confirm.
- Known limit: an event condition is not retroactive (it reads the unsaved outbox). Story 8.2 prefers state-derived conditions, and the zero, fractional and unreachable-threshold schema rules are Story 8.2's (`deferred-work.md`).
## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit` -- expected: pass
- `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`, `npm run sim:nightly`, `make integration` -- expected: pass
- `npm run test:e2e` only if `src/ui`, `src/debug` or `src/app` change.
