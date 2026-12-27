---
title: 'Story 10.4: Keyboard play'
type: 'feature'
created: '2026-12-27'
baseline_commit: '08c2f69ecfc13063fbf87cdbc89f513a11a6a15c'
status: 'in-progress'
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
- [ ] `src/ui/input/keymap.test.ts`, `src/ui/keyboard-play.test.ts`, `src/app/play-controller.test.ts`, `src/app/settings-controller.test.ts`, `src/app/buy-amount.test.ts`, `tests/e2e/keyboard.spec.ts` -- failing acceptance tests first, own commit
- [ ] `src/ui/input/keymap.ts`, `src/ui/Shell.tsx`, `ClickArea.tsx`, `ItemList.tsx`, `play.ts`, `useGame.ts`, `SettingsPanel.tsx` -- table, handler, focus, hints
- [ ] `src/app/play-controller.ts`, `settings-controller.ts`, `buy-amount.ts`, `main.ts` -- shortcut actions and wiring
- [ ] `_bmad-output/implementation-artifacts/deferred-work.md` -- close or re-own each entry owned by this story
- [ ] architecture, epics and this spec -- as built

**Acceptance Criteria (test that checks each):**
- The keymap is one table: Space and Enter activate, digits 1 to 9 buy, `B` cycles; digits and `B` only with shortcuts on and the play area focused -> `src/ui/input/keymap.test.ts`, `src/ui/keyboard-play.test.ts` ("shortcuts off", "outside the play area"), `tests/e2e/keyboard.spec.ts` ("shortcuts off", "starts on Grill Master").
- A held key keeps counted clicks within `CLICK_CAP` -> `tests/e2e/keyboard.spec.ts` ("a held Enter").
- Tab order follows the visual order and never lands on a hidden control -> `src/ui/keyboard-play.test.ts` ("no positive tabindex"), `tests/e2e/keyboard.spec.ts` ("Tab order").
- A customer, an event, a dialog and a mini-game open, act and dismiss by keyboard, focus returning -> `tests/e2e/keyboard.spec.ts` ("a customer and its mini-game") on top of the Story 9.x specs.
- Each bound key dispatches its action once and an unbound key does nothing -> `src/ui/keyboard-play.test.ts`, `src/app/play-controller.test.ts`, `tests/e2e/keyboard.spec.ts`.
- A key a mini-game handled never also buys or cycles -> `src/ui/keyboard-play.test.ts` ("defaultPrevented"), `src/ui/minigame-host.test.ts`.

## Implementation Notes

## Spec Change Log

## Review Triage Log
