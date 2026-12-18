---
title: 'Story 4.4: Region 1 progression and end of slice'
type: 'feature'
created: '2026-12-18'
baseline_commit: '7d00d64fd90040a9205183c9b6940b5be1285ba1'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 1
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Region 1 has no end: the last location can be won but nothing marks it, `buy` accepts items from regions the player has not reached, rivals carry no branch names, and the harness stops at 3,600 s, too early for a region to finish, so `first-region-complete` and idle's `stall-ratio` cannot be measured. Serves FR14, G1 (epics.md, Story 4.4). Balance-affecting.

**Approach:** The win check, on winning the region's last location, raises `regionComplete` once, sets `endOfSlice`, and appends that location's conquered record through `core.dominance.conquer` (D17); Move on stays rejected there. `buy` returns `locked` for items outside the current region's `itemIds`. Locations gain a `rivalName`. A harness run lasts until the slice ends (at least the income-curve horizon, within `--max-sim-days`) and emits a `region` stage. Two owner-added criteria (OD3(b)) tighten the harness.

## Boundaries & Constraints

**Always:** Values from config. `core` stays pure and deterministic. A rejected action returns the identical state. No duplicate conquered record for one region and location. A state with `endOfSlice` keeps it and never re-raises `regionComplete`. Seeds 1 to 5 still give identical reports. OD1 (only placeholder rival values, within the stated limits, each owner-to-confirm with numbers; regenerate the golden in this PR) and OD2 (the income-curve check restarts at each Move on) apply. Behaviour changes update the architecture, GDD and epic text in this PR.

**Never:** The end-of-slice screen (Epic 10); paying dividends or Shares (Epic 5); any change to targets, `TOLERANCE`, formulas, other constants or the Epic 2 economy; a faked `move-on-delay` measurement; edits under `.github/workflows/`; `--phase-exit` in CI while `dividend` is `not-yet-available`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Win a middle location | share reaches `WIN_THRESHOLD`, a next location exists | `win` event only; no `regionComplete`, `endOfSlice` false, no record | N/A |
| Win the final location | same, last location of the region | one `win` and one `regionComplete`; `endOfSlice` true; one record from `conquer` at that moment | N/A |
| Win check repeated at the final location | state already won, or `endOfSlice` true with `win` null | no second event, no second record | N/A |
| Move on at the final location | won, last location | `noNext`, same state, `endOfSlice` stays true | N/A |
| Saved state | `endOfSlice` true | `serializeState` carries it; a state restored with it does not raise the event | N/A |
| Buy outside the region | an item not in `itemIds` of the current region | `locked`, same state, no charge | N/A |
| Buy inside the region | region item or Grill Master | as before | `unknown` for an id in no config, `insufficient`, as before |
| Region run | `idle` and `active` on the shipped config | `location` stages for all four, one `region` stage, every target available passes | N/A |
| Stall ratio unmeasurable | `--phase-exit`, fewer than two stages of one kind | the run fails with a reason naming the stall ratio | outside an exit run it stays not-yet-available |

</frozen-after-approval>

## Code Map

- `src/core/rival/win.ts` -- `createWinCheck(config, rival, conquer)`: at the first win of a region's last location, emit `regionComplete`, set `endOfSlice`, append `conquer(state)` unless a record for that region and location exists.
- `src/core/state/types.ts`, `state.ts` -- `GameState.endOfSlice` (false at start, saved); `GameEvent` gains `regionComplete`. `src/core/state/moveon.ts` -- comment only: `noNext` is now the confirmed D17 reading.
- `src/core/state/apply.ts` -- `locked` in `ApplyResult`; `buy` checks the current region's `itemIds` (Grill Master always); one `buyable` list the harness bot also reads, exposed as `core.buyable(state)` in `src/core/index.ts`.
- `src/core/config/schema.ts`, `fixture.ts`, `src/data/regions.ts` -- `rivalName` on each location (GDD "Locations and rival names", all twelve).
- `src/sim/policy.ts` -- drop `eligibleItemIds`; candidates come from `core.buyable`.
- `src/sim/run.ts` -- run until `endOfSlice` and at least the horizon, capped by `maxSimSeconds`; a `region` stage at the final win; `finished` means the end was reached. `src/sim/targets.ts` -- an exit run fails when `stall-ratio` is unmeasurable.
- `src/data/targets/phase1.ts` -- no change to bounds. `move-on-delay` stays `not-yet-available`.
- Tests: `src/core/rival/win.test.ts`, `src/core/state/buy.test.ts`, `state.test.ts`, `derive.test.ts`, `src/core/config/config.test.ts`, `src/sim/run.test.ts`, `policy.test.ts`, `targets.test.ts`, `scenario.test.ts`, `cli.test.ts`, `src/sim/rival-data.test.ts`.
- Docs: `epics.md` (Story 4.4 OD3(b) criteria, dated 2026-12-18), `game-architecture.md` §6.1 and §13, GDD (rival names and end-of-slice note), `docs/standards/testing.md`, `sprint-status.yaml`, `deferred-work.md`. Golden `tests/fixtures/reports/phase1.json` regenerated.
- Reuse: `core.dominance.conquer`, `emit`, `deepFreeze`, `ciSimArgs`.

## Tasks & Acceptance

**Execution:**
- [x] tests first (see Acceptance), seen red -- recorded below by name
- [x] `win.ts`, `types.ts`, `state.ts`, `index.ts` -- final-location completion
- [x] `apply.ts`, `index.ts`, `policy.ts` -- region gate; remove the bot restriction
- [x] `schema.ts`, `fixture.ts`, `regions.ts` -- rival names
- [x] `run.ts`, `targets.ts` -- region run, `region` stage, exit-run stall rule
- [x] golden, architecture, GDD, epics, testing standard, `sprint-status.yaml` -- update

**Acceptance Criteria:**
- Given the config, when it loads, then region 1 has Parish Green, Duck Pond Fair, Scout Hut Jumble and Vicarage Garden Party in order with their rival branch names, and a config with another location count loads.
- Given location N is won and I Move on, then the next is N+1 with that location's `RIVAL_BASE`.
- Given an item outside the current region's `itemIds`, when I buy it, then nothing changes, nothing is charged and the result is `locked`; region items and Grill Master stay buyable; a property test shows no outside item can be bought; the bot buys whatever `buy` accepts.
- Given the final location is won, then `regionComplete` is raised once, `endOfSlice` is true, one conquered record exists with dominance from `peakShare` and the time held so far, and Move on does not advance.
- Given a state with `endOfSlice`, when serialised and restored, then it stays true and the event is not raised again.
- Given the `active` and `idle` runs, then location and region stages exist and the stall rule passes.
- OD3(b)(1): given a run on the shipped config, then each required stage kind that has a producer yields a numeric measurement, and the kinds without one are listed so adding a producer forces the list to change.
- OD3(b)(2): given `--phase-exit`, when the stall ratio cannot be measured, then the run fails.

## Implementation Notes

- Red run before the code: `win.test.ts > the final location of the region` (9: middle win, final win, once-only, endOfSlice kept, endOfSlice with no win does not re-win, boundary, Move on refused, one-location region, serialisation); `buy.test.ts > the region gate` (4: locked, earlier region locked, `buyable` list, property); `state.test.ts > serialises exactly the saved fields`; `derive.test.ts > every GameState field is either in the key or documented as not an input`; `config.test.ts > requires a rival branch name on every location`; `rival-data.test.ts` (both rival-name tests); `policy.test.ts` (the `buyable` list and the later-region test); `run.test.ts > runOne region` (6) and the final-location record; `targets.test.ts > fails an exit run when the stall ratio cannot be measured`; `stages.test.ts` (region stage, numeric measurements); the golden test failed against the old golden once the run reached the region.
- Existing tests changed: `milestone.test.ts` (the one-location tiny config now also raises `regionComplete`), `config.test.ts` (pinned config hash; the config gained `rivalName`), `cli.test.ts` (the exit-run failures name only `dividend` and `moveOn`; three tests use a fixed 300 s window or one seed because a default run is now a whole region), `scenario.test.ts` (the mini-config pins its rival, with a location step of 3 so its region completes inside the region bounds; failure scenarios fix a window), `targets.test.ts` (the two exit-pass fixtures add a second location stage), `run.test.ts` (dominance tests count the locations left, not the last).
- Results, shipped placeholders, no rival value retuned: `idle` region complete 10,410.5 s, `active` 4,174.6 s, `activeHeld` 5,974.6 s; stall ratio 1.43 (idle), 2.19 (active); longest idle location 3,727.9 s against `LOCATION_MAX_SECONDS` 5,400. All five profiles pass on seeds 1 to 5. The harness takes about 8 s for the 25 runs.
- CI fix 1: `cli.test.ts > exits 0 when the run completes and every target passes` timed out at the 5 s default on the hosted runner (6.2 s there against 2.3 s locally) because a default run is now a whole region. Not flaky: it fails every time at that speed. It and the baseline/longRun test now use the fixed 300 s window; the shipped-horizon test (60 s timeout) and the direct `node` test still run whole regions.
- Failure paths: a corrupt `region` throws `StateError` in `buy` (as in Move on); no subscriber, loop or lifecycle behaviour is touched (not applicable). Time not finished: `pending` does not enter.

## Spec Change Log

## Review Triage Log

Layers ran as three independent subagents (Blind Hunter, Edge Case Hunter, Verification Gap), general-purpose, sonnet, high effort.

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| A state with `endOfSlice` and no `win` re-won and raised `win` again (Blind Hunter, Edge Case Hunter) | low | patched | the matrix says no second event; the check now returns the state unchanged; the test asserts identity and an empty outbox, seen red against the old code |
| New epic criteria sit before the `**And**` of the harness criterion (Blind Hunter, Verification Gap) | low | patched | block moved after it |
| `testing.md` says two targets, lists three | low | patched | reworded |
| `stages.test.ts` filtered its expected list by what exists, so a deleted target passed (Blind Hunter) | low | patched | the expected unmeasured targets are explicit per profile |
| Corrupt region in `buy` untested (Verification Gap) | low | patched | test added: throws, and `unknown` still comes first |
| Existing-record branch in the win check untested (Verification Gap) | low | patched | test added (it passes against the code; it pins the branch) |
| Item in no region would read `locked`, not `unknown` (Edge Case Hunter) | false | none | config validation rejects an item in no region (`schema.ts`, "is in no region") |
| `endOfSlice` with no record never gets one (Edge Case Hunter) | low | none | an inconsistent saved state; the loader (Story 7.1) validates saves |
| The record's `peakShare` goes stale as the player keeps playing (Edge Case Hunter, Blind Hunter) | low | none | agent decision 1, owner-confirmed 2026-12-18 for Phase 1; the GDD carries it |
| Unwinnable config could end in a decision-limit fault (Edge Case Hunter) | false | none | probed with `RIVAL_REGION_BASE` 1e9: idle and active end unfinished at 14 days, 3.1k and 3.9k decisions, no fault |
| `incomeCurve` stage time is the end time, not the horizon | false | none | the target reads presence only; the time was already the end of the run |
| Exit run on a profile with no stall target (`longRun`) passes the stall check (Edge Case Hunter) | low | none | `longRun` has no targets by design; an exit run still fails it on the stage rule until every stage exists |
| `createWinCheck` default `conquer`; duplicated 14-day cap; `rivalName` accepts whitespace; policy has no guard for a corrupt region; debug `setLevel` ignores the gate | low | none | no named caller diverges; the cap constant and the CLI default are both 14 days with a comment; a fix adds branches |
| `endOfSlice` has no save version or default for older saves (Blind Hunter) | low | deferred | no loader exists until Story 7.1; listed in `deferred-work.md` |
| Artefact state mismatch (spec status, sprint status, triage log empty, golden not in the diff) (Blind Hunter) | false | none | the diff excluded `tests/fixtures` and the artefacts were not yet updated when it was cut; all updated before the PR |

## Design Notes

**Agent decisions.** Decisions 1, 2 and 7 are owner-confirmed (2026-12-18); the others were resolved from the documents (see the PR comment).
1. The final location's record is made at the win, so `secondsHeld` is 0 and dominance comes from `peakShare` alone (the GDD's "time held so far" at that instant). Time held afterwards is not added later (owner-confirmed 2026-12-18 for Phase 1; Epic 5 decides whether dividends refresh it).
2. `endOfSlice` and `regionComplete` apply to the last location of whatever region the state is in; only region 1 can be reached in Phase 1 (owner-confirmed 2026-12-18: no change now; the Ascend or Phase 2 story keys the guard on region and location).
3. A run ends when `endOfSlice` is true and `INCOME_CURVE_HORIZON_S` has passed, or at `--max-sim-days` (then it did not finish: `no-stall` fails). `RunOptions.endTime` still fixes a window for tests.
4. `move-on-delay` stays `not-yet-available`: waiting cannot yet speed a run up (dividends are Epic 5), so a ratio now would pass for no reason and need a paired run per report. It is built with Epic 5.
5. CI does not pass `--phase-exit` yet: `dividend` and `moveOn` stages do not exist.
6. `rivalName` is a new required config field on every location; the names are the GDD table's.
7. An exit run requires a stall ratio only on a profile that has a stall target; one with none, such as `longRun`, is not checked for it (owner-confirmed 2026-12-18).

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: pass
- `make lint unit` -- expected: pass
- `npm run sim -- --phase 1 --profile idle,active,baseline,longRun,activeHeld --seeds 1-5 --out /tmp/4-4/after.json --md /tmp/4-4/after.md` -- expected: verdict pass
- `make integration` -- expected: pass
