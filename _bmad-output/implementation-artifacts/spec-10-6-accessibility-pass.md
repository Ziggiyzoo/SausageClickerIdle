---
title: 'Story 10.6: Accessibility pass'
type: 'feature'
created: '2026-12-27'
baseline_commit: '4326388a426a5d3a6e9134740b2db6be28ae0bc0'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/standards/accessibility-web.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The Phase 1 screens are built (Stories 10.1 to 10.5) but not yet usable with a screen reader, enlarged text or a 320 px screen. A customer's 15 s limit is not adjustable (2.2.1), Take sits behind the open offer, live regions are mounted holding text or marked `aria-live` only, an identical message is never read twice, focus falls to `<body>` when a focused control leaves, a mini-game's cooldown is learned by pressing Play, scientific numbers read letter by letter, and Sausage Catch says nothing while it plays. Serves FR48, NFR4, NFR5, UX-DR3, UX-DR5, UX-DR6, GDD D36 and D37 (`sprint-change-proposal-2026-12-26-accessibility.md`). WCAG 1.1.1, 1.3.1, 1.4.4, 1.4.10, 1.4.12, 2.1.1, 2.2.1, 2.4.3, 4.1.2, 4.1.3.

**Approach:** The epic's criteria, one by one, plus the 40 `owner: story 10.6` deferred entries closed or re-owned. The Timing setting becomes three levels (Standard, Relaxed x2, Customers wait) in `sc:settings` version 2; under Customers wait the core schedules no `customerLeave`. Every live region is one `LiveRegion` (`role="status"`, always mounted, a keyed child so an identical message is re-announced); focus returns through one helper and its table; `format` gains accessible text; the reflow, text-spacing and 200% runs are Playwright tests.

## Boundaries & Constraints

**Always:** No balance constant, item, region, event, franchise or target moves, and the golden report does not change (OD2): the harness profiles keep the default timing. `SCHEMA_VERSION` stays 4 (the customer is never saved; no payload field, cap or band changes). Only the device-level `sc:settings` version bumps, 1 to 2, with a migration from `relaxedTiming` (OD9); a read never writes. `role="alert"` wraps error text only. A mini-game keeps Relaxed x2 under every level except Standard (2.2.1 essential exception). Every Sausage Catch announcement is coalesced to at most one a second. The manual screen-reader pass and the UI checklist ticks that need a human are the owner's (OD4): the PR carries them unticked.

**Never:** A new dependency, an edit to `.github/workflows/`, a change to `src/data`, a Sausage Catch control or balance change (D37: the keyboard-only top band is a Story 10.9 playtest item), axe in CI (10.7), a weaker test or locator (a changed locator is listed before and after).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Wait level | `timing: 'wait'`, a customer arrives | no `customerLeave` and no next spawn at arrival; it stays until Take or Dismiss; a fresh gap is drawn after | N/A |
| Standard and Relaxed | `timing: 'standard'` or `'relaxed'` | stay 15 s or 30 s as before | N/A |
| Settings v1 | `{version:1, relaxedTiming:true}` or `false` | reads as `relaxed` or `standard`; nothing is written until a setting changes | garbled or unknown version or value: the defaults, whole |
| Take | a customer is present | Take is one Tab from the customer button | refusal said politely and the focus table applies |
| Repeat | the same message twice in a row | the region's child is replaced, so it is announced twice | N/A |
| Focus leaves | a focused control is removed | focus goes to the table's target; never `<body>` | a missing target falls back along the row, then Click Grill Master, then `<main>` |
| Cooldown | `minigameReadyAt` above `time` | every Play button is described by the wait as text, which ticks | no cooldown: no description |
| Numbers | `1.23e45` and `e45.08` | accessible text "1.23 times ten to the 45", "ten to the 45.08" | named letter units are spelled out |
| Narrow | 320 CSS px, 1.4.12 overrides, 200% text | no horizontal scroll, no clipping, no overlap on any listed screen | N/A |
| Catch cues | a catch, a burnt catch, a miss | one coalesced sentence at most once a second in the game's region | N/A |

</frozen-after-approval>

## Code Map

- `src/core/customers/customers.ts`, `src/core/index.ts` -- `customersWait` supplier (seventh `createCore` parameter): no `customerLeave`, `leavesAt: Infinity`, no spawn at arrival; `openSession`/`endSession` skip a non-finite leaving. Do not change `src/data` or the save.
- `src/app/settings.ts`, `settings-controller.ts`, `ui/settings-values.ts`, `ui/SettingsPanel.tsx` -- `timing` replaces `relaxedTiming`; v1 migration in `parseSettings`.
- `src/ui/LiveRegion.tsx`, `src/app/channel.ts` -- new: the one live region and the controllers' message channel; every `aria-live` region moves to them.
- `src/ui/focus.ts` -- new: the focus table and `returnFocus(row)`; `main.ts` and the controllers call it instead of `querySelector(...).focus()`.
- `src/ui/format/format.ts` -- `formatSpoken`; `useGame.ts` (`GameView.say`), `ui/Figure.tsx` -- figures render a hidden spoken twin only when it differs.
- `src/ui/Customer.tsx`, `app/customer-controller.ts`, `ui/OfflineOffers.tsx`, `WelcomeBack.tsx`, `EndOfSlice.tsx`, `BeforeYouGo.tsx`, `app/offline-offers-controller.ts` -- Take order, cooldown text, empty-mounted regions, dialog focus.
- `src/minigames/types.ts`, `sausage-catch/game.ts`, `app/minigame-controller.ts`, `ui/MiniGameHost.tsx`, `ui/SausageCatchView.tsx` -- `cues`, coalescing, the always-mounted host region, `detail` 0 refocus, the Burnt label.
- `src/app/render-guard.ts`, `ui/App.tsx`, `ui/app.css` -- reduced-motion class on `document.documentElement`; reflow CSS; `forced-colors`.
- `src/ui/Problems.tsx`, `LoadFailed.tsx`, `RestoredNotice.tsx`, `BootFailed.tsx`, `ImportSave.tsx`, `ExportSave.tsx`, `Diagnostics.tsx`, `app/transfer-controller.ts`, `app/main.ts` -- alert scope, regions, focus rows.
- Tests: `src/core/customers/customers-wait.test.ts`, `src/app/settings.test.ts`, `src/app/channel.test.ts`, `src/ui/live-region.test.ts`, `src/ui/focus.test.ts`, `src/ui/format/spoken.test.ts`, `src/minigames/sausage-catch/cues.test.ts`, `tests/e2e/accessibility.spec.ts`, `tests/e2e/reflow.spec.ts`; existing specs change as the PR lists.

## Tasks & Acceptance

**Execution:**
- [x] Failing acceptance tests first, own `test:` commit
- [x] Core and settings: customers wait, the Timing setting and the v2 migration
- [x] `LiveRegion`, channels, `role="status"`, scoped debug locators, alert scope
- [x] The focus helper and table, one e2e case per row, `detail` 0 refocus, dialog focus
- [x] Take one Tab from the customer; cooldown text; spoken figures
- [x] Sausage Catch cues, always-mounted host region, the Burnt label
- [x] Reflow, 1.4.12 and 200% text; reduced motion on the root
- [x] `deferred-work.md` entries, architecture, GDD, epics, this spec

**Acceptance Criteria (test that checks each):**
- AC 1, Timing setting with three levels, Customers wait, the `sc:settings` 1 to 2 migration -> `src/app/settings-timing.test.ts` (levels, version 2, `timeScale`, `customersWait`, the store, the migration, garbled and unknown values, a read never writes), `src/ui/settings-timing.test.ts` (the radio group), `src/core/customers/customers-wait.test.ts` (no `customerLeave`, no next spawn, a fresh gap after a serve or dismissal, the saved customer, the harness default), `tests/e2e/accessibility.spec.ts` ("offers Standard, Relaxed (x2) and Customers wait", "a stored version 1 relaxedTiming: true reads as Relaxed", "under Customers wait a customer stays ...").
- AC 2, Take one Tab from the customer button -> `src/ui/customer.test.ts` ("Take and the cooldown": "puts Take immediately after the customer button"), e2e "Take is one Tab from the customer button, with the offer closed".
- AC 3, live regions -> `src/ui/live-region.test.ts`, `src/app/channel.test.ts`, `src/ui/live-conventions.test.ts` (no `aria-live=`, `role="status"` only in `LiveRegion`, `role="alert"` wraps text only), the controllers' `start()` and sequence tests in `src/app/customer-controller.test.ts`, `offline-offers-controller.test.ts`, `play-controller.test.ts`, `settings-controller.test.ts`; e2e "every live region is mounted empty and is role=\"status\"", "an identical consecutive message is announced again", "the debug panel owns its own status". The debug locators are scoped to `[data-sc-debug-panel]` in `customers`, `end-of-slice`, `keyboard`, `offline-offers`, `debug` and `play` specs.
- AC 4, the focus table and `detail` 0 -> `src/ui/focus.test.ts` (every row has a target, fallbacks), `src/app/transfer-controller.test.ts` ("focus after a control leaves"), the controller tests (customerLeft, purchaseMaxed, refusal), and one e2e case per row in `tests/e2e/accessibility.spec.ts` (customerDismissed, customerTaken, customerLeft, customerGameClosed, movedOn, purchaseMaxed, importPreview and importCanceled, importFailed, newGameKept, noticeDismissed, problemDismissed); welcomeBackClosed, keptPlaying, offerClosedFromDialog and beforeYouGoClosed are checked by the existing `welcome-back.spec.ts`, `end-of-slice.spec.ts` and `offline-offers.spec.ts` cases that assert focus after Close, Keep playing and a closed offer game. `detail` 0: `src/ui/minigame-host.test.ts`, e2e "a click with no pointer ...".
- AC 5, cooldown as text -> `src/app/customer-controller.test.ts`, `src/app/offline-offers-controller.test.ts`, `src/ui/customer.test.ts`, `src/ui/a11y-names.test.ts`, e2e "the mini-game cooldown is text before Play is pressed".
- AC 6, figures as words -> `src/ui/format/spoken.test.ts` (each number format), `src/ui/figure.test.ts`, e2e "figures read as words".
- AC 7, 320 px, 1.4.12, 200% text -> `tests/e2e/reflow.spec.ts` (every tab, customer, host and Sausage Catch with the Burnt label, welcome-back, end-of-slice, load-failed, restored notice).
- AC 8, reduced motion on the root -> `src/app/render-guard.test.ts`, `src/ui/settings.test.ts`, e2e "reduced motion".
- AC 9, Sausage Catch announcements and the D37 exception -> `src/minigames/sausage-catch/cues.test.ts`, `src/app/minigame-cues.test.ts`, e2e "Sausage Catch announces what happens, at most once a second"; the exception is recorded in the Implementation Notes below.
- AC 10, the manual screen-reader pass -> not met by the agent (OD4): the PR carries the checklist, unticked, for the owner.
- Entries: `src/app/bulk-buy-watcher.test.ts`, `src/ui/a11y-css.test.ts`, `src/ui/a11y-names.test.ts`.

## Implementation Notes

**SCHEMA_VERSION: no bump.** `GameState.customer` and its boundaries are never saved (`UNSAVED_BOUNDARY_KINDS`), the payload and every cap, cost, `maxLevel`, band fraction and location are unchanged. `sc:settings` bumps 1 to 2 (device-level, not the payload): `relaxedTiming` becomes `timing`. The released fixtures are untouched. OD2 holds: no file under `src/data` changes, the harness builds `createCore` with the default timing, and `make integration` confirms the golden report.


**What was built.** See the architecture's "As built (Story 10.6)" (7.3). Core: `customersWait` (`src/core/customers/customers.ts`). Settings: `timing` and version 2 (`src/app/settings.ts`). UI: `LiveRegion`, `Num`, `focus.ts`, the Take order, cooldown text, the dialogs' focus rule, the Settings radio group, `role="list"`, `forced-colors`, the Burnt box in rem. App: channels, `start()`, the focus wiring in `main.ts`, `watchBulkBuy`, the Sausage Catch `cues` and the host's pacing.

**A customer that arrives under Customers wait keeps waiting if the player switches the level back.** The stay is read at arrival; the customer can still be taken or dismissed.

**1.1.1 exception for non-visual play (D37).** Sausage Catch is a picture: its field is hidden from assistive technology because it changes every frame. A catch, a burnt catch and a miss are announced, but a player who cannot see the screen cannot aim, so non-visual play is recorded as a WCAG 1.1.1 exception: the mini-game is optional and the free reward is always offered (GDD, Accessibility, D37). Whether a keyboard-only player reaches the top band (22) is judged in the Story 10.9 playtest; the controls and the balance are unchanged.

**Focus table** (`src/ui/focus.ts`, `FOCUS_TABLE`; each row ends at Click Grill Master, then `<main>`): customerDismissed, customerTaken, customerLeft, customerGameClosed -> the Customer region; movedOn -> Location status; welcomeBackClosed, keptPlaying, noticeDismissed, problemDismissed -> Click Grill Master; offerClosedFromDialog -> the dialog, then Before you go, the tab panel, the offers region; beforeYouGoClosed -> Before you go, the tab panel, the offers region; welcomeOfferClosed -> the offers region; purchaseMaxed -> the tab panel; importPreview -> the preview heading; importCanceled, importWorking, importFailed -> the import heading; newGameKept -> the load-failed heading.

**Owner-to-confirm (OD10, simplest reading taken).**
1. Take is always drawn next to the customer button and the free offer is always shown; the customer button now opens only the bigger offer and Play. The epic says "Take is one Tab from the customer button, without opening the offer first". Alternative: show the offer line with Take and keep the button as a toggle for Play only (what was built).
2. A click with `detail` 0 on an on-screen mini-game button now returns focus to the play area, which changes Story 9.4's choice (a keyboard activation kept its focus on the button). The epic's criterion says it does; the cost is that Enter on "Left" moves focus to the play area, where Space is the game's Space. Recommended: keep.
3. Purchases made in the Upgrades and Shares tabs are spoken through the play region above the tabs, and the tabs keep the last message as plain text. The epic says every live region is mounted empty and `role="status"`; a region inside a tab that is not mounted could not be.
4. "Achievement unlocks" and the "Buy amount unlock" are one announcement ("Achievement unlocked: X. Bulk-buy is unlocked: choose a Buy amount in the Settings tab."), the first announcement of unlocks in the game. Unlocks that a load raised are not announced (they are retroactive).
5. The tab-bar cue for the before-you-go offer, the claim-flow helper, matching `event.code`, the typed import text surviving a tab change, and the first-focus judgement are not acceptance criteria and are re-owned to `owner decision` with a recommendation each (deferred-work.md).
6. Customers wait: `leavesAt` is `Infinity` for a waiting customer, which is a number in a state that is never saved or serialised. The debug probe reports `waits`.
7. The 320 px, text-spacing and 200% runs measure sideways scroll, clipped text in a box that cannot grow, and overlapping controls. They do not measure text overlapping text, which a generic check cannot judge; the owner's manual pass covers it.
8. WCAG 2.5.8 and the adopted AAA criteria: none set aside.
9. No new dependency.
10. The agent could not run a screen reader (OD4): AC 10 is not met by the agent. Every automatable part of the pass is done and the checklist is in the PR.

**Existing tests and assertions changed** (PR list): the old relaxed switch tests became the Timing radio tests; `aria-live` assertions became `role="status"`; the host's own region test; `settings.test.ts` (reduced motion no longer on `<main>`); `welcome-back.test.ts`, `end-of-slice.test.ts` (named by `aria-labelledby`); `tab-panels.test.ts` (the tab messages are text, not regions); the 9.1, 9.6 and 10.5 tests that read an announcement at construction now call `start()`; the 10.5 "resting" sentence became the cooldown text; the e2e locators. No bound, tolerance, time, count or seed moved.

## Spec Change Log

1. **A click with `detail` 0 now returns focus to the play area (the epic's criterion; Story 9.4 chose the opposite).** Story 9.4 left focus on the button for a keyboard activation so Space on a button did not become the game's Space. The epic says a `detail` 0 click returns focus "as a pointer click does", so the guard and its test ("and not after a key press") were removed; the test "returns focus to the play area after a click with no pointer too" replaces it. Owner to confirm (Implementation Notes 2).
2. **"Take is one Tab from the customer button, without opening the offer first" changed the 9.2 layout.** The free offer and Take are always drawn, and the customer button opens only the bigger offer and Play. The 9.1 and 9.2 tests that expected Take only after opening were changed (PR list).
3. **Existing tests changed** (for the PR, with before and after): `settings.test.ts` "a missing field" still uses version 1 and so now exercises the version 1 path, "an unknown version" moved from 2 to 3 (2 is now valid), "a null flag" moved from `relaxedTiming` to `sound`; the Relaxed timing checkbox tests became the Timing radio tests (`ui/settings.test.ts`, `tests/e2e/settings.spec.ts`, `tests/e2e/tabs.spec.ts`); `settings.spec.ts` "a render that throws" injects its fault at `DOMTokenList.prototype.toggle`, inside the render guard's draw, because the root class moved off `<main>` (a throw inside a component is caught by the shell boundary and says the game has stopped, which `src/ui/shell-failure.test.ts` covers); `tests/e2e/saves.spec.ts` and `transfer.spec.ts` find the load-failed screen by its region name, because only its error paragraph is an alert now; the 9.1, 9.6 and 10.5 controller tests read the arrival announcement after `start()`; the 10.5 "If Sausage Catch is still resting ..." sentence became the cooldown text. No bound, tolerance, time, count or seed moved.
4. **Spoken figures cover the figures drawn by components and the play and Bulk order announcements; the welcome-back and offer lines built in `offline-offers-controller.ts` still use the written form.** Those lines are both the visible text and the announcement, so changing them changes what a sighted player sees under Scientific and Logarithmic. Owner to confirm: recommended is to keep the visible text and add a spoken twin in a follow-up (deferred-work.md).

## Review Triage Log

**Build's own review (bmad-build step 4), 2026-12-27.** Layers that ran, as subagents on Sonnet at high effort: Blind Hunter (15 findings), Edge Case Hunter (19) and Verification Gap (16 mutants run in a throwaway worktree; 5 gap findings and 5 other findings). The Acceptance Auditor does not run in `bmad-build`; the independent `bmad-code-review` pass is recorded here when it runs. Not solo. Verdicts are mine; the reviewers' severities were disregarded.

| # | Layer | Finding | Verdict, disposition |
|---|---|---|---|
| 1 | Blind, Edge, Gap | `importCancelled` is a UK spelling in an identifier | low, patched: renamed `importCanceled` everywhere |
| 2 | Blind, Edge | a refused Play from the dialog calls `dialogOffer(state)`, which reads `welcomeBack!`: a TypeError when the record is gone | medium, patched: null guard; controller test "does not throw when the welcome-back record vanished" (red first) |
| 3 | Blind, Edge | a commit that throws leaves focus nowhere, and `importFailed` focus ignores `disposed` | medium, patched: focus after the stop, guarded by `disposed`; test "puts focus on the import heading when the commit itself throws". `leave` refuses while working, so a commit cannot settle on a left screen: the guard is defence only |
| 4 | Blind, Edge | the `importFailed` e2e case submits a refused check and asserts `notBody`, which cannot fail | medium, patched: the case is renamed for what it checks; `importWorking` and `importFailed` are covered by the transfer-controller unit tests, and the spec mapping says so |
| 5 | Blind, Edge | "a screen that changes tabs does not announce a stale message" loops over an empty list | medium, patched: asserts the count is 0 and that the play region holds the message |
| 6 | Blind | "does not announce what the loaded game already holds" never publishes | low, patched: publishes an unrelated change after the load |
| 7 | Blind, Gap | `onBuyDividend`'s spoken message and `focusPanel` have no test | medium, patched: dividend case added (red first against a mutant that removed `focusPanel`) |
| 8 | Gap | Export and Diagnostics `noticeSeq` untested (a mutant survived) | medium, patched: two tests, "counts a second identical ... result as a new message" |
| 9 | Gap | the "Importing" text is never asserted | medium, patched: `live-conventions.test.ts` asserts the words in the working stage and none in the form |
| 10 | Gap | the restored notice announcement is never asserted | medium, patched: unit test with `announcement` and an e2e assertion on the status child |
| 11 | Edge, Gap | the end-of-slice dialog, which may not take focus, has no announcement of its own | medium, patched: the achievement message ends "Phase 1 ends here." when an end-of-slice achievement arrives (test) |
| 12 | Edge | cues pending at a pause are spoken after Resume | low, patched: `pause` clears them; test "does not speak what happened before a pause" |
| 13 | Edge | `announce` uses the raw clock where `pump` clamps | false: the clock port promises monotonic time and the first cue is spoken at once, so the worst case is one cue held for a tick |
| 14 | Edge | a waiting customer stays after the player switches to Standard | false: the stay is read at arrival by design (the core reads the supplier then), and Take and Dismiss still end it; recorded in the Implementation Notes |
| 15 | Edge | `formatSpoken` misses negative exponents and Infinity | false: `format` prints a plain number below 1e6, `0` for a tiny value and `NaN` for a non-finite one, so no `e-` form exists |
| 16 | Edge | the achievement diff announces a replaced state's unlocks | false: a new game or an import replaces the controller (`main.ts` `mount`) or reloads the page |
| 17 | Edge | `returnFocus` reports success though a target could not take focus | low, dismissed: every target is a native control or has `tabIndex` -1, and the e2e cases check `document.activeElement` for every row |
| 18 | Blind, Edge | comments that restate the code (`announce`, `lastCueAt`, the channel list, `returnFocus`, the unlock diff) | low, patched: deleted or shortened |
| 19 | Blind | Timing comments say the mini-game "keeps the Relaxed factor at both of the other levels" (false at Standard) | low, patched: reworded in `settings.ts`, `settings-values.ts` and `SettingsPanel.tsx` |
| 20 | Blind, Edge | the `detail` 0 guard was removed without a recorded decision | medium, patched: Spec Change Log 1 and the PR list |
| 21 | Blind, Gap | spoken figures do not reach the controller-built offer text | medium, partly patched: the play and Bulk order announcements use the spoken form; the offer lines are deferred with an owner-to-confirm (Spec Change Log 4) |
| 22 | Blind | a tautological test ("radio rows 44 px" asserts `type === 'input'` on inputs) and a test that cannot fail on empty labels | low, patched: the tautology is deleted and the label count asserted |
| 23 | Blind | `live-conventions` passes screens with no alert | low, patched: alert counts asserted where an error shows and where none does |
| 24 | Gap | the `<main tabIndex={-1}>` last resort is untested | low, patched: `a11y-names.test.ts` |
| 25 | Gap | the end-of-slice `focusOnShow` guard has no case | low, deferred: the helper is unit-tested and the welcome-back dialog has the e2e case; the end-of-slice dialog uses the same `focusIsFree` call |
| 26 | Blind | `focus.ts` says nothing else calls `.focus()` and the e2e covers every row | low, patched: the claim is dropped; the mini-game controller's own `focus('resume' / 'result')` and `focusOnShow` remain, and the table's rows are mapped in the AC section |
| 27 | Blind | tests restate their subject or duplicate helpers; the debug locator is repeated | low, dismissed: the fake-DOM helpers are file-local by the existing convention (Stories 7.6 to 10.5), and a shared locator helper is a refactor of six specs |
| 28 | Blind | the Sausage Catch pacing e2e is slow and asserts 950 ms, not 1000 | low, dismissed: the unit test `minigame-cues.test.ts` pins the 1 s spacing exactly; the e2e only guards against bursts, with 50 ms of slack for the observer |
| 29 | Blind | the reflow clip check also matches `.visually-hidden` | low, dismissed: `.visually-hidden` clips by design and none is drawn at the seeded numbers; the check excludes nothing it needs |
| 30 | Blind | no PRD, architecture, story or deferred-work edits | false: the architecture 7.3, 9.1 and 16, the epics note, the spec and `deferred-work.md` are in this PR |
| 31 | Blind | avoidable work (four selectors per row, three draws at start) | low, dismissed: Story 10.8 owns performance and its gates; a row's selectors return primitives and do not rerender |

Independent `bmad-code-review` pass: not yet run; the orchestrator launches it and its findings are recorded here by the fix pass.
