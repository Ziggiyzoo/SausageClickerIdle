---
title: 'Story 10.2: Play screen, share bar and rival events'
type: 'feature'
created: '2026-12-27'
baseline_commit: '9dc1cba0b5be020688ae620827e0d3ba1ec4992a'
status: 'in-progress'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/standards/accessibility-web.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The shell of Story 10.1 only reads the game: there is no way to click Grill Master, buy an item or press Move on, the rival event, the Food critic boost and the customer are not on the screen, and a halted game still shows live controls.

**Approach:** Make the shell playable. Clicks, buys and Move on go through `dispatch` (which now returns the core's `ApplyResult`), costs and levels through `ui/format`. A rival event shows as a panel with its name, effect, time left and counter progress (text and a `<progress>`); a running Food critic boost shows its multiplier and time left; starts, ends, wins and refusals are announced through polite live regions; the Story 9.1 customer component sits in the screen. A Bulk order's serve announcement states the Cash paid. A halted game hides its controls and offers Reload. Serves FR47, FR48, UX-DR4, UX-DR5. WCAG 1.4.1, 1.4.3, 1.4.6, 4.1.3.

## Boundaries & Constraints

**Always:** No balance constant, item, region, event, franchise or target moves, and the golden report does not change (OD2). `SCHEMA_VERSION` does not bump: no payload field, cap, cost, `maxLevel` or band fraction changes, and nothing here is saved. Game values come from `useGame`; the UI-only state (the last click's feedback, the announcements) lives in `src/app/play-controller.ts` and reaches the components as props, never in a component (the `useGame.test.ts` scan stays as it is). A buy dispatches `buyAction(item, settings, bulkBuyUnlocked)` and shows the amount that will be bought. Every figure of Cash, cost and level goes through `ui/format` with the stored number format. Every live region is mounted empty and has no `role="status"` (the debug panel owns it until Story 10.6). Accessibility: native controls, 44 px targets, nothing signalled by colour alone.

**Never:** The tab contents (Night Shift, dividends, Shares, achievements: Story 10.3), the keymap (10.4), the welcome-back and end-of-slice screens (10.5), the accessibility pass (10.6: `role="status"` conventions, the focus helper, `forced-colors`), and the axe run over every tab (10.7). No new dependency except `@axe-core/playwright` (OD3). No edits to `.github/workflows/`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Click counted | press Click Grill Master, bucket has a token | `dispatch({type:'click'})` returns `ok`; the button shows its feedback | N/A |
| Click ignored | press with the bucket empty | `dispatch` returns `capped`; the same feedback plays and a polite message says the click did not count | state unchanged |
| Buy | press Buy on a row | dispatches `buyAction` with the effective amount; the row shows the new level | N/A |
| Cannot afford | press Buy with too little Cash | `insufficient`; a polite message says so | state unchanged |
| Event starts | `activeEvent` set | the panel shows name, effect, time left, counter progress; the start is announced | N/A |
| Event ends | countered, expired or left by Move on | the panel goes; the end is announced (countered or ended) | N/A |
| Boost running | `customerBoost` set | multiplier and time left as text; its end is announced | N/A |
| Bulk order served | free reward or Sausage Catch band | the announcement states the Cash added and the seconds of income | N/A |
| Location won | `win` set, a next location exists | Move on button and a polite message; nothing advances until pressed | `noNext` (last location): no button |
| Move on pressed | button | `moveOn` dispatched; focus moves to the status region; the new location is announced | N/A |
| Game halted | `problems.stopped` | the shell, customer, offers, mini-game and import controls are not drawn; the alert has a Reload button | N/A |
| A selector throws in a store-driven re-render | `useGame` selector throws | an error boundary around the shell stops the game and shows the stopped alert | recorded in the diagnostics |

</frozen-after-approval>

## Code Map

- `src/runtime/runtime.ts` (`dispatch`), `src/runtime/step-loop.ts` (`guarded`, `RuntimeCore` already has `applyResult`) -- `dispatch` returns the `ApplyResult`; spec-2-1 entry.
- `src/core/state/apply.ts` (`click`, `buy`), `src/core/index.ts` (`Core`) -- `capped`, `insufficient`; `Core` gains `bulk` (`createBulk` from `src/core/state/bulk.ts`) so the UI prices a bulk buy with the core's own arithmetic.
- `src/ui/Shell.tsx`, `ItemList.tsx`, `Stage.tsx`, `ShareBar.tsx`, `App.tsx`, `Problems.tsx`, `useGame.ts`, `Customer.tsx`, `app.css` -- the screen; new `PlayStatus.tsx` (Cash and income), `ClickButton.tsx`, `EventPanel.tsx`, `BoostPanel.tsx`, `WinPanel.tsx`, `ShellBoundary.tsx`.
- `src/app/play-controller.ts` (new) -- click feedback, announcements from state changes (event, boost, win, Move on), buy and click handlers; modelled on `customer-controller.ts`.
- `src/app/customer-controller.ts`, `src/app/main.ts` (`mount`, probe, `gameView`, `reload`), `src/app/render-guard.ts` -- Cash in the Bulk order announcement; wiring; Reload; probe fields for the e2e tests.
- `src/app/buy-amount.ts` (`buyAction`, `effectiveBuyAmount`), `src/app/settings.ts` (`bulkBuyUnlocked`) -- reuse.
- `src/core/rival/events.ts`, `src/core/state/types.ts` (`ActiveEvent`, `CustomerBoost`, `Win`), `src/data/events.ts` -- event name by `config.events[].id`, effect from `multiplier` and `target`, goal `derived.locationIncomeBeforeEvents * counterFactor`.
- `tests/e2e/*.spec.ts`, `playwright.config.ts` -- browser checks; `@axe-core/playwright` for the screen.
- Do not change: `src/data/*`, `src/core/state/apply.ts` behaviour, `.github/workflows/`.

## Tasks & Acceptance

**Execution:**
- [ ] `src/ui/play.test.ts`, `src/app/play-controller.test.ts`, `src/app/runtime.test.ts`, `src/app/customer-controller.test.ts`, `src/ui/shell-failure.test.ts`, `tests/e2e/play.spec.ts` -- failing acceptance tests first, own commit
- [ ] `src/runtime/runtime.ts`, `src/core/index.ts` -- `dispatch` returns `ApplyResult`; `Core.bulk`
- [ ] `src/app/play-controller.ts`, `src/app/customer-controller.ts` -- controller and the Cash figure
- [ ] `src/ui/*.tsx`, `src/ui/app.css` -- the play screen, the boundary, the halted state with Reload
- [ ] `src/app/main.ts`, `src/app/render-guard.ts` -- wiring, probe, Reload
- [ ] `package.json`, `package-lock.json` -- `@axe-core/playwright` exact pin
- [ ] `_bmad-output/implementation-artifacts/deferred-work.md` -- close or re-own each entry owned by this story

**Acceptance Criteria (test that checks each):** filled in the Implementation Notes once the tests exist.

## Implementation Notes

## Spec Change Log

## Review Triage Log
