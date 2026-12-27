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

**Acceptance Criteria (test that checks each):**
- Share bar is a progressbar with `aria-valuenow`, a numeric label, colour never the only signal (UX-DR4; the bar is Story 10.1's, kept) -> `src/ui/shell.test.ts` ("shows the share bar as a progressbar with a numeric value and label") and, in a real browser, the axe scans in `tests/e2e/play.spec.ts`. The label is visible text beside the bar, so the figure never rests on the fill's colour.
- Click and buy through `dispatch`, costs and levels through `ui/format`, feedback even when the cap ignores the click -> `src/app/play-controller.test.ts` ("Grill Master clicks", "buying"), `src/ui/play.test.ts` ("Grill Master and the Cash line", "buying"), `src/app/runtime.test.ts` ("dispatch result") and `tests/e2e/play.spec.ts` ("a click pays, shows its value, and an ignored click shows feedback and says so", "buying goes through the buy button").
- Won location shows Move on, nothing advances until it is pressed -> `src/ui/play.test.ts` ("a won location"), `src/app/play-controller.test.ts` ("a won location") and `tests/e2e/play.spec.ts` ("shows Move on only after the win, and nothing advances until it is pressed").
- Rival event name, effect, time left and counter progress as text and a progress element; start and end announced politely -> `src/ui/play.test.ts` ("a rival event"), `src/app/play-controller.test.ts` ("a rival event") and `tests/e2e/play.spec.ts` ("a rival event").
- The Story 9.1 customer component renders in the screen -> `src/ui/play.test.ts` ("the customer") and `tests/e2e/play.spec.ts` ("the customer component is part of the play screen").
- Food critic boost multiplier and time left as text, its end announced politely; Bulk order serve states the Cash paid -> `src/ui/play.test.ts` ("a Food critic boost"), `src/app/play-controller.test.ts` ("a Food critic boost"), `src/app/customer-controller.test.ts` ("announces the Bulk order reward", "announces a Bulk order claim with the Cash paid") and `tests/e2e/play.spec.ts` ("a Food critic boost shows its multiplier", "a Bulk order serve states the Cash paid").
- Axe reports no violations -> `tests/e2e/play.spec.ts` ("accessibility": at rest, with a rival event, with a customer, its offer and a boost), A and AA tags plus the enhanced contrast rule (1.4.6).
- Carries (deferred entries): a halted game hides its controls and offers Reload -> `src/ui/shell-failure.test.ts` ("a halted game"); a throwing selector reaches the boundary -> `src/ui/boundary.test.ts` and `src/app/game-failure.test.ts` ("routeShellError").

## Implementation Notes

**SCHEMA_VERSION: no bump.** Nothing here is saved: no payload field is added, removed, renamed or re-typed, and no cap, cost, `maxLevel`, band fraction or location moves. OD2 holds: no file under `src/data` changed, so the golden report is unchanged (`make integration` confirms).

**What was built.**
- `Runtime.dispatch` returns the core's `ApplyResult` (`src/runtime/runtime.ts`); `Core.bulk` exposes the bulk price and affordable count (`src/core/index.ts`).
- `createPlayController` (`src/app/play-controller.ts`) holds the UI-only state: the last click's feedback (a sequence number, so the feedback remounts and its CSS animation plays again), and the messages for a capped click, a buy, a rival event (start, counter or end), a boost end, a win and a Move on. It reads the game's state, not the outbox, so an event that ends by Move on (which raises no event) is still announced.
- `src/ui`: `PlayStatus` (Cash and income), `ClickArea` (the Click Grill Master button, its feedback and the "Play messages" live region), `EventPanel` (name, effect, time left, counter percent as text and a `<progress>` named "Counter progress"), `BoostPanel`, `LocationStatus` (the Move on button and a focusable region), `ItemList` with a Buy button per row, `ShellBoundary`, and the Story 9.1 `Customer` drawn inside `Shell`. `Shell` wraps the screen in `.play-screen`, which the axe scans include.
- A Bulk order's announcement says the Cash paid (`cashFor` in `customer-controller.ts`, read from the state the serve left).
- A halted game: `App` draws no shell, customer, offers, mini-game or import while `problems.stopped`, and the alert has a Reload button.
- `@axe-core/playwright` 4.14.1 (exact pin, dev only), used by `tests/e2e/play.spec.ts`.

**Owner-to-confirm (OD10, simplest reading taken).**
1. A Cash and income line (`PlayStatus`) is on the play screen. No criterion names it, but a clicker with no Cash figure cannot be played.
2. The Cash a Bulk order announcement states is the income per second after the serve times the seconds, because the runtime hands the controller no figure from inside the core. It can differ from the paid amount only if the serve itself unlocks an achievement that lifts income.
3. A click that counted shows `+£value` as hidden text; one the cap ignored shows "Too fast: that click did not count." and says so in the polite "Play messages" region. A counted click is not announced, so a held key does not flood a screen reader.
4. A buy button is never `disabled` or `aria-disabled`: a press always reaches the core, which refuses a short buy, and the page says "Not enough Cash yet" in text and "Not enough Cash to buy X." politely.
5. `Buy` shows the amount and price only when the amount is not 1 ("Buy Bun Tray 10 for £X"); `max` shows how many it would buy now, and at least one.
6. Move on is not offered at a region's last location (`endOfSlice`); the end-of-slice screen is Story 10.5.
7. A halted game still shows Export save, Settings and Copy diagnostics. Export reads the in-memory state, which may be the cause of the halt; recommended: keep (it is the player's last way to keep a copy).
8. Live regions have `aria-live="polite"` and no `role="status"`, because the debug panel's e2e locators use `getByRole('status')`. Story 10.6 owns the convention change.
9. The share bar stays non-sticky (10.1's owner-to-confirm 4). Revisit with Story 10.4's keyboard play.
10. Night Shift's purchase (deferred-work entry) goes to Story 10.3, whose Upgrades criterion names it.
11. The e2e probe (`main.ts`, e2e mode only) gains `clicks`, `location`, `win`, `activeEvent` and `nextEventAt`.

## Spec Change Log

## Review Triage Log
