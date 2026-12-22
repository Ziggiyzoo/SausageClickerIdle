---
title: 'Story 6.5: Night Shift purchase'
type: 'feature'
created: '2026-12-22'
baseline_commit: 'd7c1b455ae5957f52bf53eccdbae4527d30d1c71'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A player cannot spend Cash on earning more while away. Serves FR27, G1 (epics.md, Story 6.5). Balance-affecting. The owner also assigned this story the entitlement-context threading of Epic 2 retro F3 (decision 2026-12-21) and the offline-rate ceiling left by Story 6.4.

**Approach:** `apply({type:'buyNightShift'})` spends Cash on the next of `NIGHT_SHIFT_MAX_LEVEL` levels; the level lives in `GameState.dimensionScope.nightShift`, a key a registry (`DIMENSION_SCOPE_KEYS`) lists for Phase 2's reset. `derive` prices the next level as `NIGHT_SHIFT_BASE_HOURS * 3600 * NIGHT_SHIFT_GROWTH^level` times income before events, and adds `NIGHT_SHIFT_RATE_STEP` and `NIGHT_SHIFT_CAP_STEP_HOURS` per level to `offlineRate` and `offlineCapSeconds`. One entitlement context (`core.context()`) reaches every derive call in the core, the runtime and the harness.

## Boundaries & Constraints

**Always:** A rejected purchase returns the same state object. The action carries no payload. A stored level is checked wherever derive reads it. The level is saved (`serializeState`). Derive memoises on `dimensionScope`'s identity.

**Never:** A UI or debug control for the purchase (Epic 10), the dimension reset (Phase 2), a save load (OD3, story 7.2), `mixed` (6.6), any dependency, `.github/workflows/`, targets, `TOLERANCE`, `RIVAL_OFFLINE_RATE`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Price | level k, income I | cost `HOURS * 3600 * GROWTH^k * I` (Big) | N/A |
| Buy | cash >= cost, level < max | cash minus cost, level + 1, revision bumped, `buy` event; rate and cap up by one step | N/A |
| Short of Cash | cash < cost | `'insufficient'`, same state | N/A |
| At the maximum | level = max | `'maxed'`, same state | N/A |
| No income | income 0, so cost 0 | `'insufficient'`, same state | refused, not given away |
| Corrupt level | stored level fractional, negative, NaN or above max | derive throws `StateError` | backstop for the loader |
| Missing scope | a loaded state with no `dimensionScope` | `normalizeLoaded` sets level 0 | N/A |
| Stacking | boost pending and levels | rate and cap are the sum of base, boost and levels | N/A |
| Ceiling | `OFFLINE_RATE + BYG_RATE * REWARD_CAP + MAX_LEVEL * RATE_STEP > 1` | config rejected at `balance.OFFLINE_RATE` | boot failure |
| Context | any derive call from `apply`, `step`, win check, Move on, events, settle, runtime, harness | the supplier's Set | a non-Set supplier throws |
| Harness | `baseline` with a Night Shift pattern | bot buys by payback when it beats every other purchase; counted as `night-shift`, not as an item | N/A |

</frozen-after-approval>

## Code Map

- `src/core/state/night-shift.ts` (new) -- level check, price line, rate and cap bonus. `types.ts` gains `DimensionScope`, `NightShiftLine`, `Derived.nightShift`.
- `src/core/state/state.ts` -- `DIMENSION_SCOPE_KEYS` registry (compile-checked against the type), `initialDimensionScope`, serialised.
- `src/core/state/derive.ts`, `apply.ts` -- price and offline figures; `buyNightShift` (no win check: income does not change).
- `src/core/state/context.ts` (new) -- `ContextSource`, `createContextSource`; the factories of apply, step, Move on, events and settle take it as a trailing optional parameter.
- `src/core/index.ts` -- `createCore(..., entitlements)`, `core.context`, `normalizeLoaded`; `src/runtime/runtime.ts` -- snapshot derive uses `core.context()`.
- `src/core/config/schema.ts` -- the rate ceiling and the price-overflow rules; `NIGHT_SHIFT_PURCHASE_KEY` reserved.
- `src/sim/policy.ts`, `profiles.ts`, `run.ts`, `recorder.ts` -- Night Shift candidate, `Profile.nightShift` pattern (`baseline` only), counted purchase.
- Docs: GDD, architecture 8 and 13.4, `testing.md`, `epics.md` notes; `deferred-work.md` entries owned by 6.5.

## Failure paths (docs/standards/failure-paths.md)

- A subscriber or listener throws: not applicable, the purchase raises one `buy` event through the existing outbox.
- A step fails mid-loop: not applicable, no new step logic; the context supplier is read on each derive.
- Stopped, restarted or never started: not applicable, `apply` is pure.
- Bad input: the action has no payload (a test passes hostile `level` and `cost` and they are ignored); a corrupt stored level throws; a supplier that is not a Set throws; NaN and Infinity levels are tested.
- Time that is not finished: not applicable; the price reads income at the state's time.

## Tasks & Acceptance

**Execution:**
- [x] Tests first for each matrix row, seen failing, then core: state, derive, apply, schema, normaliser
- [x] Context threading through apply, step, Move on, events, settle, runtime, harness, with a test per path and a scan
- [x] Harness: policy candidate, `baseline` pattern, tests; golden unchanged
- [x] Docs and deferred work

**Acceptance Criteria:** the four criteria of Story 6.5 in `epics.md`; the PR carries the mapping to tests.

## Implementation Notes

Owner-to-confirm assumptions (the epic is silent; simplest reading taken):
1. The price uses the level being bought as `k` from 0, so the first level costs `BASE_HOURS` hours (2 h at the shipped value), and "current income" is income before events (dividends included), so a rival event in progress does not move it. With no income the price is 0 and a purchase is refused, as for a dividend upgrade.
2. The ceiling is a schema rule, not a clamp: the base rate, the best boost (a perfect band, fraction 1) and every level together must not exceed 1. The shipped values reach 0.95. An alternative is clamping `offlineRate` in `derive`.
3. `dimensionScope` is one object on the state holding `nightShift` (the level); `DIMENSION_SCOPE_KEYS` is the registry. `franchiseLevels` and the rest stay top level (deferred, owner P2-E2).
4. Entitlements: `createCore` takes a supplier of the shell's Set (default empty); nothing reads it yet, so the "apply and derive agree" test shows each charge equals derive's own line under a non-empty Set and that every derive call sees that Set. The web shell passes none.
5. The harness values a level as the Cash it adds to one absence per cycle of play then away (`baseline`: 1 h then 12 h, placeholders for 6.6), per second of the cycle, so it competes with items by payback. At the GDD price a level repays in about 85,000 s (a figure measured at build, not pinned by a test) and an item in under 40,000 s in region 1, so the shipped baseline buys none and its report equals `active` row for row. Cutting the price to buy one in region 1 needed about 0.02 hours, a 100x cut; no target failed, so OD4 gave no reason to retune and none was made. The late-game test shows the bot choosing it and the run counting it.
6. A `buy` event is raised on purchase (the audio hook the other purchases raise).
7. `epic-6-context.md` was not compiled: the epic, GDD and architecture were read directly (as in 6.3 and 6.4).

## Spec Change Log

## Review Triage Log

Three reviewer subagents ran (general-purpose, sonnet, high): blind hunter, edge-case hunter, verification-gap. Every finding has a row.

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| Move on keeping `dimensionScope` untested; the test title claimed it (blind, edge, gap) | medium | patch | Test added on a two-location config; title corrected. |
| `createCore` passing the supplier to each path untested (gap) | medium | patch | `createCore hands the supplier to every path` counts supplier reads for apply, Move on, step, checkWin, settle and an event start; dropping the wiring fails it. |
| `night-shift` reserved id untested (gap) | low | patch | Added to the reserved-id `it.each`. |
| No `buy` event assertion (gap) | low | patch | Outbox asserted in the purchase test. |
| `normalizeLoaded` accepts a malformed scope, so derive would throw at boot (blind, edge, gap) | medium | patch | Loader resets a scope without a valid level to 0; table test added. |
| `derive` throws a TypeError on a missing scope (edge) | low | patch | `night-shift.ts` throws a `StateError`. |
| Settle calls `context()` several times (edge) | low | patch | One context per settle. |
| Harness policy keeps one context for its life (blind, edge) | low | patch (policy), defer (run, recorder) | Policy reads `core.context()` per use; run and recorder keep one, deferred. |
| `NIGHT_SHIFT_BASE_HOURS` of 0 validates and then no level sells (edge) | low | patch | Schema rule and test. |
| Overflow comment says `MAX_LEVEL - 1`, code uses `MAX_LEVEL`; test comment arithmetic wrong (blind, gap, edge) | low | patch | Both comments corrected. |
| Filler assertions in `context.test.ts` (blind) | low | patch | Removed. |
| Scan misses other spellings and `src/app`, `src/ui`, `src/debug` (blind, edge) | low | patch | Roots widened; the spelling it catches is the one the old code used. |
| Price falls with income, so a level is cheapest at the start of a location (blind) | medium | defer | Follows the GDD "hours of current income"; a floor or a peak-income basis is an owner decision. |
| `epics.md` listed in the Code Map but untouched (blind, edge) | low | patch | Story 6.5 note added to `epics.md`. |
| Rate ceiling ignores band fractions above 1 (blind) | false | none | The schema bounds `bandFraction` to (0, 1]. |
| Supplier check is `instanceof Set`; non-Set fails late (blind, edge) | false | none | A wiring fault failing loudly at first use is intended; `ReadonlySet` is a type, and a Set from another realm cannot occur in one bundle. |
| Runtime `snapshotOf` throws on a bad supplier (edge) | false | none | Same: a wiring fault must stop, not fall back to a stale context. |
| In-place mutation of the supplier's Set leaves derive's memo stale (blind) | low | none | Documented on `createCore`: return a new Set when an entitlement changes. |
| Policy pattern of zero or negative hours (edge) | low | none | Static profile data; a test pins `baseline`'s. |
| Policy tests run the harness in `describe` bodies (blind) | low | none | The shipped run is the AC; a failing run fails the file with its own message. |
| Valuation ignores welcome-back minimum, rival share and a waiting boost (blind) | low | none | The pattern is a placeholder until 6.6 (deferred entry). |
