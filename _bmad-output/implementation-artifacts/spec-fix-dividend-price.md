---
title: 'Price dividend upgrades on the best income, so a move on does not make them nearly free'
type: 'bugfix'
created: '2026-12-30'
status: 'in-progress'
route: 'oneshot'
review_loop_iteration: 0
baseline_commit: '20a27a6244ea381355b2b7578803540ece4af948'
context:
  - '{project-root}/_bmad-output/planning-artifacts/game-architecture.md'
  - '{project-root}/docs/standards/testing.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Issue #133: after moving on to location 4, upgrading location 3's dividend cost £25, and taking it to the cap cost about £808 in all, where earlier upgrades had cost millions. A dividend upgrade costs `DIVIDEND_UPGRADE_SECONDS` x `DIVIDEND_UPGRADE_GROWTH`^level seconds of the player's current income before events (`dividend.ts` `price`). Move on resets the location's items, so the income starts again near zero and every dividend upgrade is almost free until it grows back.

**Approach:** Price a dividend upgrade on the higher of the current income before events and `state.highestIncome`: the best income before events seen in the run, which a move on does not reset. Straight after a move the price is what it was before the move. Once the new location's income passes the old best, the price follows it as now.

Decisions (owner default: take the recommended option, memory of 2026-12-26; the PR lists each for the owner to confirm):
- The Upgrades tab says "N seconds of your best income", not "N seconds of income", because after a move the price no longer follows the income on screen.
- Night Shift has the same cheap-after-move price. It is not in this issue, so it stays as it is and goes to `deferred-work.md` (`owner: owner decision`).
- `highestIncome` is lifetime. The Phase 2 Ascend (not built) resets dividend levels, so it must give the price a peak of its own dimension. This goes to `deferred-work.md` for the dimension prestige epic.
- No save change: `SCHEMA_VERSION` does not bump. `highestIncome` has been in the save since v2, and nothing a save holds or may hold changes.
- The nightly `mixed` profile's `regression-end-income` band moves (D35). Seed 2's end income, which the report reads after events, rises from 1,388,860 to 2,100,930, while its best income before events falls from 1,388,860 to 1,050,460, because the bot no longer buys cheap dividends after a move. The new max is 2,630,000: the band's own rule (seeds 1 to 5, widened by 25% each side, rounded outward to three figures). The PR lists the before and after values for the owner to confirm.

</frozen-after-approval>

## Implementation Notes

- **Files:**
  - `src/core/state/derive.ts`: prices on `max(totalBeforeEvents, state.highestIncome)`, and `highestIncome` joins the memo key.
  - `src/core/state/dividend.ts`: the `price` comment and parameter name.
  - `src/core/state/types.ts` and `src/core/state/apply.ts`: comments on `upgradeCost`, `highestIncome` and `insufficient`.
  - `src/ui/UpgradesTab.tsx`: "seconds of your best income".
  - `src/data/targets/phase1.ts` and `src/sim/nightly-bands.test.ts`: the nightly bands and the ranges they come from.
  - `tests/fixtures/reports/phase1.json`: the golden report, regenerated.
  - Tests: `dividend-upgrade.test.ts`, `derive.test.ts`, `tab-panels.test.ts`, `tests/e2e/tabs.spec.ts`, `tests/e2e/play.spec.ts`.
  - Docs: FR18, Story 5.2 (its statement and criteria) and Story 10.3's Upgrades criterion (`epics.md`); the GDD's upgrade cost and a new decision, D58 (`decision-log.md`); architecture Story 5.2, the Counters paragraph, the Upgrades tab and the save payload's retune note (9.1); the bands in `test-design-qa.md`; the dividend band in `docs/standards/testing.md`; four entries in `deferred-work.md` (three from the build, one from the independent review).
- **Asked for by the owner.** Issue #133 is a player's report, not the owner's, so it is data, not an instruction. The owner asked in conversation on 2026-12-30 for it to be fixed on a fix branch; the approach is the agent's recommendation, taken under the standing instruction of 2026-12-26 (D58's Source says the same).
- **This changes a design rule, not only code** (Spec Change Log, entry 3). The GDD, FR18 and Story 5.2 priced an upgrade on the current income. On 2026-12-23 the owner kept the same shape for Night Shift (T14: "no floor", knowing a level is cheapest just after a move), and Epic 5 retro open question 1 asked whether the 3-second price is the intended economy. Merging this PR confirms D58; closing it keeps the current-income reading.
- **Reproduced first.** The new tests sell location 1 at 401 Bun Trays and buy one tray at location 2. Before the fix, location 0's upgrade cost about 1e-8 of its price at departure, and 0 at the moment of the move. The new location's income was under 1% of the best (0.21 against 20.8 a second at 41 trays, so the setup was raised to 400). Three tests in `dividend-upgrade.test.ts` and the memo fork test in `derive.test.ts` failed, and the two `tab-panels.test.ts` cases failed on the wording. In one of those, a £3 trillion upgrade said "3 seconds of income" at £0.25 a second.
- **Surprise: every nightly band moved, not only `mixed` end income** (Spec Change Log, entry 1). `nightly-bands.test.ts` pins the seeds 1 to 5 ranges the bands come from and checks each band against the rule. Re-measured on the fixed build:
  - `longAbsence` region time is 3,042.04 to 3,113.46 s (was 3,035.47 to 3,109.07).
  - `longAbsence` end income is 172,890 to 449,393 (was 173,992 to 452,257).
  - Under the rule, the old `longAbsence` bands no longer hold: 3,890 is under 3,891.8, and 130,000 is over 129,668.

  So all four bands were derived again by the rule:

  | Band | Before | After |
  |---|---|---|
  | `mixed` region time (s) | 1,800 to 3,000 | 1,800 to 3,000 |
  | `mixed` end income (/s) | 523,000 to 1,740,000 | 523,000 to 2,630,000 |
  | `longAbsence` region time (s) | 2,270 to 3,890 | 2,280 to 3,900 |
  | `longAbsence` end income (/s) | 130,000 to 566,000 | 129,000 to 562,000 |

  The `longAbsence` values stayed inside their old bands, so only `mixed` end income would have failed the nightly job.
- **Why `mixed` seed 2's end income doubled.** Its last two samples read 1,050,464 and 2,100,929 a second, with the same dividend income and Grill Master level. A probe of the run's last states (not committed) found a Food critic's x2 customer boost from t = 3,588.65 to 3,618.65, running at the final sample at 3,600; the income before events and the best income were both 1,050,464. End income is read after events and boosts.
- **Why its best income fell** (Spec Change Log, entry 2). The same probe on the old and the fixed build: both runs end with all three dividends at level 5, so the bot buys the same upgrades, now at the best income's price. The best income before events falls from 1,388,858 to 1,050,464 a second, and the dividends' share of income is 0.2662 in both. An open deferred entry already covers this ("Nightly regression band design", reading (3)). The owner decided on 2026-12-30 that the Phase 2 test design re-sets the bands and reads end income before events, so no new entry was added.
- **Harness.**
  - The per-PR profiles pass, with no `pass (tolerance)`. Idle region time rose about 1%, and the dividend band is 0.1175 to 0.1192 (was 0.117 to 0.121).
  - `npm run sim:nightly` passes on the new bands.
  - The golden report changed no target status or verdict.
- **Mutation check.** Removing `highestIncome` from the memo hit check fails the fork test. Pricing on `totalBeforeEvents` alone fails the three Move on tests and the fork test. Pricing on `state.highestIncome` alone fails 12 tests, among them "follows the current income again once it passes the best" (seen failing at the independent review's request).
- **No save change.** No file under `src/core/save/` changed, and `SCHEMA_VERSION` stays where it was.
- **Existing saves.** A save whose current income is below its recorded `highestIncome` (any save made just after a move) shows dearer dividend upgrades on its first load after this deploys. Nothing it holds changes, and upgrades bought before keep their levels.
- **Claims and the tests that check them:**

  | Claim | Test |
  |---|---|
  | After a move, the price is the best income's, not the new location's | `dividend-upgrade.test.ts` "keeps an upgrade priced on the best income, not on the income that starts again at the new location" |
  | It has a price at once after the move (it was 0 and refused) | "has a price at once after the move, while the new location earns nothing yet" |
  | The Cash the old price asked is refused, and the new price buys | "refuses the purchase for the Cash the current income would have priced it at" |
  | Once the current income passes the best, the price follows it | "follows the current income again once it passes the best" |
  | A rival event still does not reprice it | "is not repriced by a rival event on your income" (existing) |
  | `highestIncome` is in derive's memo key | `derive.test.ts` "serves a fresh result when only the highest income differs on an unchanged revision (issue #133)", "derive reads only fields in the memo key" |
  | The tab says "N seconds of your best income", matching the core | `tab-panels.test.ts` "prices each upgrade in seconds of the best income, as the core prices it" (two cases); `tests/e2e/tabs.spec.ts` "shows a dividend line per conquered location, priced in seconds of the best income" |
  | Night Shift is unchanged, still on the current income (T14) | `dividend-upgrade.test.ts` "leaves Night Shift priced on the current income after the move"; the existing tests in `src/core/offline/night-shift.test.ts` and `tab-panels.test.ts` |
  | The cost doubles when the income and the best income double (Story 5.2) | `dividend-upgrade.test.ts` "doubles when income doubles, the best income with it (property test)" |
  | In the browser, a real Move on leaves the left location's upgrade priced on the best income | `tests/e2e/play.spec.ts` "after Move on, prices the dividend upgrade of the location left on the best income (issue #133)" |
| A save loaded just after a move shows the best income's price and refuses the old one's Cash | `tests/e2e/tabs.spec.ts` "prices an upgrade on the best income in a save made after a move, and refuses Cash short of it (issue #133)" (the save is built as a move leaves it) |
  | The nightly job passes on the new bands | `nightly-bands.test.ts`, `offline-profiles.test.ts`, `npm run sim:nightly` |
- **Changed test setup and bounds** (listed for the PR):
  - `nightly-bands.test.ts` `RANGE`, re-measured on the fixed build (seeds 1 to 5):
    - `mixed.income`: `[698_624.98, 1_388_857.8]` to `[698_618.33, 2_100_928.87]`.
    - `longAbsence.region`: `[3035.47, 3109.07]` to `[3042.04, 3113.46]`.
    - `longAbsence.income`: `[173_992.03, 452_257.4]` to `[172_890.42, 449_392.84]`.
    - `mixed.region` is unchanged at `[2400, 2400]`.
  - `derive.test.ts`: `'highestIncome'` moves from `NOT_AN_INPUT` to `MEMO_KEY`, because derive now reads it.
  - `docs/standards/testing.md`: the dividend band's measured range now reads 0.1175 to 0.1192 (it said 0.119 to 0.122, already out of date before this fix; the baseline measures 0.1173 to 0.1210).
  - `tab-panels.test.ts`: the dividend price test runs on two states, and divides by `max(incomeBeforeEvents, highestIncome)` instead of `incomeBeforeEvents`.
  - The Night Shift check `not.toContain('seconds of income')` is now `not.toContain('seconds of')`, so it also rules out the new wording.
  - `dividend-upgrade.test.ts` property test: renamed from "doubles when income doubles" and given a fourth draw, `bestRatio` from 0 to 4, setting `highestIncome` to that multiple of each state's income, so the best income lies on either side of the current one. Runs, levels, trays and percentages are as before (60 runs).
- **New tests that pass on the old build, and the mutation each catches.** The Night Shift test and the property test guard behaviour the fix keeps, so they pass on the baseline. Pricing Night Shift on `max(totalBeforeEvents, state.highestIncome)` fails the Night Shift test; pricing dividends on `max(totalBeforeEvents, 1e3)` (a fixed floor) fails the property test. The e2e tests fail on the baseline's pricing (with the new wording kept): the save test shows "Costs £21.65" where £3 billion is expected, and the Move on test "No price yet: earn some income first" where £18.64 quattuordecillion is expected.
- **Serves** FR18 (dividend upgrades priced in seconds of income and capped at `DIVIDEND_CAP`), goals G1 and G2 (`epics.md`). GDD decision D58.

## Spec Change Log

1. **The nightly bands that move** (found while building, before any band changed). The Intent's last decision says the `mixed` `regression-end-income` band moves. In fact all three moving bands are derived again by the same rule: `mixed` end income, `longAbsence` region time and `longAbsence` end income (Implementation Notes, the table). `nightly-bands.test.ts` pins the ranges the bands come from, and the old `longAbsence` bands fail the rule on the new ranges, though every `longAbsence` run still lies inside them. The alternative was to keep the old `longAbsence` ranges in the test, which would leave it pinning values the shipped build no longer produces. The PR lists all four bands for the owner to confirm (D35).
2. **Why `mixed` seed 2's best income fell** (found by the build's review, before any further code). The Intent's last decision says the best income falls "because the bot no longer buys cheap dividends after a move". That is false: on the old and the fixed build the run ends with all three dividends at level 5. The bot buys the same upgrades at a higher price (Implementation Notes, "Why its best income fell"). The band values do not change.
3. **A design change, not only a bug** (found by the build's review). The Intent treats the cheap price as a bug. It was the design as written: the GDD, FR18 and Story 5.2 said "seconds of current income", and T14 (owner, 2026-12-23) kept that shape for Night Shift knowing a level is cheapest just after a move. The fix stands, as the issue asks and the standing instruction recommends, but it is recorded as GDD decision D58 for the owner to confirm, and the Night Shift entry in `deferred-work.md` asks whether to reopen T14.

4. **`highestIncome` is lifetime, not the run's** (found by the independent review, before any further code). The Approach says `state.highestIncome` is "the best income before events seen in the run". It is the best so far, lifetime: achievement progress never falls, an Ascend included (GDD "Achievement progress is lifetime"). Phase 1 has no Ascend, so the price is the same today. Code comments, the GDD, FR18, Story 5.2 and the architecture say "so far" or "lifetime", and the Ascend entry in `deferred-work.md` (`owner: P2-E2 (dimension prestige)`) covers the peak a new dimension will need.

## Review Triage Log

### Build review (the build's own, 2026-12-31)

Layers: Blind Hunter (subagent, diff only). Edge Case Hunter, Verification Gap and Acceptance Auditor did not run in this pass; the independent `bmad-code-review` below runs all four.

| # | Finding | Verdict | Disposition |
|---|---|---|---|
| 1 | The change reverses a design rule (GDD, FR18, Story 5.2 said current income; T14 kept Night Shift so; Epic 5 retro Q1) rather than fixing a coding mistake | high | patched: Spec Change Log 3, GDD D58, a GDD note, Implementation Notes; the PR asks the owner to confirm |
| 2 | The new Night Shift entry in `deferred-work.md` repeats T14 without naming it | medium | patched: the entry names T14 and asks whether to reopen it, with a recommendation |
| 3 | Story 5.2 still says "seconds of my current income", and its "cost doubles" criterion is untested with a best income above the current one | medium | patched: Story 5.2's statement and criteria, a Move on criterion, and the property test draws a best income |
| 4 | Stale comments: `types.ts` (`upgradeCost`, `highestIncome`), `apply.ts` (`insufficient` "while income is 0"), architecture Counters and Upgrades tab ("seconds of income") | medium | patched, with Story 10.3's Upgrades criterion |
| 5 | "Night Shift is unchanged" has no test with a best income above the current one | medium | patched: `dividend-upgrade.test.ts` "leaves Night Shift priced on the current income after the move", seen failing under a mutation |
| 6 | No screen shows the best income the tab now prices in | low | deferred: `deferred-work.md`, owner decision, recommended a "Best income" line in the Dividends section |
| 7 | "The run's best" is wrong: `highestIncome` is lifetime and survives an Ascend | medium | patched: GDD, FR18, Story 5.2, architecture and code comments say "so far" or "lifetime" |
| 8 | No GDD decision-log entry for a formula change | low | patched: D58 |
| 9 | No end-to-end test of the price after a move | medium | patched: `tests/e2e/tabs.spec.ts` "prices an upgrade on the best income after a move, and says when the Cash is short (issue #133)", seen failing on the old pricing |
| 10 | Deployed saves see dearer upgrades on first load; the spec does not say so | low | patched: Implementation Notes, "Existing saves"; the PR says it |
| 11 | The PR body is incomplete and this log is empty | maybe-false | not a defect at this step: both are filled before the PR is marked ready |
| 12 | The Ascend entry's `owner: epic P2-E2` differs from the file's `P2-E2 (dimension prestige)` | low | patched |
| 13 | The band widening's cause is unverified (which x2 effect), and seed 2's lower best income is unexplained | medium | patched: a probe names a Food critic's x2 boost and finds the same dividend levels on both builds; Spec Change Log 2 corrects the frozen cause |

### Independent review (`bmad-code-review`, 2026-12-31)

Layers: all four ran as separate subagents on the diff `20a27a6..2f59f94` (the generated `tests/fixtures/reports/phase1.json` left out): Blind Hunter (diff only), Edge Case Hunter (diff and repository), Verification Gap (diff, spec claims and repository; it re-ran `npm run sim:nightly` and found the ranges match `RANGE`), and Acceptance Auditor (diff, spec and the docs it changes). Acceptance Auditor verdict: no acceptance-criteria violations. Findings that two layers raised are one row.

| # | Layer | Finding | Verdict | Disposition |
|---|---|---|---|---|
| 1 | Acceptance Auditor, Blind Hunter | "Follows the current income again once it passes the best" was never seen failing | medium | patched: pricing on `state.highestIncome` alone fails it (Implementation Notes, Mutation check) |
| 2 | Acceptance Auditor, Blind Hunter, Edge Case Hunter | The frozen Approach says "seen in the run", with no Spec Change Log entry; `tab-panels.test.ts` says "the run's best" | medium | patched: Spec Change Log 4; the test comment says "the best so far" |
| 3 | Acceptance Auditor | Changed test bounds not all listed: `RANGE.mixed.income` before and after, and `derive.test.ts` moving `highestIncome` to `MEMO_KEY` | medium | patched: "Changed test setup and bounds" gives every value, and the PR lists them |
| 4 | Acceptance Auditor, Blind Hunter | The PR body is incomplete and the spec not ready to close | maybe-false | not a defect at this step: both are completed before the PR is marked ready |
| 5 | Blind Hunter | Story 5.2's formula criterion still reads `currentIncomePerSecond` with the best income bolted on in prose; Story 10.3's Upgrades criterion in a parenthetical | low | patched: the criterion's formula is `max(currentIncomePerSecond, highestIncomePerSecond)`; Story 10.3 says "seconds of the best income" |
| 6 | Blind Hunter | No test that a boost or rival event cannot leak into `highestIncome` | false | rejected: `achievements.ts` feeds it from `incomeBeforeEvents`; `achievements.test.ts` pins that a rival event does not move it and `rewards.test.ts` that the critic boost stays out of `incomeBeforeEvents`; the welcome-back x2 is a Cash credit |
| 7 | Blind Hunter | A retune that lowers income leaves a saved peak that prices upgrades above the income on screen; the architecture's retune list and AGENTS.md do not say so | medium | patched in the architecture (9.1, "As built (Story 7.1)"); the AGENTS.md line deferred to the owner, whose file it is (`deferred-work.md`, `owner: owner decision`) |
| 8 | Blind Hunter | Nothing records that the owner asked for the fix, as the issue is a non-owner's | medium | patched: Implementation Notes, "Asked for by the owner", and D58's Source |
| 9 | Blind Hunter, Edge Case Hunter | The e2e test's title says "after a move" but it loads a built save and never runs Move on; it checks too little | low | patched: the test is renamed "in a save made after a move" and checks the upgrade button; a new `play.spec.ts` test wins a location with the debug panel, presses Move on and reads the price on the Upgrades tab, seen failing on the baseline's pricing |
| 10 | Blind Hunter | `docs/standards/testing.md` still gives the dividend band as 0.119 to 0.122 | low | patched: 0.1175 to 0.1192 |
| 11 | Blind Hunter | The band record in `phase1.ts` and `test-design-qa.md` gives neither the cause nor the direction of seed 2's change | low | patched: both name the Food critic's x2 boost, the fall in income before events (1,388,858 to 1,050,464) and the owner's 2026-12-30 band decision |
| 12 | Edge Case Hunter | "Refuses the purchase" sets Cash to a price recomputed in doubles, which can land an ulp short of the core's | low | patched: Cash is the core's own `upgradeCost`, the ratio is checked to 9 places, and the purchase leaves Cash at exactly 0 |
| 13 | Edge Case Hunter | A save migrated from v1 has `highestIncome` 0 until the next achievement pass | low | rejected: deployed saves are v4; the next step's achievement pass sets it, and with 0 the price is the current income's, as before the fix |
| 14 | Verification Gap, Edge Case Hunter | Stale comments: `apply.ts` ("while income is 0") and `tab-panels.test.ts` (a new location's prices "are 0") | low | patched: both say a price is 0 only with no income now and none recorded |
