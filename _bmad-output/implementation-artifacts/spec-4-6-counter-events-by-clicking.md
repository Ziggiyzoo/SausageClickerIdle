---
title: 'Story 4.6: Counter events by clicking'
type: 'feature'
created: '2026-12-18'
baseline_commit: '9325133d5ed88beaa942ce09f0dc112bfb2b2640'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Rival events start and end on their own and nobody can answer them, so active play has nothing to push against and `counterStrength` has no base or Franchise hook. Serves FR16, G1 (epics.md, Story 4.6). Balance-affecting.

**Approach:** A counted click adds `clickValue * counterStrength` to the active event's counter, and the event ends early, through the same state change as a natural end, once the counter reaches `counterFactor * incomeBeforeEvents` (read live). Capped clicks add nothing, countering pays nothing and raises `eventCountered`. `counterStrength` is a config base times `SIG_GM_COUNTER` times a Franchise hook that is neutral until Epic 5. The `active` profile counters through the real bucket and the report shows events countered against started.

## Boundaries & Constraints

**Always:** Core stays pure. A counted click still pays its normal Cash. A batch fills the counter as the same clicks landing one at a time would: only clicks at or after the event's start count, and clicks after the counter is full add nothing. An early end drops the event's boundaries, bumps the revision and runs the win check; the next `step` draws the next gap (OD4) as after Move on. The active event stays unsaved. OD1 (rival placeholders only, owner-to-confirm with before and after) and OD2 apply. Behaviour changes update the architecture (§6.4, §13.3), GDD and epic text; the golden is regenerated.

**Never:** Events cutting click income (open 4.5 owner question); auto-counter (Epic 8); Sharper Tongs levels (Epic 5, only the hook); a change to targets, `TOLERANCE`, formulas, event values, other constants or the Epic 2 economy; code that depends on outbox order (F11); edits under `.github/workflows/`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Counted click | event active, bucket has a token | counter += `clickValue * counterStrength`; Cash += `clickValue` | N/A |
| Counter reaches goal | counter >= `counterFactor * incomeBeforeEvents` | `activeEvent` null, event boundaries dropped, revision bumped, win check run, one `eventCountered` (with the event id), no Cash for it | N/A |
| Capped click | event active, bucket empty | `capped`, state unchanged, counter unchanged | N/A |
| No event | none active | click behaves as before; no `eventCountered` | N/A |
| Batch | event active, `count` clicks over a window | counted clicks at or after `startedAt` fill the counter; ends once, at most one `eventCountered` | N/A |
| Click after the end | same instant, event gone | adds nothing | N/A |
| Grill Master 1000 | `counterStrength` | base x `SIG_GM_COUNTER` x hook | N/A |
| Hook | `createCore(config, {}, { counterStrength })` | the hook's multiplier joins `counterStrength` | a non-finite or non-positive hook value throws `StateError` |
| Ends the location | early end lifts income to win | win recorded on the same revision | N/A |
| Move on | event active | dropped as before; counter cleared with it | N/A |

</frozen-after-approval>

## Open Questions

None for the build. Agent decisions are in Design Notes: the owner confirmed decisions 1, 2, 3, 6 and 8 on 2026-12-18; decisions 4, 5 and 7 were resolved from the documents or deferred. The `counterFactor` question is still open.

## Code Map

- `src/core/state/types.ts` -- `ActiveEvent.counter: Big` (zero at start); `GameEvent` gains `eventCountered` with `id`.
- `src/core/rival/events.ts` -- start the event with `counter` zero.
- `src/core/state/apply.ts` -- `clickTrain` fills the counter and ends the event; reuse `EVENT_BOUNDARY_KINDS`, `bumpRevision`, `emit`, `winCheck`.
- `src/core/state/derive.ts` -- `counterStrength` = `COUNTER_STRENGTH_BASE` x signature x hook; the memo key reads the event's effect, not its identity, so a counter update does not evict the cache. `src/core/state/signature.ts` unchanged.
- `src/core/index.ts` -- `createCore` accepts the hook; export `ActiveEvent` as before.
- `src/core/config/schema.ts`, `fixture.ts`, `src/data/balance.ts`, `src/data/data.test.ts` -- `COUNTER_STRENGTH_BASE`.
- `src/sim/run.ts`, `report.ts` -- count `eventCountered` (`stats.events.countered`); the events table shows countered against started and drops "nobody counters them yet". `src/sim/profiles.ts` unchanged: `active` already clicks through `clickBatch`.
- Tests: `src/core/state/cap.test.ts` or a new `src/core/rival/counter.test.ts`, `derive.test.ts`, `src/data/data.test.ts`, `src/sim/run.test.ts`, `report.test.ts`, `tests/make/ci-files.test.ts` (golden).
- Docs: `epics.md` 4.6, `game-architecture.md` §6.4, §13.3, GDD "Rival events" and constants, `docs/standards/testing.md` ("nobody counters them yet"), `sprint-status.yaml`. Golden regenerated.

## Tasks & Acceptance

**Execution:**
- [x] tests first (see Acceptance), seen red, recorded below by name
- [x] `types.ts`, `events.ts`, `apply.ts`, `derive.ts`, `index.ts`, `schema.ts`, `fixture.ts`, `balance.ts` -- counter, early end, strength base and hook
- [x] `run.ts`, `report.ts` -- countered count and table
- [x] golden, architecture, GDD, epics, testing standard, `sprint-status.yaml` -- update

**Acceptance Criteria:**
- Given an active event, when a counted click lands, then `clickValue * counterStrength` is added to its counter; at `counterFactor * incomeBeforeEvents` the event ends early.
- Given clicks blocked by the cap, when they land, then they add nothing.
- Given a countered event, when it ends, then nothing is paid for it and `eventCountered` is raised.
- Given `counterStrength`, when it is derived, then it has a base from config and a hook for the Franchise tree.
- Given the `active` profile, when it counters through the real bucket, then the run passes its targets and the report shows events countered against started; `idle` counters none.
- Given Grill Master at 1000, when a counted click lands on an active event, then the gain includes `SIG_GM_COUNTER`.
- Given an early end, then income is recomputed, the win check runs on the same revision, and the next gap is drawn.

## Implementation Notes

- Red run before any code (`/tmp/4-6/red.txt`, 19 failing of 21 in `src/core/rival/counter.test.ts`): every test in it except `keeps one memoised derive across counter updates` and `does nothing to a click when no event is active`, which pass on the old code because a click did not touch the event. The memo test was then seen to fail with a mutated derive key (a hit refused while an event is active), so it guards the memo key. Also red before the config key: `data.test.ts > holds every GDD balance key and every loop key`; and before the harness change: `run.test.ts > counters events through the real click bucket when the profile clicks, and never when it does not` and `report.test.ts > prints how many rival events started and how many were countered, and by type`.
- Existing tests changed deliberately: the three literal `ActiveEvent`s (`events.test.ts`, `derive.test.ts`, `policy.test.ts`) gain `counter`; `events.test.ts > raises eventStart, sets the active event from config, and schedules its end` expects `counter` zero; `config.test.ts` pins the new config hash; the report test and the "Nobody counters" wording changed with the table.
- The goal and the end both live in `apply.ts` (`counterEvent`), after the click paid, so the win check sees the same revision as the end. The harness needed no click change: `active` already clicks through `clickBatch`.
- Results, no rival value retuned (OD1 not needed): all five profiles pass on seeds 1 to 5. `idle` is unchanged row for row (it never clicks). Every event an `active` run meets is countered (14 to 19 per run, all countered). First location win: active 376.7 to 376.9 s (377.0 to 378.1 s with events uncountered; 376.6 s before events). Region complete: active 4,175.4 to 4,177.4 s (4,186 to 4,236 s uncountered), activeHeld 5,975.7 to 5,976.7 s, against the nominal 3,600 s bound (3,240 s effective). Stall ratio active 2.187 to 2.189 (2.17 to 2.19), idle unchanged at 1.42 to 1.45. Countering takes the active run back to its no-events pacing, which is what a perfect clicker should reach.

## Spec Change Log

## Review Triage Log

Layers ran as three independent subagents (Blind Hunter, Edge Case Hunter, Verification Gap), general-purpose, sonnet, high effort; the Agent tool accepted the settings.

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| Golden fixture is not in the reviewed diff (Blind Hunter) | false | none | the diff excluded it on purpose (a 2,500-line regenerated snapshot); `tests/make/ci-files.test.ts` compares it with a fresh run of every seed, and it passes |
| Stale "Pending: counting clicks against events" in architecture 13.3 (Blind Hunter) | low | patched | removed |
| Broken sentence in architecture 13.3 "Events and customers" (Blind Hunter) | low | patched | reworded |
| The batch test never runs the one-at-a-time path (Blind Hunter, Verification Gap) | medium | patched | it now compares the counter and click count with `oneByOne` for a partial fill |
| No test for a click exactly at `startedAt` and the bucket's time clamp (Blind Hunter) | low | none | the clamp only moves a click later when an earlier click in the same train already used the bucket at that time; the batch test pins the filter on a window that straddles the start |
| The win test does not show the win is on the click that ends the event (Blind Hunter) | low | patched | the test stops one click short and asserts no win, then the ending click records it |
| Goal zero has no test or note (Blind Hunter, Edge Case Hunter) | low | patched | test and Design Note 6 added; a zero goal is reached by any click, which is the plain reading of "reaches" |
| A mid-event purchase raising the goal, and Move on clearing the counter, have no new test (Blind Hunter) | low | none | the goal is read live in one expression; Move on already has a test that drops the event |
| The run test asserts countered > 0 and <= started, not all (Blind Hunter, Edge Case Hunter) | low | none | a step part is at most 5 s and an event lasts at least 20 s, so each event meets a batch; "all countered" is stated in the notes as a result on seeds 1 to 5, not an invariant |
| The report cannot show clicks or seconds to counter (Blind Hunter) | low | deferred | recorded in `deferred-work.md` for the owner |
| Hook validated only on a memo miss; positional third argument; overflow of the product (Blind Hunter, Edge Case Hunter) | low | none | the cached result for a revision was validated when computed; whatever the hook reads must bump the revision (the comment says so); the product of three config-validated positive numbers overflows only for absurd configs |
| No persisted count of events countered (Blind Hunter) | low | deferred | `deferred-work.md`: the story that first reads it adds the field and its save entry |
| Event multiplier alone is not pinned in derive's memo key (Verification Gap) | low | patched | a derive test varies only the multiplier; it fails with the clause removed |
| Early end while hidden schedules no next gap, unlike a natural end (Edge Case Hunter, claim) | false | none | a natural end schedules a start that the handler drops while hidden, so nothing runs either way, and `prepare` draws the gap when attention returns on both paths |
| Clicks in a step part where an event starts and ends before the batch (Edge Case Hunter) | false | none | an event lasts at least 20 s and a step part at most 5 s while the game is open, so the batch always meets a running event |
| Clicks at or after `endsAt` counted if the end boundary is pending (Edge Case Hunter) | false | none | `dispatch` and the harness settle every step before an action, so no due boundary is pending at `apply` |
| The review log is empty and `review_loop_iteration` is 0 (Blind Hunter) | low | patched | this table |

## Design Notes

**Agent decisions.** Decisions 1, 2, 3, 6 and 8 are owner-confirmed (2026-12-18); decisions 4, 5 and 7 were resolved from the documents or deferred (see the PR comment).
1. `COUNTER_STRENGTH_BASE` is 1 (the GDD gives no base; 1 keeps `counterStrength` at its Story 2.5 values) (owner-confirmed 2026-12-18).
2. The goal reads `incomeBeforeEvents` live, not the figure at the event's start and not the event-scaled one: a yours-event that cuts income must not make countering easier, and no extra state is needed. Buying during an event raises the goal (owner-confirmed 2026-12-18).
3. A counted click pays its normal Cash while countering (owner-confirmed 2026-12-18).
4. The Franchise hook is a function `(state) => number` passed to `createCore`, default 1; Epic 5 supplies Sharper Tongs. Its changes must bump the revision, as every Franchise purchase will.
5. The early end happens in `apply`, not at a scheduled boundary: it drops the event and its boundaries as Move on does, and the next `step` draws the gap from the same `events` stream at the same time, so it matches a natural end.
6. An event whose goal is zero (no income yet) is countered by the first counted click: `counter >= goal` holds for any click, and it raises `eventCountered` (owner-confirmed 2026-12-18; Epic 8 can ignore zero-goal counters for Not Today, Chippy if that matters).
7. The core keeps no running total of events countered; the outbox event is the record (Epic 5's counters and Epic 8's achievements consume it).
8. `REPORT_VERSION` stayed at 2 and `countered` was required, to be bumped at the next report-shape change (owner-confirmed 2026-12-18). Resolved: the post-epic fixes added `stats.events.counterSeconds` and bumped it to 3.

Resolved 2026-12-18 (post-epic fixes, `agent/post-epic-4`): the owner answered that the values should be larger so a clicking player is affected, and the batch-counting rule above is confirmed. `counterFactor` is now 170 (fish-friday-rush), 220 (free-mushy-peas) and 58 (rain-shower), agent-proposed; the report gained `stats.events.counterSeconds` (report version 3) to measure it. See decision-log D28 for the before and after figures. The owner confirms the numbers in the PR.

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: pass
- `make lint unit` -- expected: pass
- `npm run sim -- --phase 1 --profile idle,active,baseline,longRun,activeHeld --seeds 1-5 --out /tmp/4-6/after.json --md /tmp/4-6/after.md` -- expected: verdict pass (no harness-only make target)
- `make integration` -- expected: pass
