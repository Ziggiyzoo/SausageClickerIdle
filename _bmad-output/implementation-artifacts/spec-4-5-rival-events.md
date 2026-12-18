---
title: 'Story 4.5: Rival events'
type: 'feature'
created: '2026-12-18'
baseline_commit: 'a8e0578f68ba3737b28ce80f9f48b3b1fbc9d281'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Nothing yet happens to the player's income or share on its own, so active play has nothing to push against, and no boundary kind exists in the core: the step loop's handler contracts, the Move on drop and the harness's `pending` handling have never run for real. Serves FR15, G1 (epics.md, Story 4.5). Balance-affecting.

**Approach:** Three configured events (Fish Friday rush, Free mushy peas promotion, Rain shower) start and end as `eventStart` and `eventEnd` boundaries, only while `attention` is true. The gap from one event's end to the next start is uniform in [0.5, 1.5] x `EVENT_INTERVAL` from the `events` stream (OD4); the three are equally likely, one at a time. The active event scales your income or the rival's, with the Tea Urn signature shrinking duration and impact. Move on clears it. The harness runs with the game open, models the runtime's `finishPending`, and gains a runaway backstop (OD3(c)).

## Boundaries & Constraints

**Always:** Effect, duration and `counterFactor` come from config. `core` stays pure; time and the draw come from `step` and the `events` stream. The active event is not saved; the stream words are. Income is recomputed and the win check runs on the same revision at each start and end. The income-curve check (OD2) restarts at each Move on and reads income before timed event effects; a genuine fall within a location still fails it. OD1 (only placeholder rival values, within the stated limits, each owner-to-confirm with before and after) applies. Behaviour changes update the architecture, GDD and epic text in this PR. Seeds now give different reports (determinism per seed holds); the golden is regenerated.

**Never:** Counting clicks against an event, the `eventCountered` event, auto-counters (Story 4.6); events while `attention` is false or offline; a change to targets, `TOLERANCE`, formulas, event values, other constants or the Epic 2 economy; code that depends on the outbox being sorted by time (F11); edits under `.github/workflows/`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| First event | `attention` true, no event boundary, `step` called | an `eventStart` boundary at `time + gap`, gap in [0.5, 1.5] x `EVENT_INTERVAL` | N/A |
| Start fires | `attention` true | one `eventStart` outbox event; `activeEvent` set; an `eventEnd` boundary at start + duration; revision bumped | N/A |
| End fires | event active | `activeEvent` null; next `eventStart` at end + gap; income and win check on the same revision | N/A |
| Attention false when a start falls due | start due, `attention` false | nothing starts and nothing is rescheduled; when `attention` returns, the next `step` schedules a fresh gap | N/A |
| Attention false during an event | event active | it runs to its end (events do not start while hidden; they are not paused) | N/A |
| Fish Friday | `target` rival, x1.5 | rival income x1.5 in `core.rival.income` and share | N/A |
| Peas or rain | `target` yours | `incomePerSecond` x0.7 or x0.5; `incomeBeforeEvents` and `clickValue` unchanged | N/A |
| Tea Urn at level 1000 | event starts | duration x0.5; multiplier `1 + (m - 1) x 0.5` (x0.5 to x0.75, x1.5 to x1.25), fixed at the start | N/A |
| Move on | event active or scheduled | `activeEvent` null, both event kinds dropped, other kinds kept; next `step` reschedules | N/A |
| Serialise | event active | `activeEvent` absent from the save; `rng` present | N/A |
| Handler reschedules itself at the current time | cap boundaries fire with time unmoved | `step` throws `StateError` | the harness throws and the CLI reports a harness fault (exit 3) |
| `pending` above 0 in the harness | step stopped at the cap | the harness finishes it before `core.apply`, as `dispatch` does; more than 100 passes is a fault | N/A |
| Closing loop makes no progress | `core.step` leaves time unmoved | the harness faults after a bounded number of iterations | N/A |

</frozen-after-approval>

## Code Map

- `src/core/rival/events.ts` (new) -- `createEvents(config, derive)`: `eventStart` and `eventEnd` handlers, `prepare(state, rng)` (schedules the first start while `attention` is true and nothing is scheduled or active), `drop(state)`, `EVENT_BOUNDARY_KINDS`. Reuse `schedule`, `emit`, `bumpRevision`, `rng.stream('events')`.
- `src/core/state/types.ts`, `state.ts` -- `ActiveEvent` (`id`, `target`, `multiplier`, `counterFactor`, `startedAt`, `endsAt`); `GameState.activeEvent`, null at start, not in `serializeState`.
- `src/core/state/step.ts` -- optional `prepare` hook; backstop when `MAX_BOUNDARIES_PER_STEP` boundaries fire with time unmoved.
- `src/core/state/derive.ts` -- `incomeBeforeEvents`; `incomePerSecond` scaled by a `yours` event; `activeEvent` joins the memo key. `src/core/rival/rival.ts` -- `income` scaled by a `rival` event.
- `src/core/state/moveon.ts` -- calls `drop`. `src/core/index.ts` -- registers handlers and `prepare`.
- `src/core/config/schema.ts`, `fixture.ts`, `src/data/events.ts` (new), `src/data/index.ts` -- `events` config list: `id`, `name`, `target`, `multiplier`, `durationSeconds`, `counterFactor`.
- `src/sim/run.ts` -- `attention` true at start; `finishPending` before each `core.apply`; jump cap while attention is on; income-curve reads `incomeBeforeEvents`; closing-loop progress backstop; `stats.events`. `src/sim/report.ts` -- events table.
- `src/runtime/runtime.ts` -- `MAX_DEBUG_SKIP_SECONDS` lowered so a full skip fits `MAX_PENDING_PASSES` with recurring boundaries.
- Tests: `src/core/rival/events.test.ts` (new), `src/core/state/step.test.ts`, `derive.test.ts`, `src/core/rival/win.test.ts` (Move on keeps boundaries today), `src/core/config/config.test.ts`, `src/sim/run.test.ts`, `report.test.ts`, `cli.test.ts`, `src/app/debug.test.ts`, `src/app/runtime.test.ts`, `tests/make/ci-files.test.ts` (seeds tripwire), `src/data/data.test.ts`.
- Docs: `epics.md` (4.5 text, OD3(c) criteria dated 2026-12-18), `game-architecture.md` §6.1, 6.2, 8, 13.2, GDD "Rival events", `docs/standards/testing.md`, `sprint-status.yaml`, `deferred-work.md`. Golden regenerated.

## Tasks & Acceptance

**Execution:**
- [x] tests first (see Acceptance), seen red -- recorded below by name
- [x] `types.ts`, `state.ts`, `schema.ts`, `fixture.ts`, `events.ts` (data) -- event config and `activeEvent`
- [x] `events.ts` (core), `step.ts`, `derive.ts`, `rival.ts`, `moveon.ts`, `index.ts` -- boundaries, effects, Move on drop, backstop
- [x] `run.ts`, `report.ts`, `runtime.ts` -- harness and skip bound
- [x] golden, architecture, GDD, epics, testing standard, `sprint-status.yaml`, `deferred-work.md` -- update

**Acceptance Criteria:**
- Given the config, when it loads, then each event has its effect, duration and `counterFactor`; a bad one is refused.
- Given an event starts, then `eventStart` is raised.
- Given `attention` is true and time passes, then events start at gaps in [0.5, 1.5] x `EVENT_INTERVAL` from the `events` stream, the three types about equally often; with `attention` false none start.
- Given an active event, when I derive income or rival income, then the effect applies and ends at its boundary.
- Given the Tea Urn at level 1000, when an event starts, then duration and impact are halved as above.
- Given a start or an end, then income is recomputed and the win check runs on the same revision (an event ending can win the location).
- Given the state is serialised, then the active event is absent and the stream words are present.
- Given `idle`, then events are not countered and its targets pass with them active.
- OD2: the income-curve check ignores a timed effect, and still fails a real fall.
- OD3(c)(1): the harness runs `finishPending` before `core.apply`. OD3(c)(2): the step loop stops a handler that reschedules itself at the current time.
- Seeds 1 to 5 give different event sequences; the same seed twice gives identical reports.

## Implementation Notes

- Red run before any code (`/tmp/4-5/red.txt`, 47 failing): `events.test.ts` (all 21, first on the missing `events` config, so the behaviour tests were re-run against the real code afterwards and pass for the right reasons), `config.test.ts` (the event shape and its 9 refusals), `data.test.ts > ships the three rival events`, `derive.test.ts` (the memo-key classification and the event scaling), `step.test.ts > throws when a handler reschedules itself at the current time` and `> runs the prepare hook`, `win.test.ts > keeps pending time and the boundaries of other kinds but drops the event kinds`, `run.test.ts > runOne with rival events` (6), `report.test.ts > prints how many rival events started`, `debug.test.ts > keeps the skip bound inside what the pending-pass limit can finish`, `ci-files.test.ts > gives every seed of a profile its own rival events`.
- Existing tests changed deliberately: `ci-files.test.ts` (the identical-seeds tripwire replaced by one that pins different event sequences per seed; the golden test now re-runs all five seeds of each profile, with a longer timeout), `run.test.ts` (the two "income that falls" tests patch `incomeBeforeEvents` as well, since a genuine fall is in income before events; the long-wait test lifts `HARNESS_MAX_JUMP` to reach one long wait; the 14-day cap test has a 60 s timeout), `cli.test.ts` (tests that stop a run early wait out a day, not 14, in capped hops), `runtime.test.ts` (the restored-rng test compares with the words before the failed step, since a good step now draws), `config.test.ts` (the pinned config hash), `win.test.ts` (Move on drops the event boundaries).
- `step.test.ts > bounds a handler that keeps rescheduling itself at the same time` is unchanged and passes: its first call advances time, so only the second call throws.
- Harness `drain()` per click slice: every boundary copies the outbox, so a 2.5e5 s wait with 2 million undrained click events made each event boundary cost a copy of them all (17 s against 0.4 s).
- The payback policy reads `incomeBeforeEvents` (review patch), so a purchase is not chosen differently while a timed effect scales items but not clicks.
- CI fix 1: two tests timed out at the 5 s default on the hosted runner (`run.test.ts > takes log-spaced samples that stay few for long runs`, `cli.test.ts > fails every run that stopped early`), because a stopped or long run is now hopped in 5 s steps and a default run is about 50 % longer. Not flaky: they are slow every time at that speed. The sampling test lifts `HARNESS_MAX_JUMP` (it tests sampling), the CLI plumbing tests use the fixed 300 s window, and `cli.test.ts` and `run.test.ts` set a 30 s test timeout; no assertion changed.
- Results, no rival value retuned (OD1 not needed): all five profiles pass on seeds 1 to 5. First location win: idle 1,727 to 1,764 s (1,695 before), active 377.0 to 378.1 s (376.6). Region complete: idle 10,665 to 10,775 s (10,410), active 4,186 to 4,236 s (4,175), activeHeld 5,990 to 6,019 s (5,975). Stall ratio idle 1.42 to 1.45, active 2.18 to 2.19. Longest idle location 3,814 to 3,864 s against `LOCATION_MAX_SECONDS` 5,400 (3,728 before). Events started per run: idle 35 to 41, active 13 to 16, activeHeld 19 to 22.

## Spec Change Log

## Review Triage Log

Layers ran as three independent subagents (Blind Hunter, Edge Case Hunter, Verification Gap), general-purpose, sonnet, high effort; the Agent tool accepted the settings.

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| "Runs one event at a time" test only asserts a tautology (Blind Hunter) | low | patched | rewritten to assert each start is after the previous event's end; a stray `eventEnd` test added |
| `eventEnd` with no event running starts a second chain (Blind Hunter) | low | patched | the handler returns the state when `activeEvent` is null; test added |
| Runtime comment says one boundary per 130 s; 130 s is a two-boundary cycle (Blind Hunter, Edge Case Hunter) | low | patched | comment reworded |
| The skip-bound test reads only the tiny config (Blind Hunter, Edge Case Hunter) | low | patched | it also runs against the shipped config |
| `pressMoveOn` finishing carried time is unpinned (Verification Gap) | low | patched | a Move on test with the step cap at 1 added; the `settle` there is a guard, as every step is already settled in `advance`, so no mutation of it fails |
| The payback policy and wait read event-scaled income but unscaled clicks (Verification Gap) | medium | patched | the policy reads `incomeBeforeEvents`; the wait still reads real cash flow; harness numbers rerun, golden regenerated |
| Seeds assertions allow four identical seeds (Blind Hunter) | low | patched | both tests now require five distinct results |
| `derive` context in `events.ts` ignores entitlements (Blind Hunter) | low | patched | comment records the trap |
| Deferred-work bullet not in the file's shape; no `eventEnd` outbox event for consumers (Blind Hunter) | low | patched | reshaped; the consumer note added |
| Spec Code Map lists tests that did not change (Blind Hunter) | low | patched | corrected |
| Throws, not a `fault`, for a runaway in the harness (Blind Hunter, Edge Case Hunter) | low | none | the CLI turns any throw into exit 3 "harness fault", as for the existing non-finite income throw; a `fault` string would need a second reporting path |
| `MAX_PENDING_PASSES` is declared again in `sim/run.ts` (Blind Hunter, Edge Case Hunter) | low | none | `sim` does not import `runtime`; the comment names the source; the value is a backstop, not a model of a tunable |
| Backstop misses a handler that advances time by an epsilon each hop (Blind Hunter, Edge Case Hunter) | false | none | a handler that advances time makes progress; only the same-instant loop is unbounded work |
| A valid burst of more than `MAX_BOUNDARIES_PER_STEP` boundaries at one instant throws (Edge Case Hunter) | low | none | nothing schedules a burst at one instant; the cap exists because such a burst is a runaway |
| `MAX_DEBUG_SKIP_SECONDS` 1e6 refuses a hidden skip of more than 11.6 days (Blind Hunter, Edge Case Hunter) | low | none | a dev hook; the bound is stated in the runtime comment and the deferred notes |
| Config validation is thin: `counterFactor` unbounded, empty `name`, multiplier against target, `durationSeconds` against `EVENT_INTERVAL` (Blind Hunter, Edge Case Hunter) | low | none | placeholders owned by the harness; each check adds a branch for a value a developer would see at once |
| `eventEnd` while hidden schedules a start that is then dropped (Edge Case Hunter) | low | none | harmless and matches the matrix row; a dead boundary blocks nothing |
| `settle` in `apply` could move time after the buy was planned (Edge Case Hunter) | false | none | `advance` settles after every step, so the state is already settled when the buy path runs |
| No harness profile exercises the hidden path; golden test cost and timeout (Blind Hunter) | low | none | unit tests cover the hidden path; the golden test takes about 6 s locally |
| Spec status and sprint status disagree (Blind Hunter) | low | patched | `sprint-status.yaml` set to `review` |

## Design Notes

**Agent decisions.** Decisions 1, 2, 3, 7 and 8 are owner-confirmed (2026-12-18). Decisions 4 to 6 and the other readings in the PR body (first gap, Move on, Fish Friday above the ceiling, `MAX_DEBUG_SKIP_SECONDS`, payback on income before events) are still to confirm.
1. A start that falls due while `attention` is false is dropped, not delayed; the next `step` with `attention` true draws a fresh gap. An event already running when `attention` drops runs to its end (events do not start while hidden; the runtime keeps stepping) (owner-confirmed 2026-12-18).
2. Tea Urn impact: the multiplier moves towards 1 by `SIG_URN_EVENT`: `1 + (m - 1) x factor`. Duration and impact are fixed when the event starts, so buying the Urn mid-event changes the next event, not this one. `counterFactor` is stored on the active event unchanged (owner-confirmed 2026-12-18).
3. The event scales `incomePerSecond` only. `clickValue` keeps the pre-event income share, and `incomeBeforeEvents` is the figure the income-curve check and Story 4.6 can read (owner-confirmed 2026-12-18).
4. Fish Friday can lift the rival above its ceiling for 30 s (x1.5, x1.25 with the Urn); the ceiling still bounds the curve itself, and an event end can win the location.
5. The first event's gap is drawn like any other, from the moment `attention` first turns on.
6. `step` throws when `MAX_BOUNDARIES_PER_STEP` boundaries fire with time unmoved; the existing "carry" test passes because its first call advances time.
7. The harness and its closing loop hop in `HARNESS_MAX_JUMP` (5 s) steps whenever the game is open, which adds about 50 % to a default run (owner-confirmed 2026-12-18).
8. A runaway in the harness throws, and the CLI reports it as a harness fault (exit 3), instead of a `fault` string, which would need a second reporting path (owner-confirmed 2026-12-18).

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: pass
- `make lint unit` -- expected: pass
- `npm run sim -- --phase 1 --profile idle,active,baseline,longRun,activeHeld --seeds 1-5 --out /tmp/4-5/after.json --md /tmp/4-5/after.md` -- expected: verdict pass (no harness-only make target)
- `make integration` -- expected: pass
