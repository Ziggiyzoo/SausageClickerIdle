---
title: 'Story 10.6: Accessibility pass'
type: 'feature'
created: '2026-12-27'
baseline_commit: '4326388a426a5d3a6e9134740b2db6be28ae0bc0'
status: 'in-progress'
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
- AC 4, the focus table and `detail` 0 -> `src/ui/focus.test.ts` (every row has a target, fallbacks), `src/app/transfer-controller.test.ts` ("focus after a control leaves"), the controller tests (customerLeft, purchaseMaxed, refusal), and one e2e case per row in `tests/e2e/accessibility.spec.ts` (customerDismissed, customerTaken, customerLeft, customerGameClosed, movedOn, purchaseMaxed, importPreview and importCancelled, importFailed, newGameKept, noticeDismissed, problemDismissed); welcomeBackClosed, keptPlaying, offerClosedFromDialog and beforeYouGoClosed are checked by the existing `welcome-back.spec.ts`, `end-of-slice.spec.ts` and `offline-offers.spec.ts` cases that assert focus after Close, Keep playing and a closed offer game. `detail` 0: `src/ui/minigame-host.test.ts`, e2e "a click with no pointer ...".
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

**1.1.1 exception for non-visual play (D37).** Sausage Catch is a picture: its field is hidden from assistive technology because it changes every frame. A catch, a burnt catch and a miss are announced, but a player who cannot see the screen cannot aim, so non-visual play is recorded as a WCAG 1.1.1 exception: the mini-game is optional and the free reward is always offered (GDD, Accessibility, D37). Whether a keyboard-only player reaches the top band (22) is judged in the Story 10.9 playtest; the controls and the balance are unchanged.

**Focus table** (`src/ui/focus.ts`, `FOCUS_TABLE`; each row ends at Click Grill Master, then `<main>`): customerDismissed, customerTaken, customerLeft, customerGameClosed -> the Customer region; movedOn -> Location status; welcomeBackClosed, keptPlaying, noticeDismissed, problemDismissed -> Click Grill Master; offerClosedFromDialog -> the dialog, then Before you go, the tab panel, the offers region; beforeYouGoClosed -> Before you go, the tab panel, the offers region; welcomeOfferClosed -> the offers region; purchaseMaxed -> the tab panel; importPreview -> the preview heading; importCancelled, importWorking, importFailed -> the import heading; newGameKept -> the load-failed heading.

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

## Review Triage Log
