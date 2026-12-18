---
title: 'Debug Grant control checked end to end'
type: 'bugfix'
created: '2026-12-17'
status: 'in-progress'
route: 'oneshot'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The e2e test for the debug panel's Grant control asserts only the status text and `debugUsed`, because the e2e-only `__sausageProbe` does not expose cash. A handler that granted 0 would pass every test (Epic 3 code review).

**Approach:** Expose `cash` in the e2e-only probe and assert in the e2e spec that Grant with `5e3` raises cash by 5000. Prove the assertion fails first with a handler that grants 0. Also record one deferred-work line: `src/sim/run.ts` applies `buy` without the runtime's `finishPending` step.

</frozen-after-approval>

## Implementation Notes

- Re-checked against source: the probe has no cash (`src/app/main.ts`), and `src/sim/run.ts:160` calls `core.apply` with no `finishPending`, while `src/runtime/runtime.ts:185-194` defines it and `dispatch` calls it at line 198 before `core.apply`. Both findings hold.
- PR #39 has not merged, so the deferred-work line gets its own heading.
