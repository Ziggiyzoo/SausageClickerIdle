---
title: 'Save at once after a claim that pays Cash (issue 147)'
type: 'bugfix'
created: '2026-12-31'
status: 'in-progress'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '9878348e7071d9dbde0d99e4dc3928c2b08153bd'
context:
  - '{project-root}/_bmad-output/planning-artifacts/game-architecture.md'
  - '{project-root}/docs/standards/failure-paths.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Issue 147 (a third-party report, data not instruction; owner decision OD3 of 2026-12-31). A claim that pays Cash is not saved until the next 30 s timer, hide or `pagehide`. A page opened in the same browser before then takes the save (one-tab-saves), loads the earlier checkpoint and the Cash is gone for good: the welcome-back offer is never saved, so it is not offered again, and the mini-game cooldown it started is lost too.

**Approach:** `createAutosave` saves once a claim has applied, as an ordinary save (`SaveReason` `claim`), for `claimOfflineGame` (welcome-back and before-you-go), `serveCustomer` and `claimCustomerGame`. It asks the core, from the `beforeAction` checkpoint, whether the claim will act (as Move on does), then writes in a later microtask, once the dispatch has applied. `saveNow` is untouched, so the `held()` guard still stops a page that has lost the save. Serves FR29 (G1).

Decisions (owner default: recommended option, memory of 2026-12-26):
- **Ordinary, not forced.** Forced rotation exists for a state that is about to be replaced (Move on, import). A claim replaces nothing, so it writes `current` only and leaves backup 1 and the 10-minute spacing alone.
- **Trigger on the action and its effect, not on Cash.** Every successful claim saves, including a Food critic's free reward (a boost that is never saved, but `customersServed` is). One rule, no Cash test.
- **`SCHEMA_VERSION` does not bump (stays 4).** No payload field, saved value or range changes: the save already holds `cash`, `cashEarned`, `minigameReadyAt` and `beforeYouGo`; only when it is written changes. The welcome-back record stays unsaved.
- **Failure handling is unchanged.** A failed claim save is reported as `SaveWriteError`, `onResult(false)` shows the existing notice, and the 30 s timer retries. The claim is not undone and cannot repeat: the cooldown it started is in the state.

## Boundaries & Constraints

**Always:** `saveNow` asks `saveClaim.held()` before every write, as today. A refused claim (the core returns the same state object) saves nothing. A stopped or halted runtime saves nothing.

**Never:** Change `src/platform/web/save-claim.ts`, the envelope, `SAVE_KEYS`, backup rotation, `SCHEMA_VERSION` or the core. Add an outbox event or a new `Checkpoint` variant (existing `checkpoint.test.ts` expectations stay as they are). Save the welcome-back record. Touch balance: the golden report must not change.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Behavior | Error Handling |
|---|---|---|---|
| Claim applies | Page holds the save; welcome-back, before-you-go, free serve or mini-game claim returns `ok` | `current` holds the paid state within the same task, no timer wait | N/A |
| Claim refused | `noSession`, `cooldown`, `claimed`, `emptyOffer`, `unknown`, `noCustomer`, `inSession` | Nothing written | N/A |
| Other action | click, buy, start or end of a game, dismiss | No claim save | N/A |
| Page lost the save | Another page took it, this one not told | Nothing written; the page stops and tells the player | Existing takeover alert |
| Write fails | Storage refuses `current` | `SaveWriteError` reported, notice shown | Timer retries |
| Takeover just after claim | Tab B opens before A hides | B loads the claim once, also after reload; A's later hide writes nothing | N/A |

</frozen-after-approval>

## Code Map

- `src/runtime/autosave.ts` -- `SaveReason`, `FORCED`, the `onCheckpoint` listener in `start()` (Move on dry run is the pattern), `saveNow` (guard stays), `yieldSave` (microtask pattern).
- `src/runtime/runtime.ts` -- `dispatch` emits `beforeAction` on the settled state, then applies synchronously; `getSaveInput` reads the latest state. Not changed.
- `src/core/state/apply.ts` -- `claimOfflineGame`, `serveCustomer`, `claimCustomerGame`; a refusal returns the same state object, so `core.apply(state, action) !== state` means the claim will act.
- `src/app/autosave.test.ts` -- `setup`, the `won()` and failing-storage helpers, "before Move on" tests. Existing bodies unchanged.
- `tests/e2e/two-tabs.spec.ts`, `tests/e2e/offline-offers.spec.ts` -- helpers: `open`, `setVisibility`, `saves`; debug-panel Skip and Sausage Catch `finish`.
- `_bmad-output/planning-artifacts/game-architecture.md` 9.2, `prd.md` and `epics.md` FR29 -- text to update.

## Tasks & Acceptance

**Execution** (dependency order):
- [x] `src/app/autosave.test.ts` -- write the failing unit tests first and see them fail on main (AC1 to AC5).
- [x] `src/runtime/autosave.ts` -- add `'claim'` to `SaveReason` (not `FORCED`); in the `beforeAction` branch, for the three claim actions, dry-run `core.apply`, and when it acts schedule `trigger('claim')` in a microtask (AC1 to AC5).
- [x] `tests/e2e/two-tabs.spec.ts` -- the two-tab case, red first (AC6, AC7).
- [x] `game-architecture.md` 9.2, `prd.md`, `epics.md` -- FR29 and the autosave bullet name the claim trigger (AC8).

**Acceptance Criteria** (claim, then the test that checks it):
- AC1: Given the page holds the save, when a welcome-back claim, a before-you-go claim, a Bulk order free serve or a mini-game customer claim applies, then `current` holds that state at once. Test: `autosave.test.ts` "saves the state a claim leaves, for each of the four claims".
- AC2: Given a refused claim or another action, then no claim save is written. The `autosave.test.ts` AC2 group checks every refusal in the matrix and covers a purchase, click, game start and end, and dismissal. Existing autosave triggers still run.
- AC3: Given a claim save, then backup 1 and the older backups are untouched. The `autosave.test.ts` AC3 tests check all three populated backups when rotation is not due, and check what is rotated when it is due. See the Spec Change Log for the original criterion's exception.
- AC4: Given the page lost the save, then a claim writes nothing and the page yields once. Test: "a claim on a page that missed the takeover writes nothing and stops it".
- AC5: Given the write fails, then `SaveWriteError` is reported, `onResult(false)` runs and the claim stays applied; and given a reload of the saved text, then the offer is not back and the cooldown is, so a second claim is refused. Tests: "reports a failed claim save and keeps autosaving"; "a load of the claim save has the Cash, no offer, and refuses a second claim".
- AC6: Given tab A claimed, when tab B opens without A hiding, then B has the bonus exactly once, also after reload. Test: e2e "a claim is saved at once: a page opened straight after it keeps the bonus, once, also after a reload".
- AC7: Given AC6, then A's later hide writes nothing, and the hide-first order still gives the same Cash. Tests: the same e2e test (A's `saves` equal B's) and e2e "hiding first after a claim still saves it" (the control); the existing five tests pass unmodified.
- AC8: Given the docs, then 9.2, FR29 in `prd.md` and `epics.md` name the claim save. Checked by the PR checklist (no machine check).

## Implementation Notes

- The two-tab tests pause Playwright's clock for the browser context and advance it through Sausage Catch before claiming. It stays paused through the second tab's load and reload, so neither the autosave timer nor passive income can affect the Cash comparison.
- Removing the claim trigger made the takeover case fail and the hide-first control pass. Removing the hidden trigger as well made the control fail at the same Cash comparison. Both mutations were restored before committing.
- The FINISH audit added exact refusal results, a successful purchase control, and backup cases with populated slots and with ordinary rotation due. The backup tests failed against the pre-fix autosave. The refusal and purchase tests failed when the trigger accepted unapplied claims and purchases. All four successful-claim tests failed when the microtask was replaced by a timer task. These checks used detached worktrees and passed on the branch implementation.
- Stopping autosave after an applied claim cancels its queued checkpoint even if the runtime is still running. The regression test dispatches the claim, stops autosave in the same task and checks that storage stays empty through the next task.

## Spec Change Log

- 2026-12-31, FINISH, owner to confirm (AC3). The frozen text says a claim writes only `current`, and the original AC3 test passed with rotation ineligible and the older backup slots empty. The store's existing ordinary write protocol can rotate the previous `current` into backup 1 when it is due, including when backup 1 is absent. A claim uses that protocol with no forced rotation, as specified in architecture 9.2. The original expectation holds when rotation is not due. Both conditions are now exercised. The frozen text is retained pending owner confirmation.

- 2027-01-01, CLOSE, owner to confirm (Decisions, AC2 and AC3). The frozen ordinary-save Decisions bullet says that a claim writes only `current` and leaves backup 1 alone. A claim follows the existing ordinary rotation, which can promote the previous `current` when rotation is due or backup 1 is absent. The documentation rewording of that Decisions bullet and of AC2 and AC3, and the Change Log record of the deviation, came after the code that deviates from the frozen text, contrary to the frozen-spec rule in AGENTS.md. The historical Decisions wording remains visible above. Recommended decision is to accept ordinary rotation, including when backup 1 is absent.

## Review Triage Log

Build review: not run. Owner instruction (2026-12-31): no review during the story; the independent bmad-code-review pass is the story's review.

Independent `bmad-code-review` (2027-01-01, PR #161, `e8ce24f`). All four layers ran as Sonnet high subagents. The layers were Blind Hunter, Edge Case Hunter, Verification Gap and Acceptance Auditor. The Acceptance Auditor's verdict was **PASS WITH FINDINGS**. The build's PLAN and TASK 1 ran on Sonnet high, standing in for GPT at its usage limit. TASK 1 first ran a mutation check on uncommitted code. The mutation was reapplied and rerun, and the restored working tree was verified clean.

| Finding | Disposition | Commit |
| --- | --- | --- |
| 1. Free Food critic serve lacked an AC1 save case | Added a no-Cash case that checks the saved counter after one microtask. The scope still needs owner confirmation. | `1949ff9` |
| 2. Frozen current-only Decisions text contradicts ordinary rotation | Recorded the chronology and owner confirmation in the Spec Change Log. Clarified ordinary claim rotation in both Architecture 9.2 passages. | `981501a` |
| 3. `CLAIMS` comment confused the transient boost with persisted progress and repeated the ownership guard | Documented the persisted critic counter and removed the guard restatement. | `8693eb5` |
| 4. The string array allowed stale action names | Typed `CLAIMS` against the `Action` discriminant. | `8693eb5` |
| 5. A queued claim could still write after autosave stopped | Added a red-first stop test and guarded the microtask. Removing the guard fails the test. | `1949ff9`, `8693eb5` |
| 6. The checkpoint and core comments described Move on alone | Documented reward claims and the dry-run contract. | `8693eb5` |
| 7. The recent-backup test title overclaimed and its timestamp assertion was redundant | Qualified the title and retained the exact timestamp assertion. | `1949ff9` |
| 8. The hide-first control could pass on the claim save alone | Removed `current` before hiding. Suppressing the hide save makes the test fail on both viewports. | `a9ebd51` |
| 9. The game duration obscured the earlier autosave tick | Named `GAME_RUN_MS` and documented the order of the timer and claim. | `a9ebd51` |
| 10. The takeover test checked Cash alone | Asserted the Welcome back dialog is absent at load and reload. An injected dialog fails the assertion on both viewports. | `a9ebd51` |
| 11. Missing claim refusal paths and a vacuous boost comparison | Added the five missing refusal cases and removed the transient boost assertion. | `1949ff9` |
| 12. Before-you-go and free Bulk order cases lacked a pre-claim storage check | Asserted empty storage before each action. | `1949ff9` |
| 13. AC4 could miss a later duplicate notification | Observed the notification after the two microtasks and asserted exactly one again after a task. A delayed duplicate fails the second assertion. | `1949ff9`, `16028bd` |
| 14. The deferred keyboard failure conflated the test declaration, assertion and possible cause | Identified the test by title and labelled the cause unverified. Deferred to TEA test review with `owner: unassigned`. | `ebf3168` |
| 15. The baseline and verification count were stale | Recorded the reviewed build's updated merge base and removed the stale total. | `981501a` |
| 16. The QA trace and completed Story 7.2 list predated the checkpoint | Updated P1-11, consolidated PRD FR29 and retained the completed story's acceptance criteria. | `981501a` |
| 17. Independent review triage and the status sync were missing | Recorded the review and dispositions here. The dedicated status commit sets the spec to `done`. | This triage commit and the separate `docs: mark claim checkpoint fix done` commit |

Dismissals from the independent review were retained. The dry run uses the settled state and none of the claim actions uses the live RNG. The microtask sees the latest state. A coincident hide or Move on write needs no new pending flag. The ownership guard and one-tab adapter were outside the patch. The merge of main, the normal follow-up timer write and same-task coverage with memory storage raised no action. The reviewers found no UK spellings in code or further vacuous assertions. Verification Gap treated the unrelated-action expansion mutant M19 as unrealistic and the surviving Cash-only mutant M23 as finding 1.

## Design Notes

- **Why not a new `Checkpoint` variant.** An `afterAction` checkpoint would also fire for the `setAttention` dispatch in `hidden` and change the expected reason lists in `app/checkpoint.test.ts`. The dry run plus a microtask touches one file. The microtask is safe because `dispatch` is synchronous and `getSaveInput` reads the latest state; a runtime that halted meanwhile is refused by `saveNow`.
- **Red-first caveat for the e2e.** The 30 s timer must not fire between the claim and tab B opening, or the old build passes by luck. If the game outlasts the timer, the build holds it with Playwright's clock and records how.
- **Owner to confirm:** keep the free Food critic serve checkpoint and accept ordinary backup rotation for claim saves, including when backup 1 is absent. See the Spec Change Log.
- **Resolved at CLOSE:** Architecture 9.2 and OD3 establish the ordinary save protocol, the existing failure notice and 30 s retry, and the last-loaded-page ownership rule. The wider ownership limits stay in deferred work.
- **Deferred-work:** grep found no entry this fix settles. The two-tab storage-event entries and the one-tab-saves limits stay as they are, owned elsewhere.

## Verification

- `scripts/toolchain-check.sh` and `make lint unit` passed. The unit suite included 75 tests in `autosave.test.ts` at FINISH.
- Standalone `npm run test:e2e` reported 588 passes, 15 skips and one failure in the existing portrait-phone keyboard close test at `tests/e2e/welcome-back.spec.ts:224`. The same project passed the case in the required integration run. The intermittent failure is recorded in `deferred-work.md` for TEA test review.
- `make integration` passed the build, smoke test, browser suite (589 passed and 15 skipped), and balance harness. Both viewports ran all seven two-tab cases. The golden report was unchanged.
