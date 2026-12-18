---
title: 'Story 4.1: Rival income and market share'
type: 'feature'
created: '2026-12-18'
baseline_commit: 'bccbb08ab28f8c022e5c71d7b567a39111c28422'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** There is no rival, so nothing compares the player's income with anything and the share bar has no number. Serves FR10, G1 (epics.md, Story 4.1). Balance-affecting.

**Approach:** A new `src/core/rival/` module computes each location's `RIVAL_BASE`, `RIVAL_LIMIT` and growth from config, the rival's income in closed form from rival seconds since arrival, and `share = yourIncome / (yourIncome + rivalIncome)`. `GameState` gains the current location and an arrival time; the core exposes `core.rival`. The harness samples share over time.

## Boundaries & Constraints

**Always:** Values from config, never literals. Rival income is a `Big` (region base grows as `RIVAL_REGION_STEP^(region-1)`, which exceeds a double for generated regions). Closed form only, no per-tick integration. Derived values are never stored. `share` is a plain number in [0, 1], 0 when both incomes are 0. `core` stays pure (no clock, `Date`, `Math.random`). Seeds 1 to 5 still give identical reports.

**Never:** The win check, `peakShare`, `heldSince` (Story 4.2), Move on and location progression (4.2, 4.4), rival events (4.5), offline rival time (Epic 6), any UI, any change to targets, `TOLERANCE`, formulas or the Epic 2 economy, any consumption of the RNG.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Start of location | `t = 0` | `rivalIncome = RIVAL_BASE` | N/A |
| Long wait | `t` very large | `rivalIncome` equals `RIVAL_LIMIT`, never above | N/A |
| Both zero | income 0, rival 0 (`RIVAL_REGION_BASE` 0) | `share = 0` | no division by zero |
| No income | income 0, rival above 0 | `share = 0` | N/A |
| Huge income | income about 1e300 or beyond a double | finite share in [0, 1] | N/A |
| Purchase | income rises, `t` unchanged | `share` rises at once | N/A |
| Time passes | income constant, `t` rises | `share` never rises, falls while below the ceiling | N/A |
| Arrival after `time` | `arrivedAt > time` | `t` clamps to 0 | N/A |
| Bad state | `region` or `location` not in config, or non-finite time | throws `StateError` | ASVS 2.2.1 |

</frozen-after-approval>

## Code Map

- `src/core/rival/rival.ts` -- new: `createRival(config, derive)` returns `base`, `limit`, `growth` (per region and location index), `incomeAt`, `income(state)`, `share(state, ctx)`. `src/core/rival/index.ts` re-exports.
- `src/core/state/types.ts`, `state.ts` -- `GameState` gains `region`, `location` (0-based indexes into `config.regions`) and `arrivedAt` (simulation time of arrival); `initialState` sets 0, 0, 0; `serializeState` saves them.
- `src/core/state/derive.ts` -- unchanged: rival income varies with `time`, so it must not sit in the memoised `Derived`. `derive.test.ts` classifies the three new fields as not-an-input.
- `src/core/index.ts` -- `Core.rival`; export the types.
- `src/sim/run.ts`, `report.ts`, `compare.ts` -- `Sample.share`; fault if share is not finite; Markdown share section; `compare` shows end share. `REPORT_VERSION` stays 2 (additive field).
- `tests/fixtures/reports/phase1.json` -- regenerate (samples carry `share`).
- `game-architecture.md` §6.1, §8.2, §13.5; GDD "Market share and the rival" -- update.
- Reuse: `src/data/balance.ts` (`RIVAL_*`), `src/data/regions.ts` (`rivalGrowthScale`), `Big` facade (`pow`, `mul`, `add`, `div`, `min`).

## Tasks & Acceptance

**Execution:**
- [x] `src/core/rival/rival.test.ts`, `src/core/state/state.test.ts`, `src/sim/*.test.ts` -- write failing tests first (ATDD), see them red
- [x] `src/core/rival/*`, state files, `src/core/index.ts` -- implement
- [x] `src/sim/run.ts`, `report.ts`, `compare.ts` -- share in samples, report and compare
- [x] `tests/fixtures/reports/phase1.json` -- regenerate with the command in `docs/standards/testing.md`
- [x] architecture, GDD, `sprint-status.yaml` -- update

**Acceptance Criteria:**
- Given the region 1 locations, when the core loads, then each has `RIVAL_BASE(region, location) = RIVAL_REGION_BASE * RIVAL_REGION_STEP^(region-1) * RIVAL_LOCATION_STEP^(location-1)`, growth `RIVAL_GROWTH * rivalGrowthScale`, and `RIVAL_LIMIT = RIVAL_BASE * RIVAL_LIMIT_RATIO`, all from config. Config overrides change them.
- Given `t` seconds since arriving, when `rivalIncome` is derived, then it equals `RIVAL_BASE + (RIVAL_LIMIT - RIVAL_BASE) * (1 - exp(-RIVAL_GROWTH * t))` and never exceeds `RIVAL_LIMIT`; share never falls below `income / (income + RIVAL_LIMIT)` (property test).
- Given my income and the rival's, when `share` is derived, then it equals `yourIncome / (yourIncome + rivalIncome)`, and is 0 when both are 0.
- Given a purchase or time passing, when share is derived, then a purchase raises it at once and elapsed time never raises it (property test).
- Given the harness `active` and `idle` profiles, when they run, then the report carries share over time and passes.

## Implementation Notes

- Red run before the code: 7 failing tests plus `rival.test.ts` unable to load (`/tmp/4-1/red.txt`): state fields and serialisation, the derive memo-key guard, `sim` share samples, Markdown share section, `compare` end share, and the non-finite share fault.
- Built in `src/core/rival/` (`rival.ts`, `index.ts`); `Core.rival`; state fields `region`, `location`, `arrivedAt` (saved by `serializeState`); `Sample.share`; Market share section in the Markdown report; `compare` row `end share`; `tests/make/ci-files.test.ts` now counts five fixed compare metrics.
- Golden regenerated: only the sample shape changed (`share`); config hash, decisions, clicks, income and target results are identical to `main`.
- Seeds 1 to 5 still give identical reports; nothing consumes the RNG.
- Failure paths: no subscriber, loop or lifecycle behaviour is touched (not applicable). Bad input: an unknown or fractional location index and a non-finite time or arrival throw `StateError`. Time not finished: rival income reads `state.time` only, so `pending` does not matter.

## Spec Change Log

## Review Triage Log

Layers ran as three independent subagents (Blind Hunter, Edge Case Hunter, Verification Gap), general-purpose, sonnet, high effort.

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| `incomeAt` public with no guard on `t` (negative, NaN, Infinity; time minus arrival overflowing) | medium | patched | `incomeAt` now clamps negative t to 0 and throws `StateError` for non-finite; two tests |
| End and peak share cells not told apart by the Markdown test | medium | patched | test builds the exact row from the samples |
| `compare` against a report with no `share` untested | medium | patched | test strips `share` from one side |
| Saves made before this change lack the new fields | low | deferred | no loader exists until Story 7.1; deferred-work.md |
| Markdown and architecture say "first location" while share follows the current location | low | patched | wording changed to "current location" |
| `core/index.ts` exports no rival type | low | patched | `Rival` type exported |
| No test on the shipped region 1 data | medium | patched | `src/sim/rival-data.test.ts` (core tests cannot import `src/data`) |
| `shareOf` returns 0 for a NaN rival, so the non-finite fault cannot fire | false | none | `incomeAt` now rejects non-finite input and config is validated finite; no path yields NaN |
| `findFault` throws on a bad location or arrival | false | none | the harness only runs location 0 of region 0 from `initialState`; a throw is the loud failure wanted |
| Config validation for ratio, growth and scale | false | none | schema already bounds `RIVAL_LIMIT_RATIO` >= 1, `RIVAL_GROWTH` >= 0 and the scale > 0 |
| Base and limit recomputed on every call | low | none | negligible cost at harness and 10 Hz rates; a cache is added complexity |
| Offline `arrivedAt` shift versus `t += rivalDt` | low | none | equivalent result; Epic 6 decides, `heldSince` reads `state.time` not `arrivedAt`; recorded in Design Notes |
| Raw doubles for `share` in the golden | low | none | the golden test already pins Node and `income` is compared the same way; accepted |
| Diff lacks the golden and sprint-status | false | none | excluded from the review diff on purpose (generated) |
| Comment on `expm1` precision, weak property titles, hard-coded 5 metrics | low | none | cosmetic; the fix adds nothing |

## Design Notes

**Rival time.** `t = max(0, state.time - state.arrivedAt)`. Exact for any `dt`, with no accumulator in `step`. Epic 6 advances rival time while away by moving `arrivedAt` back (rival seconds = `RIVAL_OFFLINE_RATE * away`) without touching `state.time`'s meaning. Story 4.4's Move on sets `region`, `location` and `arrivedAt = time`.

**Income as a ratio.** `income = base * (1 + (RIVAL_LIMIT_RATIO - 1) * f)` with `f = -expm1(-growth * t)`, clamped to the limit with `min`.

**Epic 6 note.** Moving `arrivedAt` back by `RIVAL_OFFLINE_RATE * away` gives the same rival seconds as `t += rivalDt`; the offline equivalence test in architecture B-1 should assert that.

**Agent decisions.** Decision 1 is owner-confirmed (2026-12-18); decisions 2 to 5 were resolved from the documents (see the PR comment).
1. `RIVAL_LIMIT` "set per location" is `RIVAL_BASE * RIVAL_LIMIT_RATIO`, computed per location; no per-location ratio field is added (owner-confirmed 2026-12-18).
2. The rival's `t` is derived from `state.arrivedAt`, not stored as an accumulated counter.
3. Current location is two 0-based state indexes; no location record exists until 4.2 and 4.4.
4. `share` is exposed as `core.rival.share(state, ctx)`, not inside the memoised `derive`, because it varies with `time`.
5. `Sample.share` is added without bumping `REPORT_VERSION`, so `compare` against an earlier report still works; the golden is regenerated.

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: pass
- `make lint unit` -- expected: pass
- `npm run sim -- --phase 1 --profile idle,active,baseline,longRun --seeds 1-5 --out /tmp/4-1/after.json --md /tmp/4-1/after.md` -- expected: verdict pass
- `make integration` -- expected: pass
