---
title: 'Split runtime.ts by concern and move showFailure and the render guard out of main.ts'
type: 'refactor'
created: '2026-12-23'
status: 'in-progress'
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
