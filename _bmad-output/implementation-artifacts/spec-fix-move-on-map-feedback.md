---
title: 'Show the next stall as ready and clear old cart messages on Move on'
type: 'bugfix'
created: '2027-01-01'
status: 'in-progress'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '578f58c3d32d8dd2d7491ff184c4f7484cf16659'
context:
  - '{project-root}/docs/standards/accessibility-web.md'
  - '{project-root}/docs/standards/failure-paths.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

Issue #150 is a third-party report verified against the Phase 1 source. A won cart offers Move on while the Map labels its destination Locked (AC1–AC2). A successful move currently carries the last sale and equipment purchase into the new cart (AC3). The fix serves G1, FR12 and FR21 under OD5.

## Boundaries & Constraints

- Read the existing win, slice and region state through one UI eligibility rule. The player still chooses when to move and D17 still leaves the player at the region's last stall (AC1, AC2, AC5, AC6).
- Feedback is session-only. `SCHEMA_VERSION` stays at 4 because payload fields, permitted values and ranges are unchanged. The contribution of a conquest, including Float in the Till, uses the existing core and checkpoint (AC6).
- The golden balance report is unchanged (OD1, AC6). The fix covers one Phase 1 departure and has no sprint-status key.

**Owner-to-confirm defaults (OD5 and OD9)**

- Use “Next: ready to move on” for the eligible destination (AC1–AC2).
- Cart feedback covers the sale or ignored click, equipment purchase or refusal, and Upgrades refusals that concern the departing cart's Cash or purchase attempt. Keep dividend and Night Shift receipts and cap notices because their levels survive. Keep Shares and Franchise notes and general buy-amount copy. Apply the same scope to each note's counterpart in the Play messages channel (AC3–AC4).

</frozen-after-approval>

## Code Map

- `src/ui/LocationStatus.tsx` `LocationStatus` checks win, `!endOfSlice` and the named next location. `src/ui/MapTab.tsx` `stateOf` labels every future row Locked and independently describes current-row readiness. `src/ui/play.ts` `wonNote` also checks for a next location. No exported core eligibility predicate exists. Put a pure destination selector beside `wonNote`, then reuse it in both components and win copy. Preserve current-row wording for eligible wins and both existing final-stall descriptions.
- `src/core/state/moveon.ts` `createMoveOn` refuses `notWon` and `noNext`; an invalid region still throws `StateError`. It resets the local cart and appends the conquest, while Shares, Franchise, dividend levels and `dimensionScope.nightShift` survive. Keep this reducer, its entitlement context and autosave intact. The UI selector retains its existing end-of-slice guard.
- `src/app/play-controller.ts` `onMoveOn`, `store.subscribe` and `createChannel.clear` in `src/app/channel.ts`. `Runtime.dispatch` synchronously publishes the new snapshot before returning. Coordinate the handler and subscriber so a handled move publishes its arrival note only after `ok` and feedback cleanup. Keep the observed-arrival path for other snapshot changes and keep the separate event, boost and achievement channels. Reuse the existing `focusStatus` callback.
- `createCustomerController` can retain a Bulk order reward announcement when the customer is already gone. This is a customer reward, outside the cart sale and purchase boundary. `createOfflineOffersController` reports welcome-back rewards and before-you-go offers, which carry across a move. Food critic boost copy is in `createPlayController`; the current transition already announces the boost ending. Record the lingering customer receipt under the #144 part 2 follow-up in the build, with this spec as `source_spec` and `owner: owner decision`. Keep the controller changes scoped to cart transactions.

## Tasks & Acceptance

**Execution in dependency order**

- [x] T1 `src/ui/tab-panels.test.ts` — add “offers only the next stall on Map when Location status offers Move on” and “shows the same destination from a fresh won store”. Capture the readiness assertion failing before production edits. Reuse “does not say a won last location is ready to move on, because the core never leaves it” and `src/ui/play.test.ts` “has no Move on button at the region's last location, where Move on never leaves” and “states a loaded win of the last location without a Move on to press” (AC1, AC2, AC5).
- [x] T2 `src/app/play-controller.test.ts` — add “clears departing sale and purchase feedback before announcing arrival”, “keeps notes for progress that carries over” and parameterised “keeps feedback when Move on returns %s” for `notWon` and `noNext`. Use a synchronous store publish inside the successful dispatch double, assert the old sale and purchase are present first, and inspect the first redraw that contains arrival. Exercise both Upgrades actions on both sides of the note boundary and verify the source of the live action text. See cleanup fail before production edits (AC3, AC4).
- [x] T3 `tests/e2e/play.spec.ts` — add “shows the next stall as ready and clears the departing cart's feedback”. Exercise pre-win Map, live win, save via the existing `pagehide` checkpoint and reload. Then produce a counted sale and an actual equipment purchase and see both before keyboard Move on. Assert Map rows and feedback after the action. Use existing save, win and live-region helpers, with enough Cash for an item below its cap. Reuse “shows Move on only after the win, and nothing advances until it is pressed” (AC1–AC4).
- [x] T4 `src/app/autosave.test.ts` — add “reopens a Move on checkpoint with one conquest and one Float in the Till grant”. Extend coverage next to “saves the won state to backup 1 and current before Move on applies, then the new location to current”, which checks the saved locations and pre-move win. Use the real checkpoint and reader at unchanged fake time. Seed a won first cart with Float level one and a destination that stays unwon. Reopen current, verify the single exact record and starting Cash plus the one grant, retry Move on from the loaded snapshot and check `notWon` and identical conquest, Cash, Shares and levels (AC6).
- [x] T5 `src/ui/play.ts` — export the shared destination selector; use it for `wonNote` without seeding a loaded win into the live region (T1 and T3 tests; AC1, AC2, AC5).
- [x] T6 `src/ui/LocationStatus.tsx` — use that selector for the button's destination and reuse its existing focusable status region (T1 and T3 tests plus the existing final-stall tests; AC1, AC2, AC4, AC5).
- [x] T7 `src/ui/MapTab.tsx` — use the same selector for the next row and the current-row readiness text, and retain Won, Current and final-stall wording (T1 and T3 tests; AC1–AC3, AC5).
- [x] T8 `src/app/play-controller.ts` — clear cart feedback after `ok`, before setting arrival copy. Identify the source of shared action text and any local Upgrades refusal, so clearing it can leave persistent receipts in place. Refusals only update Location status, and the successful focus return follows redraw (T2 and T3 tests; AC3–AC4).
- [x] T9 `_bmad-output/planning-artifacts/game-architecture.md` — update the Story 10.2 and 10.3 descriptions for the shared Map state and feedback boundary. Check the wording against T1–T4 in the PR (AC1–AC6).
- [x] T10 `_bmad-output/implementation-artifacts/deferred-work.md` — add the customer receipt follow-up from the Code Map. The scan found no existing entry for this fix to mark `resolved:`. Leave the already-resolved final Map wording, loaded win copy, Move on refusal wording and tab live-region entries closed. Leave open entries on Night Shift pricing (#143), overlapping touch, simulator timing, Phase 2 progression and prior accessibility/performance passes with their owners because each covers separate behaviour. General message lifetime (#144 part 2) remains open (T2 and T3 establish the location-only scope for AC3–AC4).

**Acceptance criteria and evidence**

- AC1 — Given the first cart before its win, when viewing Map and Location status, then all future rows are Locked and Move on is absent. When it is won, exactly the immediate next row says “Next: ready to move on” and the offered button names that same stall. All other future rows stay Locked. The same selector drives both (T1 and T3).
- AC2 — Given a saved won cart, when a fresh store with empty live notes is displayed and when the browser reloads that won save, then the destination, other Locked rows and Move on offer match the live win. The loaded win remains plain text with the Location status live region initially empty (T1 and T3).
- AC3 — Given a cart with a counted sale, equipment purchase feedback and local Upgrades refusals, when Move on applies, then Map marks the departed row Won and the destination Current. Sale feedback, local equipment action text and local Upgrades refusal text disappear before the first arrival note. Applicable carried-over purchase notes remain (T2 and T3).
- AC4 — Given feedback already present, when Move on returns `notWon` or `noNext`, then the sale, purchase and tab notes survive and focus is left in place, with the existing refusal said. When it returns `ok`, focus lands on Location status and the polite live region still says the existing arrival text naming the new location and rival (T2, T3 and the existing Playwright focus/arrival case).
- AC5 — Given the won last stall of the region, when displayed live or loaded, then there is no destination button or ready row, and the Map says the region is complete for an ended slice (T1's named final-stall tests and `tests/e2e/end-of-slice.spec.ts` “the achievement unlocks first, then the end-of-slice dialog follows and says what the slice leaves”).
- AC6 — Given a first conquest and earned entitlements, when the post-move save is reopened, then the departed location has one conquest and starting Cash includes the Float benefit once. Existing reset, checkpoint and entitlement rules hold (T4, `src/core/rival/win.test.ts` “resets Cash, items and Grill Master”, and `src/core/state/franchise.test.ts` “adds the configured minutes of previous income per level to START_CASH” and “survive Move on, and Shares and Shares earned are untouched by it”). The existing “matches a fresh report of every seed in fields, target rows and config hash, so it is regenerated when balance changes” in `tests/make/ci-files.test.ts` continues to pass.

## Implementation Notes

- Built in the spec's task order: T1, T5 to T7 (selector `moveOnDestination` in `src/ui/play.ts`, used by `LocationStatus`, `MapTab` and `wonNote`), T2 and T8 (`onMoveOn` in `src/app/play-controller.ts` clears cart-scoped feedback after `ok`, then announces arrival; the subscriber skips arrival while `handlingMoveOn`), T3 (Playwright), T4 (`src/app/autosave.test.ts`), T9 and T10 (docs).
- Each feedback note carries a scope (`cart` or `persistent`). A dividend or Night Shift refusal (`insufficient`, or any result other than `ok` and `maxed`) is `cart`; its receipt and cap note are `persistent`.
- No change to `src/core`, the save payload or balance. `SCHEMA_VERSION` stays at 4. The golden balance report is unchanged.
- Owner to confirm: the wording "Next: ready to move on" (OD5) and the feedback boundary in Boundaries & Constraints.
- Follow-up recorded in `deferred-work.md` (`owner: owner decision`): a Bulk order's receipt can outlive its customer and survives a move (#144 part 2).
- `moveOnDestination` follows the core's eligibility rule (a next location exists), so it no longer hides a next location with an empty name; config validation of empty names is deferred (`owner: unassigned`).
- Vacuity check of the acceptance criteria: the e2e case covers a counted sale's visual feedback and an equipment purchase with its announcement, not an announced sale, an ignored click or an Upgrades refusal. The Upgrades refusal clean-up (AC3) and the `notWon` and `noNext` survival (AC4) are covered by the controller unit tests only, not in the browser.

## Spec Change Log

## Review Triage Log

- Build review: not run. Owner instruction (2026-12-31): no review during the story; the independent bmad-code-review pass is the story's review. No reviewer layers ran (Blind Hunter, Edge Case Hunter, Verification Gap and Acceptance Auditor: none), so there are no findings to list.
- Independent bmad-code-review pass (Sonnet, high effort, 2027-01-01): all four layers ran as subagents: Blind Hunter (11 findings), Edge Case Hunter, Verification Gap (4 unit mutants, all failed the unit tests; the clean-up block removed fails the e2e case) and Acceptance Auditor. Auditor verdict: PASS WITH FINDINGS; AC1 to AC6 and OD5 are implemented and tested, with no violation of a binding constraint. Findings and dispositions:
  1. Low, patched (7cfe273 test, 6d105a4 fix): the subscriber's synchronous redraw inside `dispatch` drew the departing sale and purchase with no arrival note when Move on ended an event or boost. It is skipped while `onMoveOn` handles the dispatch, because `onMoveOn` always redraws.
  2. Low, patched (d71b301 test, 98d1022 fix): `MapTab` `stateOf` compared location object identity; it now compares `i === location + 1 && next !== undefined`, tested with a config that returns cloned locations.
  3. Low, patched (5a64ebd): the D17 comment deleted from `LocationStatus.tsx` is restored beside `moveOnDestination`.
  4. Low, patched (5a64ebd): comments for `FeedbackScope`, `actionScope` and `sayUpgrade` state the scope rule.
  5. Low, patched (fb07cd5): the e2e comment no longer says a counted sale has live text; the saved win is read as structured JSON, not a substring. The announced sale and ignored-click notes are covered by unit tests only, and the PR says so.
  6. Low, patched (6315ddf): the reopen test reads the Float in the Till cost from `core.config.franchise`.
  7. Low, patched and deferred (d71b301, 98d1022; deferred-work.md, `owner: unassigned`): `moveOnDestination` now returns the next location whenever the core would allow the move (OD5), whatever its name, with a direct unit test for the empty name, the last stall, not won and `endOfSlice`. Rejecting empty names in config validation is deferred.
  8. Low, patched (this log): the triage log records both reviews.
  Dismissed: no direct `moveOnDestination` or `wonNote` test (folded into 7); no `seq` contract test (covered by `src/app/channel.test.ts`, confirmed by Verification Gap); empty Spec Change Log (no frozen claim turned out false, and the unit-only coverage is disclosed); `noNext` refusal test not asserting focus (it asserts `focusStatus` is not called); listing every note that outlives the cart (the deferral is honest); e2e buying Grill Master rather than an equipment row (both use `buy()` with scope `cart`, and unit cases cover an equipment row).
  Owner-to-confirm: the wording "Next: ready to move on" and the feedback boundary (OD5, OD9).

## Design Notes

The footprint is four production UI/app files, four test files and the build documentation. The new selector is internal to the UI. The plan introduces no migration or deployment and makes no new persistence write.

For the subscriber failure checklist, reuse `src/app/runtime.test.ts` “stops notifying after unsubscribe and reports a throwing subscriber without starving the others” and “dispatch does not throw when a subscriber throws, because the action was applied”. Stepping, restart, time and input contracts remain with runtime/core. The runtime tests “does not publish or deliver the events of the earlier ticks of the failed pass”, “dispatch on a stopped runtime steps to now, applies, and schedules no wake-up”, “tells listeners when a bad clock reading halts the runtime, and not for an ordinary stop” and “dispatch steps until pending is 0 before it applies the action” cover these paths. No new input or validation surface is introduced.

## Verification

- See T1 and T2 fail on the reported assertions before production changes. Run the named unit and Playwright cases through the normal entry points.
- Before pushes run `scripts/toolchain-check.sh` and `make lint unit`. FINISH runs `npm run test:e2e` and `make integration`; stop on golden drift per OD1.
- For accessibility, Map state is text (WCAG 1.4.1), the keyboard action hands off focus (2.1.1, 2.4.3) and the arrival uses the existing polite region (4.1.3). T1–T3 check those browser and component outcomes. Complete the web accessibility checklist in the PR.
