---
title: 'Story 5.2: Dividend upgrades'
type: 'feature'
created: '2026-12-21'
baseline_commit: '5ccfa958f0236ab777499e4d3ce47a56c600fecf'
status: 'in-progress'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A conquered location's dividend is fixed at its starting percentage, so dividends stay below the 10% band floor and the `dividend-band` and `move-on-delay` targets cannot be measured. Serves FR18, G1, G2 (epics.md, Story 5.2). Balance-affecting.

**Approach:** A `buyDividend` action raises one location's percentage by `DIVIDEND_STEP` (never above `DIVIDEND_CAP`) for `DIVIDEND_UPGRADE_SECONDS * income * DIVIDEND_UPGRADE_GROWTH^k`. The harness buys upgrades by payback, measures the dividend share across every location of a region except its first and last (D21), and pairs an `active` run with an `activeHeld` run for the `move-on-delay` ratio (owner decision 2026-12-21, OD3).

## Boundaries & Constraints

**Always:** Upgrade levels live in state of their own (`dividendLevels`), never in the append-only `conquered` list. A purchase that changes a derived value bumps the revision, joins derive's memo key, and runs the win check. Percentages add, never multiply. Config keys, no literals. `core` stays pure. Owner decisions OD1 (only `DIVIDEND_STEP`, `DIVIDEND_CAP`, `DIVIDEND_UPGRADE_SECONDS`, `DIVIDEND_UPGRADE_GROWTH`, `SHARES_BASE` and the four Franchise base costs and growths may be retuned, each owner-to-confirm with before and after harness numbers), OD2 (the current location never pays itself), OD3 and OD4(d) apply.

**Never:** Shares, the Franchise tree, `winCheck` property test, entitlement threading (Stories 5.3, 5.4, 6.5); a change to targets' nominal bounds, `TOLERANCE`, formulas, the Epic 2 economy or Epic 4 rival values; `--phase-exit` in CI (stays off: `milestone-1000-reachable` needs later regions; owner decision OD4(d)); a UI; a save loader; any dependency.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Cost | `k` bought at a place, total income I | `DIVIDEND_UPGRADE_SECONDS * I * DIVIDEND_UPGRADE_GROWTH^k`; doubles when I doubles | N/A |
| Buy | affordable, below cap | Cash falls by the cost, level `k+1`, percentage up by `DIVIDEND_STEP` (clamped to the cap), revision bumped, win check run | N/A |
| At cap | percentage at `DIVIDEND_CAP` | state unchanged (same object) | `maxed` |
| Short of Cash | cost above Cash | state unchanged | `insufficient` |
| Unconquered | no paying record: not conquered, or the current location | state unchanged | `notConquered` |
| Bad payload | non-integer or out-of-config region or location | state unchanged | `unknown` |
| Move on | levels held | levels kept across Move on | N/A |
| Win by upgrade | upgrade lifts share to `WIN_THRESHOLD` | win recorded in the same action | N/A |
| Dividend window | region with n locations | stage `dividend`: dividend income over total income, summed over locations 2 to n-1 | no stage for n < 3 |
| Pair | `activeHeld` and `active`, same seed | stage `moveOn`, `value` = held region time over `active` region time | none when either run has no region stage |

</frozen-after-approval>

## Code Map

- `src/core/state/types.ts`, `state.ts` -- `GameState.dividendLevels` (keyed `region.location`), `DividendLine` gains `level`, `maxed`, `upgradeCost`; `serializeState` saves the levels.
- `src/core/state/derive.ts` -- percentage = `min(CAP, start + level * STEP)`; cost on total income before events; `dividendLevels` joins the memo key.
- `src/core/state/apply.ts` -- `buyDividend` action and its results.
- `src/sim/policy.ts`, `run.ts` -- payback candidates for upgrades; `Choice.dividend`.
- `src/sim/recorder.ts` -- the `dividend` stage over the D21 window.
- `src/sim/pair.ts` (new), `cli.ts`, `profiles.ts` -- the paired `moveOn` stage.
- `src/data/targets/phase1.ts`, `src/sim/targets.ts` -- `held` group for `activeHeld`; `moveOn` required only for it.
- Reuse `winCheck`, `bumpRevision`, `emit`, `deepFreeze`. Do not change `src/core/rival/*`, `moveon.ts`.

## Tasks & Acceptance

**Execution:**
- [ ] Tests first, each seen red: `src/core/state/dividend-upgrade.test.ts`, `derive.test.ts`, `policy.test.ts`, `recorder.test.ts`, `pair.test.ts`, `targets.test.ts`, `stages.test.ts`, `cli.test.ts`, `run.test.ts`
- [ ] `src/core/state/*` -- upgrades in core
- [ ] `src/sim/*`, `src/data/targets/phase1.ts` -- policy, `dividend` and `moveOn` stages, `held` group
- [ ] Retune only if the band fails (OD1); regenerate `tests/fixtures/reports/phase1.json`
- [ ] Docs: epics.md (Story 5.2 additions), architecture, testing standard, deferred-work.md, sprint-status.yaml

**Acceptance Criteria:**
- Given a conquered location with `k` upgrades bought, when I derive the cost, then it equals `DIVIDEND_UPGRADE_SECONDS * currentIncomePerSecond * DIVIDEND_UPGRADE_GROWTH^k`.
- Given an upgrade is bought, when it applies, then that location's percentage rises by `DIVIDEND_STEP`, never above `DIVIDEND_CAP`, and a purchase at the cap is rejected with the state unchanged.
- Given the cost, when my income doubles, then the cost doubles (property test).
- Given the harness policy, when it chooses, then it buys dividend upgrades by payback in seconds of income.
- Given the dividend-band target, when `idle`, `active` and `baseline` run, then dividends are 10 to 40% of total income across every location of a region except its first and last (D21), the run passes, and the stall rule and the Epic 4 targets still pass.
- Given a paired `activeHeld` and `active` run (OD3), when the harness runs, then `move-on-delay` is measured; `activeHeld` is judged only on it and the stall rule.

## Implementation Notes

## Spec Change Log

## Review Triage Log

## Design Notes

`currentIncomePerSecond` is read as the player's total income before events (`incomeBeforeEvents`), not the location income: the GDD names it apart from `currentLocationIncome`, "my income" is the total, and before events keeps a rival event from repricing. Owner to confirm.
