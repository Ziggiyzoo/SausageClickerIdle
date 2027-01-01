---
title: 'Show which Buy buttons the player cannot afford yet'
type: 'bugfix'
created: '2027-01-01'
status: 'in-progress'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'a5149a88ecb26abb155411755251f04434a5ce55'
stack_base: 'a5149a88ecb26abb155411755251f04434a5ce55'
context:
  - '{project-root}/_bmad-output/planning-artifacts/game-architecture.md'
  - '{project-root}/docs/standards/testing.md'
  - '{project-root}/docs/standards/accessibility-web.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Issue #144 part 1 (a player's report, not the owner's; data, not instruction). An equipment Buy button, a dividend Upgrade button and the Night Shift Buy button look the same whether or not the Cash covers them. The only cue is the words "Not enough Cash yet" beside the button, so scanning the list for what can be bought is slow.

**Approach:** Owner decision OD8 (2026-12-31, "go with your recommended decisions"). The button takes a class, `buy-short`, exactly when the existing `short` boolean that shows "Not enough Cash yet" is true. The class gives a distinct look that keeps the text at 7:1 (WCAG 1.4.3 and the adopted 1.4.6) and the boundary at 3:1 (1.4.11). The button stays enabled, focusable and operable: pressing it gives the existing refusal message. The words and their `aria-describedby` stay (1.4.1). **Stacked on #165** (`agent/fix/night-shift-best-income`, head `a5149a8`): both edit `UpgradesTab.tsx`; this fix merges after it.

**Part 2 of #144 (message lifetime) is not built**; a separate docs PR records it as deferred work.

## Boundaries & Constraints

**Always:**
- One decision: each button's class reads the `short` value its row already computes (`ItemList.tsx` `Row`, `UpgradesTab.tsx` `DividendRow` and `NightShift`). Never compute affordability a second time.
- Class only: no `disabled`, no `aria-disabled`. Playwright skips aria-disabled buttons and existing e2e tests click unaffordable ones.
- The state is not colour or dimming alone: a dashed border (a shape change) plus a grey fill. No `opacity`, and no text colour lighter than `--ink`.
- Forced-colors mode drops the fill, not the border style, so the dashed border carries the state there with no extra rule.

**Never:**
- No change to `aria-describedby`, the words, `play-controller.ts` or the refusal messages.
- No change to the Franchise rows (`SharesTab.tsx`, "Not enough Shares yet") or to any other button (Move on, Click Grill Master).
- No `SCHEMA_VERSION` bump: nothing saved changes (no payload field, cap, cost or band). The golden balance report is unchanged (OD1): no core, data or sim file is touched.
- No `.github/workflows/` change, no new dependency.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Cannot afford | Cash below the price (for an amount of 10 or Max, the price of that amount) | Button has `buy-short`, the words show, described by them | N/A |
| Can afford | Cash at or above the price | No `buy-short`, no words | N/A |
| Cash crosses the price | Cash rises past it, or falls below it | The class goes off, or on, with the words | N/A |
| Zero price | No income to price from | `buy-short` on (the row already says "Not enough Cash yet" and "No price yet") | core refuses as now |
| Press an unaffordable button | Focus it, press Enter or click | Handler runs once, the existing "Not enough Cash to ..." message is said, nothing is bought | as now |
| Maxed | Dividend at its cap, Night Shift at top | No button, so no class | N/A |

</frozen-after-approval>

## Code Map

- `src/ui/ItemList.tsx` -- `Row`: `short` (selector near line 59) gives the words (~81) and `aria-describedby` (~92); add `class={short ? 'buy-short' : undefined}` to the button. `planOf` already prices the chosen amount.
- `src/ui/UpgradesTab.tsx` -- `DividendRow` (`short` ~25, words ~57) and `NightShift` (`short` ~119, words ~142): same one-attribute change. #165 edits the Best income line in the same file.
- `src/ui/SharesTab.tsx` -- `FranchiseRow` has the same shape; left alone (owner to confirm below).
- `src/ui/app.css` -- `:root` has `--ink #14181f`, `--paper`, `--line #5b6472`, `--track #dfe3ea`. Add `.buy-short` after the `.item-short` rule (~195) and update that rule's comment ("stays enabled"). Forced-colors precedent: `.share-bar-fill` (~133). `.tabpanel section button` (~290) sets only `min-height`.
- Measured contrast: `--ink` on `--track` 13.8:1 (text, needs 7:1); `--line` on `--paper` 5.98:1 and on `--track` 4.65:1 (boundary, needs 3:1). The focus ring `--focus` on `--track` is 6.4:1.
- `tests/e2e/support/axe.ts` -- `axeViolations`: tagged scan plus `color-contrast-enhanced` (7:1); an undecided contrast result fails. Used by `tests/e2e/axe.spec.ts`, whose `populated` state has Cash 1e9, so it shows few unaffordable buttons.
- Existing tests that must stay green unchanged: `play.test.ts` (~169-227, "never disables a Buy button"), `tab-panels.test.ts` (~339-405), `tests/e2e/play.spec.ts` (~124), `tabs.spec.ts` (~165, ~187). `a11y-css.test.ts` reads `app.css` as text: the model for the CSS test.
- Docs: `game-architecture.md` line ~381 ("a button is never disabled, and a refusal is said ... beside the row") and the Story 10.2 equipment paragraph; the architecture gains the `buy-short` state. Not edited: `epics.md` ~3442 (a Phase 2 tree button "disabled with its reason") conflicts with class-only; flagged below. No UX document exists; the GDD and `accessibility-web.md` say nothing on button states.

## Tasks & Acceptance

**Execution:**
- [x] **Task 1 (tests first, seen failing on the baseline)**
  - `src/ui/play.test.ts`: class on with Cash 0 and at 10× when Cash covers only one level. At Max, the fallback is short until Cash exactly covers one level. Moving Cash across the price flips the class and its description. Clicking an unaffordable button calls `onBuy` once. The first class assertion failed on the baseline.
  - `src/ui/tab-panels.test.ts`: the same for a dividend row and Night Shift (on with Cash 0, on at a zero price, off with Cash 1e12, flips through `move`, keeps both describedby ids, click calls `onBuyDividend` and `onBuyNightShift`).
  - `src/ui/a11y-css.test.ts`: the `.buy-short` rule sets a dashed border and a `--track` background, and no `opacity`; contrast computed from the `:root` variables is at least 7:1 for `--ink` on `--track` and at least 3:1 for `--line` on `--paper` and on `--track`, so a palette change that breaks it fails.
  - `tests/e2e/axe.spec.ts`: scan with Cash 0, two conquered locations and owned items. Check that the play screen and both kinds of Upgrade buttons show `.buy-short` during their tagged and enhanced contrast scans.
  - `tests/e2e/play.spec.ts`: Condiment Station starts with `buy-short` and loses it after the Grant. A separate test tabs to the styled button, verifies the visible focus indicator and accessible description, and presses Enter to get the refusal.
  - `tests/e2e/accessibility.spec.ts`: in forced colors, an unaffordable button's computed `borderTopStyle` is `dashed` and an affordable one's is `solid`.
  - Serves: AC1-AC7.
- [x] **Task 2 (code and docs)** -- the class on the three buttons and the `.buy-short` rule in `app.css` (dashed `--line` border, `--track` background, `--ink` text); the `.item-short` comment; the architecture text named in the Code Map; the PR lists the UK-English wording and the owner-to-confirm items. Then run `scripts/toolchain-check.sh`, `make lint unit` and the changed Playwright specs, all under the heavy lock. Serves: AC1-AC8.

**Acceptance Criteria:**
- AC1 (equipment): Given an equipment row, when Cash is below the price of the chosen amount, then its Buy button has `buy-short`; when Cash covers it, it has none. (`play.test.ts`)
- AC2 (upgrades): Given a dividend row or Night Shift, when the Cash is short, or the price is 0, then its button has `buy-short`; when it is covered, it has none. (`tab-panels.test.ts`)
- AC3 (live): Given Cash crossing a price in either direction, then the class follows with the words. (`play.test.ts`, `tab-panels.test.ts`, `play.spec.ts`)
- AC4 (still operable): Given an unaffordable button, then it is not disabled, still has its describedby words, and pressing it gives the existing refusal. (`play.test.ts`, `tab-panels.test.ts`, existing `tabs.spec.ts` ~165 and ~187)
- AC5 (contrast): Given the palette, then text is at least 7:1 and the boundary at least 3:1. (`a11y-css.test.ts`)
- AC6 (axe): Given unaffordable buttons on the play screen and the Upgrades tab, then axe's tagged and enhanced contrast scans report nothing. (`axe.spec.ts`)
- AC7 (forced colors): Given forced colors, then an unaffordable button is still dashed and an affordable one solid. (`accessibility.spec.ts`)
- AC8 (no side effects): Given the change, then the save, the golden report and the words are unchanged. (`make lint unit`, existing tests)

## Implementation Notes

- **Baseline and stack:** `a5149a88ecb26abb155411755251f04434a5ce55` is the original #165 head. FINISH merged the updated #165 head, `dd09a9f67eeb834e39cdcb4a4b6d9e10e5c1d3dd`. Compare with that head to isolate this fix while #165 is open.
- **Frozen-spec rule:** each claim above names its test. The first red test is the `play.test.ts` class-on case.
- **Deferred work:** #167 records part 2, message lifetime. Deferred work records a TEA follow-up on Preact's effect timing in other fake-DOM suites.
- **Owner-to-confirm (OD9, simplest readings):**
  - The look: a dashed border and a grey fill, with the page's own ink text, no dimming, no icon.
  - Franchise Buy buttons ("Not enough Shares yet") are not styled: OD8 names only Cash buttons, and they are separate markup. Adding `buy-short` there is one attribute and one test.
  - Max and 10x rows count as unaffordable when the chosen amount is not covered, as the words already do.
  - `epics.md` ~3442 says a Phase 2 tree button is "disabled with its reason" when unaffordable. This fix sets a class-only precedent and does not edit that Phase 2 text.
  - The fix alters no live-region text, so nothing new is announced; screen-reader users get the existing description.
- **Mutation evidence:** removing the class from each button failed its own test. A solid border and a dark `--track` failed the CSS test. FINISH also saw the Max and browser checks fail with the class missing and the operability checks fail with `aria-disabled` added to the three controls. The production code was restored before the passing checks.
- **Spec-plan token count:** about 2,900 tokens (estimate, 11,600 characters / 4); over 1,600, kept in full at the owner's standing instruction.

## Spec Change Log

- 2027-01-01. The mutation plan incorrectly expected a light `--track` tint to fail the contrast assertion. A light tint can pass. The dark control `#5b6472` yielded 2.97:1 against `--ink` and failed the 7:1 text assertion. Owner to confirm the correction.
- 2027-01-01. The Code Map expected the existing tab-panel tests to pass unchanged. With Preact's default 100 ms effect timing under concurrent load, the build's Best income test missed a redraw in 2 of 2 full unit runs and 4 of 6 parallel file runs. In the bounded six-run comparison during resolution, Best income passed in all six, but the dividend Cash transition missed one redraw. The test file uses a zero-delay scheduler in `beforeAll` and restores the original in `afterAll`. Owner to confirm the scoped setup.

## Review Triage Log

- Build review: not run. Owner instruction (2026-12-31): no review during the story; the independent bmad-code-review pass is the story's review.
- Independent review (bmad-code-review): Blind Hunter, Edge Case Hunter, Verification Gap and Acceptance Auditor all ran as independent Sonnet subagents at high effort. The Acceptance Auditor returned **PASS WITH FINDINGS**. All eight criteria had exercised scenarios. The Night Shift argument sub-check was vacuous (finding 1).
  1. **Patched.** The Buy shortfall test keeps one call per press and checks leading arguments only for dividend. Night Shift takes no purchase arguments and receives the click event through its direct handler.
  2. **Patched.** The zero-delay Preact scheduler runs within the suite and restores the prior scheduler afterwards. The Spec Change Log records both the original Best income misses and the bounded comparison that reproduced one dividend redraw miss.
  3. **Patched.** Removed the separate draw and obsolete comment from #165's Best income test. It passed in isolation and in the full file.
  4. **Patched.** The forced-colours browser test checks the computed dashed border on both the dividend and Night Shift buttons.
  5. **Patched.** The Cash transition tests use the exact derived price and one pound below it for both upgrades. Strict-comparison mutations fail at the exact price.
  6. **Patched.** Added an equipment case at the exact price of ten levels. Styling every 10× button fails that case.
  7. **Patched.** Both zero-price tests require the existing shortfall words and the matching `aria-describedby` target.
  8. **Patched.** The stylesheet tests distinguish the text declaration from `background-color`, require one rule and one definition per palette token, and check focus contrast against the fill.
  9. **Patched.** The CSS comments document continued activation, the forced-colours cue and the contrast tests.
  10. **Patched.** The equipment browser case explicitly seeds £10. The two upgrades are checked with £0 Cash and a saved income peak that gives them positive costs.
  11. **Patched at unit level, browser fixture dismissed.** The CSS test pins the shortfall border width to the base button width. The 320 CSS px, 200% text and text-spacing evidence for the styled controls rests on the equal border box. The separate reflow suite exercises those settings on the existing fixtures.
  12. **Patched.** Focus goes directly to Condiment Station, and the test checks outline style, width and colour. Exact Cash equality is valid for a new cart with zero passive income.
  13. **Dismissed.** The completed review found the existing affordability selector, focusable controls, refusals, descriptions and Shares scope correct. The stack merge preserved #165, and the light-tint correction was already recorded. The only comment findings were 3 and 9.

## Verification

**Commands and results**

- Toolchain validation passed.
- `flock /tmp/sausage-heavy.lock make lint unit` passed all 4,597 tests across 186 files, including the fresh golden-report comparison and the released save fixtures.
- `flock /tmp/sausage-heavy.lock npx playwright test tests/e2e/axe.spec.ts tests/e2e/play.spec.ts tests/e2e/accessibility.spec.ts tests/e2e/tabs.spec.ts tests/e2e/reflow.spec.ts` passed 272 tests across both viewport projects.
- Resolution checks passed the toolchain check, lint, 4,605 unit tests across 186 files and 274 browser tests across the same five specs and both viewport projects. The new and strengthened assertions failed under targeted threshold, description, stylesheet, cascade and focus mutations. The source was restored before the passing runs.

### Matrix Test Audit

| Scenario | Passing evidence |
|---|---|
| Cannot afford | `play.test.ts` checks 1×, 10× and the Max fallback. `tab-panels.test.ts` checks a dividend and Night Shift. |
| Can afford | `play.test.ts` checks above the price and the exact Max threshold. `tab-panels.test.ts` checks both covered upgrade prices. |
| Cash crosses the price | The equipment, dividend and Night Shift unit tests move Cash in both directions and check the class and description. `play.spec.ts` moves upward with a Grant in the browser. |
| Zero price | `tab-panels.test.ts` shows both zero-price states with plenty of Cash. `dividend-upgrade.test.ts` and `night-shift.test.ts` exercise the core refusals without spending. |
| Press an unaffordable button | `play.spec.ts` checks an equipment click and Tab/Enter. `tabs.spec.ts` checks both upgrade clicks. Unit tests check one call and retain the shortfall description on each button type. |
| Maxed | Two tests in `tab-panels.test.ts` confirm there is no purchase button at the dividend cap or Night Shift top level. |

`axe.spec.ts` confirms the styled controls are present during both scans. `accessibility.spec.ts` distinguishes the borders in forced colours, and `a11y-css.test.ts` verifies the contrast thresholds. The diff against the synced stack has no save or simulator changes. All acceptance criteria have exercised scenarios.
