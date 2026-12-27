---
title: 'Story 10.4: Keyboard play'
type: 'feature'
created: '2026-12-27'
baseline_commit: '08c2f69ecfc13063fbf87cdbc89f513a11a6a15c'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/standards/accessibility-web.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The shell is operable with Tab and Space or Enter on native controls, but nothing starts the player on Grill Master, no digit buys an item, no key changes the buy amount, and the "Keyboard shortcuts" setting (stored since Story 7.6) changes nothing outside a mini-game. Its Settings hint still says there are no shortcuts. Serves FR48, UX-DR3 and GDD D20. WCAG 2.1.1, 2.1.3, 2.1.4, 2.4.3.

**Approach:** One table in `src/ui/input/keymap.ts`: Space and Enter activate the focused control (the browser does it; the table names it and the handler never dispatches it, so a press cannot count twice), digits 1 to 9 buy the nth row of the Equipment list, `B` cycles the buy amount once bulk-buy is unlocked. The digit and `B` rows are shortcuts: a keydown handler on the play area (everything on the play screen except the tab bar and its panels) acts on them only while the "Keyboard shortcuts" setting is on, and ignores a `defaultPrevented` event. Grill Master takes focus when the shell first mounts.

## Boundaries & Constraints

**Always:** No balance constant, item, region, event, franchise or target moves; the golden report does not change (OD2). `SCHEMA_VERSION` does not bump and `sc:settings` stays at version 1 (`keyboardShortcuts` already exists; OD9). A shortcut dispatches the core's own buy action through `createPlayController`, so a refusal is said in the existing polite region. Held clicks are bounded by the core's bucket (`CLICK_CAP`), not by the UI. UI state stays out of components; the setting is read through `GameView`.

**Never:** The welcome-back and end-of-slice screens (10.5), the accessibility pass and a shared focus helper (10.6), axe in CI (10.7), a new dependency, an edit to `.github/workflows/` or `src/data`, a change to mini-game input (`keys.ts`) or its Pause behaviour, a window-level key listener.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Start | shell first mounts, nothing else has focus | Click Grill Master has focus | focus already inside the page: left alone |
| Activate | Space or Enter, Grill Master focused | one `click` action (native), the handler dispatches nothing | a held Enter repeats; the core counts at most `CLICK_CAP` per second (plus the burst) and says "too fast" |
| Buy | `1` to `9`, play area focused, shortcuts on | the nth Equipment row buys, said politely as a Buy press says it | no nth row (region 1 has five): nothing |
| Cycle | `B` or `b`, bulk-buy unlocked | amount goes x1, x10, x100, Max, x1 and is said ("Buy amount: x10.") | locked: nothing |
| Off | Keyboard shortcuts off | digits and `B` do nothing; Space, Enter and Tab work | N/A |
| Outside | focus in a tab or its panel, the debug panel, a text field | digits and `B` do nothing | N/A |
| Chord, repeat | Ctrl, Alt or Meta held, or `event.repeat` | nothing (a held digit buys once) | N/A |
| Handled | `event.defaultPrevented` | nothing (a mini-game key never also buys) | N/A |
| Unbound | any other key | nothing | N/A |

</frozen-after-approval>

## Code Map

- `src/ui/input/keys.ts`, `index.ts` -- the mini-game key map; unchanged. The new table is a sibling because its commands are the shell's, not `GameInput`.
- `src/ui/Shell.tsx` -- wraps the play screen except `TabBar` in the play area div with the handler; `src/ui/ClickArea.tsx` -- focus on mount; `src/ui/ItemList.tsx` -- `aria-keyshortcuts` on Buy buttons and a key hint.
- `src/ui/play.ts` (`PlayProps`, `NO_PLAY`), `src/app/play-controller.ts` -- `onBuyNth`, `onCycleBuyAmount`; the controller's own `buy` is shared with `onBuy`.
- `src/app/settings-controller.ts`, `src/app/buy-amount.ts` (`nextBuyAmount`), `src/ui/useGame.ts` (`GameView.keyboardShortcuts`), `src/app/main.ts` -- wiring; `characterKeys` there already reads the setting.
- `src/ui/SettingsPanel.tsx`, `src/ui/settings.test.ts` -- the hint says what the shortcuts are.
- `src/ui/fake-dom.testing.ts` -- `fire` gains `bubbles` and `defaultPrevented`.
- `src/ui/MiniGameHost.tsx` -- its play area already calls `preventDefault` for a key it maps; not changed.
- `tests/e2e/keyboard.spec.ts` -- new. Do not change: `src/core/*`, `src/data/*`, `.github/workflows/`.

## Tasks & Acceptance

**Execution:**
- [x] `src/ui/input/keymap.test.ts`, `src/ui/keyboard-play.test.ts`, `src/app/play-controller.test.ts`, `src/app/settings-controller.test.ts`, `src/app/buy-amount.test.ts`, `tests/e2e/keyboard.spec.ts` -- failing acceptance tests first, own commit
- [x] `src/ui/input/keymap.ts`, `src/ui/Shell.tsx`, `ClickArea.tsx`, `ItemList.tsx`, `play.ts`, `useGame.ts`, `SettingsPanel.tsx` -- table, handler, focus, hints
- [x] `src/app/play-controller.ts`, `settings-controller.ts`, `buy-amount.ts`, `main.ts` -- shortcut actions and wiring
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- close or re-own each entry owned by this story
- [x] architecture, epics and this spec -- as built

**Acceptance Criteria (test that checks each):**
- The keymap is one table: Space and Enter activate, digits 1 to 9 buy, `B` cycles; digits and `B` only with shortcuts on and the play area focused -> `src/ui/input/keymap.test.ts`, `src/ui/keyboard-play.test.ts` ("does nothing with Keyboard shortcuts off ...", "does nothing when focus is in the tabs or a panel ..."), `tests/e2e/keyboard.spec.ts` ("with Keyboard shortcuts off ...", "starts on Click Grill Master ...", "digits and B belong to the play area ...").
- A held key keeps counted clicks within `CLICK_CAP` -> `tests/e2e/keyboard.spec.ts` ("a held Enter counts no more clicks than the cap allows ...").
- Tab order follows the visual order and never lands on a hidden control -> `src/ui/keyboard-play.test.ts` ("has no positive tabindex anywhere ...", "draws the click button before the equipment ..."; the unit tests cover order only), `tests/e2e/keyboard.spec.ts` ("follows the visual order and never lands on a hidden control": real Tab, real boxes, visible).
- A customer, an event, a dialog and a mini-game open, act and dismiss by keyboard, focus returning -> `tests/e2e/keyboard.spec.ts` ("a rival event is countered by pressing Enter ...", "a customer opens, plays Sausage Catch and is dismissed ...") on top of the Story 9.x specs (`customers.spec.ts`, `minigames.spec.ts`, `offline-offers.spec.ts`).
- Each bound key dispatches its action once and an unbound key does nothing -> `src/ui/keyboard-play.test.ts`, `src/app/play-controller.test.ts`, `tests/e2e/keyboard.spec.ts`.
- A key a mini-game handled never also buys or cycles -> `src/ui/keyboard-play.test.ts` ("ignores a key that was already handled ...", "a mini-game key never reaches the shortcuts"), `tests/e2e/keyboard.spec.ts` (the digit and `B` in a running game buy nothing).

## Implementation Notes

**SCHEMA_VERSION: no bump.** No payload field changes, and no cap, cost, `maxLevel`, band fraction or location moves. The device-level `sc:settings` stays at version 1: `keyboardShortcuts` has been stored since Story 7.6, and no field is added, so OD9's 1 to 2 step stays Story 10.6's. OD2 holds: no file under `src/data` or `src/core` changed, so the golden report is unchanged (`make integration` confirms).

**What was built.**
- `src/ui/input/keymap.ts`: `KEYMAP` (one table) and `commandForKey`; `src/ui/input/play-keys.ts`: `handlePlayKey`, the play area's keydown handler.
- `Shell` wraps the play screen but the tabs in `div.play-area` with the handler; the setting is read through `GameView.keyboardShortcuts`. `ClickArea` focuses Grill Master at first mount; `ItemList` names each Buy button's digit with `aria-keyshortcuts` and says the digits in a line of text.
- `PlayProps.onBuyNth` and `onCycleBuyAmount`; the controller's `buy` is shared by the Buy button and the digit; `settings-controller.cycleBuyAmount` and `nextBuyAmount` cycle the stored amount.
- The Keyboard shortcuts hint in Settings says what the keys are (it said there were none), and the Buy amount control, once drawn, names `B`. The hint cannot name the buy amount before bulk-buy unlocks (`src/ui/settings.test.ts` hides it).

**Owner-to-confirm (OD10, simplest reading taken).**
1. "Grill Master is focused by default on the Map tab" is read as: the Click Grill Master button (it is on the play screen above the tabs, not inside the Map panel) takes focus once, when the shell first mounts, if nothing else has focus. It is not taken back on a tab change or a redraw. Screen-reader effect: deferred to Story 10.6.
2. "Digits 1 to 9 buy items" is read as the nth row of the Equipment list as drawn, Grill Master being 1. Region 1 has five rows, so 6 to 9 do nothing.
3. "The play area" (D20) is read as the whole play screen except the tab bar and its panels. Focus in a tab, a panel, the debug panel or a field never triggers a shortcut.
4. A held digit or `B` acts once (`event.repeat` is ignored), so holding a key cannot buy out the shop. Not in the epic.
5. `B` before bulk-buy unlocks does nothing and says nothing ("once unlocked"); when it works the new amount is said politely.
6. Space and Enter are in the table as `activate` but nothing dispatches them: the browser activates the focused control, so a press counts once. Space clicks on release, a held Enter repeats and the core's bucket counts at most `CLICK_BURST` plus `CLICK_CAP` a second.
7. The "dialog" part of AC 4 has no Phase 1 dialog before Story 10.5 builds the welcome-back dialog; the Story 9.6 offers region (`tests/e2e/offline-offers.spec.ts`, Enter on the offer, focus returns to its region) is the nearest and stays covered there. 10.5 owns the keyboard path of its own dialog. An event has nothing to open or dismiss; it is countered with Enter on Grill Master and ends by itself, which the new e2e test covers.
8. The AC's "defaultPrevented" case is exercised by a unit test of the handler and of the host's `preventDefault`. In the real layout the mini-game is not inside the play area, so no real key event reaches the handler through a game; the check is defence in depth, not a path a browser test can reach. The e2e test pins the outcome (a digit and `B` in the game buy nothing).
9. No new dependency. The fake DOM test helper's `fire` gains `bubbles` and `defaultPrevented` (default off, so earlier tests are unchanged).
10. The shortcuts match `event.key` (deferred to 10.6 with the mini-game keys); the key hint names its rows ("Keys 1 to 5") and the Settings hint says what the play area is by content, not position (WCAG 1.3.3). The hint line in the Equipment section is not asked for by the epic: it is there so a player can find the keys, and it is hidden with the setting off. Owner to confirm.
11. The Pause button and forfeit confirmation (deferred entry, OD7) are kept as they are: WCAG 2.2.1 is met by Relaxed timing, the blur pause and the stopped stay.

## Spec Change Log

Recorded in the build's own review, 2026-12-27. The owner confirms each in the PR.

1. **"Within `CLICK_CAP`" (AC 2).** The core's bucket allows `CLICK_BURST` (2) clicks at once and then `CLICK_CAP` (15) a second, so a held Enter can count `CLICK_BURST + CLICK_CAP x seconds` clicks, not `CLICK_CAP x seconds`. The matrix already says "plus the burst"; the e2e bound is `CLICK_BURST + CLICK_CAP x elapsed game seconds`, with no further slack (a `+ 1` the first draft carried was removed). The AC is read as the core's own rule (Story 2.3), not a stricter one. Owner to confirm.
2. **Test names in the AC mapping.** The first mapping named tests that were later titled differently; the mapping now quotes the real titles. No behaviour changed.

## Review Triage Log

**Build's own review (bmad-build step 4), 2026-12-27.** Layers that ran, as subagents on Sonnet at high effort: Blind Hunter, Edge Case Hunter, Verification Gap. The Acceptance Auditor does not run in `bmad-build`; the independent `bmad-code-review` pass (with the Auditor) is recorded here when it runs. Not solo. Verdicts are mine; reviewers' severities were disregarded. About 25 mutants were run by the Verification Gap layer in a throwaway worktree.

| # | Layer | Finding | Verdict, disposition |
|---|---|---|---|
| 1 | Blind, Edge | digits and `B` match `event.key`, so an AZERTY top row (needs Shift) or a non-Latin layout cannot use them | low, deferred: owner story 10.6; the mini-game keys (`keys.ts`) have the same limit; owner to confirm |
| 2 | Blind, Edge | held-key bound carries the burst and a `+ 1` the AC does not name | medium, patched: `+ 1` removed, bound is `CLICK_BURST + CLICK_CAP x elapsed`; Spec Change Log 1 |
| 3 | Blind | `B` half of the "mini-game key never buys" e2e check is vacuous (bulk-buy locked) | medium, patched: the customer test seeds the Fete save, so `B` would visibly change the amount |
| 4 | Blind | nothing pins that the mini-game host sits outside `div.play-area` | medium, patched: e2e asserts no `.play-area` ancestor of the host, and the handler checks `defaultPrevented` as well |
| 5 | Blind | "leaves Space and Enter to the browser" unit test cannot show a click | low, patched: retitled to what it checks (no command, not prevented); the e2e test shows one click |
| 6 | Blind, Edge | spec bookkeeping: log, task boxes, status, mapping titles | medium, patched: this section, boxes ticked, mapping retitled (status moves to `done` in the status commit, AGENTS.md) |
| 7 | Blind | hints use position ("above the tabs"), WCAG 1.3.3; "Keys 1 to 9" with five rows | medium, patched: hints name the content; the list hint counts its rows |
| 8 | Blind | Settings hint claims arrow keys and mixes the mini-game sentence in | low, patched: reworded |
| 9 | Blind, Edge | the row order is built in `ItemList` and again in `onBuyNth`, with different filters | medium, patched: one `equipmentRows` in `play.ts` for both |
| 10 | Blind | `.key-hint` unstyled; e2e time not accounted | low, dismissed: it inherits the paragraph style and contrast (axe in `tabs.spec.ts` scans the play screen); the spec adds 24 tests in about 9 s, and the suite total is in the PR |
| 11 | Blind | brittle or hedged tests (exact table list, `named(true)` five rows, two-way regex, `waitForTimeout`) | low, patched: the regex is exact; the rest dismissed: the table list is the spec's "one table", and the 150 ms is the bucket's refill time, commented |
| 12 | Blind, Edge | comments restate the code; `key9` misleads | low, patched: `shortcutDigit`, comments trimmed |
| 13 | Blind, Edge | `focus()` without `preventScroll` | low, dismissed: a focus ring must be on screen (WCAG 2.4.7, 2.4.12), so scrolling to it is wanted |
| 14 | Blind, Edge | `shortcuts` read at render, not at the key event | low, patched: read at the event; test flips the setting with no redraw |
| 15 | Blind | `nextBuyAmount` fallback for a stored amount outside the list | low, dismissed: the store's schema refuses any other value, so it cannot occur |
| 16 | Edge | IME composition delivers a digit with `isComposing` | low, patched: ignored, with a test |
| 17 | Edge | a repeated refusal says the same words and is not announced again | low, deferred: already owner story 10.6 (identical consecutive message; 10.2 and 10.3 logs); the Buy button has it too |
| 18 | Edge | `focusFirst` also runs on a later mount | low, dismissed: a remount with nothing focused should put focus somewhere sensible; the spec says "mounts" |
| 19 | Edge | the fake DOM's bubbling ignores `stopPropagation` | low, patched: honoured |
| 20 | Edge | AC 3 hidden-control claim is e2e only; AC 4 dialog and event parts | low, dismissed for the first (the mapping says so); the second is owner-to-confirm 7 |
| 21 | Verification Gap | a redraw after focus was released would pull focus back and no test fails (mutant: unstable ref survived) | medium, patched: test mounts, releases focus, redraws, expects no focus; mutant killed |
| 22 | Verification Gap | `body` and `documentElement` branches of `focusFirst` untested | low, patched: the test sets each as the active element |
| 23 | Verification Gap | hint shown with shortcuts off, and the select's `aria-describedby`, untested (two mutants survived) | medium, patched: assertions in `keyboard-play.test.ts` and `settings.test.ts` |
| 24 | Verification Gap | `isContentEditable` branch untested | low, patched: a case in the field test |
| 25 | Verification Gap | `Number.isInteger` guard is equivalent | low, patched: the guard is removed, the bad-index test stays |
