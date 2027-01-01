---
title: 'Tell the player about Shares earned while away with no Cash (issue 152)'
type: 'bugfix'
created: '2027-01-01'
status: 'done'
baseline_commit: 'af31369396576bbb5203346547023999e91d4a47'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/.orchestrator/common.md'
  - '{project-root}/docs/standards/accessibility-web.md'
  - '{project-root}/_bmad-output/planning-artifacts/game-architecture.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem.** A player who moved on with an empty cart and returns after a qualifying absence is credited Shares (the test config measured 97.2 after 2 h and 388.8 from 8 h up, with 0 Cash) and is told nothing. `settle` makes a welcome-back record only when Cash is above 0, so no dialog opens and the balance moves silently. Third-party report [#152](https://github.com/Ziggiyzoo/SausageClickerIdle/issues/152), verified here at 59, 60 s, 2 h, 8 h and 24 h.

**Approach.** Owner decision OD6. Keep the core and the no-record rule. The runtime tells a new listener about a qualifying absence that earned Shares and no Cash, and the shell shows the existing Welcome back dialog in an informational mode: time away, credited time, the cap, Shares earned, and where to spend them. The notice lives in the shell only, is never saved, offers no x2 game and starts no cooldown.

## Boundaries & Constraints

**Always:** `settle` still makes no record for a zero-Cash absence (game-architecture.md, Story 6.3 as built), so a claim never pays 0 and burns the cooldown. The notice shows only when `offersWelcomeBack(credited)` holds, Shares are above 0 and Cash is 0, and the settle made no record for that summary. Cash-bearing returns, the short-return rule (credited under `WELCOME_BACK_MIN_SECONDS` shows nothing), a waiting before-you-go boost, an older record and its claim, and the Before you go panel behave as they do now. The notice reports the settlement; it dispatches nothing, so it cannot credit an absence a second time (WCAG 2.4.3, 2.1.2, 4.1.3 as for the dialog).

**Never:** a core, save or config change; a new `GameState` field; a welcome-back record or session for the notice; a change to `WELCOME_BACK_MIN_SECONDS` or any balance value; the "loses share" part of the deferred-work entry; workflow changes.

**Decisions, owner to confirm (OD9, simplest reading).**
1. Form: the existing dialog (UX-DR7; non-modal, focus moves in unless the player is typing, Escape and Close return focus to Click Grill Master) without offers, not a bare status. It can be dismissed, has the focus plan of 2.4.3, and is announced politely once (4.1.3).
2. Wording: the prompt says the Franchise tab, but the tabs are Map, Upgrades, Shares, Achievements and Settings. The line reads "Spend your Shares on Franchise upgrades in the Shares tab."
3. Lines: the existing `summaryLines` without the Cash earned line (away, credited, cap, Shares earned, boost, share) plus the spend line and "You earned no Cash, so there is no x2 to claim." (Changed by owner decision on 2027-01-01; see the Spec Change Log.)
4. An older unclaimed record keeps the dialog slot and the notice waits behind it; a newer notice replaces an undismissed one (its Shares are already credited).
5. `SCHEMA_VERSION` stays 4: nothing is saved and no payload field or saved value changes. The golden balance report is unchanged (OD1): no core or config change.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Shares only | empty cart, conquered records, away 60 s, 2 h, 8 h or 24 h | notice once; no record, no offer, no session; `minigameReadyAt` only reduced by the away time | N/A |
| Short return | same state, 59 s | nothing shown, no record | N/A |
| Cash-bearing | tray owned, same times from 60 s | record and x2 dialog as now; no notice | N/A |
| Nothing earned | no records, no tray | nothing shown | N/A |
| Capped | 24 h | notice says credited 8 hours and that the cap was hit | N/A |
| Older record | unclaimed record, then a Shares-only absence | the record's dialog and claim stay; the notice follows its Close | N/A |
| Reload or Close | notice open, then Close or reload | Shares equal the one settlement; no second notice | Close dispatches nothing |

</frozen-after-approval>

## Code Map

- `src/core/offline/settle.ts` (guard at the record, `offersWelcomeBack(credited) && gt(cashEarned, ZERO)`): unchanged. It already returns `{ state, summary }` with Shares. `src/core/offline/guard.ts` `offersWelcomeBack`: the short-return rule, reused.
- `src/runtime/step-loop.ts` `settleAway` (about line 161) queues a summary only when `state.welcomeBack?.summary === summary`; `flushOffers`, `hasOffers` and `settle` publish first, then notify, so a listener reads the credited state. Add the second kind to the same queue. `src/runtime/runtime.ts` (`onWelcomeBack`, line 52 comment and line 165): add `onAwayNotice`. `src/runtime/wake-up.ts` is unchanged; `debug-hooks.ts` already calls `settleAway`.
- `src/app/boot.ts` (`beforeStart`): a loaded game's absence is settled inside `start()`, before the shell exists. `src/app/main.ts` (`bootGame` call at about line 495; `createOfflineOffersController` at about line 302; `offlineOffers.start()` at about line 400) passes `beforeStart`, holds a summary that arrives before the controller and hands it over when the controller is built.
- `src/app/offline-offers-controller.ts` (`summaryLines`, `dialog`, `close`, `start`, `said`): keeps the notice (a summary, or null) in the controller, not in state. `src/ui/OfflineOffers.tsx` (`WelcomeBackDialogProps`) and `src/ui/WelcomeBack.tsx` (`focusOnShow`, Escape, Close): the informational mode. `focusPlay` is `whenNoDialog('welcomeBackClosed')` in `main.ts`.
- Tests to extend: `src/app/welcomeback.test.ts` (runtime), `src/app/runtime-split.test.ts` (order, unsubscribe), `src/core/offline/settle.test.ts`, `src/app/offline-offers-controller.test.ts`, `src/ui/welcome-back.test.ts`, `src/app/boot.test.ts` or `checkpoint.test.ts` (reload), `tests/e2e/welcome-back.spec.ts` (`seed`, `saveOf`, `record`).
- Do not change: `createClockGuard`, `dismissWelcomeBack`, the claim actions, `UNSAVED` fields, `src/core/save`.

## Tasks & Acceptance

**Execution:**
1. [x] `src/app/welcomeback.test.ts` -- first, the failing reproduction `tells the listener about a Shares-only absence and makes no record`, then the table below; see it fail before task 3 -- AC1, AC2, AC3
2. [x] `src/core/offline/settle.test.ts` -- table 59 s, 60 s, 2 h, 8 h, 24 h by empty cart, tray, nothing: record only for the tray from 60 s; `minigameReadyAt` is `max(0, before - away)`; no `offlineSession`; an older record and a waiting boost behave as now. Passes at once: it pins the guard -- AC2, AC3
3. [x] `src/runtime/step-loop.ts`, `src/runtime/runtime.ts` -- `onAwayNotice(listener)`; queue a summary when it credited at least the minimum, earned Shares, earned no Cash and is not the record's summary; flush after events like offers -- AC1, AC2
4. [x] `src/app/runtime-split.test.ts` -- order (events, then notice), unsubscribe, a throwing listener is reported -- AC1
5. [x] `src/app/offline-offers-controller.ts` and its test -- `showNotice(summary)`, the notice dialog props, one polite announcement (also from `start()` for a boot-time notice), Close and Escape clear it with no dispatch and send focus to the play area, an older record takes precedence, a newer notice replaces an older one -- AC4, AC5
6. [x] `src/ui/OfflineOffers.tsx`, `src/ui/WelcomeBack.tsx`, `src/ui/welcome-back.test.ts` -- informational mode: no offers, a Close, same heading, role and focus handling -- AC5
7. [x] `src/app/main.ts` -- `beforeStart` subscription and hand-over to the controller; checked by task 9 -- AC5, AC6
8. [x] `src/app/boot.test.ts` -- boot a save after 2 h with an empty cart, settle, save, reboot: Shares equal the one settlement and no second notice -- AC4
9. [x] `tests/e2e/welcome-back.spec.ts` -- `a Shares-only return shows an informational notice, operable by keyboard`: seed a 2 h save with conquered locations and no tray; the dialog shows, takes focus, repeats the core's Shares figure, names the Shares tab, has no Play button, passes axe, closes with Escape and with Tab then Enter, focus lands on Click Grill Master; after a reload nothing shows and the Shares figure has not grown by another settlement -- AC5, AC6, AC7
10. [x] `_bmad-output/planning-artifacts/game-architecture.md` (6.3 welcome-back paragraph, 7.1 wake-up row about line 326, 7.3 as built about line 396, the Epic 6 fixes paragraph about line 435), `gdds/.../gdd.md` (about lines 254 and 336), `epics.md` (Story 6.3 line about 1644 and Story 10.5), `decision-log.md` (next free D-number, OD6, owner to confirm), `deferred-work.md` (`resolved:` on the Shares part of "An absence that earns no Cash but earns Shares..."; the "loses share" part stays open, reason: no design for it, owner: owner decision) -- all ACs

**Acceptance Criteria**
- **AC1.** Given a qualifying Shares-only absence, when the runtime settles it, then `onAwayNotice` is called once after the events with the summary and `onWelcomeBack` is not. Test: task 1 reproduction, task 4.
- **AC2.** Given 59 s, 60 s, 2 h, 8 h and 24 h with an empty cart, a tray and nothing, then only the empty cart from 60 s notifies, only the tray from 60 s makes a record and an offer, and 59 s and nothing show nothing. Test: tasks 1 and 2 tables.
- **AC3.** Given a Shares-only absence, then no record or session exists, no x2 is offered and `minigameReadyAt` is only reduced by the time away. Test: task 2.
- **AC4.** Given the notice, when it is closed or the page reloads, then no action is dispatched and Shares equal the single settlement. An older record and the Before you go offer are preserved. Test: tasks 5 and 8.
- **AC5.** Given the notice, then it lists credited time, the cap, Shares earned and the Shares tab, has no Play buttons, is announced once, and Close and Escape return focus to Click Grill Master. Test: tasks 5, 6, 9.
- **AC6.** Given a saved 2 h absence with an empty cart in the browser, when the game loads, then the dialog shows, takes focus, says where to spend the Shares, passes axe, and Tab, Enter and Escape operate it. Test: task 9.
- **AC7.** Given a Cash-bearing return in the browser, then the dialog is as before. Test: the existing `tests/e2e/welcome-back.spec.ts` cases.

## Implementation Notes

## Spec Change Log

Recorded at the resolve step of the independent review (2027-01-01). None of these changes a frozen behaviour claim; the PR lists them for the owner to confirm.

- Outside the Code Map, at build: `src/ui/Shell.tsx` renders a new `notice` prop next to `dialog` (the controller's `dialog` typing stays as it was); the e2e-only probe in `src/app/main.ts` gained a `shares` field (inside the `MODE === 'e2e'` block); `offersWith` in `src/ui/welcome-back.test.ts` gained an optional `notice` parameter. Reason: the notice needs a place to draw, and the reload case needs to read Shares.
- Decision 4 extended (review finding 3): a newer unclaimed record also drops a notice still held or showing, because the latest absence wins and its record carries its own Shares line. Test: `offline-offers-controller.test.ts`, "drops a notice when a newer record arrives...".
- Decision 1 extended (review finding 7): while a before-you-go game is open (`offlineSession`), the notice has no Close and ignores Escape, as the record dialog does. Test: `welcome-back.test.ts`, "offers no Close and ignores Escape while a game is open".
- AC5 extended (review finding 4): the end-of-slice dialog waits for the notice (`EndOfSlice` `waiting`), so two dialogs never compete for focus. Test: `end-of-slice.test.ts`, "with a Shares-only notice".
- Code Map task 7 changed (review finding 1): the boot-time hand-over is the new `src/app/away-notice-relay.ts` (`createAwayNoticeRelay`), so a unit test reaches both branches. Test: `away-notice-relay.test.ts`.
- New bound, not a changed one: the reload case in `tests/e2e/welcome-back.spec.ts` asserts `second - first < earned / 10` (about tenfold room each side of a re-settle and a tick); the reason is in the test.
- Decision 3 changed after the review (owner decision 2027-01-01, in conversation, on PR #164's owner-to-confirm item 2): the notice drops "Cash earned: 0.", which only repeated "You earned no Cash, so there is no x2 to claim." A record's dialog keeps its Cash line. Tests: `offline-offers-controller.test.ts`, "has no Cash earned line, although the record dialog keeps one" (red first, and it fails if the Cash line is dropped from every dialog); `tests/e2e/welcome-back.spec.ts`, "shows an informational notice, operable by keyboard" (red first against the unfixed controller).

## Review Triage Log

Build review: not run. Owner instruction (2026-12-31): no review during the story; the independent bmad-code-review pass is the story's review.

Independent review (2027-01-01, head 1bd6079): all four layers ran as subagents (Blind Hunter 13 findings; Edge Case Hunter 9 findings and 1 surviving mutant; Verification Gap 28 mutants, 24 caught, 2 survived; Acceptance Auditor PASS WITH FINDINGS, no AC unmet). The reviewer could not run Playwright, so the e2e verdicts were read from the tests; the resolve run ran them (see the PR). The resolve step (2027-01-01) settled every finding, and the review is not repeated.

| # | Finding | Disposition |
|---|---|---|
| 1 | The live-wake branch of the `main.ts` hand-over is untested | Patched: `away-notice-relay.ts` and its test, mutation-checked |
| 2 | Publish-first for notices is unpinned (`hasOffers`) | Patched: `welcomeback.test.ts` publish-throttle case, mutation-checked |
| 3 | A held notice resurfaces after a newer record closes | Patched: the record drops the notice; controller test, red first; Spec Change Log |
| 4 | The end-of-slice dialog and the notice can mount together | Patched: reachable (end of slice survives a reload); `EndOfSlice` waits; test red first; architecture 7.3 |
| 5 | Three changes outside the file list unrecorded | Patched: Spec Change Log; listed in the PR for the owner |
| 6 | Review Triage Log and `status` | Patched: this log; `status` set to `done` in the status commit |
| 7 | No `playing` rule for the notice | Patched: same rule as the record dialog; controller and UI tests, red first, mutation-checked |
| 8 | Tests do not assert the absence earned Cash or qualified | Patched: both tests assert it |
| 9 | Absence assertions in e2e can pass before the dialog would mount | Patched: wait for the settle and three frames |
| 10 | Reload bound has no stated reason | Patched: reason in the test; listed in the PR as a new bound |
| 11 | Notice wording and the hard-coded tab name | Split. Patched: a test reads the tab label from `TABS`. Owner-to-confirm: dropping "Cash earned: 0" and the rival disclaimer. The owner decided on 2027-01-01 to drop "Cash earned: 0" from the notice only; patched after the review (Spec Change Log). The rival disclaimer is unchanged, pending the owner. Dismissed: `formatCash` for Shares (`summaryLines` did it before this fix) |
| 12 | `deferred-work.md` entries (second `resolved:`, flaky entry wording) | Patched |
| 13 | Architecture 6.3 "below" and 7.3 bullets | Patched |
| 14 | GDD hard-codes a minute | Patched: names `WELCOME_BACK_MIN_SECONDS` |
| 15 | Comments that restate the code or narrate | Patched: removed; the relay carries the `offersBuilt` reason |
| 16 | `settle.test.ts` title and the clamp | Patched: retitled, rule stated independently, `before` of 100 and 1000; mutation-checked |
| 17 | `mount` drops a held notice; unsubscribe discarded | Deferred, `owner: unassigned` (the relay's `reset` covers the new-boot case) |
| 18 | `WelcomeBackNotice` duplicates the dialog frame | Deferred, `owner: unassigned` |
| 19 | A newer notice replaces an undismissed one | Owner-to-confirm, no code change (recommended: keep the latest only) |
| 20 | Dismissed by the reviewer: D60 date, no D59, equivalent mutant in `settleAway`, recordless-core guard test, `BACKGROUND_MAX_GAP_SECONDS: 30` | Dismissed, with the reviewer's reasons |

Open questions: Q1 (finding 4) patched; Q2 (finding 7) patched; Q3 (finding 3) patched; Q4 wording owner-to-confirm, keep; Q5 the e2e cases were run locally in the resolve step.

## Design Notes

A second listener keeps `onWelcomeBack` and its tests as they are, and keeps the record out of the notice. The notice is controller state because a reload must not bring it back; the core already credited once. The alternative, a flag on `onWelcomeBack`, would change every existing listener.

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: exit 0
- `flock /tmp/sausage-heavy.lock make lint unit` -- expected: exit 0
- `flock /tmp/sausage-heavy.lock npx playwright test tests/e2e/welcome-back.spec.ts tests/e2e/accessibility.spec.ts` -- expected: exit 0

**Manual checks (if no CLI):**
- Accessibility checklist in the PR: keyboard, accessible names, 320 px reflow, no colour-only meaning (`docs/standards/accessibility-web.md`).
