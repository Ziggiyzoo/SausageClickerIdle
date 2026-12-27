---
title: 'Story 10.2: Play screen, share bar and rival events'
type: 'feature'
created: '2026-12-27'
baseline_commit: '9dc1cba0b5be020688ae620827e0d3ba1ec4992a'
status: 'done'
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
- `src/ui/Shell.tsx`, `ItemList.tsx`, `Stage.tsx`, `ShareBar.tsx`, `App.tsx`, `Problems.tsx`, `useGame.ts`, `Customer.tsx`, `app.css` -- the screen; new `play.ts` (`PlayProps`, wording), `PlayStatus.tsx` (Cash and income), `ClickArea.tsx` (the click and the messages), `EventPanel.tsx`, `BoostPanel.tsx`, `LocationStatus.tsx` (Move on), `ShellBoundary.tsx`. `ShareBar.tsx` is Story 10.1's and is unchanged.
- `src/app/play-controller.ts` (new) -- click feedback, announcements from state changes (event, boost, win, Move on), buy and click handlers; modelled on `customer-controller.ts`.
- `src/app/customer-controller.ts`, `src/app/main.ts` (`mount`, probe, `gameView`, `reload`), `src/app/render-guard.ts` -- Cash in the Bulk order announcement; wiring; Reload; probe fields for the e2e tests.
- `src/app/buy-amount.ts` (`buyAction`, `effectiveBuyAmount`), `src/app/settings.ts` (`bulkBuyUnlocked`) -- reuse.
- `src/core/rival/events.ts`, `src/core/state/types.ts` (`ActiveEvent`, `CustomerBoost`, `Win`), `src/data/events.ts` -- event name by `config.events[].id`, effect from `multiplier` and `target`, goal `derived.locationIncomeBeforeEvents * counterFactor`.
- `tests/e2e/*.spec.ts`, `playwright.config.ts` -- browser checks; `@axe-core/playwright` for the screen.
- Do not change: `src/data/*`, `src/core/state/apply.ts` behaviour, `.github/workflows/`.

## Tasks & Acceptance

**Execution:**
- [x] `src/ui/play.test.ts`, `src/app/play-controller.test.ts`, `src/app/runtime.test.ts`, `src/app/customer-controller.test.ts`, `src/ui/shell-failure.test.ts`, `tests/e2e/play.spec.ts` -- failing acceptance tests first, own commit
- [x] `src/runtime/runtime.ts`, `src/core/index.ts` -- `dispatch` returns `ApplyResult`; `Core.bulk`
- [x] `src/app/play-controller.ts`, `src/app/customer-controller.ts` -- controller and the Cash figure
- [x] `src/ui/*.tsx`, `src/ui/app.css` -- the play screen, the boundary, the halted state with Reload
- [x] `src/app/main.ts`, `src/app/render-guard.ts` -- wiring, probe, Reload
- [x] `package.json`, `package-lock.json` -- `@axe-core/playwright` exact pin
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- close or re-own each entry owned by this story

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

Recorded in the build's own review, 2026-12-27. The owner confirms each in the PR.

1. **Click ignored (matrix).** The row says "the same feedback plays". The feedback element is the same and remounts with the same CSS animation on every press, but its text differs: a counted click shows `+£value` (the click value read just before the dispatch, so a click that unlocks an achievement and lifts the click value still shows what it paid; corrected in the independent review, which found the first build read it after the dispatch), an ignored one shows "Too fast: that click did not count." (WCAG 1.4.1: the difference is in words). Reason: showing `+£value` for a click that paid nothing would be false.
2. **"Every figure ... goes through `ui/format`" (Always).** Cash, costs, levels, the counts in "Buy Bun Tray 10 for £X" and "Bought 10 Bun Tray" do. The rival event's counter percent, its multiplier ("x0.5"), the seconds left and the Food critic's multiplier are not `Big` values and are printed as plain numbers (`shownNumber`, whole seconds), as Story 10.1's share percentage is. Reason: `ui/format` has no form for them.
3. **A selector that throws (matrix).** The row says an error boundary stops the game. A boundary alone does not catch it: `useGame` ran the selector in the store listener, outside Preact's render, where the store reports it as a listener error and the component stays stale. `useGame` now redraws the component when its selector throws there, so the throw happens inside Preact's render and the boundary catches it (`src/ui/useGame.ts`). Reason: the row's claim was unachievable by the boundary alone.
4. **Code Map names.** `ClickButton.tsx` became `ClickArea.tsx` (it also holds the "Play messages" region) and `WinPanel.tsx` became `LocationStatus.tsx`; `ShareBar.tsx` needed no change. Corrected in place.
5. **Bulk order Cash (Intent).** The announcement states the Cash as the income per second after the serve times the seconds, read from the state the serve left. The core pays from the income before the serve, so the two differ only if the serve itself unlocks an achievement that lifts income. Recommended: keep; an exact figure would need the core to report what it paid (a new outbox event).
6. **A game loaded already won (matrix).** The matrix says a won location shows the Move on button and a polite message. A game loaded with the location already won shows the button, which names the next location, and no message, because every live region starts empty so its first message is a change a screen reader announces. Reason: announcing at load is a separate decision (deferred-work entry, owner story 10.5). Owner to confirm.
7. **State in a component.** `ShellBoundary` holds component state (whether it has told the page). The architecture keeps UI-only state out of components except where Preact needs it; an error boundary has no other way to hold it, so this is the one allowed case. Owner to confirm.
8. **Bulk order Cash is exact, not toleranced (e2e).** The build's e2e compared the stated figure with the Cash that moved within 0.95x to 1.1x+5. The independent review showed that bound let a wrong figure through (a mutation adding one second survived). The e2e now asserts the stated text equals the income the screen holds times 60, formatted; a second case seeds `customersServed` one short of an achievement tier and asserts the same exactness while the income rises across the serve (Spec Change Log 5 still stands: the core pays from the income before the serve).

## Review Triage Log

**Build's own review (bmad-build step 4), 2026-12-27.** Layers that ran, as subagents on Sonnet at high effort: Blind Hunter, Edge Case Hunter, Verification Gap. The Acceptance Auditor does not run in `bmad-build`; the independent `bmad-code-review` pass (with the Auditor) is recorded here when it runs. Verdicts are mine; reviewers' severities were disregarded.

| # | Layer | Finding | Verdict, disposition |
|---|---|---|---|
| 1 | Blind, Edge | the event note is seeded at construction, so a live region is mounted with text; a win present at build has no note | medium, patched: no note is seeded (events are never saved, so none runs at build); a pending win at load shows its Move on button, which names the next location, with no message (low, not patched) |
| 2 | Blind, Edge | an identical message twice in a row is not announced again | medium, deferred: owner story 10.6, whose criterion is "an identical consecutive message is announced again" |
| 3 | Blind, Edge | the counted-click feedback shows the current click value, not what that click paid | medium, patched: the text is fixed at the click (`feedback.text`) |
| 4 | Blind, Edge, Verification Gap | the Bulk order Cash is reconstructed and no test compares it with the Cash paid | medium, patched in part: the e2e test compares the stated figure with the Cash that moved; the inexactness is Spec Change Log 5 (owner to confirm) |
| 5 | Blind, Edge | counts in "Buy X 10 for" and "Bought 10 X" are raw integers | low, patched: through `ui/format` |
| 6 | Blind | the always-present empty `section aria-label` regions add landmarks | low, deferred: owner story 10.6 (screen-reader pass) |
| 7 | Blind | the Buy button is not linked to the "Not enough Cash yet" words | medium, patched: `aria-describedby`; tests for it and for never disabling a Buy button |
| 8 | Blind | the spec does not match what was built (Code Map names, tasks, Change Log) | medium, patched: Code Map, tasks and Spec Change Log 1 to 5 |
| 9 | Blind | changed existing tests are not listed | medium, patched: listed in the PR |
| 10 | Blind | the Bulk order wording change is not in any story or PRD text | low, patched: no document quotes the old text (searched `_bmad-output` and `docs`); the architecture as-built note and this spec record it |
| 11 | Blind, Verification Gap | the boundary, Reload, render guard and amount wiring have no test through `App` or the browser | medium, patched: `boundary.test.ts` ("the boundary in App"), `render-guard.test.ts` ("hands App the play props..."), e2e "with x10 chosen" and axe with Move on showing |
| 12 | Blind, Edge | Move on moves focus even when refused | low, patched: only after `ok`; test |
| 13 | Blind | tests hard-code location names and levels | low, dismissed: the e2e build runs the shipped config and the unit tests read it |
| 14 | Edge | an event replaced by another in one publish announces only the new start | low, dismissed: the gap between events is at least half of `EVENT_INTERVAL`; only a debug skip can merge them |
| 15 | Edge | `ShellBoundary` can tell the page twice | low, patched: once, with the first error; test |
| 16 | Edge | the boundary draws nothing in the moment before the stopped alert | low, dismissed: the alert follows in the next task |
| 17 | Edge | the customer is hidden on the load-failed screen | false: that screen has no game, so there is no customer controller |
| 18 | Edge | Export save stays after a halt | owner to confirm (spec note 7) |
| 19 | Edge | Buy label reads the amount at render, not in the selector | low, dismissed: a changed setting or an unlock redraws the whole page |
| 20 | Edge | a click whose dispatch throws leaves its feedback | false: a throwing dispatch halted the runtime, and the page shows the stopped alert and no shell |
| 21 | Edge | `dispatch` starts its result at `ok` | false: `guarded` runs the callback or halts and throws |
| 22 | Edge | the feedback says "Too fast" for any uncounted click | low, patched: the text follows the result |
| 23 | Edge | the Cash is read at a later publish than the serve | false: the subscriber that sees `customersServed` rise is the publish `dispatch` forces after the apply |
| 24 | Verification Gap | the last-location win wording is never asserted | low, patched: `play-controller.test.ts` ("says the region is done...") |
| 25 | Blind | no test for a selector that throws once and then succeeds | low, dismissed: the redraw is Preact's, and the throwing path is tested |

**Independent review (`bmad-code-review`, run on PR #109 at a54ffd8), 2026-12-27.** Layers that ran as subagents, not solo: Blind Hunter, Edge Case Hunter, Verification Gap, Acceptance Auditor. Auditor verdict: PASS (no acceptance criterion unmet; the share bar's "colour never the only signal" half was rated vacuous, finding 5). The reviewer also checked that the dispatch change keeps the core pure, that the lockfile changed only for `@axe-core/playwright` and `axe-core` (exact, dev only), and that no `src/data` or `src/sim` file changed. It ran 20 mutants; 14 were killed, and the survivors are findings 3, 4 and 6 (plus M17 and two with no action). Disposition by the resolve agent.

| # | Finding | Disposition |
|---|---|---|
| 1 | boost-ended note never cleared; shows beside the next boost | patched: cleared when a boost starts (`play-controller.ts`); `play-controller.test.ts` "clears the ended note when a new boost starts" |
| 2 | `+£` figure read after the dispatch can exceed what was paid | patched: read before the dispatch; test "shows what the click paid..."; Spec Change Log 1 corrected |
| 3 | Bulk Cash figure only toleranced in e2e; mutant seconds+1 survived | patched: exact e2e figure from the probe's `incomePerSecond`, and an achievement-tier case (Spec Change Log 8); the core-reported amount stays the owner-decision entry |
| 4 | "Not enough Cash yet" tested only at amount 1; Max floor of 1 untested | patched: two `play.test.ts` cases (amount 10 between prices; Max with no Cash names one level) |
| 5 | share-bar AC covered only by 10.1 and axe | patched: `play.test.ts` "the share bar on the play screen", e2e "the share bar value follows the game"; the colour-only half is a checklist entry in the PR |
| 6 | no-redraw and note-survival gaps in the controller tests | patched: four cases in "what survives an unrelated publish" and two in the boost group |
| 7 | `buyAction` and `buyAmount` closures never compared while bulk-buy is locked | patched: e2e "a stored amount of 10 buys one level while bulk-buy is locked" |
| 8 | e2e cap bound `< clicks + 10` far looser than `CLICK_BURST` | patched (tightens a bound): `capped.clicks - after.clicks <= CLICK_BURST + 1` |
| 9 | axe helper dropped incomplete; missing states; message never asserted | patched: incomplete `color-contrast*` fails; scans with click feedback, "Too fast", a counted percent and x10; the message is asserted before the Move on scan; scans wait for the 0.35 s pop to finish (a mid-pop scan reported a transient contrast) |
| 10 | reduced motion for the click feedback untested | patched: e2e "the click feedback animates by default and not when the device asks for reduced motion" |
| 11 | `onShellError ?? noop` and `NO_PLAY` fallback hide a missing wire | patched: `Shell` requires `play`; `App` throws when a running game lacks `play` or `onShellError` (runtime check, not a type: the guard composes props from separate functions); `shell-failure.test.ts` "refuses a running game..." |
| 12 | restating comments | patched: removed or reduced in the files named |
| 13 | `.item-short` comment says dimmed | patched |
| 14 | UK spelling in `play.test.ts` | patched ("labeled", American in code) |
| 15 | hot reload does not dispose the play controller | patched (`main.ts`) |
| 16 | e2e counter loop could stop on natural expiry | patched: waits on `eventsCountered` (new probe field) |
| 17 | hard-coded event names in the e2e | patched: built from `config.events` |
| 18 | no running-state control for the offers, mini-game and import | patched: `shell-failure.test.ts` "draws the offers, the mini-game and the import while the game is running" |
| 19 | Spec Change Log lacks the loaded-won case and the boundary's state | patched: Spec Change Log 6 and 7 |
| 20 | untested `noNext`, generic and `NOT_COUNTED` branches; one wording for three refusals | deferred: owner story 10.6 |
| 21 | counter `<progress>` has no `accent-color`; 1.4.11 unchecked | deferred: owner story 10.6 |
| 22 | `routeShellError` throws if `stop()` throws | patched: the stop's error is reported and the stopped alert still follows; `game-failure.test.ts` "reports a stop that throws..." (an existing test's expectation changed from rethrow) |
| 23 | no browser test forces a store-driven throw | deferred: owner story 10.7 |
| 24 | dismissed items (unknown type in `served()`, duplicate `.boost-panel > p` margin, stale-selector click, changed existing tests, event replaced in one publish) | dismissed as the reviewer triaged them |
| M17 | `bought > 1` mutant has no unit test | patched: `play-controller.test.ts` "names a one-level buy without a count" |
| M15, M9 | percent clamp at 100; `endOfSlice` in Move on | no action (likely equivalent) |

**Found by CI after the patches (integration job, run 52057706484).** The e2e "a Food critic boost shows its multiplier..." failed once: a 30 second boost read "31 seconds left", because `endsAt - time` was 30.000000000000004 and was rounded up. Not a flake: a display bug in the build (`BoostPanel` and `EventPanel`). Patched: `wholeSecondsLeft` (`src/ui/play.ts`); `play.test.ts` "does not count a float error as an extra second" (boost and event), seen failing first. The e2e bound was not moved.
