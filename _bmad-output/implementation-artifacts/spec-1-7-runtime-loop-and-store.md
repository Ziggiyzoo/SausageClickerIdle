---
title: 'Story 1.7: Runtime loop and store'
type: 'feature'
created: '2026-12-14'
status: 'done'
baseline_commit: '7bc1431'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-1-context.md'
  - '{project-root}/src/AGENTS.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Nothing drives the core at a fixed tick, so gameplay cannot be tested with a fake clock and the UI has no snapshot source. Serves FR2, AR6.

**Approach:** Add `runtime/` (DOM-free): a snapshot store (`getSnapshot`, `subscribe`, `dispatch`) and a frame loop over the `Platform` ports. Add a `Timers` port for the hidden-tab 1 s timer and a minimal core `apply` (`setAttention` only) for actions to run through. Owner delegated every decision to the agent (2026-12-14).

## Boundaries & Constraints

**Always:** Live stepping uses `Clock.monotonicNow` only; the frame callback's own timestamp is ignored, so frame time and clock never need a shared origin. Ticks are `TICK_MS`, at most `MAX_STEPS_PER_FRAME` per wake; any remainder at or above one tick is one exact step. An action first steps the core to now (one exact step over the whole accumulated gap), then applies. Publishing is throttled to `PUBLISH_MS`, immediate after a dispatch, and skipped when the state object is unchanged. The runtime drains `outbox` after every step and apply and hands events to `onEvents` subscribers. A throwing step restores the rng from `state.rng`, stops the loop and rethrows.

**Never:** No autosave, load, offline settle or `BACKGROUND_MAX_GAP_SECONDS` handling (Epics 6, 7). No `click` or `buy` actions (Epic 2). No UI change. No `.github/` change, no new dependency. `runtime` does not import `platform`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Whole ticks | clock +300 ms, frame | 3 steps of 0.1 s | N/A |
| Sub-tick | clock +50 ms | no step, no publish | N/A |
| Stall | clock +5000 ms | 10 tick steps then one 4 s step | N/A |
| Throttle | frames 40 ms apart | one publish per 100 ms | N/A |
| Dispatch | 150 ms gap, action | one 0.15 s step, apply, immediate publish | unknown action throws |
| Hidden | `hide()` | frame cancelled, 1 s timer, attention false | N/A |
| Visible | `show()` | timer cancelled, frame requested, attention true | N/A |
| Wall edit | `setWall(past)` | no change in state or steps | N/A |

</frozen-after-approval>

## Code Map

- `src/core/state/step.ts`, `types.ts`, `state.ts` -- `step(state, dt, rng)`, `attention`, `drainOutbox`; reuse, do not change.
- `src/core/index.ts` -- `createCore` gains `apply`.
- `src/core/ports/` -- new `timers.ts`; `Platform` gains `timers`.
- `src/platform/web`, `src/platform/memory` -- `createWebTimers`, `createManualTimers`.
- `src/runtime/` -- `store.ts` (snapshot store), `runtime.ts` (loop, lifecycle, dispatch), `index.ts`.
- `src/app/main.ts` -- builds core from `data`, web platform and starts the runtime, so the production build bundles core (deferred from Story 1.2).
- Runtime tests live in `src/app/` because `runtime` may not import `platform/memory` (lint).

## Tasks & Acceptance

**Execution:**
- [x] `src/app/runtime.test.ts`, `src/core/state/apply.test.ts`, timers tests -- failing tests first (ATDD)
- [x] `src/core/ports/timers.ts`, `src/platform/**` -- `Timers` port and adapters
- [x] `src/core/state/apply.ts`, `src/core/index.ts` -- `apply`
- [x] `src/runtime/*` -- store and loop
- [x] `src/app/main.ts` -- wiring

**Acceptance Criteria:** the five Story 1.7 criteria in `epics.md`, each covered by a named test in `src/app/runtime.test.ts`.

## Implementation Notes

- `Timers` port (`after`, `cancel`) added beside the 1.6 ports because the hidden-tab 1 s timer needs one and `FrameScheduler` cannot serve it. `Platform.timers` is required; web uses `setTimeout`, memory uses `createManualTimers` (`fire`, `pending`, `delays`).
- Core `apply(state, action)` handles `setAttention` only; unknown actions throw `StateError`. It takes no `rng` yet (unused parameter fails lint); the story that needs a stream adds it.
- "Nothing is published if the revision is unchanged" is read as "if the state object is unchanged". Income accrues without a revision bump, so a literal revision check would freeze the UI's cash. Time passing is a change; no time and a no-op action is not.
- `createRuntime` takes an optional `state` for a loaded save (Epic 7) and for tests.
- `start()` assumes the page is visible (the `Lifecycle` port has no visibility query) and sets `attention` true.
- A throwing `step` or `apply` restores the rng from `state.rng`, stops the loop and rethrows. A throwing subscriber or `onEvents` listener does not stop the loop and does not make `dispatch` throw: its error goes to the `reportError` dependency (Epic 1 deferred-work cleanup). `stop()` publishes state the throttle held back, unless the runtime already failed.
- Answers the 1.6 deferred question: frame timestamps are ignored; only `Clock.monotonicNow` is used.
- `src/app/main.ts` builds `createCore(data config)` and starts the runtime, so the production build now bundles core; the Playwright shell test boots it with no console errors. That closes the Story 1.2 deferral about the `break_infinity.js` default import in a Vite build.
- Runtime tests are in `src/app/runtime.test.ts` because lint forbids `runtime -> platform`.
- Tests were written before the code, but the red run was an import failure plus one ordering failure in a test, not a per-test red. No independent BMAD review layer was run (unattended request); the PR says so.

- Epic 2 retro fix (`spec-epic-2-retro-fixes.md`): `dispatch` steps until `pending` is 0 before applying (at most 100 passes, then it halts and throws, applying nothing). A non-finite `monotonicNow` reading halts the runtime and throws before it reaches the carried gap. Handler invariants beyond "must not change `time`" were not added: no handler exists to size a guard against.

## Spec Change Log

## Review Triage Log

### Review Findings

Independent review (Blind Hunter, Edge Case Hunter, Verification Gap, Acceptance Auditor), 2026-12-15.

- [x] [Review][Patch] `start()` published unconditionally and left `lastPublish` stale [src/runtime/runtime.ts:172]. Now resets `lastPublish` and goes through `settle`, which skips an unchanged state.
- [x] [Review][Patch] Throwing subscriber: next frame re-arm and event delivery were never asserted [src/app/runtime.test.ts]. Test added.
- [x] [Review][Patch] Throwing `onEvents` listener starving others was untested [src/app/runtime.test.ts]. Test added.
- [x] [Review][Patch] `start()` on an unchanged state published a spurious snapshot, untested [src/app/runtime.test.ts]. Test added; it failed before the fix.
- [x] [Review][Defer] AC "nothing is published if the revision is unchanged" was reworded in `epics.md` and architecture 7.3 by the story. Owner confirmed the rewording on 2026-12-15 (Epic 1 retro F6). — deferred: planning artefacts are owner-owned.
- [x] [Review][Defer] A step that fails mid-tick-loop leaves earlier ticks unpublished and halts the loop. — deferred: stale UI after a fatal error; decide with the error-surface design.
- [x] [Review][Defer] `stop()` does not publish pending throttled state or flush events. — resolved in the Epic 1 deferred-work cleanup (publishes pending state; events are already flushed on every wake).
- [x] [Review][Defer] Events emitted with no `onEvents` listener are discarded. — deferred: decide when the first consumer lands (Epic 2 toasts).
- [x] [Review][Defer] `dispatch` throws after the action was applied if a subscriber throws. — resolved in the Epic 1 deferred-work cleanup (`reportError` dependency).
- [x] [Review][Defer] Hide/show from inside a subscriber during a wake (double-request guards) is untested; `start()` after `stop()` drops the gap and assumes visible; `dispatch` on a stopped runtime. — resolved in the Epic 1 deferred-work cleanup (tests added).
- [x] [Review][Defer] `main.ts` shows a blank page on boot failure and does not stop the runtime on HMR dispose. — HMR dispose resolved in the Epic 1 cleanup; boot failure page deferred to shell work (Story 10.1).

Rejected: NaN from `Clock.monotonicNow` (the port contract is a finite number); null action (typed API, `apply` already throws on unknown types); import-order lint concern (lint passes); `deepFreeze` cost on attention toggles (rare, unmeasured).

Process note: the Acceptance Auditor observed that the original build ran no independent review; this review is that review.

### Review Findings: Epic 1 deferred-work cleanup (PR #21), 2026-12-16

Independent review (Blind Hunter, Edge Case Hunter, Verification Gap, Acceptance Auditor) of `main...HEAD`, run against this spec.

- [x] [Review][Decision] `AGENTS.md` Project commands row was edited by the agent without an explicit grant of permission. Decided by the agent on the user's instruction to decide: reverted, since no grant was given. The owner edits it.
- [x] [Review][Decision] Pointers for the open items (fatal-error routing to Story 10.1, `owned` validation to Story 7.1, action payload validation to Epic 2) live only in `deferred-work.md`. Decided by the agent: left alone, planning is owner-owned. Recorded in `deferred-work.md`.
- [x] [Review][Patch] "keeps the loop running and delivers events after a subscriber throws" asserts no event delivery, and never did [src/app/runtime.test.ts]
- [x] [Review][Patch] "stops notifying after unsubscribe…" ends at `off()` with no assertion after it [src/app/runtime.test.ts]
- [x] [Review][Patch] The review log above is stale: the "Owner to confirm" line (owner accepted on 2026-12-15, per the Epic 1 retro F6), the hide/show, `start()` after `stop()` and `dispatch` on a stopped runtime line, and the `main.ts` HMR line [spec-1-7 Review Findings]
- [x] [Review][Patch] `reportError` in `main.ts` is `console.error` only, so subscriber failures are effectively silent until Story 10.1; record that [deferred-work.md]
- [x] [Review][Patch] PR #21 body lacks the evidence that the new config tests fail without `v.finite()`

Rejected:
- `reportError` that throws starves listeners (blind-hunter, edge-case-hunter x3, verification-gap): low. The contract says it must not throw, `main.ts` passes `console.error`, and the fix adds a guard to every call site.
- `stop()` throws if `core.derive` throws, and `stop()` after a failure whose failure left `running` true (blind-hunter, edge-case-hunter): low and speculative. `derive` is pure, and the same unguarded path already exists in `publishIfDue` (retro F16).
- `stop()` publishes without stepping to now (blind-hunter, edge-case-hunter, acceptance-auditor): not a defect. The spec's step-to-now rule applies to `dispatch`. The lag is at most one frame, or one hidden-wake interval.
- `stop()` called from inside a subscriber or listener re-enters `settle` (edge-case-hunter): false. `published` is assigned before `publish`, so the nested `publishIfDue` returns early, and `queued` is emptied before delivery, so nothing is delivered twice.
- `stop()` after a failure would flush events (verification-gap): false. `stop()` returns at `if (!running)` before `settle`.
- Failed-runtime test could pass vacuously (edge-case-hunter): false. Removing the `running` guard makes it fail.
- `reportError` has no default, so a JS caller gets a TypeError (edge-case-hunter): low. It is a required typed dependency.
- `createSnapshotStore`'s signature changed and is exported (verification-gap): not a defect. The only caller is `runtime.ts`.
- HMR dispose does not unmount the Preact tree, `vite/client` reference sits in an app module, and dispose is untested (blind-hunter, verification-gap): low. Dev-only, and the fix adds code.
- Fixture drift now unguarded, and the config tests cover only some fields (blind-hunter, edge-case-hunter): false. The fixture's validity is tested through `createCore`, and the schema uses a single `num` helper that every field shares.
- `AGENTS.md` "locally" omits the Playwright prerequisite (blind-hunter): low. Folded into the first decision above.
