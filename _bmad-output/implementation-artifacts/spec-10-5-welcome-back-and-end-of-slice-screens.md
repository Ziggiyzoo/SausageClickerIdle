---
title: 'Story 10.5: Welcome-back and end-of-slice screens'
type: 'feature'
created: '2026-12-27'
baseline_commit: '0c0dbff1390ddd51d7d4efbd9ec90fd984c72d38'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/standards/accessibility-web.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A returning player sees one line of offer text below the shell, not how far the rival pulled ahead, and the player who wins the region's last location sees nothing but a live message. The core already holds both moments (`GameState.welcomeBack`, `GameState.endOfSlice`). Serves FR14, FR25, FR26, UX-DR7, UX-DR8, GDD D16 and D17. WCAG 2.1.2, 2.4.3, 4.1.3.

**Approach:** Two non-modal dialogs drawn by the shell outside the play area. The welcome-back dialog reads `GameState.welcomeBack`: time away, credited time, Cash and Shares earned (and what the before-you-go boost added), whether the cap was hit, the share before and after, then the x2 Sausage Catch offer, the before-you-go offer and Close. Close dismisses the record through a new core action `dismissWelcomeBack`. The end-of-slice dialog shows once `endOfSlice` is set and the region-complete achievement is held: it says Phase 1 ends here, that bulk-buy is unlocked, and offers to keep playing the won location; "Keep playing" is session-only, so a reload shows it again and the achievement is not raised again.

## Boundaries & Constraints

**Always:** No balance constant, item, region, event, franchise or target moves; the golden report does not change (OD2). `SCHEMA_VERSION` stays 4: `welcomeBack` and its summary are never saved, and no saved field, cap, cost, band or location changes. The core is touched only by the new action and `OfflineSummary.boostSharesEarned`. A dialog is a region with `role="dialog"` and a name, never `aria-modal`, never a focus trap: Tab leaves it, Escape closes the welcome-back dialog, and focus returns to Click Grill Master when a dialog closes (WCAG 2.1.2, 2.4.3). Dialogs sit outside `.play-area`, so digits and `B` never act behind them. Every number goes through `ui/format`. Nothing is `disabled`; the text says what a press will meet.

**Never:** The accessibility pass, the shared focus helper and claim-flow helper (10.6), axe in CI (10.7), a new dependency, an edit to `.github/workflows/` or `src/data`, a saved dismissal, removal of the runtime's `onWelcomeBack` listener, a cue on the tab bar (10.6).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Return | settle credits at least the minimum and Cash | dialog opens, takes focus; names away, credited, Cash, Shares, cap, share before and after, the points the rival gained | N/A |
| Cap hit | `capped` | says only the first N counted | N/A |
| Boost used | `boostCashEarned` above 0 | says what the boost added in Cash and Shares | none: line absent |
| x2 and boost | Enter on a Play button | host opens; dialog says the game is open; on close focus returns to the dialog | refusals are said politely as before |
| Resting | `minigameReadyAt` above `time` | the offer says Sausage Catch is resting and a press may be refused | the refusal still gives the seconds |
| Close | Close or Escape, no game open | record cleared, dialog gone, focus on Click Grill Master | game open: refused (`inSession`), nothing changes |
| End of slice | `endOfSlice` and the achievement held | dialog after the achievement line; Keep playing closes it | Move on stays absent |
| Reload | saved `endOfSlice` | dialog shows again; no "Achievement unlocked" line, no second unlock | N/A |
| Both | welcome-back record and `endOfSlice` | welcome-back first; end-of-slice once it is closed | N/A |

</frozen-after-approval>

## Code Map

- `src/core/state/apply.ts` (`Action`, `applyOne`) -- new `dismissWelcomeBack`; `src/core/offline/settle.ts`, `state/types.ts` (`OfflineSummary`) -- `boostSharesEarned`. Do not change `src/data`, `src/core/save`.
- `src/app/offline-offers-controller.ts` -- builds the dialog's lines and offers; fixes the `play` catch branch and the boost-across-settle wording. `src/ui/OfflineOffers.tsx` -- `hosted` now hides both offers; `src/ui/WelcomeBack.tsx` -- new dialog component.
- `src/app/play-controller.ts`, `src/ui/play.ts` -- `endOfSlice` state (dismissed, fresh unlock), `onKeepPlaying`, a seeded `locationNote` for a game loaded already won; `src/ui/EndOfSlice.tsx` -- new.
- `src/ui/Shell.tsx` -- draws both dialogs before `.play-area`; `src/ui/MapTab.tsx`, `UpgradesTab.tsx` -- text depends on `endOfSlice`; `src/app/main.ts` -- wiring, `focusPlay`, probe fields; `src/ui/app.css`.
- Tests: `src/core/offline/welcome-back-screen.test.ts`, `src/core/offline/settle.test.ts`, `src/app/offline-offers-controller.test.ts`, `src/app/play-controller.test.ts`, `src/ui/welcome-back.test.ts`, `src/ui/end-of-slice.test.ts`, `src/ui/offline-offers.test.ts`, `tests/e2e/welcome-back.spec.ts`, `tests/e2e/end-of-slice.spec.ts`, `tests/e2e/offline-offers.spec.ts` (the offer moved).

## Tasks & Acceptance

**Execution:**
- [x] Failing acceptance tests first, own `test:` commit (f7fa24c)
- [x] `src/core/state/apply.ts`, `settle.ts`, `types.ts` -- the action and `boostSharesEarned`
- [x] `src/app/offline-offers-controller.ts`, `OfflineOffers.tsx`, `WelcomeBack.tsx`, `Shell.tsx`, `main.ts`, `app.css` -- the welcome-back dialog
- [x] `src/app/play-controller.ts`, `play.ts`, `EndOfSlice.tsx`, `LocationStatus.tsx`, `MapTab.tsx`, `UpgradesTab.tsx` -- the end-of-slice dialog and the load-time texts
- [x] `deferred-work.md` -- close or re-own each entry owned by this story and the OD7 ones
- [x] architecture, GDD, epics and this spec -- as built

**Acceptance Criteria (test that checks each):**
- AC 1, a settle with a pending record shows time away, credited time, Cash and Shares, the cap and the share before and after -> `src/app/offline-offers-controller.test.ts` ("names the time away, the credited time, whether the cap was hit, the Cash and Shares, and the share before and after", "says the cap was not hit when all of the absence counted", "says what the before-you-go boost added ...", "says the rival did not pull ahead when the share did not fall", "says a one-point loss in the singular", "is absent without a record"), `src/ui/welcome-back.test.ts` ("is drawn only while there is a record", "lists every line of the summary as text, in order", "is a named, focusable, non-modal dialog with a heading"), `tests/e2e/welcome-back.spec.ts` ("opens when the game starts, takes focus, and names ...", "says the cap was hit, and how much counted, for an absence past it", "says what a waiting before-you-go boost added, in Cash and in Shares", "is not shown for an absence too short to welcome the player back", "axe reports no violations with the dialog open"); the figures come from `core.settleOffline` on the loaded state, with the wall clock fixed by `page.clock.setFixedTime` and the save's high-water mark set that long before it (Spec Change Log 1). Core: `src/core/offline/welcome-back-screen.test.ts` (`boostSharesEarned`). Added in the fix pass: the controller test "says what the boost added when it added Cash only / Shares only", the core test "makes no record for a shares-only absence ..." in `src/core/offline/welcome-back.test.ts`, and the e2e assertion in "Close by Enter dismisses the record ..." that the offers region no longer reads "Welcome back.".
- AC 2, play for the x2, claim the before-you-go boost or close it, by keyboard, with no focus trap -> `src/ui/welcome-back.test.ts` ("describes Close by the x2 offer text while the x2 can still be played, and not otherwise", "closes from the Close button", "closes on Escape ...", "does not close on Escape while the game is open ...", "ignores every other key and never prevents Tab ...", "takes focus when it appears, and does not take it back on a later redraw", "comes before the play area in the page ...", "leaves the digits and B to the page ..."), `src/app/offline-offers-controller.test.ts` ("plays the x2 from the dialog and sends focus back to the dialog ...", "plays the boost from the dialog ...", "Close dismisses the record through the core ...", "says to finish the open game when Close is pressed while it is open ..."), `src/core/offline/welcome-back-screen.test.ts` (`dismissWelcomeBack`), `tests/e2e/welcome-back.spec.ts` ("Close by Enter ...", "Escape closes it ...", "Tab goes through the dialog and on into the game ...", "a digit pressed inside the dialog buys nothing ...", "opens the before-you-go game with Enter, closes it unfinished with Enter, and focus returns to the dialog", "plays the x2 to the end by keyboard ...").
- AC 3, at `endOfSlice` the achievement fires first and the screen follows, says Phase 1 ends here, notes bulk-buy, offers to keep playing -> `src/ui/end-of-slice.test.ts` ("waits for the region-complete achievement, so it always follows it ...", "names the achievement first, when it was unlocked in this session, and not on a reload", "says Phase 1 ends here ...", "notes that bulk-buy is now unlocked ...", "offers to keep playing the won location ..."), `src/app/play-controller.test.ts` ("names the region-complete achievement as unlocked now ...", "Keep playing dismisses the screen for this session ..."), `tests/e2e/end-of-slice.spec.ts` ("the achievement unlocks first, then the end-of-slice dialog follows ...", "Keep playing closes it by keyboard ... every system keeps running", "has no focus trap ...", "axe reports no violations with the dialog open").
- AC 4, a reload shows it again and does not repeat the achievement -> `tests/e2e/end-of-slice.spec.ts` ("shows the dialog again, does not unlock the achievement a second time, and says nothing of one"), `src/app/play-controller.test.ts` ("names nothing for a game that loads with the achievement already held ...", "a second controller, as after a reload, starts with the screen not dismissed").
- Matrix rows: Both (welcome-back first) -> `src/ui/end-of-slice.test.ts` ("gives way to the welcome-back dialog, and shows once that is closed"); Resting -> the controller test "says Sausage Catch is resting ..." and the e2e test of that idea; Close refused while a game is open -> the controller test and `welcome-back-screen.test.ts` ("is refused while the welcome-back game is open ...").
- Entries closed with a test: a game loaded already won (`src/ui/play.test.ts` "states a win the game loaded with as plain text ..."), the Map and Dividends texts (`src/ui/tab-panels.test.ts`), the `play` catch branch (controller test "does not close a game it did not open ...").

## Implementation Notes

**SCHEMA_VERSION: no bump.** `GameState.welcomeBack` and `OfflineSummary` are never saved (types.ts), so adding the `dismissWelcomeBack` action and `boostSharesEarned` changes no payload field; no cap, cost, `maxLevel`, band fraction or location moves. The end-of-slice dismissal is session state in the play controller, not saved. `sc:settings` stays at version 1. OD2 holds: no file under `src/data` changed and no harness output reads the new field (the sim copies named summary fields), so the golden report is unchanged (`make integration` confirms).

**What was built.** See the architecture's "As built (Story 10.5)". In short: `WelcomeBack.tsx` and `EndOfSlice.tsx` (both non-modal `role="dialog"`, drawn by `Shell` before `.play-area`), the controller's `dialog(state)`, `PlayProps.endOfSlice` and `onKeepPlaying`, `wonNote`, the core action and `boostSharesEarned`.

**Owner-to-confirm (OD10, simplest reading taken).**
1. Close forfeits an unclaimed x2: the epic says "close it", and the deferred entry asked for a dismiss action that clears the record. A dialog dismissed by mistake cannot be reopened; the offer is not saved anyway (a reload drops it). The x2 offer text says so ("Closing this window gives it up."), and the button is described by it.
2. The dialogs are non-modal and sit in the page (not an overlay). "No focus trap" is read as no `aria-modal`, no Tab handling, Escape closes the welcome-back dialog. A modal with a trap and Escape would also meet 2.1.2 but the criterion says "no focus trap".
3. "The region-complete achievement fires first" is read as: the end-of-slice dialog waits until every end-of-slice achievement is held, and when the unlock happened in this session its first line says "Achievement unlocked: <name>." There is no unlock toast or live region in Phase 1 before Story 10.6 (which owns "achievement unlocks"), so the achievement is told inside the dialog.
4. "Keep playing" is session-only, so a reload shows the dialog again (AC 4). It is not saved.
5. When a welcome-back record is pending the end-of-slice dialog waits for it to be closed.
6. A shares-only absence shows no dialog (the core's zero-Cash rule kept).
7. The cooldown is said as a conditional sentence with no seconds ("If Sausage Catch is still resting, a press is refused and says how long to wait."), shown only when it was resting at the draw, because the dialog does not tick and a flat "is resting" would go stale; a press still says how long (Story 10.6 owns the countdown).
8. The boost-across-settle entry is met by wording ("It counts for your next absence only."), not by a core change.
9. A game loaded already won states it as plain text beside the live region (the region stays mounted empty).
10. `Shares earned` uses the same number formatter as Cash. The share line says "market share", as the share bar does.
11. The `hosted` offers section now keeps only the live region; the welcome-back offer text is in the dialog.
12. The welcome-back arrival announcement (a polite message in the offers region) is kept, though the dialog also takes focus: the announcement works when focus is somewhere it must not be taken from, and the controller tests pin it. A screen reader may say both.
13. No new dependency.
14. Close and Escape are described alike: while an x2 is unclaimed, Close is described by the x2 offer text ("Closing this window gives it up."), so a keyboard user who presses Escape or Close hears the same warning. Escape is still Close (no second press); the forfeit itself is item 1.
15. The end-of-slice dialog has no Escape: only the welcome-back dialog closes on Escape (spec), and Keep playing is its one action. Recommended: keep.
16. "How far the rival pulled ahead" prints "did not pull ahead" when the share did not fall. Recommended: keep.
17. The bulk-buy note in the end-of-slice dialog is unconditional: the dialog waits for Fête Worse Than Death, which unlocks bulk-buy (FR39), so the note is always true when it shows.

## Spec Change Log

1. **"Settle with a faked clock" (epic, test brief).** The e2e tests fix the wall clock with `page.clock.setFixedTime` and seed the save's `highWater` that long before it, so the absence is exact; the expected figures are the core's own settle of the loaded state (`core.save.decode`), not hard-coded numbers.
2. **Dialog hand-off (found in the build's own review).** Closing the welcome-back dialog with the slice ended opens the end-of-slice dialog in the same redraw; `focusPlay` then took focus past it. `focusPlay` now leaves focus alone while a dialog is open. The matrix row "Both" gains the focus claim, tested in `tests/e2e/welcome-back.spec.ts`. The x2 offer text also says that closing gives it up, and the cooldown sentence is conditional (Implementation Notes 1 and 7).
3. **Existing tests changed** (for the PR): `src/ui/offline-offers.test.ts` (a hosted section keeps only the live region, because the welcome-back offer moved into the dialog); `src/ui/tab-panels.test.ts` (the Map's won-last-location text is "the region is complete" once the slice has ended); `src/core/offline/settle.test.ts` (the summary has ten fields, not nine); `src/app/offline-offers-controller.test.ts` (the before-you-go offer text ends with "It counts for your next absence only."; the setup gains `focusPlay` and the summary builder `boostSharesEarned`); `tests/e2e/offline-offers.spec.ts` (the welcome-back offer and its focus return are in the dialog, and the boost button is on the page twice). No bound, tolerance, time, count or seed moved.

4. **Existing e2e assertions changed, before and after (independent review, finding 12).** `tests/e2e/offline-offers.spec.ts`: `toContainText('Welcome back. You were away 1 hour and earned')` on the offers section became `toContainText('You were away 1 hour.')` on the welcome-back dialog; `toHaveAccessibleDescription(/Welcome back\. You were away 1 hour/)` became `/Play Sausage Catch to claim up to .* more Cash\./` (the dialog's offer text no longer repeats the greeting); the page-wide before-you-go button count went 1 to 2 (the dialog and the Upgrades tab each draw it); the arrival announcement's live-region text is no longer asserted there (the controller unit test pins it). The reason in each case is that the welcome-back offer text moved into the dialog. In the fix pass `tests/e2e/end-of-slice.spec.ts` dropped `expect(again.achievements).toBe(won.achievements)` (an income achievement could unlock during the small settle on reload; the check that the achievement is not unlocked twice stays as `getByText(fete.name).count() === 1`), and one test was deleted, `src/ui/end-of-slice.test.ts` "is not remembered by the view ...", because it could not fail.
5. **Frozen "Resting" row says the offer "says Sausage Catch is resting".** The build wrote a conditional sentence, "If Sausage Catch is still resting, a press is refused and says how long to wait." (Implementation Notes 7). Reason: the dialog redraws on a change, not on a tick, so a flat "is resting" would go stale; the refusal still gives the seconds. Owner to confirm.
6. **Frozen "every number goes through `ui/format`" is only partly true.** Cash and Shares go through `formatCash` (`ui/format`); durations ("20 hours") and percentages ("62%") are built by the controller's local `duration` and `shown` helpers. Reason: `ui/format` formats a `Big` for the chosen number format and has no duration or percentage form, and adding one is outside this story. Owner to confirm.
7. **WCAG 4.1.3 is only partly met for the end-of-slice dialog.** It has no live region; it takes focus on mount and relies on that to be read. Deferred to Story 10.6 with the screen-reader pass (deferred-work.md, Story 10.5 entries); owner to confirm.
8. **Fix-pass behaviour changes.** Close is described by the x2 offer text while an x2 is unclaimed (independent question 1); the end-of-slice bulk-buy note lost its `bulkBuy` gate (question 5: Fête Worse Than Death, which the dialog waits for, unlocks bulk-buy, so the gate could never be false).

## Review Triage Log

**Build's own review (bmad-build step 4), 2026-12-27.** Layers that ran, as subagents on Sonnet at high effort: Blind Hunter, Edge Case Hunter and Verification Gap (24 mutants run by the last in a throwaway worktree, 22 killed). The Acceptance Auditor does not run in `bmad-build`; the independent `bmad-code-review` pass is recorded here when it runs. Not solo. Verdicts are mine; the reviewers' severities were disregarded.

| # | Layer | Finding | Verdict, disposition |
|---|---|---|---|
| 1 | Blind | the Review Triage Log is empty | false: this is that log, written after the review ran |
| 2 | Blind | the Code Map names `dismiss-welcome-back.test.ts`, not the file that holds the tests | low, patched in the bookkeeping (the fix is a spec edit, so it is not a finding of the code) |
| 3 | Blind | `sharesFor` repeats the credited-time rule beside `earn`, so Cash and Shares could drift | medium, patched: one `creditedFor` serves both |
| 4 | Blind, Edge | the share line rounds before, after and the gap separately, so it can print "was 50% and is still 49.99%" or a negative gain | medium, patched: the gap is taken from the printed figures; four boundary cases tested (red first) |
| 5 | Blind | "is resting" goes stale because the dialog does not tick | medium, patched: a conditional sentence ("If Sausage Catch is still resting ...") that stays true |
| 6a | Blind, Edge | a successful Close leaves the arrival announcement, which quotes an offer that is gone, on the page | medium, first patched wrongly: Close cleared the field but did not redraw, so the DOM still read it (independent finding 1). Corrected in the fix pass: `close` redraws after clearing; the e2e assertion "Close by Enter ..." fails before and passes after |
| 6b | Blind, Edge | a repeated identical refusal is not re-read (WCAG 4.1.3) | low, deferred: already owner story 10.6 (identical consecutive message) |
| 6c | Blind, Verification | the "could not be closed" branch has no test | low, patched: test added |
| 7 | Blind | the end-of-slice dialog has no announcement path beyond focus | medium, deferred: owner story 10.6 (the screen-reader pass, OD4), new entry |
| 8 | Blind, Edge | the hand-off between the two dialogs is untested, and closing the first lets `focusPlay` pull focus past the second | medium, patched: `focusPlay` leaves focus alone when a dialog is open; e2e test red first |
| 9 | Blind | the "shows again on reload" component test overstates the reload | low, patched: retitled, and the mapping credits the e2e and controller tests for the reload |
| 10 | Blind | Close gives up the x2 with no warning | medium, patched: the x2 offer text says "Closing this window gives it up." and the button is described by it; e2e test |
| 11 | Blind | the Dividends empty text states core behaviour no test checks | low, patched: a test with all four places conquered shows three lines and not the one being played |
| 12 | Blind | resolved entries still carry `owner: epic 10`; the Close decision is only in the spec | false: a closed entry keeps its owner line, and the Close decision is in the PR's owner-to-confirm list |
| 13 | Blind | the 320 px and focus-not-covered claims have no test | medium, patched: a 320 px e2e test for each dialog (no horizontal scroll, buttons on screen) |
| 14 | Blind | an in-page `role="dialog"` may put a screen reader in forms mode | low, deferred: owner story 10.6 (the manual pass judges it), same new entry as 7 |
| 15 | Edge | `keptPlaying` and `unlockedNow` are never reset | false: only a new game or an import replaces the state, and both replace the controller too |
| 16 | Edge | an end-of-slice achievement that leaves and re-enters state counts as fresh twice | false: achievements only grow until Phase 2's dimension reset, which this story does not touch |
| 17 | Edge | the dialog never shows if `endOfSlice` is set and the achievement is not held | false: every load and every step evaluates the achievements (`finish`, `settleAchievements`), so the two are set together; a config with no end-of-slice achievement shows it at once |
| 18 | Edge | a share that rose prints a negative gain | low, patched with finding 4 (tested) |
| 19 | Edge | Escape works only while focus is inside the dialog | false: that is the non-modal pattern, and a page-wide Escape would also swallow the mini-game's |
| 20 | Edge | Escape during composition or already handled would close it | low, patched: ignored, test red first |
| 21 | Edge | a remount takes focus from wherever it was | low, dismissed: a dialog that appears is meant to take focus once; the ref has fixed identity, so a redraw does not |
| 22 | Edge | `dismissWelcomeBack` clears the record under an open before-you-go game | false: that game does not read the record; the UI hides Close while any game is open, and the core refuses only the game that would pay the record |
| 23 | Verification | the boost line's `||` can be `&&` and no test fails | medium, claimed patched but the cases were never added (independent finding 2). Added in the fix pass: `it.each` Cash only and Shares only |
| 24 | Verification | `save-property.test.ts` does not list the new action | false: the record is never saved, so the property has nothing to check |

**Independent review (bmad-code-review), 2026-12-27.** Layers that ran, all four, as subagents (Sonnet, high effort): Blind Hunter, Edge Case Hunter, Verification Gap (36 mutants, 3 survived) and Acceptance Auditor, verdict PASS WITH FINDINGS (no AC violation, no core, schema or balance drift, no UK spellings in added lines). Not solo. Dispositions are the fix pass's.

| # | Finding | Disposition |
|---|---|---|
| 1 | Close leaves the arrival announcement in the DOM | patched: `close` redraws; e2e assertion red first |
| 2 | boost-line `||` mutant M19 survives | patched: Cash-only and Shares-only cases |
| 3 | shares-only absence has no test | patched: core test in `welcome-back.test.ts` |
| 4 | deferred entry quotes a non-existent resting sentence | patched: real sentence quoted, partly resolved |
| 5 | Map/Dividends entry premise cannot happen in region 1 | patched: said in the resolved text, branch kept |
| 6 | restating comments (seven places) | patched: deleted or shortened |
| 7 | "towards" in an e2e comment | patched |
| 8 | stale test title mentions e2e count of 1 | patched |
| 9 | shiftTab event without shiftKey | patched: `fire` takes no shiftKey and Tab is in the loop above, so the lines were deleted |
| 10 | "is not remembered by the view" cannot fail | patched: deleted, removed from the AC 4 mapping |
| 11 | e2e `achievements` count may flake | patched: count dropped (Spec Change Log 4) |
| 12 | existing-test changes not listed | patched: Spec Change Log 4 and the PR |
| 13 | spec deviations unrecorded | patched: Spec Change Log 5 to 7 |
| 14 | dialogs take focus from form controls | deferred: story 10.6, existing 10.5 focus entry extended |
| 15 | `.dialog ul` drops list semantics; unused `dialog-lines` class | deferred: story 10.6, 10.3 `role="list"` entry extended; the class was removed now |
| 16 | duplicate accessible names | deferred: story 10.6, 10.1 accessible-name entry extended |
| 17 | `duration()` prints "26280 hours" without separators | dismissed: pre-existing, only for multi-year absences, and the cap holds credited time to hours |
| 18 | `returnFocus` default branch exists for old one-arg assertions | dismissed: harmless and covered |

Dismissed after checking: the digit e2e positive control (moving a dialog into `.play-area` fails both e2e tests and three unit tests); a save property for `dismissWelcomeBack` (never saved); a wake-up race (ms-wide); boost-across-settle is wording only (the entry says so); the `focusPlay` `[role="dialog"]` query (only two dialogs). Mutants M19 (finding 2) is now killed, N2 (`boostSharesEarned` unconditional) is equivalent, N10 (the bulk-buy gate) is removed with the gate (question 5).

Questions: 1 Close and Escape described alike (patched, item 14), 2 no Escape on end-of-slice (kept, item 15), 3 "did not pull ahead" wording (kept, item 16), 4 double reading of the announcement (owner's manual pass in Story 10.6, entry extended), 5 the bulk-buy gate (resolved from FR39: unconditional, item 17).
