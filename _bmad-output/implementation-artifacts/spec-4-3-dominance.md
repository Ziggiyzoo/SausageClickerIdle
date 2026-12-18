---
title: 'Story 4.3: Dominance'
type: 'feature'
created: '2026-12-18'
baseline_commit: 'c9726663c42a35694cbe92b15105893da74e5da0'
status: 'review'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Leaving a location sets nothing for the dividends and Shares of Epic 5, so staying longer or winning bigger earns no reward. Serves FR13, G1 (epics.md, Story 4.3). Balance-affecting.

**Approach:** At Move on, dominance is computed from the win's `peakShare` and the simulation seconds held since `heldSince`, and a conquered-location record carrying `dominance`, `startDividendPct` and `dominanceBonus` is appended to a new `conquered` list in state. A harness profile that waits `DOMINANCE_TIME_CAP` at each win lets a run with delay 0 and a run with the full wait be compared, and the report shows each conquered location's dominance.

## Boundaries & Constraints

**Always:** Values from config (`DOMINANCE_*`, `DIVIDEND_MIN/MAX`, `SHARES_DOMINANCE_MAX`, `WIN_THRESHOLD`). `core` stays pure and deterministic. Scores, dominance and `startDividendPct` stay within their ranges and are monotone in each input. The record is plain, serialisable data in the shape Story 4.4 reuses for region 1's final location (D17). A rejected Move on returns the identical state. Seeds 1 to 5 still give identical reports. Owner decisions OD1 (only placeholder rival values may be retuned, each owner-to-confirm) and OD2 (the income-curve check restarts at each Move on) apply.

**Never:** Paying dividends or Shares, or reading `conquered` in `derive` (Epic 5); `regionComplete`, `endOfSlice`, the final-location record and the region stage (4.4); a UI; any change to targets, `TOLERANCE`, formulas, dominance or dividend constants, or the Epic 2 economy; a measurement faked for `move-on-delay`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Win then leave at once | `peakShare` = `WIN_THRESHOLD`, held 0 s | `shareScore` 0, `timeScore` 0, dominance 0, `startDividendPct` = `DIVIDEND_MIN`, `dominanceBonus` 0 | N/A |
| Peak of 1.0 | `peakShare` 1, held 0 s | `shareScore` 1, dominance = `DOMINANCE_SHARE_WEIGHT` | N/A |
| Hold of the cap | held `DOMINANCE_TIME_CAP`, `peakShare` = threshold | `timeScore` 1, dominance = `DOMINANCE_TIME_WEIGHT` | N/A |
| Hold beyond the cap | held more than the cap | `timeScore` stays 1 | N/A |
| Full dominance | peak 1, held at the cap | dominance 1, `startDividendPct` = `DIVIDEND_MAX`, `dominanceBonus` = `SHARES_DOMINANCE_MAX` | N/A |
| Out-of-range input | `peakShare` below the threshold, negative or NaN held time | scores clamp to 0 | no throw, no NaN |
| Move on, won | `win` set, a next location | one record appended (region, location, scores' result), then D16 reset as in 4.2 | N/A |
| Move on, rejected | not won, or last location | state unchanged, no record | `notWon`, `noNext` |
| Save | a state with records | `serializeState` carries them as plain data | N/A |
| Held run | profile waits the cap at each win | still wins, still passes targets; each conquered location reports dominance | N/A |

</frozen-after-approval>

## Code Map

- `src/core/rival/dominance.ts` -- new: `createDominance(config)` returns `score(peakShare, secondsHeld)` (pure) and `conquer(state)` (the record at the state's time). `rival/index.ts` re-exports.
- `src/core/state/types.ts`, `state.ts` -- `Conquered` type; `GameState.conquered`; `initialState` sets `[]`; `serializeState` saves it.
- `src/core/state/moveon.ts`, `apply.ts` -- `createMoveOn(config, conquer)` appends the record before the D16 reset.
- `src/core/index.ts` -- builds dominance once, exposes `core.dominance`, exports `Conquered`.
- `src/sim/profiles.ts`, `run.ts`, `report.ts`, `types.ts` -- profile `activeHeld` (waits `DOMINANCE_TIME_CAP`); `stats.conquered`; a Dominance table in the Markdown. `src/data/targets/phase1.ts` -- `activeHeld` joins the `active` profile group (active targets).
- `tests/fixtures/reports/phase1.json` -- regenerated if the report changes.
- Docs: `game-architecture.md` §6.1, §13.3 to §13.5; GDD dominance note (`secondsHeldAfterWin` is simulation time); `docs/standards/testing.md`; `sprint-status.yaml`.
- Reuse: `win.peakShare`, `win.heldSince`, `emit`, `bumpRevision`, `deepFreeze`, `src/core/state/derive.test.ts` memo-key list.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/rival/dominance.test.ts`, `state.test.ts`, `derive.test.ts`, `src/sim/run.test.ts`, `report.test.ts` -- failing tests first (ATDD), seen red
- [x] `src/core/rival/dominance.ts`, `types.ts`, `state.ts`, `moveon.ts`, `apply.ts`, `src/core/index.ts` -- implement
- [x] `src/sim/profiles.ts`, `run.ts`, `report.ts`, `phase1.ts` -- held profile, dominance in the report
- [x] golden, architecture, GDD, testing standard, `sprint-status.yaml` -- update

**Acceptance Criteria:**
- Given `peakShare` and `secondsHeldAfterWin`, when Move on runs, then `shareScore` and `timeScore` follow the epic's clamp formulas.
- Given the scores, then `dominance = DOMINANCE_SHARE_WEIGHT * shareScore + DOMINANCE_TIME_WEIGHT * timeScore`.
- Given dominance, when the departure record is stored, then `startDividendPct` and `dominanceBonus` follow the epic's formulas and are saved on the conquered-location record.
- Given the table-driven cases, then results stay in [0, 1] and are monotone in each input (fast-check).
- Given the harness with delay 0 and with `DOMINANCE_TIME_CAP`, when both complete, then both pass and the report shows dominance for each.

## Implementation Notes

- Red run before the code (`/tmp` does not last): `dominance.test.ts` (whole file, `createDominance` missing); `state.test.ts > serialises exactly the saved fields, with boundaries, owned and rng populated`; `derive.test.ts > every GameState field is either in the key or documented as not an input`; `run.test.ts > runOne dominance (Story 4.3)` (4: records a conquered location for each one left; the held profile waits DOMINANCE_TIME_CAP; reads the held delay from DOMINANCE_TIME_CAP; records nothing when no location is left); `report.test.ts > prints each conquered location with its dominance, and says so when there is none`; `targets.test.ts > gives the held profile the active targets`; and the golden test `ci-files.test.ts > matches a fresh report ...` failed against the old golden once its pacing summary gained `conquered`.
- Existing tests changed: `state.test.ts` (saved keys gain `conquered`), `derive.test.ts` (`conquered` listed as not an input), `ci-files.test.ts` (the golden's pacing summary includes `conquered`, so dominance drift fails `make unit`).
- Results: with the shipped placeholders `active` (delay 0) leaves locations 1.1 to 1.3 with dominance 0.0076, 0.0068, 0.0002; `activeHeld` (delay 600 s) leaves 1.1 and 1.2 with 0.8571 and 0.8051, held 600 s, peak share 0.9857 and 0.9805. Both pass. No rival value was retuned; `compare` of the before and after reports shows no change in any existing metric.
- Failure paths: no subscriber, loop or lifecycle behaviour is touched (not applicable). Bad input: non-finite peak share or held time clamp to a score (NaN reads 0); `conquer` throws `StateError` on an unwon location; `moveOn` rejection paths return the identical state and record nothing. Time not finished: `pending` does not enter, the record reads `state.time` only.

## Spec Change Log

## Review Triage Log

Layers ran as three independent subagents (Blind Hunter, Edge Case Hunter, Verification Gap), general-purpose, sonnet, high effort.

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| The held run's pass verdict on the shipped config is checked only by a manual command (all three layers) | medium | patched | test added: both ends of the delay pass every target and hold 0 s and the cap; red-checked by reading the existing tests, which never built an `activeHeld` report on the shipped config |
| Weights may sum to 1 within 1e-9, so dominance could pass 1 by float error | low | patched | `dominance` now clamps; test with awkward weights, seen red without the clamp |
| `secondsHeld` is NaN when the state's clock is NaN | low | patched | now reads as 0 (as a clock behind the win does); test seen red |
| No test for `noNext` recording nothing, for `conquer` throwing `StateError`, or for a clock behind the win | low | patched | tests added |
| Architecture: the checkWin sentence landed in the dominance bullet; the profile list reads badly; epics note has no blank line; stale `pacing` comment | low | patched | wording and layout fixed |
| `WIN_THRESHOLD` of 1 divides by zero in `shareScore` | low | none | a nonsense config (a win needs share 1); the NaN falls to 0 and no record is wrong; a guard adds branches (same as Story 4.2's `WIN_THRESHOLD` of 0) |
| `reportVersion` stays 2, and `toMarkdown` throws on an older report without `stats.conquered` | low | none | the field is added, not redefined; `compare` never calls `toMarkdown`, which only runs on a fresh run; version 2 is still unreleased (Story 3.2 note) |
| No migration for a save without `conquered` | low | none | no loader exists until Story 7.1; old-save handling is already deferred (Story 4.1) |
| Golden fixture missing from the diff | false | none | the fixture was regenerated and committed; the review diff excluded `tests/fixtures` for size |
| `moveOnDelaySeconds` is a union with a magic string | low | none | `run.ts` is its only reader; a second field adds surface for no caller |
| `apply.ts` imports `rival/dominance.ts`, and the default builds its own instance | low | none | dependency-cruiser passes (the module imports only leaf state modules); the default is the same pure function as `createCore` passes |
| Non-finite `state.time` or `peakShare` stored raw in the record | low | none | `peakShare` comes from a share that cannot be NaN (`win.ts`), time from `step`; only `secondsHeld` was patched |
| `compare` does not read `conquered` | low | none | information only; the golden test pins dominance, and the comment now says so |
| The won but unleft location has no dominance row; no bound on `moveOnDelay` | low | none | the table is of locations left, as stated; profiles are constants |
| The golden and CI never run `activeHeld` | medium | deferred | which profiles CI runs (`scripts/ci-sim-args.mjs`, quoted in testing.md and the golden) is the owner's call; listed as a PR follow-up |

## Design Notes

**Agent decisions.** Decisions 1, 4 and 7 are owner-confirmed (2026-12-18); the others were resolved from the documents (see the PR comment).
1. The record is `{ region, location, dominance, startDividendPct, dominanceBonus, peakShare, secondsHeld }` in `GameState.conquered`, appended at Move on; Story 4.4 appends the final location's through `core.dominance.conquer`. Epic 5 adds its own per-location fields (dividend upgrades) there. The list is append-only and not keyed or unique (owner-confirmed 2026-12-18).
2. `secondsHeldAfterWin` is `state.time - win.heldSince` at Move on, in simulation time, never below 0.
3. Scores clamp a NaN input to 0 (a broken input never leaks NaN into a record).
4. Profile `activeHeld` (`moveOnDelaySeconds: 'dominanceCap'`) is the held run; its delay follows `DOMINANCE_TIME_CAP` so a `--set` override moves both. It uses the `active` targets. CI runs it too: `CI_SIM.profiles` in `scripts/ci-sim-args.mjs` is `idle,active,baseline,activeHeld` (owner-confirmed 2026-12-18).
5. `move-on-delay` stays `not-yet-available`: it compares region 1 completion with and without the wait, the region stage arrives in Story 4.4, and dividends do not pay until Epic 5, so waiting cannot yet speed a run up.
6. `conquered` is not read by `derive`; when Epic 5 makes dividends part of income it must join the memo key.
7. The held profile's `secondsHeld` is within about 1e-6 of `DOMINANCE_TIME_CAP`, so `timeScore` can land just under 1; it matters only if Epic 5 compares dominance with 1 exactly (owner-confirmed 2026-12-18).

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: pass
- `make lint unit` -- expected: pass
- `npm run sim -- --phase 1 --profile idle,active,baseline,longRun --seeds 1-5 --out /tmp/4-3/after.json --md /tmp/4-3/after.md` -- expected: verdict pass
- `npm run sim -- --phase 1 --profile active,activeHeld --seeds 1 --md /tmp/4-3/held.md` -- expected: both pass, dominance shown
- `make integration` -- expected: pass
