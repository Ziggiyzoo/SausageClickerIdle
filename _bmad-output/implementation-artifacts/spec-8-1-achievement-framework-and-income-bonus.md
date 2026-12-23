---
title: 'Story 8.1: Achievement framework and income bonus'
type: 'feature'
created: '2026-12-23'
baseline_commit: 'd5130671bb49ecc6ebf6ef8aa512641c22148078'
status: 'in-progress'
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

- `src/core/achievements/` (new): `createAchievements(config, derive, context)` returns `evaluate(state, ctx)` (tracks `highestIncome`, unlocks, emits, bumps revision; same object when nothing changed), `bonus(count)`, `unlocked(state, feature)`; `COUNTER_NAMES` and readers.
- `src/core/config/schema.ts`, `fixture.ts`, `index.ts`: `achievements` list, duplicate-id check, event-id rule; `tinyConfig` gets `[]`. `src/data/achievements.ts` (empty list, comment) and `src/data/index.ts`.
- `src/core/state/types.ts`, `state.ts`: new fields, `achievementUnlocked` event (the unused `achievement` type removed), `serializeState`. `derive.ts`: `achievementMultiplier` in `Derived`, memo key.
- `src/core/state/apply.ts` (wrapper `after`, `cashEarned` in click and welcome-back claim), `step.ts` (`cashEarned`, check after boundaries and at the end), `offline/settle.ts` (`cashEarned`, evaluate without win), `index.ts` (`check` = win then achievements, until stable; `checkWin` runs it; `finish` on load).
- `src/core/save/payload.ts` (v2 reader, id rules), `migrations/index.ts` plus `v1.schema.ts` (strict v1 input) and `migrations[1]`; `SCHEMA_VERSION` 2.
- `src/sim/recorder.ts`, `run.ts`, `report.ts`: `stats.achievements`, `REPORT_VERSION` 8, Markdown section; `compare.ts` unlocked row; `findFault` finite checks; `save-fixture.ts` allows the empty shipped list. `tests/fixtures/saves/v2.json`, `tests/fixtures/reports/phase1.json`.
- Docs: architecture 6.6 and 9.1, `testing.md` (report version), epics.md 8.1 as built, `deferred-work.md` (owner 8.1 entries).
- Reuse: `winCheck` pattern, `bumpRevision`, `emit`. Not changed: targets, `balance.ts`, workflows.

## Tasks & Acceptance

**Execution:**
- [ ] Tests first in their own `test:` commit (red for the right reason).
- [ ] Config schema, data file, state fields, evaluator, derive bonus, wiring, counters.
- [ ] Payload reader, `migrations[1]`, `SCHEMA_VERSION` 2, `npm run fixture:save` for `v2.json`.
- [ ] Harness report counts, golden regenerated with the exact "what moved" statement.
- [ ] Docs, deferred-work (close or re-own), spec and sprint status to `review`.

**Acceptance Criteria:** the nine Given/When/Then blocks of epics.md Story 8.1, each mapped to a test in the PR.

## Implementation Notes

## Spec Change Log

## Review Triage Log

## Design Notes

**Owner-to-confirm readings** (documents silent; simplest reading taken):
- Bonus applies where the Handbook does (location item income; dividends, click share and offline follow; the flat click part does not).
- `cashEarned` counts income, counted clicks, offline credit and the welcome-back x2; not `START_CASH`, the Float in the Till gift or debug grants.
- `highestIncome` is the highest `incomeBeforeEvents` (a rival event does not move it); an offline settle does not advance it.
- A v1 save's earlier play is unknown: `cashEarned` starts at 0; `highestIncome` is 0 and the load's evaluation lifts it to the current income.
- Unlock time is the end of the step or action that found the condition true, late by at most one step.
- An unlock found offline may lift share; the win is recorded at the next boundary or action, never inside a settle (A-1).
- The shipped list is empty, so the harness counts unlocked as 0 of 0; the real unlock paths are tested with a test config.

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit` -- expected: pass
- `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`, `npm run sim:nightly`, `make integration` -- expected: pass
- `npm run test:e2e` only if `src/ui`, `src/debug` or `src/app` change.
