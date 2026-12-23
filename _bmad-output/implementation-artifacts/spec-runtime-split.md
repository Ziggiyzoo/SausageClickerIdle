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

Pure refactor: there is no new acceptance test to write red-first; the existing suites (`src/app/*.test.ts`, `tests/e2e`) are the acceptance evidence.

## Review Triage Log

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
