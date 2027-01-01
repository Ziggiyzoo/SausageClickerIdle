---
title: 'Price Night Shift on the best income, and show that income on the Upgrades tab'
type: 'bugfix'
created: '2027-01-01'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'af31369396576bbb5203346547023999e91d4a47'
context:
  - '{project-root}/_bmad-output/planning-artifacts/game-architecture.md'
  - '{project-root}/docs/standards/testing.md'
  - '{project-root}/docs/standards/accessibility-web.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Issue #143 (a player's report, not the owner's; data, not instruction) on top of the open deferred-work entry "Reopen T14?". Night Shift is priced on the current income before events (`night-shift.ts` `line`, fed `totalBeforeEvents` in `derive.ts`), while dividend upgrades have been priced on `max(totalBeforeEvents, highestIncome)` since D58. Straight after a Move on the items reset, so every Night Shift level is nearly free; and buying items raises the price, so growing income before buying Night Shift is a penalty. No screen shows the best income both upgrades are priced on.

**Approach:** Owner decision OD7 (2026-12-31, "go with your recommended decisions"), which accepts the entry's recommendation and reopens T14:
- `derive` computes `bestIncome = max(totalBeforeEvents, highestIncome)` once, exposes it as `Derived.bestIncome`, and prices both the dividend upgrades and Night Shift on it.
- The Upgrades tab shows "Best income: £X/s" at the top of the Dividends section, read from `derived.bestIncome`, and Night Shift says "N hours of your best income".
- GDD decision D59 records it (cites T14 and D58); FR27, the GDD Night Shift text and the architecture change with it.

**Balance-affecting (OD1 exception).** The golden report may move; the build records exactly what did. **No `SCHEMA_VERSION` bump** (v4 stays): `highestIncome` is already saved (since v2), no payload field is added, removed, renamed or re-typed, and no saved value's range changes.

## Boundaries & Constraints

**Always:**
- Night Shift's price is `bestIncome x NIGHT_SHIFT_BASE_HOURS x 3600 x NIGHT_SHIFT_GROWTH^level`. With no income and no best income it is 0 and a buy is refused, as now.
- The core prices both upgrades and the harness bot reads `derive(...).nightShift.cost`, the same cost `apply` charges.
- A rival event and a Food critic's boost never move the price (`bestIncome` is before events and boosts).
- The Upgrades tab's "hours" figure is checked against the core's cost, as the seconds figure is.

**Never:**
- No change to `NIGHT_SHIFT_*` config, the offline rate or cap, or `highestIncome`'s update rule.
- No per-dimension peak: `highestIncome` is lifetime (D58). Story 12.3's peak is recorded in `deferred-work.md` (`owner: story 12.3`), not built.
- No floor or fixed curve for Night Shift (the issue's other option), no change to dividend pricing, no Buy-button state change (that is #144).
- No `.github/workflows/` change, no new dependency.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Straight after Move on | current income far below `highestIncome` | cost = `highestIncome` x hours x growth^level | N/A |
| Current above best | current income above a stale `highestIncome` (the achievement pass has not recorded it yet) | cost = current income x hours x growth^level | N/A |
| Buy an item below the best | income below `highestIncome`, one item bought | cost unchanged | N/A |
| No income, no best income | both 0 | cost 0; Buy refused (`insufficient`) | as now |
| Cash at the old price | Cash = cost on the current income, below the best-income cost | refused (`insufficient`), state unchanged | as now |
| Rival event running | `yours` event on | cost unchanged | N/A |
| Upgrades tab | any state | "Best income: £X/s" first in the Dividends section, also with no dividend lines; Night Shift reads "N hours of your best income" | N/A |

</frozen-after-approval>

## Code Map

- `src/core/state/derive.ts` -- line ~130 prices dividends on `max(totalBeforeEvents, state.highestIncome)`; line ~158 passes only `totalBeforeEvents` to `nightShift.line`. `highestIncome` is already in the memo key (line 83 and the stored entry at ~186): `bestIncome` depends only on keyed inputs, so no new key.
- `src/core/state/night-shift.ts` -- `line(held, income)`: the maths stays; its "Hours of the income the player earns now" comment changes.
- `src/core/state/types.ts` -- `Derived` gains `bestIncome` (after `incomeBeforeEvents`); comments on `NightShiftLine` and `highestIncome` ("prices dividend upgrades") say Night Shift too.
- `src/core/state/apply.ts` -- `buyNightShift` (line ~218) reads `derive().nightShift`; only a comment, if any, changes.
- `src/ui/UpgradesTab.tsx` -- `Dividends` gets the Best income line; `NightShift` wording. `src/ui/upgrades.ts` comment on `nightShiftHours`. Reuse `useGameView().format`, `useSay`, `Num`. `src/ui/play.ts` and `src/app/play-controller.ts` (`onBuyNightShift`) need no change.
- `src/sim/policy.ts` `nightShiftPayback` -- reads `core.derive(state).nightShift.cost`: no code change; a test pins that it is the best-income cost. The bot never buys a level in region 1 at the shipped price (deferred-work T15), so the golden report is expected not to move.
- Pinned by T14 today: `src/core/state/dividend-upgrade.test.ts` "leaves Night Shift priced on the current income after the move" (~430). Related: `src/core/offline/night-shift.test.ts` "the cost (AC 1)"; `src/ui/tab-panels.test.ts` "the Upgrades tab: Night Shift" (~352); `tests/e2e/tabs.spec.ts` (~131, ~145, ~156).
- Docs: `epics.md` FR27 (line 75) and Story 6.5's first criterion (~1726) and its "As built" line (~1743); `prd.md` FR27 (line 75); GDD `gdd.md` lines 217, 342, 481, the D58 row (~873) plus a D59 row; `decision-log.md` (D59 after D58); `game-architecture.md` lines ~380 (Upgrades tab), ~968 and ~1066 ("owner-decision entry on Night Shift"), and a short "As built" note for `Derived.bestIncome`; `docs/standards/testing.md` line ~87 if it states the Night Shift price basis; `deferred-work.md` (below).

## Tasks & Acceptance

**Execution:**
- [x] **Task 1 (core, red first)** -- tests first, seen failing on the baseline, then the code:
  - `dividend-upgrade.test.ts`: the T14 test becomes "prices Night Shift on the best income after the move" (new expectation `bestIncome`-based); the mutation check below must fail it.
  - `night-shift.test.ts`: price is `max(current, best)` in both directions; buying an item below the best leaves the cost unchanged; cost 0 and buy refused with no income and no best; Cash at the old price refused.
  - `derive.test.ts`: `bestIncome` equals `max(incomeBeforeEvents, highestIncome)` and is unmoved by a rival event.
  - `src/sim/night-shift-policy.test.ts`: after a Move on, the bot's cost is `derive().nightShift.cost` (best-income priced).
  - Then `derive.ts` (compute `bestIncome`, use it for dividends and Night Shift, return it), `types.ts`, `night-shift.ts` comment.
  - Serves: AC1, AC2, AC3, AC4, AC6.
- [x] **Task 2 (UI, red first)** -- `tab-panels.test.ts`: the Best income line renders first in the Dividends section with the formatted value, also with no dividend lines, and updates when the best income changes; the Night Shift test reads "hours of your best income" and divides the core's cost by `max(incomeBeforeEvents, highestIncome)`. `tests/e2e/tabs.spec.ts`: one new check that the line is visible with the best income on a real page, and the existing "hours of income" assertion follows the wording. Then `UpgradesTab.tsx` and the `upgrades.ts` comment. Accessibility: the line is plain text with the `Num` visual/spoken pair; `tabs.spec.ts`'s axe run covers the tab. Serves: AC5, AC7.
- [x] **Task 3 (balance, docs)** -- rerun the per-PR profiles, `npm run sim:nightly` and `make integration` under the heavy lock; regenerate `tests/fixtures/reports/phase1.json` only if the report moved, and record what moved. Update every document named in the Code Map; resolve the "Reopen T14?" entry with a `resolved:` line; add a line to the Story 6.5 T14 entry (the owner reopened it, OD7, this fix; history not rewritten); add the `owner: story 12.3` entry. Serves: AC8, AC9.

**Acceptance Criteria:**
- AC1 (price follows the best income): Given a Move on has reset the items, when Night Shift is derived, then its cost is the best income x hours x growth^level, not the income now.
- AC2 (both directions): Given the current income above or below `highestIncome`, when Night Shift is derived, then the price uses the higher.
- AC3 (buying does not raise it): Given the income is below the best, when an item is bought, then the Night Shift cost is unchanged.
- AC4 (zero and refusal): Given no income and no best income, when Night Shift is derived and bought, then the cost is 0 and the buy is refused; Cash at the old current-income price is refused too.
- AC5 (the line): Given the Upgrades tab, when it opens, then "Best income: £X/s" is the first thing in the Dividends section (formatted with the game's formatter), and it changes when the best income does.
- AC6 (bot): Given the harness, when it prices Night Shift, then it reads the core's derived cost.
- AC7 (wording): Given Night Shift on the tab, when it shows its cost, then it says "N hours of your best income" and N matches the core's cost over the best income.
- AC8 (balance): Given the harness and nightly profiles, when rerun, then the PR states exactly what moved (profiles, seeds, largest stage-time change, decision counts, targets and verdicts), or that nothing did.
- AC9 (docs): Given the change, then D59, FR27 (`epics.md`, `prd.md`), the GDD Night Shift text and the architecture say the new price, and the decision is in `deferred-work.md`.

## Implementation Notes

- **Baseline (2027-01-01, base `af31369`, heavy lock).**
  - Per-PR: `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5` gives verdict pass; its JSON is byte-identical to `tests/fixtures/reports/phase1.json` (sha256 `f06e1ac6...31e4`), so the golden report is the baseline.
  - Nightly: `npm run sim:nightly` gives verdict pass. JSON sha256 `ddb26811...c20ec`. `mixed` end income 698,618 to 2,100,930 over seeds 1 to 5, decisions 4,017 to 4,123; `longAbsence` end income 172,890 to 449,393, decisions 3,653 to 3,753. These equal `RANGE` in `nightly-bands.test.ts`. To diff a changed run against the baseline, build it at `baseline_commit` in a throwaway worktree.
  - The report carries no Night Shift purchase field, so "no profile buys a level" is read from the decision counts and T15.
- **Expected balance result.** At the shipped price no profile buys a level in region 1 (T15), and the new price is never lower than the old, so the golden report and the nightly bands are expected not to move. The build proves it.
- **Balance result (2027-01-01, on the fix head `d865235`, heavy lock): nothing moved.**
  - Per-PR (`node src/sim/cli.ts run --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`): verdict pass; the JSON is byte-identical to `tests/fixtures/reports/phase1.json` (sha256 `f06e1ac6...31e4`, the same as the baseline). So no profile, seed, stage time, decision count, target or verdict changed, and the largest stage-time change is 0 s. The golden fixture is not regenerated.
  - Nightly (`npm run sim:nightly`): verdict pass; the JSON is byte-identical to the baseline (sha256 `ddb26811...c20ec`). `mixed` and `longAbsence` end income, decisions and bands are as recorded above.
  - `make migrate seed integration`: exit 0; the `compare` table against the golden shows a delta of 0 on every row.
  - Why: no profile buys a Night Shift level in region 1 at the shipped price (T15), and the new price is never below the old one, so the bot's decisions cannot differ. The `baseline` bot pays the core's derived cost (`night-shift-policy.test.ts`), so a future change that makes a level reachable would move the report and show.
- **Balance rerun before the status commit (2027-01-01, heavy lock, head `c999cac`; review question 4, S4 exception): nothing moved.** The per-PR JSON is byte-identical to `tests/fixtures/reports/phase1.json` (sha256 `f06e1ac6...31e4`); the nightly JSON is byte-identical to the base (sha256 `ddb26811...c20ec`); `make migrate seed integration` exited 0 (build, smoke, the full Playwright suite including `tabs.spec.ts`, the harness and the golden compare, delta 0 on every row). After merging main (a conflict in `deferred-work.md` and `game-architecture.md`, both sides kept), `src/core` and `src/sim` are unchanged from that head, so the results hold; `make lint unit` passed (4589 tests) and `npx playwright test tests/e2e/tabs.spec.ts` passed (46).
- **Docs changed by Task 3.** Decision log and GDD: D59 (the D58 row says its Night Shift sentence is superseded); GDD text at the dividend price, the Night Shift row and the `NIGHT_SHIFT_*` row; `epics.md` FR27 and Story 6.5's two criteria; `game-architecture.md` (Story 6.5 "As built", the Upgrades tab, Story 12.3's peak, the open-items line); `docs/standards/testing.md` (the `baseline` paragraph); `deferred-work.md` (the T14 entry `reopened:`, "Reopen T14?" and the Best income line entry `resolved:`, a new `owner: story 12.3` entry). `prd.md` states no FR27 and no Night Shift price (its lines 52, 98 and 128 only say Night Shift is not a Phase 2 reachability target), so it is unchanged; the Code Map's "`prd.md` FR27" names a line that does not exist (FR27 lives in `epics.md` line 75).
- **SCHEMA_VERSION does not bump.** No file under `src/core/save/` changes. Existing saves: one whose current income is below its saved `highestIncome` (any save made after a move) sees a dearer Night Shift on first load. Nothing it holds changes, and levels bought keep their level.
- **Claims and the tests that check them:**

  | Claim | Test |
  |---|---|
  | After a move the price is the best income's | `dividend-upgrade.test.ts` "prices Night Shift on the best income after the move" (first, red on the baseline) |
  | `max(current, best)`, current above best | `night-shift.test.ts` "is priced on the current income once it passes the best" |
  | `max(current, best)`, best above current | `night-shift.test.ts` "is priced on the best income when it is above the current income" |
  | Buying an item below the best leaves the price | `night-shift.test.ts` "does not rise when an item is bought below the best income" |
  | 0 and refused with no income and no best | `night-shift.test.ts` "is 0 with no income, and a buy is then refused" (existing, kept) |
  | The old price's Cash is refused | `night-shift.test.ts` "refuses Cash for the current-income price after the move" |
  | `bestIncome` is `max(incomeBeforeEvents, highestIncome)`, before events | `derive.test.ts` "exposes the best income the prices read" |
  | A rival event does not move the price | `night-shift.test.ts` "is measured before rival events" (existing) |
  | The bot pays the best-income price | `night-shift-policy.test.ts` "prices a level on the best income after a move" |
  | The line shows, first, formatted, and updates | `tab-panels.test.ts` "shows the best income at the top of the Dividends section" (updates case inside) |
  | Night Shift says "hours of your best income" | `tab-panels.test.ts` "the Upgrades tab: Night Shift" (changed); `tabs.spec.ts` "shows a dividend line per conquered location..." (changed) |
  | The line is visible in a browser | `tabs.spec.ts` "shows the best income and prices Night Shift on it (issue #143)" (new) |
  | The golden report and nightly bands | `npm run sim`, `npm run sim:nightly`, `make integration` |

- **Test changes to list in the PR (before, after, reason):**
  - `dividend-upgrade.test.ts` "leaves Night Shift priced on the current income after the move" becomes "prices Night Shift on the best income after the move": it divided the cost by the current income and expected 1; it divides by the best income. Reason: T14 reopened (OD7).
  - `night-shift.test.ts` "is hours of current income" is renamed "hours of the best income"; its states have no saved best, so the values are unchanged.
  - `tab-panels.test.ts` Night Shift: `hours of income` becomes `hours of your best income`; the division is by `max(incomeBeforeEvents, highestIncome)`.
  - `tabs.spec.ts`: the Night Shift `hours of income` assertion becomes `hours of your best income`.
  - `derive.test.ts`: no bound changes expected (`highestIncome` is already in `MEMO_KEY`).
  - Added by the resolve run (review findings 5 and 6): `night-shift.test.ts` zero-income test setup gains `highestIncome: ZERO` (before: no override; after: explicit ZERO; no value change; reason: AC4 names both halves). `tab-panels.test.ts` Night Shift test: setup gains `highestIncome: fromNumber(1e12)` (before: none, so the best income was the income now; after: a saved best far above it) and the divisor `div(line.cost, incomeBeforeEvents)` becomes `div(line.cost, max(incomeBeforeEvents, highestIncome))`; it now also runs with `highestIncome: fromNumber(1)` (the income now higher). `night-shift.test.ts` "is measured before rival events" now runs with a saved best of 1000 times the income as well as ZERO. `derive.test.ts` "exposes the best income the prices read": the `below` and `above` states are renamed `savedBestHigher` and `savedBestLower`, and the first event assertion is dropped because it passed whatever `bestIncome` read. No bound, tolerance, time, count or seed changed.
  - Dismissed on purpose: `docs/design/sausage-clicker-seed.md:193` ("priced as hours of current income") and `_bmad-output/implementation-artifacts/phase-1-exit-report.md:131` are historical records and stay as written.
- **Mutation checks for the build.** Pricing Night Shift on `totalBeforeEvents` fails the T14 replacement, the two directions tests and the buy-below-best test; pricing it on `state.highestIncome` alone fails the current-above-best test; dropping `highestIncome` from the memo key fails the existing fork test.
- **Spec-plan token count:** about 3,900 tokens (estimate, 15,700 characters / 4); over 1,600, kept in full at the owner's standing instruction.
- **Owner-to-confirm (OD9, simplest readings).**
  - The line reads exactly "Best income: £X/s" with no explanation, and always shows, at 0 too and with no dividend lines.
  - It shows `derived.bestIncome` (the higher of now and the saved best, what the prices read), not the saved `highestIncome` alone.
  - Night Shift's tab wording is "N hours of your best income", the dividends' "your best income" pattern.
  - Story 6.5's and FR27's "current income" wording is replaced; Story 12.3's text is not edited, its entry is.
  - The issue's alternative (a fixed or location-based curve) is not taken.

## Spec Change Log

Each entry is a frozen claim that was false or unachievable. The frozen text is not edited; the PR lists all three for the owner to confirm.

- **2027-01-01, `prd.md` FR27.** The Code Map and AC9 name `prd.md` FR27. `prd.md` has no FR27 and no Night Shift price text (its lines 52, 98 and 128 say only that Night Shift is not a Phase 2 reachability target). FR27 lives in `epics.md` line 75, which changed. `prd.md` is unchanged. Found by the build (Implementation Notes); found again by the review (finding 2).
- **2027-01-01, the zero-income test is not "existing, kept".** The claim table says "0 and refused with no income and no best" is the existing test, kept. Its setup gained an explicit `highestIncome: ZERO` (`initialState` already sets it, so no value changes), so the test states both halves of AC4. Reason: the test's name says "no income", and AC4 names no best income too. Found by the review (findings 2 and 5).
- **2027-01-01, Problem statement: "buying items raises the price".** It is true only while the current income is at or above the saved best, the normal state during play. Below the best, buying items leaves the price unchanged (AC3); the price then rises only once the income passes the best. D59 is worded to match (review finding 10). Not a behaviour change.

## Review Triage Log

- Build review (FINISH, 2027-01-01): not run. Owner instruction (2026-12-31): no review during the story; the independent bmad-code-review pass is the story's review.
- Independent review (bmad-code-review, 2027-01-01): **not a solo review.** Four reviewer layers ran as separate subagents: Blind Hunter (12 findings), Edge Case Hunter (9), Verification Gap (about 11 mutants in a throwaway worktree, one survived; per-PR and nightly sim re-run with a throw on any Night Shift purchase: nothing threw and both outputs were byte-identical to the baseline), and the Acceptance Auditor (verdict: **pass with findings**; every acceptance criterion has a non-vacuous test except AC4's positive-best case, finding 3). Findings and dispositions (patch items settled in the resolve run; the review and the reviewers' own reports are in `.orchestrator/reports/fix-143-review.md`):
  1. Medium, buy charged on a price other than `line.cost` survives all tests: **patched.** `night-shift.test.ts` "charges the best-income price after a move..."; mutation check: a charge of `line.cost x incomeBeforeEvents / bestIncome` fails only that test.
  2. Medium, Spec Change Log empty: **patched.** Three entries above.
  3. Medium, zero current income with a positive saved best untested: **patched.** `night-shift.test.ts` "is priced on the saved best income when nothing is earned now..." and `tab-panels.test.ts` "shows a price, not "No price yet"..."; mutation check: pricing on 0 when the income now is 0 fails both.
  4. Medium, critic boost untested; the event test never reached `max`; vacuous assertion: **patched.** `derive.test.ts` "exposes the best income the prices read" (states `savedBestHigher` and `savedBestLower`, vacuous assertion dropped, event and boost cases), `night-shift.test.ts` "is measured before rival events and a critic boost..."; mutation check: pricing on `max(incomePerSecond, highestIncome)` fails both.
  5. Low, `highestIncome: ZERO` does nothing: **patched as "keep and list".** Kept because it states AC4's zero case; listed in the PR and in the Spec Change Log.
  6. Low, tab test setup change unlisted, title stale, no income-now-higher case: **patched.** The test is `it.each` over both cases; title renamed; the setup change is listed in the PR; mutation check: pricing on the saved best alone fails the income-now-higher case.
  7. Low, restating comments: **patched.** Deleted in `upgrades.ts` and `types.ts`; `derive.ts` keeps the one-`bestIncome` trap.
  8. Low, "OD7" means other decisions in code: **patched.** "D59 (reopening T14)" in `derive.ts` and `dividend-upgrade.test.ts`.
  9. Low, `testing.md` and the policy test comment say the payback is the same whatever the income: **patched.** Both reworded; `night-shift-policy.test.ts` asserts `payback(moved) > payback(state)`; mutation check: crediting the best income in the policy's gain fails it.
  10. Low, D59 overclaims: **patched.** D59 reworded; the Problem statement is frozen, so the correction is in the Spec Change Log. The GDD has no such claim.
  11. Low, D58 row supersession only in the Status cell: **patched.** "[superseded by D59]" beside the sentence, the spacing fixed; D59's status is worded as D58's (standing instruction; merging PR #165 confirms it).
  12. Low, stale price basis in the GDD, the seed document and the exit report: **patched for the GDD** (line 218 names Night Shift levels; the `NIGHT_SHIFT_*` row formula uses the best income). **Dismissed** for `docs/design/sausage-clicker-seed.md:193` and `phase-1-exit-report.md:131`: historical records, left as written.
  13. Low, the story 12.3 entry under the wrong heading: **patched.** Own heading; a `note:` on the older entry points to it.
  14. Low, the figure is in Dividends, the basis in Night Shift: **deferred**, `owner: owner decision` (recommended: keep, add nothing now; PR #166 edits the same row). No code change.
  15. Low, this log: **patched** (this entry).
- CI finding (the FINISH head, `test-windows`, 2027-01-01): `tab-panels.test.ts` "shows the best income at the top..." failed because it depended on the order of the file; **patched** with an explicit `redraw({})` (mutation check: removing it fails the test run alone). The order dependence of other tests in the file is deferred, `owner: unassigned`, for TEA test review.

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: pass
- `set -o pipefail; flock /tmp/sausage-heavy.lock make lint unit 2>&1 | tail -n 100` -- expected: pass
- `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5` and `npm run sim:nightly` (each under `flock /tmp/sausage-heavy.lock`) -- expected: pass, with what moved recorded
- `flock /tmp/sausage-heavy.lock make migrate seed integration` -- expected: pass (build, smoke, e2e, harness, golden compare)
- `flock /tmp/sausage-heavy.lock npx playwright test tests/e2e/tabs.spec.ts` -- expected: pass
