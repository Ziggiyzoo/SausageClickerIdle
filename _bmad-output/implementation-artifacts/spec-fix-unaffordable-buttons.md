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
- [ ] **Task 1 (tests first, seen failing on the baseline)**
  - `src/ui/play.test.ts`: equipment rows. Class on with Cash 0; off with Cash 1e12; on at amount 10 when Cash covers one level but not ten; flips on and off through `move` when Cash crosses the price; an unaffordable button is not disabled, keeps `aria-describedby` `short-<id>`, and pressing it calls `onBuy` once. First test to write and run: it fails today because no row has the class.
  - `src/ui/tab-panels.test.ts`: the same for a dividend row and Night Shift (on with Cash 0, on at a zero price, off with Cash 1e12, flips through `move`, keeps both describedby ids, click calls `onBuyDividend` and `onBuyNightShift`).
  - `src/ui/a11y-css.test.ts`: the `.buy-short` rule sets a dashed border and a `--track` background, and no `opacity`; contrast computed from the `:root` variables is at least 7:1 for `--ink` on `--track` and at least 3:1 for `--line` on `--paper` and on `--track`, so a palette change that breaks it fails.
  - `tests/e2e/axe.spec.ts`: a state with Cash 0, two conquered locations and owned items. Assert `.buy-short` exists on the play screen and on the Upgrades tab (so the scan saw it), then `axeViolations` is `[]` on each (tagged rules, enhanced contrast scan, no undecided contrast).
  - `tests/e2e/play.spec.ts`: extend "buying goes through the buy button": Condiment Station has `buy-short` at the start, and after the Grant its class is gone.
  - `tests/e2e/accessibility.spec.ts`: in forced colors, an unaffordable button's computed `borderTopStyle` is `dashed` and an affordable one's is `solid`.
  - Serves: AC1-AC7.
- [ ] **Task 2 (code and docs)** -- the class on the three buttons and the `.buy-short` rule in `app.css` (dashed `--line` border, `--track` background, `--ink` text); the `.item-short` comment; the architecture text named in the Code Map; the PR lists the UK-English wording and the owner-to-confirm items. Then run `scripts/toolchain-check.sh`, `make lint unit` and the changed Playwright specs, all under the heavy lock. Serves: AC1-AC8.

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

- **Baseline and stack base:** `a5149a88ecb26abb155411755251f04434a5ce55`, the head of `agent/fix/night-shift-best-income` (PR #165, unmerged). Until #165 merges, review the commits after this one.
- **Frozen-spec rule:** each claim above names its test. The first red test is the `play.test.ts` class-on case.
- **Deferred work:** `grep -n -i 'unaffordable\|Not enough Cash\|aria-disabled\|#144'` finds no open entry this fix owns or settles (line 612 is resolved, Story 10.2). Part 2 is recorded by a separate docs PR.
- **Owner-to-confirm (OD9, simplest readings):**
  - The look: a dashed border and a grey fill, with the page's own ink text, no dimming, no icon.
  - Franchise Buy buttons ("Not enough Shares yet") are not styled: OD8 names only Cash buttons, and they are separate markup. Adding `buy-short` there is one attribute and one test.
  - Max and 10x rows count as unaffordable when the chosen amount is not covered, as the words already do.
  - `epics.md` ~3442 says a Phase 2 tree button is "disabled with its reason" when unaffordable. This fix sets a class-only precedent and does not edit that Phase 2 text.
  - The fix alters no live-region text, so nothing new is announced; screen-reader users get the existing description.
- **Mutation checks for the build:** dropping the class from any one of the three buttons must fail its test; changing `--track` to a light tint must fail the contrast test; using `aria-disabled` must fail the existing "never disables" tests.
- **Spec-plan token count:** about 2,900 tokens (estimate, 11,600 characters / 4); over 1,600, kept in full at the owner's standing instruction.

## Spec Change Log

## Review Triage Log

- Build review: not run (owner instruction 2026-12-31: none during the build).
- Independent review (bmad-code-review): not yet run.

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: pass
- `set -o pipefail; flock /tmp/sausage-heavy.lock make lint unit 2>&1 | tail -n 100` -- expected: pass
- `flock /tmp/sausage-heavy.lock npx playwright test tests/e2e/axe.spec.ts tests/e2e/play.spec.ts tests/e2e/accessibility.spec.ts tests/e2e/tabs.spec.ts` -- expected: pass
