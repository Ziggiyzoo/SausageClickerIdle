---
title: 'Epic 7 post-epic fixes'
type: 'bugfix'
created: '2026-12-22'
status: 'in-progress'
baseline_commit: '3d73f12bbb778fce39030773c1138daad4ec7ce9'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-7-retro-2026-12-22.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Epic 7 closed with `epic-7` still `in-progress`, two retro action items landed but open, three documents that disagree with the as-built, a failed-screen "Start a new game" that disposes its import controller before the game exists, and import errors that never reach Copy diagnostics.

**Fix list** (orchestrator triage P5 of the retrospective, action items 1, 2 and 12): H1 sprint status; H2 document drift; F3 `leave` disposes only after its action succeeds; F4 import errors reach the problems log.

**Approach:** One branch, serving no PRD goal of its own (post-epic upkeep of Epic 7, serving G1 through it). Housekeeping first, then F3 and F4 test-first (failing `test:` commit before the code). The retro's other proposals (R3 to R11) are PR proposals for the owner, not built.

## Boundaries & Constraints

**Always:** Tests first for F3 and F4, seen failing before the code. No dependency or lockfile change. No change to harness targets, tolerances or e2e assertions. The golden report must not move. Error text reaches the log only through `createProblems().record` (its `describe` scrubs it: name and message, no stack).

**Never:** Touch `.github/workflows/`; split `runtime.ts` or `main.ts` (R3); change any save policy (R4); change the Logarithmic example (R5); edit AGENTS.md beyond the nightly row.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Start a new game works | `leave(act)`, `act` returns | `act` ran, controller disposed, later reads and commits do nothing | N/A |
| Start a new game throws | `leave(act)`, `act` throws | the error propagates, controller still live: import form, check and confirm work | N/A |
| Backup rejects | `backUp()` rejects with an Error | result as before (stage `backup`, retired false); the error is passed to `reportError` | reported |
| Write throws | `store.write` rejects after retire | result as before (stage `write`); the error is passed to `reportError` | reported |
| Commit promise rejects | `deps.commit` rejects | `stopped` view as before; the error is passed to `deps.reportError` | reported |
| Reported text | an Error with a path, address or e-mail in its message | `problems.errors()` holds the scrubbed `Name: message`, no stack | scrubbed |

</frozen-after-approval>

## Code Map

- `src/app/transfer-controller.ts` -- `leave` sets `disposed` and bumps `taken` before `act()`; commit rejection handler in `onConfirm`; `TransferDeps` gains `reportError`.
- `src/app/transfer.ts` -- `commitImport` has two bare `catch`es (backUp, `store.write`); `commitToGame` and `commitToFailed` gain a `reportError` argument.
- `src/app/main.ts` -- passes `reportError` (console.error plus `problems.record`) to both controllers and both commits; `showFailure`'s `onNewGame` is the `leave` caller.
- `src/app/problems.ts` -- `createProblems().record` and its private `describe`: reuse, do not change.
- Tests: `src/app/transfer-controller.test.ts` (`setup`, "leave and unlessBusy"), `src/app/transfer.test.ts` (`commitToGame` and `commitToFailed` callers).
- Docs: `_bmad-output/implementation-artifacts/sprint-status.yaml`, `AGENTS.md` (Project commands, nightly row), `docs/standards/testing.md` (same stale "no scheduled workflow yet"), `_bmad-output/planning-artifacts/game-architecture.md` (9.2 rotation rule), `epics.md` (FR34), `deferred-work.md` (headings).

## Tasks & Acceptance

**Execution:**
- [ ] `sprint-status.yaml` -- `epic-7: done`; Epic 6 retro items 49 and 52 and Epic 7 retro items 54, 55 and 65 to `done`; `last_updated` from `date` -- H1
- [ ] `AGENTS.md`, `docs/standards/testing.md`, `game-architecture.md`, `epics.md`, `deferred-work.md` -- the drift fixes -- H2
- [ ] `src/app/transfer-controller.test.ts`, `src/app/transfer.test.ts` -- failing tests for the matrix rows, in their own `test:` commit -- F3, F4
- [ ] `src/app/transfer-controller.ts`, `src/app/transfer.ts`, `src/app/main.ts` -- the code that makes them pass -- F3, F4

**Acceptance Criteria:**
- Given a `leave` whose action throws, when the player then pastes a save and confirms, then the controller still checks and commits.
- Given a rejected backup, a throwing write or a rejected commit, when `createProblems().record` is the reporter, then `problems.errors()` holds the scrubbed line and no stack.
- Given the nightly workflow exists, when AGENTS.md "Project commands" is read, then the row says so.
- Given the golden report, when `make integration` runs, then it does not move.

## Implementation Notes

## Spec Change Log

## Review Triage Log

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit`, `npm run test:e2e` -- expected: pass
