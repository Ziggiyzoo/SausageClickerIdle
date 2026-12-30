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
  - `src/ui/UpgradesTab.tsx`: "seconds of your best income".
  - `src/data/targets/phase1.ts` and `src/sim/nightly-bands.test.ts`: the nightly bands and the ranges they come from.
  - `tests/fixtures/reports/phase1.json`: the golden report, regenerated.
  - Tests: `dividend-upgrade.test.ts`, `derive.test.ts`, `tab-panels.test.ts`, `tests/e2e/tabs.spec.ts`.
  - Docs: FR18 and Story 5.2's first criterion (`epics.md`), the GDD's upgrade cost, architecture Story 5.2 and the Upgrades tab, and the bands in `test-design-qa.md`.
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
- **Why `mixed` seed 2's end income doubled.** Its last two samples read 1,050,464 and 2,100,929 a second, with the same dividend income and Grill Master level. A x2 effect, an event or a customer boost, was running at the final sample. End income is read after events and boosts. An open deferred entry already covers this ("Nightly regression band design", reading (3)). The owner decided on 2026-12-30 that the Phase 2 test design re-sets the bands and reads end income before events, so no new entry was added.
- **Harness.**
  - The per-PR profiles pass, with no `pass (tolerance)`. Idle region time rose about 1%, and the dividend band is 0.1175 to 0.1192 (was 0.117 to 0.121).
  - `npm run sim:nightly` passes on the new bands.
  - The golden report changed no target status or verdict.
- **Mutation check.** Removing `highestIncome` from the memo hit check fails the fork test. Pricing on `totalBeforeEvents` alone fails the three Move on tests and the fork test.
- **No save change.** No file under `src/core/save/` changed, and `SCHEMA_VERSION` stays where it was.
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
  | Night Shift is unchanged | the existing Night Shift tests in `src/core/offline/night-shift.test.ts` and `tab-panels.test.ts` |
  | The nightly job passes on the new bands | `nightly-bands.test.ts`, `offline-profiles.test.ts`, `npm run sim:nightly` |
- **Changed test setup and bounds** (listed for the PR):
  - `nightly-bands.test.ts` `RANGE`: re-measured values, as in the table above.
  - `tab-panels.test.ts`: the dividend price test runs on two states, and divides by `max(incomeBeforeEvents, highestIncome)` instead of `incomeBeforeEvents`.
  - The Night Shift check `not.toContain('seconds of income')` is now `not.toContain('seconds of')`, so it also rules out the new wording.
- **Serves** FR18 (dividend upgrades priced in seconds of income and capped at `DIVIDEND_CAP`), goals G1 and G2 (`epics.md`).

## Spec Change Log

1. **The nightly bands that move** (found while building, before any band changed). The Intent's last decision says the `mixed` `regression-end-income` band moves. In fact all three moving bands are derived again by the same rule: `mixed` end income, `longAbsence` region time and `longAbsence` end income (Implementation Notes, the table). `nightly-bands.test.ts` pins the ranges the bands come from, and the old `longAbsence` bands fail the rule on the new ranges, though every `longAbsence` run still lies inside them. The alternative was to keep the old `longAbsence` ranges in the test, which would leave it pinning values the shipped build no longer produces. The PR lists all four bands for the owner to confirm (D35).

## Review Triage Log
