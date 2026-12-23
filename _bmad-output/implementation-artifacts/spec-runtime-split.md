---
title: 'Split runtime.ts by concern and move showFailure and the render guard out of main.ts'
type: 'refactor'
created: '2026-12-23'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `src/runtime/runtime.ts` is 544 lines holding the step loop, the wake-up and `highWater` handling and the debug hooks, and `src/app/main.ts` (262 lines) holds the render guard and the failed-boot screen beside the composition root (sprint items `epic-6-retro-item-51-split-runtime-ts-wake-up-and-highwater-l` and `epic-7-retro-item-56-split-runtime-ts-wake-up-and-highwater-l`; Epic 7 retro F1 and action item 3).

**Approach:** Split `runtime.ts` into modules that each own one concern and share state only through a small returned interface, and move `showFailure` and the render guard out of `main.ts` into their own `src/app/` modules. No behaviour change: `createRuntime`'s public surface and the `src/runtime/index.ts` export names stay the same, every test passes unchanged, and the golden harness report does not move.

</frozen-after-approval>

## Implementation Notes

Pure refactor: no existing test changed and none is written red-first. The independent review found gaps in what the existing suites pin, so the fix pass added tests of the existing behaviour (`src/app/runtime-split.test.ts`, `render-guard.test.ts`, `show-failure.test.ts`); they pass on the refactored code, and each was mutation-checked instead (the PR lists every mutant).

## Review Triage Log

### Build review

Build review: one Blind Hunter subagent (the one layer the one-shot route runs; Edge Case Hunter and Acceptance Auditor not run, the independent `bmad-code-review` pass follows on the PR). No behaviour change found by it.

- No unit tests for `render-guard.ts` and `show-failure.ts` -- low, defer: pure move; e2e covers both; recorded in `deferred-work.md` (owner story 10.1).
- Deferred `reportError` entry only re-pathed -- false: the entry's text is the owner's; its remaining work is the new deferred entry above.
- Sprint items still open -- false: the status commit sets both to `done`.
- No evidence for "golden does not move" -- false: `make integration` deltas are all 0, recorded in the PR.
- `wake-up.ts` comment names `accMs` and `getSaveInput` -- low, patched.
- Comments restating code (`finiteNow`, `halt` deps, `anchorAt`, `finishLoad`, `beginRun`) -- low, patched: restating ones removed, `finishLoad` now records the start() ordering trap.
- Step-loop interface wide; `finishLoad` ordering contract; `RuntimeCore` not narrowed per module; `ShowFailureDeps` takes full `Core` -- low, rejected: a behaviour-preserving move; narrowing is a design change with no defect.
- `wake` local name and `wakeup`/`wake-up` spelling -- low, rejected: the test file name is fixed (tests unchanged) and renaming adds churn.
- Architecture doc thin -- low, rejected: file map and 6.2 / 10 notes updated; the dependency direction is in the module headers.
- `sim/driver.ts` comment names `step-loop.ts` -- low, rejected: a test guards the value.

### Independent review (`bmad-code-review` pass on PR #82)

Layers that ran: Blind Hunter, Edge Case Hunter, Verification Gap (134 mutants, over its budget) and Acceptance Auditor. Acceptance Auditor verdict: no behaviour drift; state, timers and `highWater` each live in one module behind accessors; the call order in `start`, `dispatch`, `wake`, `stamp` and `stop` matches `main`; `index.ts` exports are identical; no test file was touched; `tsc`, `depcruise` and `check-release-bundle` are clean; the doc line counts, file map and sprint status are accurate.

1. `settle` order (publish, events, offers) unpinned -- medium, patched: `runtime-split.test.ts` (listener sees the published state; offer after events).
2. `beginRun`, `lastPublish = lastWake`, `accMs = 0`, settle at 0 on start and on the stop error path -- medium, patched: restart and stop tests.
3. `onFrame` / `onTimer` re-arm conditions -- medium, patched: five re-arm tests, plus a frame-failure test.
4. `createRenderGuard` latches -- medium, patched: `render-guard.test.ts`.
5. `createShowFailure` `setRedraw` and `leave` -- medium, patched: `show-failure.test.ts`.
6. `onEvents` / `onWelcomeBack` unsubscribe -- low, patched.
7. `advance` `Math.max(lastWake, now)` -- low, patched: a wake reading a lower monotonic time.
8. `anchorAt` zeroing -- low, patched: `resetHighWater` with the wall equal to `highWater`.
9. Debug-hook gaps -- low, patched except one: `finishPending` in `debugChange` and `claim`, the claim `catchUp`, the `refused (...)` fallback, the `resetHighWater` non-finite wall and Grill Master `checkWin` are pinned. `grantCash`'s `isFinite(cash)` is dismissed as an equivalent mutant: `isFinite` is false only for NaN, `add` of two finite Bigs saturates and never gives NaN, and NaN amounts are refused first.
10. `cancelWakeups` handle clearing -- low, dismissed (equivalent mutant).
11. `halt: () => halt()` comment wrong -- low, patched: `halt` passed directly, comment states the real constraint.
12. `finishLoad` comment restated -- low, patched: records the ordering trap.
13. Restating comments in `wake-up.ts` -- low, patched.
14. `reportError`-wiring deferred entry stale -- low, patched: reworded to the `main.ts` half that remains.
15. Deferred "runtime split" entry overstated e2e cover -- low, patched: resolved, since 4 and 5 are patched.
16. "towards" -- low, patched.
17. "picks: Throws" -- low, patched.
18. Triage log shows Blind Hunter only -- low, patched: this entry; the PR records the golden deltas and `check-release-bundle`.
19. `StepLoop` interface width -- low, dismissed: design change, already rejected.
20. `wake` naming -- low, dismissed.
21. `finishLoad` name, `RuntimeCore` not exported, `StepLoopDeps.state` naming, duplicated debug-hooks string -- low, dismissed (moved code or naming).
