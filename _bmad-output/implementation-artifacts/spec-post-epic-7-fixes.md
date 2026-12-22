---
title: 'Epic 7 post-epic fixes'
type: 'bugfix'
created: '2026-12-22'
status: 'done'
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
- [x] `sprint-status.yaml` -- `epic-7: done`; Epic 6 retro items 49 and 52 and Epic 7 retro items 54, 55 and 65 to `done`; `last_updated` from `date` -- H1
- [x] `AGENTS.md`, `docs/standards/testing.md`, `game-architecture.md`, `epics.md`, `deferred-work.md` -- the drift fixes -- H2
- [x] `src/app/transfer-controller.test.ts`, `src/app/transfer.test.ts` -- failing tests for the matrix rows, in their own `test:` commit -- F3, F4
- [x] `src/app/transfer-controller.ts`, `src/app/transfer.ts`, `src/app/main.ts` -- the code that makes them pass -- F3, F4

**Acceptance Criteria:**
- Given a `leave` whose action throws, when the player then pastes a save and confirms, then the controller still checks and commits.
- Given a rejected backup, a throwing write or a rejected commit, when `createProblems().record` is the reporter, then `problems.errors()` holds the scrubbed line and no stack.
- Given the nightly workflow exists, when AGENTS.md "Project commands" is read, then the row says so.
- Given the golden report, when `make integration` runs, then it does not move.

## Implementation Notes

- F3 and F4 tests were seen failing first (commit `c581616`: six failures, 61 passing), then the code (`9deaa9e`). `reportError` is a required argument of `commitToGame`, `commitToFailed` and `TransferDeps`, so a caller cannot forget it; `main.ts` passes its existing `reportError` (console plus `problems.record`, whose `describe` scrubs and drops the stack).
- `leave` now runs `act` and then disposes. If `act` throws, the error propagates and the screen stays live. If `startNewGame` succeeds and `mount` then throws, the screen is still live beside a running game; deferred (owner story 10.1).
- H2 also fixed the same stale "no scheduled workflow yet" text in `docs/standards/testing.md`, `scripts/ci-sim-args.mjs` (a comment) and the Story 6.6 deferred entry (`resolved:`), because they say the same wrong thing as the AGENTS.md row. The `deferred-work.md` change is a pure move: Story 7.6, 7.5 and 7.4 sections now sit newest first at the top, with their own headings; the `fix-clock-guard` entry gets its own heading.
- Epic 7 retro items 54, 55 and 65 are set `done` with Epic 6 items 49 and 52, because this branch carries them out. Architecture 9.2 is corrected; the `epics.md` Story 7.2 criterion ("older than") keeps its "As built" note, as the fix list names the architecture only.
- Command check (AGENTS.md "Project commands"): every named command exists (`make migrate` and `make seed` are one grouped rule, `Makefile:12`).

## Spec Change Log

## Review Triage Log

Three independent reviewers ran as subagents (`general-purpose`, `sonnet`, `high`): Blind Hunter, Edge Case Hunter, Verification Gap (8 mutants, all caught, plus 2 that survived). The Acceptance Auditor was not part of this build's review; the independent post-epic review (Blind Hunter, Edge Case Hunter, Verification Gap and Acceptance Auditor, `general-purpose`, `sonnet`, `high`) covers it below.

| Finding | Verdict | Route and evidence |
|---|---|---|
| Stale nightly text left in deferred-work.md (Blind) | false | the entry now carries a `resolved:` line (commit `docs: close Epic 7`); the file was left out of the review diff because most of it is a move |
| Rotation text has no code change (Blind) | false | the code already is the absolute difference (`save-store.ts` `Math.abs(...) >= BACKUP_MIN_INTERVAL_MS`, pinned in Story 7.2 tests); the fix is to the document |
| `leave` runs `act` before disposing: reentrancy (Blind) | low | no path calls the old screen's handlers during `act` (single thread, `startNewGame` is synchronous); a reentrant click comes after `act` returned; rejected |
| `reportError` throws inside the catch blocks (Blind, Edge x2) | low | the shell's `reportError` is `console.error` and `problems.record`, whose redraw is inside the render guard; a guard adds branches for no reachable case; rejected, and the contract ("must not throw") is now in the doc comments on `TransferDeps` and `Commit` |
| 16 call sites pass `vi.fn()`; non-Error and `undefined` rejections untested (Blind, Edge) | low | the new block asserts the reports; `describe` turns any value into text; rejected |
| Sprint items closed with no evidence in the diff (Blind) | false | the fix list names items 49 and 52; the retro's follow-through table gives the evidence (`boot.test.ts`, `nightly.yaml`); 54, 55 and 65 are this branch's own work |
| AGENTS.md edited by an agent (Blind) | low | the fix list names the row; the PR body lists it for the owner to check |
| `mount` throws after `startNewGame` succeeded: screen live beside a running game (Edge) | medium | real but narrow: `mount` guards its render, so only a throw in runtime or settings wiring reaches it; deferred, owner story 10.1 (boot failure and fatal-error routing) |
| The all-keys-failed screen has no Copy diagnostics, so an import error logged there is lost on reload (Edge) | medium | real; the failure screen has no diagnostics controller; deferred, owner story 10.1 |
| Duplicate lines for a backup rejection (Edge) | low | `problems.record` already drops a consecutive identical line; rejected |
| `main.ts` wiring of `reportError` unverified: mutants M9 and M10 survive (Verification Gap) | medium | real; no test drives `main.ts`; deferred, owner story 10.1 (with the `main.ts` split, retro action 3) |

Independent post-epic review (four reviewers, all ran): 16 findings.

| Finding | Verdict | Route and evidence |
|---|---|---|
| 1 item 52 closed though `sim compare` was not taught `offline` | patched | item 52 reworded to the workflow half; new open item `epic-6-retro-item-52b`; retro row and Story 6.6 `resolved:` line corrected |
| 2 epics.md Story 7.2 "As built" note stale | patched | reworded; the AC and test-design P0-33 wording is a deferred entry, owner unassigned |
| 3 rejection handler calls `show` before `reportError` | patched | test "reported even when drawing the stopped screen throws" failed first (commit `test: report an import error even when drawing...`), then `reportError` moved first |
| 4 `reportError` unguarded in catch blocks | dismissed | "must not throw" added to the doc comments |
| 5, 6, 7 shell wiring untested; failed screen has no diagnostics; mount throw after `startNewGame` | deferred | existing entries owned by story 10.1; item 65 reworded |
| 8 history comment and retro IDs in test titles | patched | comment deleted, titles name behaviour |
| 9 redundant weak `not.toMatch` stack check | patched | deleted; the exact `toEqual` already pins the scrubbed text |
| 10 "reports nothing" tests never failed first | dismissed | they guard against over-reporting |
| 11 scope extras not in the owner-to-confirm list; `resolved:` suffix | patched | listed in the PR body; suffix added; item-52 citation corrected |
| 12 triage log and `make integration` missing | patched | this table; Verification below |
| 13 no entries for retro action-12 dispositions | patched | size-limit export entry (owner unassigned); the `Date.now()` seed is accepted by the retro and has no entry; every open entry already carries an `owner:` line (checked by script, none missing) |
| 14 "report-only" wording | dismissed | the established label |
| 15, 16 `prepareImport`, `onFile` and `exportProps.attempt` swallow errors | deferred | new entries, owner story 10.1 |

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit`, `npm run test:e2e` -- expected: pass
- `make integration` -- pass at the post-review head: build, smoke, Playwright (106 passed) and the harness; the golden report did not move (config `b459f4d74355b996`, all 280 compared figures equal to the committed golden)
