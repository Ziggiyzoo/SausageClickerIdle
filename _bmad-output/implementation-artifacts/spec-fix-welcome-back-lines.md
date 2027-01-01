---
title: 'Show welcome-back spend and rival-event lines only when they apply'
type: 'bugfix'
created: '2027-01-01'
status: 'in-progress'
baseline_commit: '87b36ea0da97def82ca10a795528dd5cfb5ea159'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/.orchestrator/common.md'
  - '{project-root}/docs/standards/accessibility-web.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-fix-shares-only-return.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem.** The Shares-only notice always points to the Shares tab, even with no displayed Shares to spend. The Cash record never offers that hint. Both use a fixed rival-event disclaimer, which tells the player neither whether an event ran nor what it did.

**Approach.** Follow the owner's OD10 decision on PR #164 review item 8 (follow-up to issue #152). Use the current formatted Shares balance for the spend line and the formatted Shares earned for notice eligibility. Report the specific rival event dropped by settlement and its measured effects. Pin the share-loss invariant for qualifying absences. Serves G1, FR25 and UX-DR7 (AC1–AC6).

## Boundaries & Constraints

- Both surfaces show and announce “Spend your Shares on Franchise upgrades in the Shares tab.” exactly when the current player's Shares balance formatted by the dialog's `formatCash` is other than “0”. A Shares-only notice displays and announces only if its Shares earned also format to something other than “0”. A Cash record keeps its ordinary Cash line and eligibility (AC1–AC2).
- Remove the fixed rival-event disclaimer from both surfaces. The summary identifies the event active at departure when settlement drops it, including both targets, or stores null when there was no event to drop. The separate event line names the event and describes its signed departure market-share effect and, for a `yours` event that changed the credit, its signed percentage effect on Cash earned versus the same absence without the event. The regular share comparison excludes the event on both sides (AC3–AC4).
- A qualifying absence with a fall in the regular share figures earns Cash under shipped settings. The test uses fixture config, a positive effective offline rate, positive credited time and strictly positive event multipliers, so any positive income yields Cash even if the event covers all credited time (AC5).
- Keep the non-modal keyboard and live-region behaviour, offer and cooldown rules, and single settlement (AC2, AC6). `SCHEMA_VERSION` stays **4**. `SavedState` omits `welcomeBack` and `activeEvent`, and the notice is controller state. The new field belongs to the unsaved summary. Cash and Shares credit arithmetic and balance config are preserved. The golden balance report is unchanged (OD1, AC7). No sprint-status key.

## I/O & Edge-Case Matrix

| Given | Result | Tests |
|---|---|---|
| Current Shares are 0, 0.009 or 0.02 | Spend line absent, absent or present respectively, in the list and the arrival announcement of either surface | T1, T3, T6 |
| Shares-only credit of 0.009 with a spendable existing balance | No notice or arrival announcement | T1 |
| Qualifying return with no event, a `yours` event or a `rival` event | No event line, a named line with Cash and share effects when Cash changed, or a named line with share effect only | T1–T3 |
| Nonzero event effect whose display would read zero | Signed “<0.01” magnitude. Exact zero share effect reads “0” points | T1 |
| Zero-duration settle with an active event | No drop and no event settled in the summary | T2 |

</frozen-after-approval>

## Code Map

- `src/core/state/types.ts` defines `OfflineSummary`. In `src/core/offline/settle.ts`, `createSettle` adds nullable `departureEvent` with config ID and name, actual share at departure and signed Cash percentage or null. Use `rival.share(state, ctx)` for actual share, `rival.share(quiet, ctx)` for the reference and the existing `shareAfter` for return. `derive` supplies `incomeBeforeBoost` to `rival.share` and `incomeBeforeEvents` to settlement. In the Cash comparison, income and rate cancel, so take the multiplier's change times the share of credited seconds affected by the event, using the same cap and spent boost as the credit. Omit the Cash clause for a zero baseline, an unchanged multiplier, no applicable segment or a non-finite result. Only the summary receives the extra figures. The shipped event durations are 20, 30 and 40 s (`src/data/events.ts`), below the shipped 60 s welcome-back minimum.
- `src/app/offline-offers-controller.ts`, `summaryLines`, `noticeProps`, `noticeText`, `showNotice`, `dialog` and `welcome`: reuse the injected `formatCash` from `main.ts` and the rounded percent figures used for the regular share gap. Filter tiny earnings at notice intake, ahead of both holding and announcing the notice. Keep the runtime's positive-Shares and zero-Cash gate in `src/runtime/step-loop.ts` (`awayNotice`). Use the same optional lines for props and arrival text, keeping the notice without the ordinary Cash earned line. Reuse the components in `src/ui/WelcomeBack.tsx` and their list and Close handling.
- `src/core/save/payload.ts`, `SavedState`: confirms the exclusions. `src/core/config/schema.ts`, `OFFLINE_RATE: prob` accepts 0, while `EventSchema.multiplier` requires a positive value. `src/core/rival/rival.ts`, `shareOf`: zero player income yields 0 share, so it cannot fall. Positive income with positive effective rate and segment yields positive offline Cash.

## Tasks & Acceptance

**Execution**

1. [x] **T1** `src/app/offline-offers-controller.test.ts` (AC1–AC4, AC6). Add and run the red reproductions first: “gates visible and spoken spend guidance on the current Shares balance” (both surfaces × 0, 0.009, 0.02, using the real formatter and earnings distinct from balance), “suppresses a Shares-only credit that formats to zero” (boot, live and while a record is held, and keep a Cash return with tiny Shares), “omits event copy if no event ran”, and “names the event and speaks only the applicable signed effects” (both targets, both surfaces as applicable, positive, negative, true zero and signed sub-hundredth effects). Exercise a balance crossing the display threshold while an arrival is still visible and at the hand-off from an older record. Keep the one-arrival announcement and no-ordinary-Cash-line notice checks.
2. [x] **T2** `src/core/offline/settle.test.ts` (AC3, AC5, AC7). Add “records the departure event and its counterfactual effects” for each target, no event and zero time. Compare id/name and actual departure share with the fixture config and live share, quiet departure/return shares with the no-event settle, and the Cash effect against a settle with the event cleared. Include capped/boosted credit and a zero baseline control, and compare Shares and the actual credited Cash to existing arithmetic. Run the new summary cases red. Add “a fall in share during a qualifying absence implies positive Cash” with deterministic generation or an explicit seed and `tinyConfig()`, varying tray count (including empty), prior records, rival age, credited/capped durations and event target/remaining time. Assert the cases include an actual share loss and an empty state with no Cash, so the implication cannot pass vacuously. This invariant is expected to pass on the baseline.
3. [x] **T3** `tests/e2e/welcome-back.spec.ts` (AC1, AC4, AC6). Extend “opens when the game starts…” to verify the Cash dialog's spend line and polite status with a spendable balance. Add “names the running rival event on a live return” by advancing to the scheduled event with the existing e2e probe and Debug panel full Skip, then using the panel's Offline Skip for a qualifying absence in the same session. Assert the event was active at departure, check its name and signed share effect in the dialog's list and polite status, and verify dialog focus, keyboard dismissal and focus return. Use the existing keyboard, axe and reflow coverage for both surfaces. Run the new spend and event assertions red before T4–T5.
4. [x] **T4** `src/core/state/types.ts` and `src/core/offline/settle.ts` (AC3, AC5, AC7, T2). Add and populate the summary field in both return paths using the recorded segment arithmetic. Use the departure event's config name and the actual running multiplier, which already reflects any mitigation. Keep the summary frozen and record identity intact.
5. [x] **T5** `src/app/offline-offers-controller.ts` (AC1–AC4, AC6, T1, T3, T6). Share the conditional spend and event text between each visible list and its arrival announcement. Use the current balance when rendering and announcing. If the balance crosses the threshold, update the displayed lines and any arrival text still in the status, preserving unrelated status messages. Apply the notice eligibility rule before either display or speech. Use the implementation copy recorded under Decisions for implementation.
6. [x] **T6** `src/ui/welcome-back.test.ts` (AC1, AC4, AC6). Add “renders the supplied optional lines as list items” for both dialog components, with spend/event text present and absent in the supplied props. Keep existing list, focus and keyboard assertions.
7. [x] **T7** `_bmad-output/planning-artifacts/game-architecture.md` (AC1–AC4, AC7, T1–T2, T3). Update §7.1's wake-up row, §7.3's record and Shares-only line lists (around lines 397–399) and §8.1's settlement summary (around lines 433–435).
8. [x] **T8** `_bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/gdd.md` (AC1–AC4, T1–T2, T3). Update “Welcome-back and end-of-slice screens as built” (around line 255) and “Offline” return-screen text (around lines 335–336).
9. [x] **T9** `_bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/decision-log.md` and `_bmad-output/planning-artifacts/epics.md` (AC1–AC5, T1–T2, T3). Record the OD10 follow-up to D60. Keep the UX-DR7 goal and update Story 6.3's notice qualification and Story 10.5's record/notice lines to match it. These are the UX passages that describe the return screen.
10. [x] **T10** `_bmad-output/implementation-artifacts/deferred-work.md` (AC4–AC5, T1–T2). Add `resolved:` lines naming this PR to “An absence in which the player's market share falls but that earns no Cash and no Shares…” under “Deferred from: fix/shares-only-return”, and to the remaining spend line and rival-event disclaimer parts of “Wording of the Shares-only notice…” under “Deferred from: code review of spec-fix-shares-only-return.md”.

**Acceptance criteria**

- **AC1** Given either return surface, when it renders or announces arrival, then the exact spend line is included if its current balance formats to a nonzero display. T1, T3, T6.
- **AC2** Given a qualifying Shares-only absence, when earned Shares format to “0”, then the controller neither shows nor announces its notice. Given displayed Shares earnings, the notice remains informational and unsaved. A qualifying Cash record keeps its eligibility even if its Shares format to “0”. T1 and the existing Shares-only keyboard, reload and no-record tests in T3.
- **AC3** Given a dropped departure event, when the core settles, then the summary records its identity, event-on departure share and Cash effect against the identical event-off absence, retaining the event-free comparison. Given no dropped event, then the field is null. T2.
- **AC4** Given either return surface, when rendered or announced, then the fixed disclaimer is absent. A recorded event gets one named line with its signed effects as in the matrix and the market-share difference from the printed departure figures. T1, T2, T3, T6.
- **AC5** Given generated qualifying absences in the positive-rate fixture, when `shareAfter < shareBefore`, then `cashEarned > 0`. T2.
- **AC6** Given the dialog or notice, when encountered by keyboard, then the named dialog and optional lines are readable, the polite status carries the same optional lines, and existing focus, Close and Escape behaviour holds (WCAG 2.1.2, 2.4.3, 4.1.3). T1, T3, T6.
- **AC7** Given existing saves and the same settlement inputs, when the fix is applied, then the saved schema, credited amounts, and golden comparison remain as before. T2, existing save and golden tests in `make lint unit`.

## Decisions for implementation (OD9, owner to confirm)

1. Proposed line: “Rival event when you left: <name>, which ended while you were away. Cash earned: <signed x>%. Market share when you left: <signed y> points, not counted in the figures above.” Omit the Cash sentence when inapplicable. Use `+` and `−` (U+2212), at most two decimals, and a signed `<0.01` for a nonzero effect that displays as zero. If the two printed departure shares are equal but the raw figures differ, take the tiny effect’s sign from the raw difference. Use unsigned “0 points” for exact zero. Reuse the visible copy in the polite arrival announcement.
2. The schema permits `OFFLINE_RATE = 0`. With no offsetting bonus and positive income, a growing rival can lower share without paying Cash. OD10's conclusion and deferred closure are scoped to shipped settings (base rate 0.5, positive multipliers). Keep the schema and record rules as shipped.
3. A tiny incoming summary is ignored as a notice, so it leaves a previously eligible notice alone. This is the intake filter's default and does not affect credited Shares.

## Pinned test changes

| Existing pin | Before | After and reason |
|---|---|---|
| `settle.test.ts`, summary shape | “carries the ten fields (boostSharesEarned joined in Story 10.5), and the Big ones decode” with an exact ten-key set | “carries the eleven fields, and the Big ones decode” with an exact eleven-key set and null `departureEvent`. The shorter name reflects the current shape. |
| `settle.test.ts`, zero-duration summary | Running event, zero absence, no assertion on event metadata | Same input with a null `departureEvent` assertion, since zero duration does not drop the event. |
| `offline-offers-controller.test.ts`, record “names the time away…” | 62% → 58% share sentence ends in “A rival event that was running is not counted in either figure.” | Same share sentence through “pulled ahead by 4 points.” with no event or spend line for zero balance |
| `offline-offers-controller.test.ts`, `NOTICE_LINES` | 0% → 0% ends in the same disclaimer plus an unconditional spend line | Same share sentence through “the rival did not pull ahead.” and the same spend text for a positive balance |
| `offline-offers-controller.test.ts`, `Patch` and `snapshot` | `Patch` omitted `shares` and the snapshot had no balance | Include `shares` in `Patch` and default the snapshot to `shares: ZERO` so balance and credit can vary independently. |
| `offline-offers-controller.test.ts`, `summary`, `offer` and `detailed` | Each override used `Record<string, unknown>`; `summary` had an inferred return type and lacked `departureEvent` | Each override uses `Partial<OfflineSummary>`; `summary` declares `OfflineSummary` and adds `departureEvent: null` as its event-free default, including the fixture repair in `c8e176e`. |
| `offline-offers-controller.test.ts`, `sharesOnly` | Suites used a local Shares-only helper with `Record<string, unknown>` overrides and a cast to `OfflineSummary` | Hoist it for reuse, accept `Partial<OfflineSummary>` and remove the cast. The two-hour and 97.2 Shares credit inputs stay the same. |
| `offline-offers-controller.test.ts`, `setup` and six existing notice fixtures | Numeric-string formatter fixed in `setup`; the list, tab-name, startup, live arrival, hand-off and claimed-record cases had no explicit Shares balance | Make the formatter injectable with the same default and use the real named formatter in new cases. Set the balance to 97.2 in the six existing cases to keep asserting the spend line where funds are available. Hoist the expected spend text so the replacement test shares it. |
| `end-of-slice.test.ts`, held welcome-back fixture | No event field | Add `departureEvent: null` in `c8e176e` to match the typed summary, with the same render expectation. |
| `welcome-back.spec.ts`, `Probe`, `SPEND` and existing Cash-return case | No `nextEventAt` or `activeEvent` in the test type. Shares-only suite had its own spend constant. The Cash case checked the record and figures. | Type the existing probe's event data for the live-event test. Hoist the same spend constant for both suites. Assert the spend line and status with the same seeded Cash return. |
| `settle.test.ts`, share-loss grid | 216 qualifying cases, plain credit only | Exercise the same 216 fixture combinations with plain credit and again with a waiting band `b`, fraction 0.5 boost. Check the boost was spent and raised the rate. Cases, bounds and event inputs of the plain grid stay the same. |
| `settle.test.ts`, target comparison | One player-targeting penalty row and one rival row | Add a player-targeting x1.25 row to verify a positive Cash effect against the same event-off credit. Original rows and tolerance stay the same. |
| `keyboard.spec.ts`, held Enter | Real browser time ran through the 80 repeat dispatches and could refill the click bucket before the last keydown | Pause the browser clock after installing it, before opening the game. Keep all 80 dispatches, the repeat and click bounds, and the visual and spoken refusal assertions. The FINISH head failed the visual assertion on portrait phone in run 53137141915. |

Any other existing test input or expected text changed during implementation goes into the Spec Change Log and PR with before, after and reason.

## Implementation Notes

- T1 reproduced the spend, event, intake and balance-change failures against the original controller. T6 passed on the original components. Temporarily dropping rival-event lines from both lists failed both new rendering checks.
- Seven T2 summary assertions failed before the build fix. The cases covered both event targets, capped and boosted credit, zero and equal Cash baselines, no event, and zero duration. The share-loss invariant passed at baseline and failed when a player-targeting event was mutated to pay zero Cash.
- In the review fixes, the fractional-end, neutral-event case reproduced a non-null Cash effect and both one-point copy cases reproduced the unwanted plural before the fix. The held-Enter failure on the FINISH head passed with the deterministic clock in both browser projects.
- Both T3 browser assertions failed on the original controller in desktop and portrait-phone projects. Temporarily suppressing the optional lines on Cash returns in the fixed controller reproduced the same four failures. Both temporary changes were restored.

## Spec Change Log

OD10 (owner decision, 2027-01-01, PR #164 review item 8) supersedes Decision 3 and AC5's unconditional spend line, the inherited fixed rival-event disclaimer from `summaryLines`, and AC7's “as before” wording for Cash-bearing dialogs in `spec-fix-shares-only-return.md`. The old above-zero notice threshold also gains the display check, and the “loses share” follow-up now has the T2 invariant. This is an explicit follow-up to the frozen spec. Record these supersessions in this PR.

Independent findings F2 and F4 refine the implementation. The credited-seconds ratio avoids a spurious Cash effect when a neutral event changes the order of floating-point operations. A displayed magnitude of one uses the singular “point”, following the regular share-gap wording under OD9. The frozen behaviour and credited amounts are preserved.

## Review Triage Log

Build review: not run. Owner instruction (2026-12-31): no review during the story; the independent bmad-code-review pass is the story's review.

Independent `bmad-code-review` at `354e56a`: Blind Hunter, Edge Case Hunter, Verification Gap and Acceptance Auditor ran independently. Acceptance Auditor verdict **PASS WITH FINDINGS**. AC1–AC7 and OD10 were satisfied. Verification Gap killed eight of ten mutants, identified one equivalent mutant and found the surviving F1 mutant.

| Finding | Disposition |
|---|---|
| F1. Replacement offer announcement lacked optional-line coverage | Patched. The controller test pins the event and spend lines in the replacement status and the refresh across the Shares threshold. The omitted-lines mutation failed. |
| F2. Neutral event could report an effect after fractional credit rounding | Patched. Report the effect from the credited segment and multiplier delta, independent of rounding in credited Cash. The fractional-end case failed before the fix and with the neutral-event guard removed. |
| F3. The spoken trailing phrase refers to figures the arrival did not introduce | Owner to confirm in the PR comment. Recommend keeping OD10's structure, with that phrase attached to the share clause. |
| F4. A magnitude of one was pluralised | Patched. The displayed magnitude controls “point” or “points”. The positive and negative one-point cases failed with the old wording. |
| F5. Missing event name fallback lacked coverage | Patched. The event ID fallback now has a test that fails when the fallback is empty. |
| F6. Share-loss closure overstated the tested rates and boosts | Patched. Scope the closure to the fixture grid and its multipliers. Add a second grid with spent boosted credit. With boosted Cash suppressed, that grid failed. |
| F7. Departure event summary lacked field semantics | Patched. Document the event-on share units and event-free Cash comparison in `OfflineSummary`. |
| F8. Departure gap comment restated the implementation | Patched. Explain why the printed gap takes precedence. |
| F9. Notice comment lost the owner decision reference | Patched. Restore the PR #164 and date reference. |
| F10. Architecture lost the reason for naming the Shares tab | Patched. Document that the Shares tab contains Franchise upgrades. |
| F11. Review, red run and existing-test changes were incomplete in the spec | Patched. Record both review entries, the T2 red evidence and test setup changes with reasons. |
| F12. Zero offline rate can still produce an unreported share loss | Deferred to owner decision. The schema permits a zero rate. |
| F13. PR body deferred CI reporting | Patched in CLOSE. The PR records the FINISH and status-commit checks. |
| F14. Browser event case omits the Cash and sub-hundredth branches | Dismissed. The setup verifies an active event before departure and the check passed in six independent runs. Unit cases cover those two branches directly. |
| F15. Positive Cash copy was untested | Patched. Assert `+12.35%` in the list and status. The copy sign mutation failed, as did the positive core comparison with its sign forced negative. |
| F16. A non-finite Cash comparison could corrupt the displayed effect | Resolved by F2. The percentage avoids large Cash products and suppresses non-finite results. |
| F17. Balance crossings can repeat the full current arrival | Deferred to owner decision. The current speech refresh stays available while the arrival owns the status. |
| F18. A tiny newer credit leaves an older eligible notice visible | Deferred to owner decision. The current intake filter keeps the older notice. |

FINISH CI had one integration failure in the portrait-phone held-Enter test. The deterministic test clock preserves the repeat, cap, visual status and speech checks. Both browser projects failed the visual assertion when the refusal copy was mutated.

## Verification

- `scripts/toolchain-check.sh` and `flock /tmp/sausage-heavy.lock make lint unit`. OD1 uses the existing golden comparison against `tests/fixtures/reports/phase1.json`. Stop if it moves.
- `flock /tmp/sausage-heavy.lock npx playwright test tests/e2e/welcome-back.spec.ts`. Include the repository accessibility checklist in the PR, with keyboard, polite status and 320 px reflow evidence.
- Failure paths: listener exceptions, failed steps, stopped/restarted loops and pending time follow the existing runtime tests in `welcomeback.test.ts`, `runtime-split.test.ts` and `wakeup.test.ts`. `settle.test.ts` covers bad duration and zero time. Event data comes from in-memory state and config, with normal text rendering in the existing list and status (T3 and T6). No new user input, save decoding or clock path.
