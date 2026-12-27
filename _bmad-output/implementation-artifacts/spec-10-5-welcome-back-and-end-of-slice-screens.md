---
title: 'Story 10.5: Welcome-back and end-of-slice screens'
type: 'feature'
created: '2026-12-27'
baseline_commit: '0c0dbff1390ddd51d7d4efbd9ec90fd984c72d38'
status: 'in-progress'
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
- Tests: `src/core/state/dismiss-welcome-back.test.ts`, `src/core/offline/settle.test.ts`, `src/app/offline-offers-controller.test.ts`, `src/app/play-controller.test.ts`, `src/ui/welcome-back.test.ts`, `src/ui/end-of-slice.test.ts`, `src/ui/offline-offers.test.ts`, `tests/e2e/welcome-back.spec.ts`, `tests/e2e/end-of-slice.spec.ts`, `tests/e2e/offline-offers.spec.ts` (the offer moved).

## Tasks & Acceptance

**Execution:**
- [ ] Failing acceptance tests first, own `test:` commit
- [ ] `src/core/state/apply.ts`, `settle.ts`, `types.ts` -- the action and `boostSharesEarned`
- [ ] `src/app/offline-offers-controller.ts`, `OfflineOffers.tsx`, `WelcomeBack.tsx`, `Shell.tsx`, `App.tsx`, `main.ts`, `app.css` -- the welcome-back dialog
- [ ] `src/app/play-controller.ts`, `play.ts`, `EndOfSlice.tsx`, `MapTab.tsx`, `UpgradesTab.tsx` -- the end-of-slice dialog
- [ ] `deferred-work.md` -- close or re-own each entry owned by this story and the OD7 ones
- [ ] architecture, GDD, epics and this spec -- as built

**Acceptance Criteria (test that checks each):** filled in as the tests are written.

## Spec Change Log

## Review Triage Log
