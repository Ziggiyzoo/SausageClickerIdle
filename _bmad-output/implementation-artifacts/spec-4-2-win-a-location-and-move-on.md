---
title: 'Story 4.2: Win a location and Move on'
type: 'feature'
created: '2026-12-18'
baseline_commit: '037467d40abb208ab1107c3be20bf9444e96e6bb'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A player can earn share but never win a location, and cannot leave it. Serves FR9, FR11, FR12, G1 (epics.md, Story 4.2). Balance-affecting.

**Approach:** A win check, run after every income change (a buy in `apply`, each boundary in `step`), marks the location won when `share >= WIN_THRESHOLD`. `{ type: 'moveOn' }` then loads the next location per D16. The harness bot records a location stage at each win and presses Move on after `moveOnDelaySeconds`, which makes the location targets measurable.

## Boundaries & Constraints

**Always:** Values from config. `core` stays pure and deterministic. The win is permanent until Move on (D15); `peakShare` and `heldSince` run from the win to Move on. A rejected action returns the identical state. Seeds 1 to 5 still give identical reports. Owner decisions of 2026-12-18: OD1 (only placeholder rival values may be retuned, each an owner-to-confirm item), OD2 (the income-curve check restarts at each Move on and reads income before timed event effects), OD3(a) (a location-target scenario in the mini-config unit test).

**Never:** Dominance (4.3), the conquered record, `regionComplete`, `endOfSlice` and the region stage (4.4), rival events and boundaries (4.5), offline settling (Epic 6), any UI, any change to targets, `TOLERANCE`, formulas or the Epic 2 economy.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Win by buy | a buy takes share to `>= WIN_THRESHOLD` | `win` set (`heldSince = time`, `peakShare = share`), one `win` event | N/A |
| Win at a boundary | a boundary handler raises income over the threshold | win recorded at the boundary time | N/A |
| Below threshold | share `< WIN_THRESHOLD` | no win, no event | N/A |
| No timer | state qualifies but no income change | `step` marks nothing | N/A |
| After the win | time passes, share falls below the threshold | still won, `heldSince` fixed, `peakShare` never lowered | N/A |
| Later buy | more income after the win | `peakShare` rises, no second `win` event | N/A |
| Move on, won | `win` set, a next location exists | next location, `arrivedAt = time`, Cash `START_CASH`, no items or Grill Master, `win` null, click bucket empty, `beforeMoveOn` raised, counters and rng kept | N/A |
| Move on, not won | `win` null | state unchanged (same object), result `notWon` | rejected |
| Move on, last location | won, no next location in the region | state unchanged, result `noNext` (Phase 1 stays; D17) | rejected |
| Both incomes 0 | share 0 | no win | no division by zero |
| Income resets | the bot moves on | income falls to 0; the income-curve check does not count it | N/A |
| Final location | the bot wins the last location | `noNext`, the bot stays and the run finishes | N/A |

</frozen-after-approval>

## Code Map

- `src/core/rival/win.ts` -- new: `createWinCheck(config, rival)` returns a `WinCheck`. `rival/index.ts` re-exports.
- `src/core/state/moveon.ts` -- new: `createMoveOn(config)`; the D16 reset.
- `src/core/state/types.ts`, `state.ts` -- `GameState.win: Win | null`; `WinCheck` type; `beforeMoveOn` event; `initialState` sets null; `serializeState` saves it.
- `src/core/state/apply.ts` -- `moveOn` action; `ApplyResult` gains `notWon` and `noNext`; `createApply` takes the win check and runs it after a buy.
- `src/core/state/step.ts` -- `createStep` takes the win check and runs it after each boundary handler (default is identity, so existing tests need no change).
- `src/core/index.ts` -- builds the rival once, wires the win check into `apply` and `step`; `createCore(input, extraHandlers)` is a test seam for boundary kinds.
- `src/sim/run.ts` -- `location` stages, `pressMoveOn`, per-location income check. `src/sim/profiles.ts` comment.
- `src/data/balance.ts` -- retuned `RIVAL_*` placeholders (OD1). `src/data/targets/phase1.ts` -- `income-curve` description (OD2).
- `tests/fixtures/reports/phase1.json` -- regenerated.
- Docs: `game-architecture.md` §6.1, §6.2, §13.3; `epics.md` Story 4.2 (owner criterion) and Story 3.2 note; GDD constants, D16 note and D25; `decision-log.md`; `docs/standards/testing.md`; `test-design-qa.md`.
- Reuse: `core.rival.share`, `emit`, `bumpRevision`, `deepFreeze`, `applyOverrides`.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/rival/win.test.ts`, `src/core/state/state.test.ts`, `derive.test.ts`, `src/sim/run.test.ts`, `src/sim/scenario.test.ts` -- failing tests first (ATDD), seen red
- [x] `src/core/rival/win.ts`, `src/core/state/moveon.ts`, `types.ts`, `state.ts`, `apply.ts`, `step.ts`, `src/core/index.ts` -- implement
- [x] `src/sim/run.ts` -- location stages, Move on, per-location income check
- [x] `src/data/balance.ts` -- retune the rival placeholders until the location targets pass (OD1)
- [x] `tests/fixtures/reports/phase1.json` -- regenerate with the command in `docs/standards/testing.md`
- [x] architecture, GDD, epics, testing standard, test design, `sprint-status.yaml` -- update

**Acceptance Criteria:**
- Given the game is running, when an action or boundary raises income and `share >= WIN_THRESHOLD`, then the location is marked won, `peakShare` recorded and `heldSince` set, and the check runs after every income change, not on a timer.
- Given a won location, when time passes, then the win is permanent, nothing advances until Move on, the rival keeps growing, and `peakShare` is the highest share from the win until Move on.
- Given `moveOn` on a won location, when it runs, then the next location loads, the rival timer restarts at `t = 0`, Cash, items and Grill Master reset, and D16's keeps survive; on a location not won it is rejected.
- Given the win fires, then a `win` event is raised once; given Move on fires, then a `beforeMoveOn` event is raised.
- Given the harness bot reaches the win, then it presses Move on after `moveOnDelaySeconds`, and `first-location-win` passes for `active`.
- Given `settleOffline` (Epic 6), then it must not run the win check (constraint recorded; tested in Epic 6).
- Given the three-location mini-config, when `make unit` runs, then it asserts the location targets (owner criterion, OD3(a)).

## Implementation Notes

- Red run before the code (15 failing tests, one file unable to load): `win.test.ts` (whole file, `createWinCheck` missing); `state.test.ts > starts with no win and saves the win record`; `derive.test.ts > every GameState field is either in the key or documented as not an input`; `run.test.ts > runOne locations` (7: records a location stage at each win; presses Move on at the win; waits moveOnDelaySeconds; starts the next location from nothing; keeps counting clicks across Move on; judges the income curve per location (OD2); stays in the final location); `scenario.test.ts > three-location mini-config: location targets` (5: first-location-win in the active bounds and the stall ratio; the idle bounds and location-attainable; beaten at once; stall rule; location-attainable too long). Two new tests passed at once, as expected (no location won reads `not-yet-available`; the unchanged income-falls test).
- Mutation checks, each seen red: dropping the win check from `step`, from `apply`, and from `createCore`'s call to `createStep`.
- Existing tests changed: `milestone.test.ts` (two assertions filter out the `win` event that a huge buy now also raises), `run.test.ts` (the 600 s income-curve stage list ignores `location` stages), `state.test.ts` (saved keys, event count).
- The bot clicks through Move on with an empty bucket: an earlier version refilled it, which broke the run test's bound `CLICK_CAP * t + CLICK_BURST` by one burst per Move on, so Move on empties it.
- Retune (OD1) and results are in the PR description; the golden is regenerated.
- Failure paths: no subscriber, loop or lifecycle behaviour is touched (not applicable). Bad input: `moveOn` takes no payload; an unknown action still throws `StateError`. Time not finished: the win check reads `state.time` only, so `pending` does not matter.

## Spec Change Log

## Review Triage Log

Layers ran as three independent subagents (Blind Hunter, Edge Case Hunter, Verification Gap), general-purpose, sonnet, high effort.

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| `beforeMoveOn` is raised on the post-move state, so an autosave on it cannot see the won state | medium (unverified) | deferred | The AC says only that the event is raised; Epic 7 can save the pre-apply state it already holds. deferred-work.md |
| The win check runs with an empty entitlement set (apply, step) | low | deferred | No entitlement changes income yet; matches how `apply` derives costs. deferred-work.md |
| `moveOn` returns `noNext` for a region outside the config | low | patched | Now throws `StateError`; test added |
| D16 keeps (`boundaries`, `pending`) untested | low | patched | test added |
| Test titles overstate (property test, "income restarts", unexplained 8000) | low | patched | renamed and commented |
| Docs: `move-on-delay` reason; D25 row out of order; "OD2/OD3(a)" labels in code | low | patched | wording, row order and D25 references fixed |
| `createCore` extra handlers can shadow a shipped kind | low | none | no shipped kind exists; a guard is added complexity for a test seam |
| `winCheck` defaults to identity in `createApply` and `createStep` | low | none | `createCore` is the only production caller and a mutation check (win test red) covers its wiring |
| No `canMoveOn` derivation for the UI | low | none | UI is Epic 10; Story 4.4 adds `endOfSlice` |
| Milestone tests filter the `win` event | low | none | the exactly-once win is asserted in `win.test.ts` |
| No save round-trip for `win` | low | none | no loader until Story 7.1; old-save handling already deferred in Story 4.1 |
| Balance rationale not in the decision log | low | none | OD1 makes each retune an owner-to-confirm item in the PR with harness numbers (the 4.2 retune is owner-confirmed 2026-12-18) |
| Bot with a null policy or a NaN `moveOnDelaySeconds` while waiting out the delay | low | none | profiles are constants; the policy always has Grill Master to buy |
| Zero-length stage divides in the stall ratio | false | none | `stallRatio` in `src/sim/targets.ts` already handles a zero previous duration |
| `WIN_THRESHOLD` of 0 wins at share 0 | low | none | a nonsense config; the guard would be extra branches |
| `stayed` is never cleared | low | none | the bot only stays at the region's last location; region moves are Phase 2 |
| `moveOn` runs no win check | false | none | income is 0 after the reset, so share is 0 and no win can follow; Design Notes say so |

## Design Notes

**Where the check runs.** Share rises only when income rises, so checking after each income change sees every peak. Today only a buy changes income; `createStep` calls the check after each boundary handler so Story 4.5's boundaries run it on the same revision, with no further wiring. Move on leaves income at 0 and needs none.

**Agent decisions.** Decisions 9 and 10 are owner-confirmed (2026-12-18); the others were resolved from the documents (see the PR comment).
1. Win state is one field, `win: { heldSince, peakShare } | null`; "won" is `win !== null`.
2. `ApplyResult` gains `notWon` (not won) and `noNext` (the region's last location). Rejecting at the last location is the simplest reading of D17 that does not pre-empt Story 4.4, which adds `regionComplete`, `endOfSlice` and the conquered record there.
3. "Click tokens cleared" (D16) is read as the click-rate bucket: emptied (0 tokens, `clickTokenAt = time`), never refilled.
4. `boundaries` are not cleared on Move on: none exist. Stories 4.5, 9.1 and 9.3 must drop their own kinds, and never the mini-game cooldown.
5. `beforeMoveOn` is a `GameEvent` with only `at`, raised on the returned state's outbox.
6. Cash resets to `START_CASH` (Phase 2's Float in the Till is later).
7. At the final location the bot gets `noNext`, stays, and keeps buying.
8. `idle` wins one location in the 3,600 s horizon, so its `stall-ratio` is `not-yet-available`; Story 4.4 must lengthen the run for the region stage.
9. Retuned placeholders `RIVAL_REGION_BASE`, `RIVAL_LOCATION_STEP`, `RIVAL_LIMIT_RATIO`, `RIVAL_GROWTH` (see the PR) (owner-confirmed 2026-12-18).
10. `createStep` and `createApply` take the win check as an optional last argument (default identity), and `createCore` takes optional extra boundary handlers, so core tests need no churn and the boundary path is testable before a boundary kind ships (owner-confirmed 2026-12-18).

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: pass
- `make lint unit` -- expected: pass
- `npm run sim -- --phase 1 --profile idle,active,baseline,longRun --seeds 1-5 --out /tmp/4-2/after.json --md /tmp/4-2/after.md` -- expected: verdict pass
- `make integration` -- expected: pass
