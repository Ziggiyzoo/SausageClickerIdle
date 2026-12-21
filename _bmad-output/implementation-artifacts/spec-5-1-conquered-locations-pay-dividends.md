---
title: 'Story 5.1: Conquered locations pay dividends'
type: 'feature'
created: '2026-12-21'
baseline_commit: '952ebcc5ce62f0759e994216da097fe4833c3727'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A conquered location's record (Story 4.3) pays nothing, so moving on feels like starting over. Serves FR17, FR21, G1 (epics.md, Story 5.1). Balance-affecting.

**Approach:** `derive` adds one Cash line per conquered location, `dividendPct * currentLocationIncome`, where `currentLocationIncome` is the income of the location being played excluding every dividend line. The lines join total income, so cash accrual, the win check and share (Story 4.1) all use the total. The harness records the dividend share of income on every sample.

## Boundaries & Constraints

**Always:** Percentages add, never multiply. A dividend never feeds its own base (no feedback). Move on keeps `conquered` and resets Cash, items and Grill Master (D16, Story 4.2). `core` stays pure and deterministic; step size never changes the result. A new derive input joins derive's memo key. Config keys, no literals. Owner decisions OD1 (only the named placeholder values may be retuned, each owner-to-confirm), OD2 (the final location's record is not refreshed: the current location never pays itself, so this has no Phase 1 effect), OD3 (the `move-on-delay` measurement is Story 5.2's) and OD4 apply.

**Never:** Dividend upgrades, Shares, the Franchise tree, the dividend-band target or `moveOn` stage, `--phase-exit` in CI (5.2 to 5.4); any change to targets, `TOLERANCE`, formulas, the Epic 2 economy or Epic 4 rival values; a UI; a save loader.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| No record | `conquered` empty | no lines, `dividendIncome` 0, total income = location income | N/A |
| Two records | pcts 0.02 and 0.05, location income I | lines 0.02 I and 0.05 I; total 1.07 I (add, not 1.0 x) | N/A |
| Current location's own record | final location won (record at its win) | no line for it | N/A |
| Event on your income | `yours` event x0.5 | the total, dividends included, is halved; `incomeBeforeEvents` is not | N/A |
| Move on | won, next location | `conquered` kept, new location income 0 so lines 0; Cash, items, Grill Master reset | N/A |
| Share | dividends > 0 | share reads total income | N/A |
| Bad record | pct NaN, negative or above 1 | derive throws `StateError` | `StateError` |

</frozen-after-approval>

## Code Map

- `src/core/state/derive.ts` -- adds the dividend lines; `conquered`, `region`, `location` join the memo key; new `Derived` fields `locationIncomeBeforeEvents`, `dividends`, `dividendIncome`. `incomeBeforeEvents` becomes the total. `clickValue` stays on location income.
- `src/core/state/types.ts` -- `Derived`, `DividendLine`; update the `conquered` comment.
- `src/core/state/apply.ts` -- counter goal reads `locationIncomeBeforeEvents` so Epic 4's counter economy is unchanged.
- `src/core/state/derive.test.ts` -- memo-key lists move `conquered`, `region`, `location` into `MEMO_KEY`.
- `src/sim/recorder.ts`, `report.ts` -- `Sample` gains `dividendIncome` and `dividendShare`; `REPORT_VERSION` 4 (owner decision 2026-12-18: bump at the next shape change).
- `tests/fixtures/reports/phase1.json` -- regenerated.
- Docs: `game-architecture.md` (6.1 conquered note, derived section, 13.3), GDD end-of-slice note, `docs/standards/testing.md`, `sprint-status.yaml`.
- Reuse: `winCheck`, `createDominance.conquer`, `bumpRevision`, `deepFreeze`. Do not change `src/core/rival/*`, `moveon.ts`.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/state/dividend.test.ts` (new; the win, step and share cases live there), `derive.test.ts`, `src/sim/run.test.ts`, `report.test.ts` -- failing tests first, seen red
- [x] `src/core/state/derive.ts`, `types.ts`, `apply.ts` -- implement
- [x] `src/sim/recorder.ts`, `report.ts` -- per-sample dividend share
- [x] golden, architecture, GDD, testing standard, `sprint-status.yaml` -- update

**Acceptance Criteria:**
- Given a Move on from a won location, when it runs, then the location is in `conquered` with its `startDividendPct`.
- Given conquered locations, when I derive, then each pays `pct * currentLocationIncome` on its own line, excluding all dividend lines from that base, and the percentages add (property test).
- Given a Move on, when the next location loads, then Cash, items and Grill Master reset and `conquered` is kept.
- Given dividend lines, when I derive income, then they are in total income and share uses the total.
- Given the `active` profile, when the harness runs, then each sample reports the dividend share and the run passes.

## Implementation Notes

- Red run before the code (16 failures): `src/core/state/dividend.test.ts` (12: no lines when nothing is conquered; pays each location its percentage on its own line; never feeds a dividend into its own base; pays nothing for the location the player is in; adds the percentages and never multiplies them (property); refuses a percentage that is not 0 to 1; cuts the dividends with a `yours` event; share reads the total; leaves the counter goal on the location income; Move on adds the record then pays it; keeps the dividends across a second Move on; pays nothing for the final location), `derive.test.ts > serves a fresh result when only the conquered list differs on an unchanged revision`, `report.test.ts > carries version, meta, stages, samples and verdict` (version 4), `run.test.ts > runOne market share > samples the dividend share ...` and `> has a held run pay more of its income as dividends ...`. After the code `cli.test.ts` and `compare.test.ts` needed their version-3 literals moved to 4.
- Mutation check: switching the counter goal back to `incomeBeforeEvents` makes the counter-goal test fail.
- Harness (seeds 1 to 5, all four profiles, overall pass before and after; `dividend-band`, `milestone-1000-reachable` and `move-on-delay` still `not-yet-available`). Seed 1 region completion: idle 10888 s to 10341 s, active 4212 s to 4168 s, activeHeld 6000 s to 5692 s. Location wins stay inside their targets; the first location (no dividend) is unchanged. End dividend share: idle 0.057, active 0.058, activeHeld 0.133. No balance value was retuned (OD1 not used).
- Assumptions, owner to confirm: (1) dividends are taken on income before events and the event then scales the total, so a `yours` event cuts dividends too; (2) `clickValue` and the counter goal read the location income, not the total, so Epics 2 and 4 are unchanged; (3) the bot's payback gain reads total income, so it sees what an item adds to dividend-paying income; (4) `REPORT_VERSION` 4 for the new sample fields (owner decision 2026-12-18); (5) `startDividendPct` is the only percentage until Story 5.2 adds upgrades; (6) a percentage outside 0 to 1 throws.
- Failure paths: no subscriber, loop or lifecycle change (not applicable). Bad input: a non-finite or out-of-range stored percentage throws `StateError` in derive (test). Time not finished: dividends are constant between boundaries, so step-size invariance holds (test).

## Spec Change Log

## Review Triage Log

Three independent subagents ran (Blind Hunter, Edge Case Hunter, Verification Gap), general-purpose, sonnet, high effort, from a diff of everything but the golden JSON and the sprint file. The verification-gap reviewer restored backup copies of source files after its mutation tests and overwrote one in-progress edit of mine; I re-applied it and re-ran `make lint unit`.

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| Memo test does not isolate `location`/`region` (BH, VG) | medium | patch | Real: the first `derive.ts` key also lacked the `location` term at one point; test now reuses one list and revision and varies `location` then `region`, and failed before the key was fixed. |
| No cross-region test (BH) | low | patch | Added `pays a record from another region even at the same location index`. |
| "A dividend can win" test only `<=` (BH, EC, VG) | medium | patch | Now asserts the record wins at fewer buys than none and that an income exists where only the total reaches the threshold. |
| Property-test comment wrong; float flake risk (BH, EC) | low | patch | Comment fixed; the `toBeCloseTo(..., 6)` tolerances are absolute, over Big doubles for at most 60 trays, and have not flaked. |
| Bad current-location record not validated (BH, EC, VG) | medium | patch | Validation moved before the skip; test covers it. |
| `targets.test.ts` exemption table still `[3]` for `report.ts` (BH, EC) | low | patch | Now `[4]`. |
| Docs still say counter goal reads `incomeBeforeEvents` (BH) | medium | patch | Architecture Story 4.6 paragraph updated; epics.md left (planning text states the intent, not the field). |
| Policy and income-curve now read the total (BH, EC, VG) | low | patch | Recorded in the architecture dividends paragraph and in the assumptions; harness before/after in the PR. |
| `dividendIncome` before events vs `income` after (EC, VG) | low | patch | Comment on `Sample` says so. |
| Spec Tasks name `win.test.ts` and `step.test.ts`, which the diff does not touch (EC) | low | patch | Task line corrected. |
| `dividendShare` value not pinned (VG) | low | defer | Report-only telemetry; range, zero-before-conquest and held-vs-quick checks exist. |
| In-place push to `conquered` serves stale memo (EC) | false | none | State is deep-frozen; every producer builds a new array. |
| Validation belongs in the loader (BH) | low | defer | Story 7.1's loader is already owed validation of `conquered` (existing entries); derive's throw is the backstop. |
| Diff omitted golden, spec, sprint file (BH) | false | none | By design for size; the golden is regenerated by the documented command and the golden test passes. |
| Post-review pass (2026-12-21): Move on record, payback policy, `yours`-event share denominator, memo and other comments, stale docs, owners (review findings 1 to 17) | low to medium | patch | `dividend.test.ts` asserts the stored record against `core.dominance.score`; `policy.test.ts` pins the total in the payback gain; new `recorder.test.ts` pins the share denominator. Each failed against a broken source before being restored. |
| `dividendShare` NaN when income overflows (review 10) | false | none | `Big` saturates at the exponent limit and `isFinite` is false only for NaN, which `gt(..., ZERO)` already sends to 0; the guard changes nothing. |
| Duplicate `conquered` records pay twice (review 15) | low | defer | Added to the Story 7.1 loader entry (unique region/location pairs). |
| Hard-coded report version `4` in CLI, compare and report tests (review 18) | low | none | Deliberate where the test is about that version. |

## Design Notes

Dividends are taken on the income before events, and the event then scales the total, so a `yours` event cuts the dividends too (the same as a dividend on the cut income). The counter goal and click value read the location income alone: dividends do not make countering harder or clicks stronger, so Epics 2 and 4 are unchanged. Memo key: `conquered` by identity (the win check appends the final record without a revision bump of its own), plus `region` and `location`, which decide which record is the current location's.

## Verification

**Commands:**
- `scripts/toolchain-check.sh` and `make lint unit` -- expected: pass
- `make integration` -- expected: pass (build, smoke, Playwright, harness)
- `npm run sim -- run --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5` -- expected: overall verdict pass
