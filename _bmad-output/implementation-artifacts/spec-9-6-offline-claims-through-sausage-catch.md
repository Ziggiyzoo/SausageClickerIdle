---
title: 'Story 9.6: Offline claims through Sausage Catch'
type: 'feature'
created: '2026-12-25'
baseline_commit: '8915a74714491a7e1af431d1dc36c26879f969e0'
status: 'in-progress'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The welcome-back x2 (Story 6.3) and the before-you-go boost (Story 6.4) take a band from the action, which tests and the debug panel supply, and the release build can dispatch it. Story 9.5 gave the customer route a core-opened session, a score from the host and a band the core resolves; the offline routes are still the stub. Serves FR25, FR26, FR41 and G1 (epics.md, Story 9.6). Balance-affecting (the nightly `mixed` and `longAbsence` bots). WCAG 2.2.1 (no timer on the offers), 2.4.3 (focus returns), 4.1.3 (results and refusals announced politely), 2.1.1 (native buttons).

**Approach:** Replace the two band actions with the customer route's pattern: `startOfflineGame` opens a session for a route (`welcomeBack` or `beforeYouGo`) and draws its seed from the `minigame` stream; the host's `{ gameId, score }` goes to `claimOfflineGame`, which resolves the band itself and pays by the session's route; `endOfflineGame` closes it unpaid. The three routes share `MINIGAME_COOLDOWN` and one open session at a time. The shell gains the two offers with a "Play Sausage Catch" button each. No shipped action, debug control or UI path takes a band.

## Boundaries & Constraints

**Always:**
- A claim needs a core-opened session on its route, the session's `gameId` and a finite score of at least 0; the band is `resolveBand(gameId, score)`. A key named `band` on the action is never read.
- A welcome-back pays `cashEarned * MINIGAME_REWARD_CAP * bandFraction`, as before; a boost stores `{ band, fraction }` and bumps the revision, as before. Both start `MINIGAME_COOLDOWN`, which also blocks a customer's game and the other offline route.
- A welcome-back offer whose `cashEarned` is 0 is refused (`emptyOffer`), at the start and at the claim, with the state unchanged and no cooldown (owner decision OD10).
- At most one session is open across the customer route and both offline routes (`inSession`). A claim therefore never blocks the game that is open (the deferred entry from Story 9.5).
- Closing unfinished, or finished and unclaimed, pays nothing and starts no cooldown. A settle clears the session (the offer it was for is replaced or spent).
- The harness never plays the mini-game: a profile claims through the same actions with the band's `minScore` as the score.
- `SCHEMA_VERSION` stays 4: the session is on a new unsaved `GameState` field; `minigameReadyAt` and `beforeYouGo` are saved as before and keep their shape.

**Never:** a band parameter on any action, a band control in the debug panel, a reward in the host or the game, a new dependency, a change to `.github/workflows/`, to a harness target, to `TOLERANCE` or to the events-cost band.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error Handling |
|----------|--------------|----------|----------------|
| Open x2 | offer unclaimed, Cash > 0, no cooldown, no session | `offlineSession` set, seed from `minigame` stream | N/A |
| Open boost | no boost waiting, no cooldown | session set | N/A |
| Claim x2 | session open, score in band `f` | Cash + earned x CAP x f, offer claimed, cooldown, session cleared | N/A |
| Claim boost | session open, score | `beforeYouGo` = band reached, cooldown, revision + 1 | N/A |
| Empty offer | `cashEarned` 0 | `emptyOffer`, unchanged, no cooldown | message says nothing to claim |
| Cooldown | start or claim before `minigameReadyAt` | `cooldown`, unchanged | message names the wait |
| No offer, taken, boost waiting | start or claim | `noOffer` / `claimed`, unchanged | message names it |
| Another session open | start on any route | `inSession`, unchanged | message names it |
| No session | claim or end with none | `noSession`, unchanged | N/A |
| Client band, bad score or game | claim carrying `band` and no score, a negative or non-finite score, another game | `unknown`, unchanged | N/A |
| Close unfinished | session open, host closed | nothing paid, no cooldown, offer still there | announced |
| Settle while open | absence over the session | session cleared, host closed unpaid | announced |

</frozen-after-approval>

## Code Map

- `src/core/state/apply.ts` -- actions `startOfflineGame`, `claimOfflineGame`, `endOfflineGame` replace `claimWelcomeBack` and `claimBeforeYouGo`; result `emptyOffer`; `startCustomerGame` is `inSession` while an offline session is open. `src/core/state/types.ts`, `state.ts`, `save/payload.ts`, `save/index.ts`, `offline/settle.ts` -- the unsaved `offlineSession`.
- `src/runtime/debug-hooks.ts`, `src/debug/DebugPanel.tsx`, `index.ts`, `src/app/main.ts` -- the claim hooks, the band form and the band list are removed; the probe gains the offer state.
- `src/sim/driver.ts` -- scripted claims through the real actions; a bot with an absence takes a customer's bigger reward only when its cooldown is over before the next absence.
- `src/app/offline-offers-controller.ts`, `src/ui/OfflineOffers.tsx`, `App.tsx`, `src/app/render-guard.ts` -- the two offers and their results.
- Tests: `src/core/offline/offline-games.test.ts`, `src/core/state/claim-by-band.testing.ts` (the one place a test names a band), `src/app/offline-offers-controller.test.ts`, `src/ui/offline-offers.test.ts`, `src/sim/big-customers.test.ts`, `tests/e2e/offline-offers.spec.ts`; the Epic 6 claim tests now claim through a session.
- Docs: architecture 6.3 and 6.4, GDD (D32), `testing.md`, `deferred-work.md`.

## Tasks & Acceptance

**Execution:**
- [x] failing tests first, in their own `test:` commit -- ATDD
- [x] core actions, the unsaved session, the cooldown and exclusivity
- [x] debug hooks and panel without a band; harness through scores
- [x] controller, component, shell wiring, e2e
- [x] docs, deferred entries, schema decision, the harness before and after

**Acceptance Criteria:** the five criteria of Story 9.6 in `epics.md`; the PR carries the mapping to tests.

## Implementation Notes

Built 2026-12-25 on `agent/story/9-6-offline-claims-through-sausage-catch`, stacked on `agent/story/9-5-bigger-customer-rewards-through-the-mini-game` (PR #101, open). Red `test:` commit `5572cab`, feature commit follows it.

- **Schema decision (OD5):** `SCHEMA_VERSION` stays 4. The session is a new unsaved `GameState` field (`offlineSession`), dropped from `SavedState` and set to null on load, like `customer`. The saved fields keep their shape: `minigameReadyAt` (a number) and `beforeYouGo` (`{ band, fraction }`, written by the claim from the band the core resolved). No migration step, no fixture; `v4.json` is untouched.
- **One action trio for both routes, with the route in the start.** The route is a closed pair checked in the core (`unknown` otherwise); it is not a band. The claim pays by the route the session was opened for, so a client cannot claim the boost with an x2 session.
- **Refusal order:** route and game (`unknown`), any session open (`inSession`), then the route's offer: `noOffer`, `claimed`, `emptyOffer` for the x2; `claimed` for a waiting boost; then `cooldown`. The claim repeats the offer checks, so an offer that changed under an open session is refused, not paid.
- **Shared cooldown and the open session (deferred entry, resolved):** there is one session at a time over the three routes, so a boost or x2 claim can never start the cooldown while a customer's game is open, and the finished game's claim cannot be refused by it. Customer Take and Dismiss stay allowed while an offline session is open (they are not a game).
- **Zero offer (OD10):** `emptyOffer` at the start and at the claim. A settle already makes no record for a zero-Cash absence (the earlier resolution), so the core check is the second line.
- **Harness (OD3, OD15):** a profile with `miniGameBand` claims the x2 on return and a customer's bigger reward when the cooldown allows; `beforeYouGoBand` claims the boost as the player leaves. `mixed` takes the bigger customer reward only when `now + MINIGAME_COOLDOWN <= nextAbsenceAt()`, else the free one, so its before-you-go claim is not refused: every absence still reports its boost. `longAbsence` leaves at its first win, a moment the bot cannot foresee, so it takes free rewards until it has left and bigger ones after (owner to confirm; the alternative, waiting for the cooldown before leaving, moves the first-win timing the profile measures).
- **The shipped `active` end-of-run claim (deferred entry, decided):** left to the cooldown, as Story 9.5 found it: `beforeYouGoClaims` is 0 over a full run on all five seeds. A bot that held its bigger rewards back before the end of the window (tried first) moved `active` region 1 by up to 156 s (seed 5: 3,470 s to 3,626 s) and pushed the events cost out of its band (seed 1: 3.4% against 1.5%), which owner decision OD16 does not allow, so the end of the window is not treated as a departure. The claim is still made whenever the cooldown allows it (short runs, and every absence of the two nightly profiles); `before-you-go-claim.test.ts` pins both.
- **Balance:** no config key moved and no retune was needed. The per-PR harness (`idle`, `active`, `baseline`, `activeHeld`, seeds 1 to 5) is byte-identical to the base's, and the golden report `tests/fixtures/reports/phase1.json` does not change (config hash `9e21bd0c3da6535d`, no stage, target, decision count or verdict moved). The nightly `mixed` and `longAbsence` profiles still pass; what moved is in the PR (they take bigger customer rewards, so their end income, Franchise purchases and the events they counter changed).
- **Debug build (AC 4):** the claim hooks, the band select and the Claim and Boost buttons are removed from the panel. An offline Skip still makes an offer, and the shell's own offers play the real game, which is what the e2e tests do. The host check panel (Story 9.3) already opens Sausage Catch.
- **Test helper:** `src/core/state/claim-by-band.testing.ts` plays a band as the harness does (start, then claim with the band's lowest score), so the Epic 6 claim tests keep their bands without an action that takes one. The tests that named a bad band (`great`, `__proto__`) are replaced by bad-score and bad-route tests in `offline-games.test.ts`.
- **Existing tests changed, and why:** `save-property.test.ts` applies with the live generator (a start draws a seed, as `step` requires) and lists `offlineSession` among the dropped fields; `derive.test.ts` lists it as not an input; `customers.test.ts` names the new key and shows Move on keeps it; the runtime-split tests that used the debug claim now open a session through `dispatch`. No target, tolerance, property or e2e assertion was loosened; the debug e2e tests of the removed controls are replaced by `offline-offers.spec.ts`.
- **Failure paths (docs/standards/failure-paths.md):** a host that will not open ends the core session, announces, and rethrows; a session taken away by a settle closes the host unpaid and says so; a core refusal at the claim leaves the session for the host's close to end; bad input is the matrix's `unknown`; stop and restart is not applicable (no new loop).
- **Vacuous criteria:** none. The e2e tests play two real 30 s games (about 30 s each; the soft e2e budget of 90 s was already exceeded by Story 9.5 and is now about 170 s).
- **Accessibility:** native buttons, polite live region for arrival, result and every refusal, no timer, focus to the play area on open and back to the offers region on close, nothing pressed under an open game.

## Spec Change Log

## Review Triage Log

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit`, `npm run test:e2e`, `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`, `npm run sim:nightly`, `make migrate seed integration` -- expected: all pass; the golden report is unchanged.
