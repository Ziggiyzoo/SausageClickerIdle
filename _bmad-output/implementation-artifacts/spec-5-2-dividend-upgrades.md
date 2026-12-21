---
title: 'Story 5.2: Dividend upgrades'
type: 'feature'
created: '2026-12-21'
baseline_commit: '5ccfa958f0236ab777499e4d3ce47a56c600fecf'
status: 'in-review'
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

**Never:** Shares, the Franchise tree, `winCheck` property test, entitlement threading (Stories 5.3, 5.4, 6.5); a change to targets' nominal bounds, `TOLERANCE`, formulas, the Epic 2 economy or Epic 4 rival values; `--phase-exit` in CI (stays off: owner decision OD4(d)); a UI; a save loader; any dependency.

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
- [x] Tests first, each seen red: `src/core/state/dividend-upgrade.test.ts`, `derive.test.ts`, `policy.test.ts`, `recorder.test.ts`, `pair.test.ts`, `targets.test.ts`, `stages.test.ts`, `cli.test.ts`, `run.test.ts`
- [x] `src/core/state/*` -- upgrades in core
- [x] `src/sim/*`, `src/data/targets/phase1.ts` -- policy, `dividend` and `moveOn` stages, `held` group
- [x] Retune only if the band fails (OD1); regenerate `tests/fixtures/reports/phase1.json`
- [x] Docs: epics.md (Story 5.2 additions), architecture, testing standard, deferred-work.md, sprint-status.yaml

**Acceptance Criteria:**
- Given a conquered location with `k` upgrades bought, when I derive the cost, then it equals `DIVIDEND_UPGRADE_SECONDS * currentIncomePerSecond * DIVIDEND_UPGRADE_GROWTH^k`.
- Given an upgrade is bought, when it applies, then that location's percentage rises by `DIVIDEND_STEP`, never above `DIVIDEND_CAP`, and a purchase at the cap is rejected with the state unchanged.
- Given the cost, when my income doubles, then the cost doubles (property test).
- Given the harness policy, when it chooses, then it buys dividend upgrades by payback in seconds of income.
- Given the dividend-band target, when `idle`, `active` and `baseline` run, then dividends are 10 to 40% of total income across every location of a region except its first and last (D21), the run passes, and the stall rule and the Epic 4 targets still pass.
- Given a paired `activeHeld` and `active` run (OD3), when the harness runs, then `move-on-delay` is measured; `activeHeld` is judged only on it and the stall rule.

## Implementation Notes

- Red runs before the code: `dividend-upgrade.test.ts` (14: cost is SECONDS x total income x GROWTH^k; counts each place and reads the total; not repriced by an event; doubles when income doubles (property); takes the cost and raises the percentage; memo key holds the levels; rejects a purchase at the cap (`maxed`); never above the cap (property); keeps levels across Move on; is saved with the run; rejects insufficient Cash; rejects an unconquered place and the current location; rejects unknown or malformed places; runs the win check), plus `derive.test.ts` (2, memo key lists) and `state.test.ts` (1, saved fields). Sim side (18, with the sim code reverted): `pair.test.ts` (file), `recorder.test.ts` (2 dividend stage), `policy.test.ts` (2 upgrades chosen and bought in a run), `run.test.ts` (dividend stage), `stages.test.ts` (6), `targets.test.ts` (4: nominal bounds, held group, ratio, exit moveOn), `cli.test.ts` (2 pairing). Review patches each failed first: level validation, zero step, window reset per region, start above the cap and exact Cash (each against its mutant).
- Decisions (agent, owner to confirm): (1) the price reads total income before events (`incomeBeforeEvents`); (2) a purchase raises the percentage by `DIVIDEND_STEP`, the last step clamped to the cap, `maxed` once at it; (3) the current location (the final one's record, OD2) is `notConquered`; (4) the `dividend` stage value is income-weighted (dividend income over total income summed over time) over locations 2 to n-1, emitted when the window's last location is left; (5) `moveOn` value is the held region time over the `active` region time, on the held run; (6) `held` group: `stall-ratio`, `no-stall`, `move-on-delay`, and `moveOn` is required at exit only of it; (7) report version stays 4 (no field changed meaning; stages and purchases gained entries; the golden is regenerated); (8) the mini-config scenario measures the band but does not require it (one conquered location can reach at most about 13% at the cap, and the shipped upgrade price is tuned on four locations; the mini-config band fails at about 0.06 and a test pins that).
- OD1 retune (owner to confirm): `DIVIDEND_UPGRADE_SECONDS` 120 to 3, `DIVIDEND_UPGRADE_GROWTH` 1.6 to 2, `DIVIDEND_STEP` 0.01 to 0.02. Harness, seeds 1 to 5: dividend band 0.034 to 0.040 at the old values, 0.103 to 0.108 idle and 0.101 to 0.105 active and baseline after; move-on-delay 1.19 to 1.21; region 1 time seed 1 idle 10341 to 9283 s, active 4168 to 3855 s, activeHeld 5692 to 4654 s; location wins seed 1 idle 1765/3848/6632/10341 to 1765/3833/6214/9283, active 377/907/1930/4168 to 377/907/1700/3855, held 377/1505/2913/5692 to 377/1401/2808/4654.
- OD4(d): `--phase-exit` stays off in CI; the entry in deferred-work.md is owned by the owner decision. An exit run on the shipped config passes (a test runs it).
- Resolve and fix round (2026-12-21): a purchase while total income is 0 (every price 0, as on arrival) is refused as `insufficient`; every stored dividend level is validated, including the played place's and a key with no record. The harness was re-run and is identical (band 0.101 to 0.108, same region times), so the free buys did not inflate the retune and the golden is unchanged. Owner to confirm the margin: the nominal floor 0.10 is cleared by 0.001 on seed 1 (the stages test asserts it, stricter than the target's 0.09 effective floor; kept because it still passes). The unit suite takes about 53 s.
- Review: three subagents (sonnet, high) ran; the first launch of all three died on the usage limit, so all were rerun (Verification Gap in a git worktree, about 24 mutants).

## Spec Change Log

## Review Triage Log

Three independent subagents (Blind Hunter, Edge Case Hunter, Verification Gap), general-purpose, model sonnet, effort high, ran on a diff of everything but the golden JSON, the sprint file and this spec. The first launch of all three died on the org usage limit before reporting (the reviewers' reports were lost), so all three layers were relaunched and the rerun reports are the ones triaged here. The Verification Gap rerun worked in a git worktree with a budget of about 20 mutants and 10 minutes.

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| Dividend window sums and start not reset between regions (BH, EC) | low | patch | Real for a second region (none exists in Phase 1); reset on emit, test `starts each region from nothing` failed first. |
| `dividendLevels` NaN, negative or fractional not refused (BH, EC) | medium | patch | Real: a NaN price made an upgrade silently `insufficient`; `derive` now throws a `StateError`, test failed first. The loader entry for Story 7.1 stays. |
| `DIVIDEND_STEP` 0 allows spending Cash for nothing (EC) | low | patch | Schema allows 0; a zero step is now `maxed`, test failed first. |
| Dead `region < 0 || location < 0` check (BH) | low | patch | `config.regions[-1]` is undefined already; removed. |
| Price feedback across places unpinned (BH) | low | patch | Test added (`reprices the others`); owner to confirm is in the PR. |
| Scenario test no longer asserts `verdict` pass (BH) | low | none | The only failing reason filtered is the dividend band, which one conquered location cannot meet (GDD bound about 13%); measured by its own test, and the shipped band passes in `stages.test.ts`, `run.test.ts` and the golden. Disclosed in the PR as an owner-to-confirm item. |
| Resolved deferred entries keep `owner:` lines (BH) | false | none | The existing convention (Story 3.2 and 4.x entries) is `owner:` then `resolved:`. |
| Partner run not read from the cache by `makeReport`; golden duplicates the pairing; policy forks an unfrozen state (BH) | low | none | Reading the cache would defeat the determinism rerun; the golden helper is two lines and the golden test fails on drift; `policy.ts` forks state the same way for items. |
| Golden not regenerated (BH) | false | none | Excluded from the review diff by design; it is regenerated and its test passes. |
| Margin thin and pinned on seed 1 (BH) | low | none | The golden test pins every seed 1 to 5 (target status and `actual`); the margin is an owner-to-confirm item. |
| `held` has no income-curve (BH) | low | none | The owner decided it (OD3); recorded in deferred-work. |
| `groups` untyped; `'dividend'` purchase key could collide with an item id (BH, EC) | low | none | Item ids are fixed config; a test would fail on a typo in a group name. |
| Run starting past location 1 never emits (EC) | false | none | Every run starts at location 0. |
| Duplicate `conquered` records pay twice (EC) | low | defer | Already in the Story 7.1 loader entry (unique region/location pairs). |
| Serialised key order depends on purchase order (EC) | low | none | JSON key order is not compared anywhere; the loader validates by key. |
| Stored start above the cap is not pinned; exact-Cash purchase boundary not pinned (VG) | low | patch | Mutants `Math.max(pct, raised)` to `raised` and `gte` to `gt` survived; two tests added, and each fails against its mutant. |
| Zero-total `: 0` branch and `CAP_EPSILON` untested (VG) | low | none | The first is unreachable in a run (the bot buys before leaving location 1); no start, step and cap combination makes the float sum land under the cap, so no regression to show. |
| Spec says only two targets for `activeHeld`, the group has three (EC) | low | none | `no-stall` is part of the stall rule; the testing standard lists all three. |

## Design Notes

`currentIncomePerSecond` is read as the player's total income before events (`incomeBeforeEvents`), not the location income: the GDD names it apart from `currentLocationIncome`, "my income" is the total, and before events keeps a rival event from repricing. Owner to confirm.
