---
title: 'Story 10.1: Shell, layout and store hook'
type: 'feature'
created: '2026-12-27'
baseline_commit: '7434afd3fa2a47733cb6fc703953d31186ef8aff'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/standards/accessibility-web.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The page is a placeholder: no stand, rival, share bar, item list or tabs, no way for a component to read the running game, and the fatal-error routes of Epics 1 and 7 (a failed step, a failed boot, silent listener errors) still end in a halted game on screen or a blank page.

**Approach:** Build the portrait-first shell (UX-DR1, UX-DR2) on a `useGame(selector)` hook over the runtime store, with the five Phase 1 tabs as a `role="tablist"` pattern, placeholder art cards from `data/artSlots.ts` (OD6), a 320 px reflow, visible focus, 44 px targets and the reduced-motion rule. Settle the fatal-error routes with tests. Serves FR47, UX-DR1, UX-DR2. WCAG 1.4.10, 2.4.3, 2.4.7, 2.4.12, 2.4.13, 2.5.5, 4.1.2.

## Boundaries & Constraints

**Always:** `SCHEMA_VERSION` does not bump: no payload field, cap, cost or band moves (OD2: no balance constant and no golden report change). No component holds game state: game values come from `useGame`; component state is UI-only (the selected tab). No new dependency (OD3: axe arrives in 10.2). Art placeholders are plain text-label cards (OD6). Every figure goes through `ui/format` with the stored number format.

**Never:** The play-screen content of 10.2 (click and buy controls, the rival-event panel, win and Move on), the tab contents of 10.3, the keymap of 10.4 and the welcome-back and end-of-slice screens of 10.5. The Dimension and Arcade tabs are not rendered, not hidden. No edits to `.github/workflows/`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Slice unchanged | a publish changes another slice | the component does not re-render | N/A |
| Slice changed | a publish changes the selected value | one re-render with the new value | N/A |
| Unmount | component removed | its store subscription is removed | N/A |
| Core step throws | runtime halts | `onFailure` listeners get the error once; `isRunning()` false; the shell shows a "game has stopped" alert and the autosave stops | the last save is not overwritten |
| Render throws | a draw fails | plain alert; runtime and autosave stop | the saved game is not overwritten by the state that broke the render |
| Boot rejects before the first draw | `readSettings`, `bootGame` or `mount` rejects | plain alert with Reload and Copy diagnostics (no save) | error recorded in the diagnostics |
| Listener throws | store or `onEvents` listener throws | reported through `reportError` to the problems log and the alert | the dispatch is not failed |

</frozen-after-approval>

## Code Map

- `src/runtime/store.ts`, `src/runtime/runtime.ts`, `src/runtime/step-loop.ts` -- `Store`, `Snapshot`; `halt()` runs on a failed core call (`guarded`, `finishPending`); add `onFailure`.
- `src/ui/App.tsx` -- hook-free root composed from props; keeps every Epic 7 to 9 section where it is (they move into tabs in 10.3 to 10.5); gains a `game` prop that mounts the shell.
- `src/app/render-guard.ts`, `src/app/show-failure.ts`, `src/app/main.ts` -- composition root: `mount`, `reportError`, `redraw`, boot chain `readSettings(...).then(...).catch(reportError)` (blank page today).
- `src/app/customer-controller.ts`, `src/app/offline-offers-controller.ts` -- `store.subscribe` never unsubscribed (spec-9-1 mount unsubscribe).
- `src/app/transfer.ts` (`prepareImport`), `src/app/transfer-controller.ts` (`onFile`, `attempt`) -- errors swallowed.
- `src/app/diagnostics.ts`, `src/ui/Diagnostics.tsx`, `src/ui/Problems.tsx` -- diagnostics need a runtime; none exists on the failure screens.
- `src/ui/app.css` -- only the reduced-motion rule today: every layout, focus and target-size rule is new.
- `src/data/regions.ts`, `src/data/index.ts`, GDD "Art Style" and customer table -- source of the slot list.
- Reuse `src/ui/format/format.ts`, `core.rival.share`, `core.context()`, `config.regions`, `state.region`, `state.location`.

## Tasks & Acceptance

**Execution:**
- [x] `src/ui/fake-dom.testing.ts` -- a small fake DOM so Preact components run in the node test environment -- no new dependency
- [x] `src/ui/useGame.test.ts`, `src/data/artSlots.test.ts`, `src/ui/shell.test.ts`, `src/ui/tabs.test.ts`, `tests/e2e/shell-layout.spec.ts` -- failing acceptance tests first, own commit
- [x] `src/ui/useGame.ts` -- `GameContext`, `useGame(selector)`, `useGameView()`
- [x] `src/data/artSlots.ts` -- the fixed slots, with the phase each is filled in
- [x] `src/ui/{Shell,ShareBar,Stage,ItemList,TabBar,ArtCard}.tsx`, `src/ui/tabs.ts`, `src/ui/App.tsx`, `src/ui/app.css` -- the shell
- [x] `src/runtime/*` -- `onFailure`; `src/app/render-guard.ts` `onBroken`; `src/app/main.ts` -- stop runtime and autosave on a render failure or a halt, show the stopped alert, show boot failure, dispose the previous controllers
- [x] `src/app/{transfer,transfer-controller,diagnostics,show-failure,show-boot-failure,report-error}.ts` -- report swallowed errors, diagnostics without a save on the failure screens, extracted `reportError`
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- close or re-own each entry owned by this story

**Acceptance Criteria (test that checks each):**
- 320 px reflow, stand facing rival, share bar top, items below -> `tests/e2e/shell-layout.spec.ts` ("reflows at 320 px with no horizontal scrolling, on every tab", "lays out the share bar, the stand facing the rival and the item list", "keeps the stand and the rival side by side at 320 px").
- Selective re-render, no component holds game state -> `src/ui/useGame.test.ts` ("re-renders only the components whose selected slice changed", "does not re-render when a publish leaves every selected slice as it was", "reads a change published between its render and its subscription", "reads through the selector of its latest render, not its first", "removes its subscription when the component unmounts", "no source under src/ui keeps state of its own except the allowed UI-only ones").
- Tab bar: five tabs, tablist, arrows, no Dimension or Arcade -> `src/ui/tabs.test.ts`, `src/ui/shell.test.ts` ("has a tablist of exactly the five Phase 1 tabs, one selected, each tied to a panel", "moves the selection with the arrow keys", "does not move the selection for Ctrl or Meta with an arrow") and `tests/e2e/shell-layout.spec.ts` ("has the five Phase 1 tabs and no Dimension or Arcade tab", "moves between tabs with the arrow keys, Home and End, and leaves the tablist with Tab").
- Any control: native element, name, focus, 2.5.5 -> `tests/e2e/shell-layout.spec.ts` ("every control is native, named, at least 44 px and shows a focus indicator"). The 3:1 contrast of the focus indicator (2.4.13) is not machine-checked: it is a checklist item in the PR.
- Reduced motion -> `tests/e2e/shell-layout.spec.ts` ("removes animation under the device setting and the in-game setting, and has some otherwise").
- Art slots -> `src/data/artSlots.test.ts` (including "gives each stand and rival shop its region phase (1, 2, 2, 3, 3, 3, 3, 3)"), `src/ui/shell.test.ts` ("renders a placeholder card with a text label for each Phase 1 art slot, and no image") and `tests/e2e/shell-layout.spec.ts` ("shows a plain text-label placeholder card for each Phase 1 art slot").
- Carries (fatal-error route) -> `src/app/runtime.test.ts` ("runtime failure route"), `src/app/render-guard.test.ts` ("onBroken", "a failed draw"), `src/app/game-failure.test.ts` ("routeFailures", "mountOrStop"), `src/app/show-boot-failure.test.ts`, `src/app/show-failure.test.ts`, `src/app/report-error.test.ts`, `src/app/transfer.test.ts` ("prepareImport reporting"), `src/app/transfer-controller.test.ts` ("reports the cause when a file cannot be read, and still shows the message", "reports the cause when an export throws, and still shows the message"), `src/ui/shell-failure.test.ts` and `tests/e2e/shell-layout.spec.ts` ("shows a boot failure as a plain alert with Reload and Copy diagnostics, not a blank page").

## Implementation Notes

**SCHEMA_VERSION: no bump.** The story adds no payload field and changes no cap, cost, `maxLevel` or band fraction; the settings key `sc:settings` is untouched (OD9 is Story 10.6). OD2 holds: no file under `src/data` except the new `artSlots.ts` changed, and no balance constant moved.

**What was built.** `useGame(selector)` (`src/ui/useGame.ts`) subscribes through the runtime `Store` with `useSyncExternalStore` semantics on Preact's own hooks; `GameContext` carries `{ store, core, config, format }`. `Shell` renders `ShareBar` (a `role="progressbar"` with `aria-valuenow` and a visible numeric label, rounded to 0.1 so it re-renders only when the figure changes), `Stage` (stand and rival placeholder cards from `data/artSlots.ts`, the customer-type cards), `ItemList` (read-only rows: level and formatted cost) and `TabBar` (tablist, roving tabindex, arrows, Home and End, five Phase 1 tabs). `App` stays hook-free and mounts the shell when it is given a `game`. The Epic 7 to 9 sections stay where they were, below the shell, until Stories 10.3 to 10.5.

**Fatal-error route (the epic's "Carries").** Decided with tests:
- A failed step: the loop halts; the new `Runtime.onFailure` tells listeners once. The failed pass's state and events are not published or delivered (that state may be the cause, which is what the runtime already did). `main.ts` stops the autosave and `Problems` shows a non-dismissable "The game has stopped" alert (and hides the generic one).
- A render that throws: the guard's `onBroken` stops the autosave and the runtime, so the broken state cannot overwrite the last good save.
- Boot failure: any error before the first screen draws the boot failure screen (Reload, Copy diagnostics without a save) from the `error` and `unhandledrejection` listeners and the boot chain's `catch`. The screen is built before anything that can fail.
- Listener errors: `reportError` is `createReportError` (console plus the problems log), now tested; `prepareImport`, `onFile` and the export `attempt` report what they swallowed.

**Deferred entries.** Closed or re-owned in `deferred-work.md` (see the PR for the list).

**Owner-to-confirm (OD10, simplest reading taken).**
1. The share bar is built here as a real progressbar (the layout AC needs a bar at the top); Story 10.2 adds the event, color-independent and axe criteria on top.
2. The item list is read-only (level and cost); buy controls are Story 10.2, The item list already prints the price wording "costs £X", through `ui/format`; 10.2 keeps it.
3. Tab panels hold placeholder text and the Map's four tile cards; the Settings tab points at the Epic 7 sections below the page, which move in Story 10.3.
4. The share bar is not sticky: a sticky bar could cover a focused control (WCAG 2.4.12). Revisit in 10.2 with `scroll-padding`.
5. Art slots use the GDD's tier, rival-shop and customer names (8, 8, 5) and one tile per location in `regions.ts` (regions 1 to 3); tiles for regions 4 to 8 wait for the Phase 3 names. Phase 1 renders stand 1, rival shop 1, the two Phase 1 customers and region 1's four tiles.
6. The list is headed "Equipment" and not "Items": the debug panel's own `getByLabel('Item')` e2e lookups would otherwise match a second element.
7. `useGame` tests use a fake DOM of about 160 lines (`src/ui/fake-dom.testing.ts`), not a DOM library, to add no dependency; a real DOM library (jsdom or happy-dom) is a choice for the owner.
8. Reduced motion is checked on `.share-bar-fill`'s transition (the only animation the shell has); the class stays on `<main>` until Story 10.6 moves it to `<html>`.

## Spec Change Log

Recorded in the resolve-and-fix pass, 2026-12-27, from the independent review (finding 18). The owner confirms each in the PR.

1. **Carries row test names.** The frozen row names `src/runtime/runtime.test.ts` ("onFailure"); the tests are in `src/app/runtime.test.ts` ("runtime failure route"), because the runtime tests live under `src/app`. The Acceptance list above now carries the real files and titles for every row, including the useGame, tab, reduced-motion and art-slot titles that the first draft guessed. Reason: the frozen claim named a file that does not exist.
2. **"Every figure goes through `ui/format`" (Always).** Item levels and costs do (`src/ui/ItemList.tsx`; levels were raw numbers in the first build and are fixed here, test "prints a level through the number format, grouped like every other figure"). The share bar's percentage does not: it is not a `Big`, `ui/format` has no percentage form, and `aria-valuenow` must be a plain number, so the bar prints the figure rounded to 0.1 itself (`src/ui/ShareBar.tsx`). Reason: the claim is unachievable for a percentage without a new format; recommended: keep.
3. **Boot rejection "before the first draw" (matrix).** The first build also covered a mount that throws after the first draw by leaving the generic dismissable alert (triage row 7). The independent review found that the page then looks live with a stopped runtime, so a mount that fails after a draw now says "The game has stopped" (`mountOrStop`, `src/app/game-failure.ts`). Reason: the matrix is silent on a failure after the first draw, and the stopped alert is the story's own route for a halted game.
4. **Render throws (matrix).** The guard now unmounts the Preact tree (`render(null, mountPoint)`) before it replaces the page and calls `onBroken` before it records the error, so the store subscriptions of the broken tree do not outlive its nodes. Reason: the matrix says only "plain alert; runtime and autosave stop".
5. **Core step throws (matrix).** The stopped alert's wording no longer says "carry on from your last save", which is untrue when there is no save or the save is failing: it says the game will not save again and to reload to start again. Reason: finding 16.
6. **Art-slot phases.** The first build gave every stand and rival shop after the first Phase 2. The GDD "Level Types" table puts regions 4 to 8 in Phase 3, so the phases are 1, 2, 2, 3, 3, 3, 3, 3, and stand labels read "Tier N: name". Reason: the spec's "the phase each is filled in" is the GDD's.
7. **Implementation notes 2 and 7.** Note 2 said the "costs £X" wording was 10.2's, but `ItemList` prints it; note 7 said 130 lines for the fake DOM, which is about 160. Both corrected in place.

## Review Triage Log

**Build's own review (bmad-build step 4), 2026-12-27.** Layers that ran, as subagents on Sonnet at high effort: Blind Hunter, Edge Case Hunter, Verification Gap. The Acceptance Auditor does not run in `bmad-build`; the independent `bmad-code-review` pass (with the Auditor) is recorded below when it runs. Verdicts are mine; reviewers' severities were disregarded.

| # | Layer | Finding | Verdict, disposition |
|---|---|---|---|
| 1 | Blind | `show-boot-failure.test.ts` order assertion compared with `Infinity` | medium, patched: asserts `setRedraw` before `record` |
| 2 | Blind | a selector that throws during a store-driven re-render bypasses `onBroken` | medium, deferred: owner story 10.2 (the screen's real selectors); entry in `deferred-work.md` |
| 3 | Blind, Edge | "Your last save is safe" is unconditional | medium, patched: wording no longer claims it; Problems test checks |
| 4 | Blind | `halted` copies the log push and trim | low, patched: shared `remember` |
| 5 | Blind, Edge | boot failure drawn beside a stopped game (`gameView`, controllers still set) | medium, patched: `App` hides the game, customer, offers and mini-game when `bootFailed` is set (test in `shell-failure.test.ts`) |
| 6 | Edge | `mount` throws before its first draw: runtime and autosave keep running | medium, patched: the boot chain stops them before rethrowing |
| 7 | Edge | `mount` throws after the first draw: no boot failure screen | low, rejected in the build; reopened by independent finding 4 and patched: the page says the game has stopped (`mountOrStop`) |
| 8 | Edge | `autosave.stop()` throwing skips `runtime.stop()` (stopGame, show-failure catch) | low, patched: try/finally in `routeFailures` and the catch; `game-failure.test.ts` |
| 9 | Edge | `onBroken` skipped if building the message throws | low, patched: `onBroken` runs before the page is replaced |
| 10 | Edge | arrows with Alt, Ctrl or Meta are swallowed (Alt+Left is Back) | medium, patched: TabBar ignores them; `shell.test.ts` |
| 11 | Blind, Edge | an unrelated early window error shows the boot failure screen over a healthy boot | medium, patched: the listeners show it only before the boot chain starts (`bootStarted`); the chain's `catch` reports the rest |
| 12 | Edge | `fail` does not notify for a runtime already stopped | false: a stopped runtime is not failing; test "tells nobody" pins it |
| 13 | Edge | spec names `useCore()`; the code exports `useGameView()` | low, spec task text corrected (not the frozen block) |
| 14 | Blind | invalid-config and module-level boot failures have no e2e; Reload and Copy are not clicked | medium, deferred: owner story 10.7 |
| 15 | Blind | new components (BootFailed, Problems stopped, Diagnostics wording, App precedence) untested | medium, patched: `src/ui/shell-failure.test.ts` |
| 16 | Blind | weak assertions: filler `expect(platform)`, cost text, label check, unmount test | low, patched (filler removed, cost and level text asserted, `aria-labelledby` target checked, final assertion removed) |
| 17 | Blind | the "no game state" scan is top-level and `.tsx` only | low, patched: recursive over `.ts` and `.tsx`, allow-list `TabBar.tsx` and `useGame.ts` |
| 18 | Blind | share bar not clamped; a non-finite share reads as 0 | low, patched: clamped to 0 to 100; non-finite stays 0 (a missing figure is not a boot failure) |
| 19 | Blind | `aria-controls` names panels not in the page; list name announced twice | medium, patched: only the selected tab has it; the list is named by the heading |
| 20 | Blind | no forced-colors rule for the share bar fill | low, deferred: owner story 10.6 |
| 21 | Blind | hard-coded `£`, "Grill Master", `PHASE = 1`; region without a slot renders nothing | low, rejected: Phase 1 has three regions and every one has slots; the currency sign follows the GDD |
| 22 | Blind | no documentation in the diff | false: the architecture 7.3 as-built note and the spec are in the same PR (the diff reviewed excluded `_bmad-output`) |
| 23 | VG | Problems `stopped` rendering untested | medium, patched (finding 15) |
| 24 | VG | diagnostics "no save" wording and `includesSave` wiring untested | medium, patched: `diagnostics.test.ts`, `shell-failure.test.ts` |
| 25 | VG | item costs and levels not asserted | medium, patched: `shell.test.ts` |
| 26 | VG | share bar value not tied to the core's share (a constant 0 passed) | medium, patched with an income state; mutant re-run fails |
| 27 | VG | `Stage` ignores region and location in tests | medium, patched: region 2, location 3 state |
| 28 | VG | `prepareImport` not given `reportError` at the call site | medium, patched: `show-failure.test.ts` |
| 29 | VG | `main.ts` wiring (dispose, onFailure, stopGame, `drawn`) has no test | medium, partly patched: the failure route is `routeFailures` (tested); `dispose` calls and the listeners remain in `main.ts`, deferred to story 10.7 |
| 30 | VG | `onFailure` for "pending never clears" not asserted | low, patched: `runtime.test.ts` |

Mutants run by the Verification Gap layer: 10 (M1 to M10; M8 did not apply); every survivor above is patched and the mutants M1 (Problems), M3 (Stage), M4 (ItemList) and the share bar constant now fail a test.

**Independent review (`bmad-code-review`), PR #108 at 04b6ab7, 2026-12-27.** Layers that ran, all four as subagents on Sonnet at high effort, not solo: Blind Hunter, Edge Case Hunter, Verification Gap, Acceptance Auditor. Auditor verdict: ACCEPT WITH FINDINGS. The reviewers also ran mutants M1 to M8 (M1, M2, M4 and M5 survived, now covered below). The review report does not attribute findings to layers, so none is named per row. Dispositions are the resolve-and-fix agent's; reviewers' severities were disregarded.

| # | Finding | Disposition |
|---|---|---|
| 1 | "reads a change published between its render and its subscription" was vacuous: `draw` ran in `act`, so the effect had already subscribed (M1, delete `check()`, survived) | patched: the test renders unflushed (`drawQueued`), publishes, then lets the effect run; mutant checked |
| 2 | no test re-rendered a Reader with a different selector (M2, listener keeps the first selector, survived) | patched: "reads through the selector of its latest render, not its first"; mutant checked |
| 3 | stand and rival-shop phases `i === 0 ? 1 : 2`, but the GDD puts regions 4 to 8 in Phase 3; "Stand: Stand" label | patched: phases 1, 2, 2, 3, 3, 3, 3, 3 and "Tier N: name" labels, tests per kind and region |
| 4 | a mount that throws after the first draw stops the game but leaves a dismissable generic alert on a live-looking page | patched: `mountOrStop` calls `problems.halted` when a screen was drawn; `src/app/game-failure.test.ts` ("mountOrStop"); triage row 7 corrected |
| 5 | `routeFailures`: if `autosave.stop()` throws, `problems.halted` never runs | patched: try/finally, test "still tells the player the game has stopped when the autosave cannot be stopped" |
| 6 | the CI-timeout fix (4c12a04) changed two things, proved neither, and the CSS comment asserted a cause | deferred: owner decision (entry in `deferred-work.md`, no CI bisect per the orchestrator); CSS comments reworded to what is known; Playwright `globalTimeout` 10 minutes added; job `timeout-minutes` proposal in the PR |
| 7 | `resolved:` lines claimed more than the tests show (`main.ts` call sites untested; "the next publish redraws" unbacked) | patched: reworded "resolved: partly" and the redraw claim removed; the `main.ts` wiring test stays with story 10.7 (extraction deferred, existing entry) |
| 8 | tab arrows computed from the render-time index; Ctrl and Meta guards untested (M4 survived) | patched: index from the focused tab; tests "does not move the selection for Ctrl or Meta with an arrow" and "moves from the tab that has focus, not the selected one, after a click that did not move focus"; mutant checked |
| 9 | M5 (`halt(undefined)` in the clock path) survived | patched: the "bad clock" test asserts the error message; mutant checked |
| 10 | `createReportError` "never throws" but `record` was outside the try | patched, test "never throws when the record does either, and still logs" |
| 11 | `onBroken` ran after `problems.record`; the broken tree and its subscriptions stayed alive | patched: `onBroken` first, then `render(null, mountPoint)` in a try; tests "stops the game before it records the error..." and "unmounts the tree before it replaces the page..." |
| 12 | a failed new game never reached `console.error` | patched: `reportError` before `showBootFailure`; the existing test that forbade it is changed (listed in the PR) |
| 13 | the App precedence test passed `game = {}` only | patched: "leaves out the shell and every other game part when the boot failed, whatever props came with it" |
| 14 | "draws once for a second failure" called `showBootFailure` once | patched: split into a redraw test and a two-failure test |
| 15 | the no-state scan missed `useRef`, `useMemo` and module-level `let`, and allow-listed by file name | patched: wider pattern, allow-list by path, stated as a heuristic |
| 16 | the stopped text promised the last save | patched: reworded; test rejects `/saved|last save|save is safe/i` |
| 17 | after a halt the game controls stay live and the alert has no Reload | deferred: story 10.2 (entry) |
| 18 | spec claims name wrong test files and titles; raw percent and level against "every figure goes through ui/format" | patched: level formatted; Spec Change Log entries 1, 2, 7 and the Acceptance list; the percentage is owner-to-confirm |
| 19 | this log said "Not yet run"; tasks unticked | patched: this table; tasks ticked |
| 20 | the claim that nothing in Epic 10 restarts the runtime cannot be checked until 10.3 to 10.5 | patched: "recheck at the Epic 10 retro" on both entries; listed in the PR |
| 21 | comments that restate the code | patched: Shell, Stage, ItemList, TabBar, `nextTab`, `GameView`, `StepLoopDeps.halt`, `main.ts`, `render-guard.ts`, fake DOM; the Alt+Left and "set before record" traps kept |
| 22 | UK spellings in code | patched: "color" and "centered" in `ShareBar.tsx` and `app.css` |
| 23 | reduced-motion e2e never closed its contexts; 2.4.13 contrast not machine-checked | patched: contexts closed in `finally`; the 3:1 check is a PR checklist item |
| 24 | `ul { list-style: none }` drops list semantics in Safari with VoiceOver | deferred: story 10.6 (entry) |
| 25 | `prepareImport`'s `reportError` defaulted to a no-op | patched: required; callers updated (test call sites pass a no-op, listed in the PR) |
| 26 | selected-tab underline and focus ring share one color; `<section aria-label="Tabs">` repeats the tablist name | deferred: story 10.6 (entry) |

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: exits 0
- `make lint unit` -- expected: exits 0
- `npm run test:e2e` -- expected: all pass
- `make migrate seed integration` -- expected: exits 0, golden report unchanged
