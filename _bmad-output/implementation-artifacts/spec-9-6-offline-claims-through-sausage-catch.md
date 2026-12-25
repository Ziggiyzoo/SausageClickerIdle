---
title: 'Story 9.6: Offline claims through Sausage Catch'
type: 'feature'
created: '2026-12-25'
baseline_commit: '8915a74714491a7e1af431d1dc36c26879f969e0'
status: 'in-review'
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

Built 2026-12-25 on `agent/story/9-6-offline-claims-through-sausage-catch`, stacked on `agent/story/9-5-bigger-customer-rewards-through-the-mini-game` (PR #101, open). Red `test:` commit `5572cab`, feature commit `3dfa5e2`, review patches after it.

- **Schema decision (OD5):** `SCHEMA_VERSION` stays 4. The session is a new unsaved `GameState` field (`offlineSession`), dropped from `SavedState` and set to null on load, like `customer`. The saved fields keep their shape: `minigameReadyAt` (a number) and `beforeYouGo` (`{ band, fraction }`, written by the claim from the band the core resolved). No migration step, no fixture; `v4.json` is untouched.
- **One action trio for both routes, with the route in the start.** The route is a closed pair checked in the core (`unknown` otherwise); it is not a band. The claim pays by the route the session was opened for, so a client cannot claim the boost with an x2 session.
- **Refusal order:** route and game (`unknown`), any session open (`inSession`), then the route's offer: `noOffer`, `claimed`, `emptyOffer` for the x2; `claimed` for a waiting boost; then `cooldown`. The claim repeats the offer checks, so an offer that changed under an open session is refused, not paid.
- **Shared cooldown and the open session (deferred entry, resolved):** there is one session at a time over the three routes, so a boost or x2 claim can never start the cooldown while a customer's game is open, and the finished game's claim cannot be refused by it. Customer Take and Dismiss stay allowed while an offline session is open (they are not a game).
- **Zero offer (OD10):** `emptyOffer` at the start and at the claim. A settle already makes no record for a zero-Cash absence (the earlier resolution), so the core check is the second line.
- **Harness (OD3, OD15):** a profile with `miniGameBand` claims the x2 on return and a customer's bigger reward when the cooldown allows; `beforeYouGoBand` claims the boost as the player leaves. `mixed` takes the bigger customer reward only when `now + MINIGAME_COOLDOWN <= nextAbsenceAt()`, else the free one, so its before-you-go claim is not refused: every absence still reports its boost. `longAbsence` leaves at its first win, a moment the bot cannot foresee, so it takes free rewards until it has left and bigger ones after (owner to confirm; the alternative, waiting for the cooldown before leaving, moves the first-win timing the profile measures).
- **The shipped `active` end-of-run claim (deferred entry, decided):** left to the cooldown, as Story 9.5 found it: `beforeYouGoClaims` is 0 over a full run on all five seeds. A bot that held its bigger rewards back before the end of the window (tried first) moved `active` region 1 by up to 156 s (seed 5: 3,470 s to 3,626 s) and pushed the events cost out of its band (seed 1: 3.4% against 1.5%), which owner decision OD16 does not allow, so the end of the window is not treated as a departure. The claim is still made whenever the cooldown allows it (short runs, and every absence of the two nightly profiles); `before-you-go-claim.test.ts` pins both.
- **Balance:** no config key moved and no retune was needed. The per-PR harness (`idle`, `active`, `baseline`, `activeHeld`, seeds 1 to 5) is byte-identical to the base's, and the golden report `tests/fixtures/reports/phase1.json` does not change (config hash `9e21bd0c3da6535d`, no stage, target, decision count or verdict moved). The nightly `mixed` and `longAbsence` profiles still pass; what moved (new (old)): `mixed` end income 1.06 to 2.14 million per second (0.68 to 1.9 million), `longAbsence` 450,000 to 640,000 (74,000 to 290,000); `mixed` completes region 1 on seeds 3 to 5 at 2,280 to 2,352 s (none did before); `longAbsence` completes it at 2,714 to 2,975 s (3,395 to 3,487 s); `mixed`'s Cash earned by its first absence is about 4.6 to 38 million (0.55 to 4.6 million). They take bigger customer rewards, so their end income, Franchise purchases and the events they counter changed. The nightly runs have no bound beyond `no-stall`; bounding them is an input to the post-Epic 9 correct-course (OD16, deferred-work.md).
- **Debug build (AC 4):** the claim hooks, the band select and the Claim and Boost buttons are removed from the panel. An offline Skip still makes an offer, and the shell's own offers play the real game, which is what the e2e tests do. The host check panel (Story 9.3) already opens Sausage Catch.
- **Test helper:** `src/core/state/claim-by-band.testing.ts` plays a band as the harness does (start, then claim with the band's lowest score), so the Epic 6 claim tests keep their bands without an action that takes one. The tests that named a bad band (`great`, `__proto__`) are replaced by bad-score and bad-route tests in `offline-games.test.ts`.
- **Existing tests changed, and why:** `save-property.test.ts` applies with the live generator (a start draws a seed, as `step` requires) and lists `offlineSession` among the dropped fields; `derive.test.ts` lists it as not an input; `customers.test.ts` names the new key and shows Move on keeps it; the runtime-split tests that used the debug claim now open a session through `dispatch`. No target, tolerance, property or e2e assertion was loosened; the debug e2e tests of the removed controls are replaced by `offline-offers.spec.ts`.
- **Settle and the open game (review, narrowed):** only a settle that makes a new welcome-back record clears a welcome-back session; see the Spec Change Log.
- **Failure paths (docs/standards/failure-paths.md):** a host that will not open ends the core session, announces, and rethrows; a session taken away by a settle closes the host unpaid and says so; a core refusal at the claim leaves the session for the host's close to end; bad input is the matrix's `unknown`; stop and restart is not applicable (no new loop).
- **Vacuous criteria:** none. The e2e tests play two real 30 s games (about 30 s each; the soft e2e budget of 90 s was already exceeded by Story 9.5 and is now about 170 s).
- **Accessibility:** native buttons, polite live region for arrival, result and every refusal, no timer, focus to the play area on open and back to the offers region on close, nothing pressed under an open game.

## Spec Change Log

- **2026-12-25, build review (Blind Hunter, finding 1):** the frozen Always line "A settle clears the session" and the matrix row "Settle while open" are narrowed in the build: a settle clears a welcome-back session only when it makes a new welcome-back record (the only case where the game would pay on a different offer); a shorter absence, and any settle with a boost session open, keeps it. Clearing it for every settle closed the player's game and announced "Your offer changed" when nothing had. Applied in `src/core/offline/settle.ts`; tests in `offline-games.test.ts` (three). The frozen text is left as approved. **Owner to confirm** (PR #102 comment; recommended: keep, since the frozen line's own rationale is that the offer is replaced or spent).

- **2026-12-25, independent review and resolve step:** no frozen text changed. The shell now reads out the new offer's figures after "Your offer changed" when a settle replaced it under an open game (review finding 11, WCAG 4.1.3). The e2e paid-ratio upper bound is tighter, not looser (finding 7). Questions the documents could not settle (the settle narrowing, `longAbsence` free until it has left, `active` with no end-of-run claim, the e2e time) are owner-to-confirm items in the PR comment; none changes code now.

## Review Triage Log

**Build's own review (bmad-build step 4), 2026-12-25.** Layers that ran, as independent subagents (general-purpose, Sonnet, high effort): Blind Hunter (17 of the 21 rows below), Edge Case Hunter (3), Verification Gap (3); two findings were reported by two layers, so the layer counts sum to 23 for 21 findings. bmad-build has no Acceptance Auditor layer; the author checked every criterion of Story 9.6 against a named test (the PR table). The independent `bmad-code-review` pass with its four layers is recorded by the review step that follows this build. Five mutants of the patched code were run by the author in a throwaway worktree (claim-paid check, settle always clearing, the customer's refusal text, the open-game pre-check, the top-fraction lookup): all killed.

| # | Layer | Finding | Severity | Truth | Disposition |
|---|-------|---------|----------|-------|-------------|
| 1 | Blind Hunter | A settle closes the game and says "offer changed" even for a short absence that replaced nothing | medium | real | patch: only a settle that makes a new welcome-back record clears a welcome-back session (three tests); Spec Change Log |
| 2 | Blind Hunter, Edge Case Hunter | `claim` takes "session gone" for "paid" and throws a TypeError when a settle landed first (the dispatch catches the clock up) | medium | real | patch: paid is read from the state; otherwise it announces that nothing was paid (3 tests) |
| 3 | Blind Hunter, Edge Case Hunter | No refusal text for an offline session already open; a start would open the host on the other route's session | low | real | patch: a press while a game is open asks for nothing and says so (test); the boost route's customer-game refusal is the same code |
| 4 | Verification Gap | The customer's Play button answers a generic "could not start" when an offline game is open | low | real | patch: "Finish the other Sausage Catch game first." (test) |
| 5 | Verification Gap | The offers' "up to" and "at best" figures depend on `main.ts` wiring no test reads | medium | real | patch: `offerFigures` (largest band fraction) used by `main.ts`, and a test that the shipped core pays what the offers say at the top band |
| 6 | Blind Hunter | The e2e tests assert less than the debug tests they replace (no paid ratio, no boost applied) | medium | real | patch: the ratio by the announced band, and the next absence's credited cap |
| 7 | Blind Hunter | "instead of 50% for 8" drops its unit | low | real | patch (both texts) |
| 8 | Blind Hunter | The save property's scores reach only the lowest band of the tiny config | low | real | patch: 0, 30, 60, 80 reach every band |
| 9 | Blind Hunter | Test names that changed meaning (`apply claimBeforeYouGo`, the Move on key-name check) | low | real | patch: renamed |
| 10 | Blind Hunter | Architecture 6.3 and 6.4 still describe the band actions | low | real | patch: each paragraph points to the Story 9.6 one |
| 11 | Blind Hunter | `bands.at(-1)` assumes the table is ordered | low | real | patch: the largest fraction |
| 12 | Blind Hunter | The client-supplied score has no bound | medium | real | deferred: an existing owner-decision entry (the customer route), extended with an entry for the offline routes (owner decision) |
| 13 | Blind Hunter | The e2e suite is about 170 s | low | real | deferred (unassigned) |
| 14 | Blind Hunter | The before-you-go offer is drawn from the first second; Play buttons always enabled | low | real | deferred (epic 10) |
| 15 | Blind Hunter | Two "owner to confirm" items filed as `resolved:` | low | real | not patched: both entries keep their `owner: story 9.6` line and say "Owner to confirm"; a new owner-decision entry records the open question |
| 16 | Blind Hunter | AC 5 has no labelled test; the spec's status and the Triage Log are not yet filled | low | real | the PR table maps AC 5; the log and the status sync are this step |
| 17 | Blind Hunter | `mixed makes every before-you-go claim` uses `>=`; the welcome-claim spy checks the first two actions | none | false positive | each absence's `boostBand` is asserted, so a missing claim fails; the third action is the refused end-of-run claim (commented) |
| 18 | Blind Hunter | The test helper's "only in tests" is only a comment | none | false positive | it is a `.testing.ts` file nothing in `src` outside tests imports; the same convention as `held.testing.ts` |
| 19 | Blind Hunter | `focusRegion` finds its section by an aria-label string | low | real | dismissed: the customer controller does the same; the e2e checks focus |
| 20 | Edge Case Hunter | The Play button is drawn under the open game once a paid claim clears the session | none | false positive | the host closes in the same turn the claim handler returns (`minigame-controller`), so no redraw shows the buttons under it |
| 21 | Verification Gap | The driver's `endOfflineGame` after a refused claim is unreachable | none | false positive | the start succeeded in the same instant; kept as the customer route's twin guard |

**Independent review (`bmad-code-review`), 2026-12-25.** Layers that ran, as independent subagents (general-purpose, Sonnet, high effort): Blind Hunter (14 findings), Edge Case Hunter (about 15), Verification Gap, and Acceptance Auditor. Auditor verdict: **PASS WITH FINDINGS**. The reviewer ran 18 mutants of the build: all killed. It verified that only eight `*.test.ts` files import `claim-by-band.testing.ts`, that no harness action names a band, that `offlineSession` is dropped from `SavedState` and null on load, that `SCHEMA_VERSION` 4 is stated, that the per-PR harness is byte-identical to `phase1.json`, that the active end-of-run claim is 0, that the nightly passes, and that the settle narrowing is acceptable. No finding changes game behaviour. The findings were merged and numbered by the reviewer; the Blind Hunter, Edge Case Hunter and Verification Gap layers are not split further in its report. The RESOLVE & FIX step applied the patches test-first, each new test checked by a mutant run against the committed state (all killed).

| # | Sev | Finding | Disposition |
|---|-----|---------|-------------|
| 1 | medium | The independent pass was not recorded in this log; the build review's counts did not match its table | patch: this section; the build review's header reconciled and its Verdict column split into severity and truth |
| 2 | medium | `testing.md` and the Balance bullet give the old nightly figure first | patch: "new (old)" order, region-1 completion and first-absence Cash added |
| 3 | medium | The PR body lacks the nightly movements and the three owner-to-confirm items | patch: in the PR body and the PR comment; the settle narrowing is marked owner to confirm in the Spec Change Log |
| 4 | low | Architecture 6.8 and 13.4 imply only three profiles take the bigger customer reward; GDD D16 silent on the open session | patch: `bigRewardAllowed` policy in 6.8 and 13.4; D16 says Move on keeps an open offline session |
| 5 | low | The OD10 deferred entry has two `resolved:` lines; two entries marked resolved end in "Owner to confirm" | patch: merged into one line; the other two say "pending owner decision" and point to the owner-decision entry |
| 6 | low | `welcome-claim.test.ts` asserts only the first two actions, so a stray claim passes | patch: the whole list is asserted (mutant: an extra claim in the driver, killed); the vacuous `not.toContain('band')` loop dropped |
| 7 | low | The e2e paid-ratio window's upper bound was 0.01 looser than the debug test it replaced | patch: upper bound tightened to +0.04 (lower stays at -0.01); never widened |
| 8 | low | No test that bad input is `unknown` before any offer refusal, or for `__proto__`/`toString`, or the claim-time `noOffer` | patch: three tests in `offline-games.test.ts` (mutants: unknown check after the offer check, claim without the offer check, claim with the offer check first: killed) |
| 9 | low | "Never saved" checked key absence only | patch: encode, decode, assert the payload key is absent and the loaded state's session is null (mutants: serialize the field, decode a session: killed) |
| 10 | low | A vacuous cooldown comparison, an in-test `SCHEMA_VERSION` assertion, an incomplete refusal test, a misnamed determinism test | patch: removed, removed, completed (the claimed state is unchanged too), renamed |
| 11 | low | A settle that replaces the offer under an open game closes it, but the new offer's figures are never announced (WCAG 4.1.3) | patch: the announcement is "changed" plus the new offer's text when the offer is new; two tests (mutants: always CHANGED, always append: killed) |
| 12 | low | The `Action` doc says `inSession` only when "one is open" for the customer start, which also refuses while an offline session is open | patch: the doc says any session |
| 13 | low | Restating comments in the controller and `apply.ts`; a wrong comment on `claiming` | patch: removed or corrected |
| 14 | low | `claim-by-band.testing.ts` is kept out of `src` by convention only | deferred: epic 10 (a lint rule or marker) |
| 15 | low | After a refused start, focus can fall to the body and an identical refusal is not re-announced | deferred: epic 10 |
| 16 | low | `play`'s catch branch can close an unrelated host session (debug only) | deferred: epic 10 |
| 17 | low | A boost session left open across a settle is claimed later, for the next absence; the text does not say so | deferred: epic 10 (the behaviour matches the GDD) |
| 18 | low | `normalizeLoaded` does not reset `offlineSession`; `!== null` guards treat undefined as open | dismissed: `decode` resets it first, so it is unreachable |
| 19 | low | The e2e suite takes 2.8 minutes against a 90 s budget, with no record | patch: the measured time is in `testing.md`; the game-length scale stays deferred (unassigned) |
| 20 | low | `Math.max(...[])` in `offerFigures`, a third route literal, the triple announcement, the client-supplied score, the driver's untested defensive branch | dismissed: each unreachable, cosmetic, owned by Epic 10, or an existing owner-decision entry |

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit`, `npm run test:e2e`, `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`, `npm run sim:nightly`, `make migrate seed integration` -- expected: all pass; the golden report is unchanged.
