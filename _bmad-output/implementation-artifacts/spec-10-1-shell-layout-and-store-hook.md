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
- [ ] `src/ui/fake-dom.testing.ts` -- a small fake DOM so Preact components run in the node test environment -- no new dependency
- [ ] `src/ui/useGame.test.ts`, `src/data/artSlots.test.ts`, `src/ui/shell.test.ts`, `src/ui/tabs.test.ts`, `tests/e2e/shell-layout.spec.ts` -- failing acceptance tests first, own commit
- [ ] `src/ui/useGame.ts` -- `GameContext`, `useGame(selector)`, `useGameView()`
- [ ] `src/data/artSlots.ts` -- the fixed slots, with the phase each is filled in
- [ ] `src/ui/{Shell,ShareBar,Stage,ItemList,TabBar,ArtCard}.tsx`, `src/ui/tabs.ts`, `src/ui/App.tsx`, `src/ui/app.css` -- the shell
- [ ] `src/runtime/*` -- `onFailure`; `src/app/render-guard.ts` `onBroken`; `src/app/main.ts` -- stop runtime and autosave on a render failure or a halt, show the stopped alert, show boot failure, dispose the previous controllers
- [ ] `src/app/{transfer,transfer-controller,diagnostics,show-failure,show-boot-failure,report-error}.ts` -- report swallowed errors, diagnostics without a save on the failure screens, extracted `reportError`
- [ ] `_bmad-output/implementation-artifacts/deferred-work.md` -- close or re-own each entry owned by this story

**Acceptance Criteria (test that checks each):**
- 320 px reflow, stand facing rival, share bar top, items below -> `tests/e2e/shell-layout.spec.ts` "reflows at 320 px" and "lays out the share bar, the stand facing the rival and the item list".
- Selective re-render, no component holds game state -> `src/ui/useGame.test.ts` ("re-renders only when the selected slice changes", "removes its subscription on unmount", "no component keeps game state").
- Tab bar: five tabs, tablist, arrows, no Dimension or Arcade -> `src/ui/tabs.test.ts`, `src/ui/shell.test.ts` and `tests/e2e/shell-layout.spec.ts` ("moves between tabs with the arrow keys", "has no Dimension or Arcade tab").
- Any control: native element, name, focus, 2.5.5 -> `tests/e2e/shell-layout.spec.ts` ("every control is native, named, 44 px and shows a focus indicator").
- Reduced motion -> `tests/e2e/shell-layout.spec.ts` ("removes animation under reduced motion", setting and media query).
- Art slots -> `src/data/artSlots.test.ts`, `src/ui/shell.test.ts` and `tests/e2e/shell-layout.spec.ts` ("shows a placeholder card for each Phase 1 slot").
- Carries (fatal-error route) -> `src/runtime/runtime.test.ts` ("onFailure"), `src/app/render-guard.test.ts` ("onBroken"), `src/app/show-boot-failure.test.ts`, `src/app/report-error.test.ts`, `src/app/transfer.test.ts`, `src/app/transfer-controller.test.ts`, `tests/e2e/shell-layout.spec.ts` ("boot failure").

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
1. The share bar is built here as a real progressbar (the layout AC needs a bar at the top); Story 10.2 adds the event, colour-independent and axe criteria on top.
2. The item list is read-only (level and cost); buy controls are Story 10.2, as is the price wording "costs £X".
3. Tab panels hold placeholder text and the Map's four tile cards; the Settings tab points at the Epic 7 sections below the page, which move in Story 10.3.
4. The share bar is not sticky: a sticky bar could cover a focused control (WCAG 2.4.12). Revisit in 10.2 with `scroll-padding`.
5. Art slots use the GDD's tier, rival-shop and customer names (8, 8, 5) and one tile per location in `regions.ts` (regions 1 to 3); tiles for regions 4 to 8 wait for the Phase 3 names. Phase 1 renders stand 1, rival shop 1, the two Phase 1 customers and region 1's four tiles.
6. The list is headed "Equipment" and not "Items": the debug panel's own `getByLabel('Item')` e2e lookups would otherwise match a second element.
7. `useGame` tests use a 130-line fake DOM (`src/ui/fake-dom.testing.ts`), not a DOM library, to add no dependency; a real DOM library (jsdom or happy-dom) is a choice for the owner.
8. Reduced motion is checked on `.share-bar-fill`'s transition (the only animation the shell has); the class stays on `<main>` until Story 10.6 moves it to `<html>`.

## Spec Change Log

## Review Triage Log

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: exits 0
- `make lint unit` -- expected: exits 0
- `npm run test:e2e` -- expected: all pass
- `make migrate seed integration` -- expected: exits 0, golden report unchanged
