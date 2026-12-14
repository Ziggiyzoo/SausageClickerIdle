---
title: 'Story 1.5: Game state and exact stepping'
type: 'feature'
created: '2026-12-14'
status: 'in-review'
baseline_commit: '21a5f42aa072bb397d63f6792f6fe6ddcec4fbb1'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-1-context.md'
  - '{project-root}/src/AGENTS.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** There is no game state and no way to advance time. The live loop, background timers, offline settling and the balance harness all need one pure function that is exact for any `dt`.

**Approach:** Add `core/state`: `GameState` plain data, `initialState(config, seed)` (deep-frozen), `step(state, dt, rng)` that integrates cash exactly between scheduled boundaries and fires them in order (at most `MAX_BOUNDARIES_PER_STEP` per call, remainder carried), `derive(state, ctx)` memoised on a revision counter, the `GameEvent` type with the six audio hooks, and `state.outbox` with `drainOutbox`. Serves FR1, FR2, AR7, NFR7 (architecture 6.1, 6.2).

## Boundaries & Constraints

**Always:** Owner delegated every design decision to the agent (2026-12-14). Time is simulation seconds and moves only through `step`. `GameState` holds no derived values. Transitions never mutate their input and return frozen results. Boundaries are `{ at, kind }` in `state.boundaries`, ordered by `at` then insertion; the handler for each `kind` comes from a registry passed to `createStep`, and the shipped registry is empty until a story adds a kind. Income this story is `sum(owned * baseOutput)` with no multipliers.

**Never:** No `apply`, purchases, clicks, milestones, win check, offline settling or save envelope (Stories 2.1+, 7.1). No `Date`, timers or `Math.random` in `core`. No new dependency. No `.github/` change.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Frozen input | deep-frozen state, any `dt` | new state, input unchanged | N/A |
| Several boundaries | `dt` spans 3 | fire in order, each at its own `time` | N/A |
| Boundary cap | more than `MAX_BOUNDARIES_PER_STEP` due | cap fire, rest of `dt` in `pending`, next call continues | N/A |
| Same boundary time | two boundaries at one `at` | fire in insertion order | N/A |
| Zero `dt` | `dt = 0` | due boundaries still fire; cash unchanged | N/A |
| Bad `dt` | negative, `NaN`, `Infinity` | rejected | throws `StateError` |
| Unknown kind | boundary with no handler | rejected | throws `StateError` |
| Replay | same seed, config, steps | identical serialised state | N/A |
| Split steps | 1 x 60 s vs 600 x 0.1 s, no purchases | cash within 1e-9 relative | N/A |
| Derive twice | unchanged revision | same object returned | N/A |
| Drain | outbox with events | events returned once, then empty | N/A |

</frozen-after-approval>

## Code Map

- `src/core/state/types.ts` -- `GameState`, `Boundary`, `GameEvent`, `Derived`, `DeriveContext`.
- `src/core/state/freeze.ts` -- `deepFreeze` moved out of `core/index.ts`.
- `src/core/state/state.ts` -- `initialState`, `bumpRevision`, `schedule`, `emit`, `drainOutbox`, `serializeState`.
- `src/core/state/derive.ts` -- `createDerive(config)`.
- `src/core/state/step.ts` -- `createStep(config, derive, handlers)`.
- `src/core/state/error.ts` -- `StateError`.
- `src/core/index.ts` -- `Core` gains `initialState`, `step`, `derive`; re-exports.
- Reuse `core/big`, `core/rng` (`Rng.snapshot()`), `core/config`; `tinyConfig` from `core/config/fixture.ts` in tests.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/state/state.test.ts`, `step.test.ts`, `derive.test.ts` -- failing tests first (ATDD); see them fail
- [x] `src/core/state/*` -- implementation
- [x] `src/core/index.ts` -- wire into `createCore`, re-export

**Acceptance Criteria:**
- Given a deep-frozen `initialState`, when `step` runs, then nothing throws and the input is unchanged.
- Given scheduled boundaries, when `dt` spans several, then each fires in order at its own time, at most `MAX_BOUNDARIES_PER_STEP` per call, remainder carried.
- Given the same seed, config and steps, when run twice, then final states are identical.
- Given a purchase-free run, when 60 s is compared with 600 x 100 ms, then results match within 1e-9 (property test).
- Given `derive` twice on an unchanged revision, then the second call is memoised and `GameState` holds no derived values.
- Given `GameEvent`, then it names `click`, `buy`, `milestone`, `win`, `customerArrived`, `eventStart` beside other events.
- Given an event raised by `step`, when the state is serialised, then the event is excluded, and `drainOutbox` returns it once.
- Given any code path, then time advances only through `step`.

## Implementation Notes

- `GameState`: `seed, time, pending, revision, cash, owned, boundaries, rng, attention, outbox`. `pending` carries unspent `dt` after the boundary cap; `attention` is the architecture's transient flag, unused until Epic 4 and 9.
- `step` takes the `Rng` bundle and writes `rng.snapshot()` back. It throws `StateError` if the bundle does not match `state.rng`, for a bad or overflowing `dt`, for an unregistered boundary kind, and for a handler that changes `time`. It bumps `revision` after every boundary and freezes the state it hands a handler.
- A boundary due in the past fires at the current time. A boundary at exactly the end of a call fires in that call; floating drift can move an edge case to the next call, which does not change cash.
- `derive` memoises on `revision`, the `owned` object identity and the entitlements set identity, because forks of one state can reach the same revision with different holdings. One entry per entitlements set (a WeakMap), so `step`'s internal context and the UI's do not evict each other.
- `GameEvent` has the six audio hooks plus `achievement` and `toast`; owning stories add payloads. `drainOutbox` returns `{ state, events }`.
- `serializeState` drops outbox, attention and revision. The reader and envelope belong to Story 7.1.
- Income is `sum(owned * baseOutput)`; purchases, multipliers and milestones are Epic 2. `createCore` registers no boundary handlers yet.
- No `.github/` change is needed.

## Spec Change Log

## Review Triage Log

Three layers (Blind Hunter, Edge Case Hunter, Verification Gap), 2026-12-14.

| Finding | Verdict | Action |
|---|---|---|
| `core/index.ts` lost the RNG re-exports (edit truncated the file) | high | Patched: restored |
| `step` never checks the `rng` argument against `state.rng` | medium | Patched: throws `StateError`; test added |
| Handler time guard and revision bump untested | medium | Patched: three handler-contract tests |
| Invariance property only used no-op boundaries | medium | Patched: property with an income-changing boundary |
| `createCore` wiring test weak | low | Patched: asserts `initialState` equals the direct call |
| Handler received an unfrozen state | low | Patched: deep-frozen |
| `time + pending + dt` can overflow | low | Patched: throws `StateError` |
| `MAX_BOUNDARIES_PER_STEP` of 0 stalls | false | Config schema requires an integer of at least 1 |
| `attention` unspecified | false | Named in architecture 6.2; kept |
| Time-only-through-step test is a regex; `GameEvent` test is type-level | low | Rejected: backed by the behavioural guard tests and `tsc` |
| Single-entry derive cache evicted by a second ctx | low | Rejected: documented; one UI context in practice |
| Handler rescheduling at the same time spins one cap per call | medium (unverified) | Deferred |
| Past-dated `schedule` and unknown kind accepted until `step` | low | Deferred with the above |
| Outbox unbounded without a drain | medium (unverified) | Deferred to Story 1.7 |
| No reader for `serializeState`; `owned` counts unvalidated | medium | Deferred to Story 7.1 |

Second review (bmad-code-review, four layers incl. Acceptance Auditor), 2026-12-14. Owner delegated decisions to the agent.

| Finding | Verdict | Action |
|---|---|---|
| Single-entry derive memo thrashes between `step` and the UI context | medium | Patched: one entry per entitlements set; test added (failed first) |
| Past-dated boundary firing at current time untested | medium | Patched: test added |
| `serializeState` field set unasserted | medium | Patched: key-set and content test |
| rng bundle ahead of `state.rng` after a handler throws | medium | Documented on `createStep` (rebuild with `restoreRng`); recovery test added |
| `derive` reads inherited keys such as `constructor` from `owned` | low | Patched: `Object.hasOwn` |
| `expect(fromNumber(0)).toBeDefined()` filler | low | Removed |
| Same-time reschedule livelock | medium | Already deferred |
| Non-finite `at` or corrupt handler result inside `step` | low | Deferred: `schedule` guards `at`; handlers are in-repo code |
| Unvalidated `owned` counts, past-dated `schedule`, unbounded outbox | medium | Already deferred (7.1, 1.7) |
| `JSON.stringify` rng comparison cost and key order | low | Rejected: both snapshots come from `snapshot()`; no measured cost |
| `GameEvent` hooks share one payload-free variant | low | Rejected: payloads are added by owning stories, as stated |
| Precision drift in `pending` carry | low | Rejected: affects time by ulps, not cash |
| Single-entry cache, `time` regex test, `GameEvent` type-level test | low | Rejected earlier; unchanged |

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: exit 0
- `make lint unit` -- expected: exit 0
