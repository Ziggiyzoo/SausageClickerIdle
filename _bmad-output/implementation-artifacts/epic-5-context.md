# Epic 5 Context: Location prestige, dividends, Shares and Franchise tree

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Conquered locations keep paying after the player moves on, so moving on feels like growing a business rather than starting over. Each conquered location pays a Cash dividend and yields Shares; the player upgrades dividends and spends Shares on a four-upgrade Franchise tree. This epic makes the Epic 4 departure record (`startDividendPct`, `dominanceBonus`) pay out, and it carries the balance targets (NFR9, NFR10) that only become measurable once dividends exist: the dividend band and the `move-on-delay` ratio. Every story is gated by a passing harness run (`make integration`).

## Stories

- Story 5.1: Conquered locations pay dividends
- Story 5.2: Dividend upgrades
- Story 5.3: Shares from conquered locations
- Story 5.4: Franchise tree

## Requirements & Constraints

- Each conquered location pays `dividendPct(location) * currentLocationIncome` as Cash on its own line. `currentLocationIncome` is the income of the location the player is in, excluding every dividend line (dividends never feed their own base; owner decision). Percentages add and never multiply (property test). Dividend lines are part of total income, and share uses the total.
- Move on keeps dividends, Shares, the Franchise tree and achievements. Cash, items and Grill Master reset (Epic 4).
- Dividend upgrade cost is `DIVIDEND_UPGRADE_SECONDS * currentIncomePerSecond * DIVIDEND_UPGRADE_GROWTH^k`, `k` being upgrades already bought at that location, so cost doubles when income doubles (property test). Each upgrade adds `DIVIDEND_STEP`, never above `DIVIDEND_CAP`; a purchase at the cap is rejected with state unchanged.
- Shares per second per conquered location: `SHARES_BASE * SHARES_TIER_GROWTH^(regionTier - 1) * (1 + dominanceBonus)`. Shares accrue exactly across boundaries (step-size invariance), are stored as `Big`, and total Shares earned is tracked separately for achievements.
- Franchise tree upgrades: Sharper Tongs (counter strength), Open Late (customer interval, consumed in Epic 9), Float in the Till (starting Cash after Move on, minutes of previous income per level) and Franchise Handbook (global income multiplier per level). Level limit, base cost and cost growth are config keys (a top-level `franchise` list). Owner decisions of 2026-12-21: OD4(a) a `winCheck` property test (a recorded win never precedes the threshold and never un-sets); OD5 Open Late derives a customer-interval factor (consumed in Epic 9) and Float in the Till gives, after Move on, minutes x level x the previous location's total income per second measured at the Move on. `{type:'buyFranchise', id}` rejects insufficient Shares, an unknown id or a maxed level with state unchanged (ASVS 2.2.1). The tree has no QoL unlocks.
- Balance targets: dividends are 10 to 40% of total income across every location of a region except its first and last (locations 2 and 3 of region 1; values in `data/targets/phase1.ts`), for `idle`, `active` and `baseline`. The stall rule and the Epic 4 targets must still pass. The `move-on-delay` target compares region 1 completion with and without the `DOMINANCE_TIME_CAP` wait (waiting may finish at most 10% faster).
- The dividend band may be infeasible at placeholder values: with `DIVIDEND_CAP` 0.15 one conquered location gives at most about 13% of income, so the band depends on dividend upgrades. If the harness shows it failing, retuning `DIVIDEND_CAP` or `DIVIDEND_STEP` is the owner's call. Balance placeholders are agent-proposed; acceptance criteria name keys, never literals.
- Dividends, Shares and the tree persist across Move on and are wiped only by dimension prestige (later phase).

## Technical Decisions

- `state.conquered` is an append-only list of departure facts (`region, location, peakShare, secondsHeld, dominance, startDividendPct, dominanceBonus`); it is not keyed or unique. Epic 5 keeps its per-location mutable fields (upgrades bought, current dividend percentage) in its own state, not in that list. `derive` has read `conquered` since Story 5.1 and keys its memo on it. Any purchase that changes a derived value must bump the revision.
- The final location's record is made at the win with `secondsHeld` 0 and is not refreshed in Phase 1 (owner-confirmed). Owner decision OD2 (2026-12-21): it is not refreshed, and the current location never pays a dividend to itself. Dominance at Move on delay 0 is near zero (start dividend about 0.02), so the `active` profile earns small dividends and `activeHeld` large ones.
- Core stays pure (no clock, no `Math.random`); the same `step` serves live loop, harness and offline. Cash and Shares integrate exactly across boundaries; rival income stays on its closed form. Offline settle (Epic 6) counts dividends as a component of income and accrues Shares from the conquered locations' per-second yield.
- `counterStrength` in `Derived` is `COUNTER_STRENGTH_BASE x signature x hook`. The hook is the optional `counterStrength(state)` function passed as `createCore`'s third argument (`DeriveHooks`), neutral 1 until Sharper Tongs supplies it. It must return a positive finite number or `derive` throws a `StateError`.
- Entitlements: `apply`, `step`, the runtime and `checkWin` each build their own empty entitlement set (derive's memo keys it by Set identity). The first Epic 5 story whose derived value reads entitlements must thread one context through all three and test that `apply` and `derive` agree on cost (entitlement threading is Story 6.5's, owner decision 2026-12-21).
- `winCheck` is called by every income-changing path (`apply` after buy and counting clicks, `step` after each boundary). Dividend upgrades and Franchise purchases change income, so they must call it too. Add a property test that the recorded win never precedes share reaching `WIN_THRESHOLD`, never un-sets, and that `winCheck` is a no-op after every action in a random sequence.
- Harness: add `dividend` and `moveOn` stage producers (the `dividend` stage's `value` is the dividend share of income; the `moveOn` stage's `value` is the paired ratio). Pair an `active` run with an `activeHeld` run for `move-on-delay`, decide what a held profile is measured against (it is currently judged against `active` timing targets, so a larger `DOMINANCE_TIME_CAP` would fail), report Shares over time, and add `paybackPolicy` buying of dividend and Franchise upgrades by payback in seconds of income. Then switch `--phase-exit` on in `scripts/ci-sim-args.mjs`; changing CI workflow args is the owner's.
- Before the first harness story, split `src/sim/run.ts` (`runOne` is one very large function) by extracting stage recording, event and counter bookkeeping and Move on handling, with no behaviour change and the golden unchanged.
- Save payload (Epic 7) carries `dividends`, `shares` and Franchise levels; add them to `serializeState`. Tests: property tests (fast-check) for additive dividends, cost scaling and bounds. Behaviour changes update the architecture or story file in the same PR. `idle` first-win sits at 96 to 98% of its nominal ceiling, so watch early `idle` income when adding multipliers.
- Slow tests: `make unit` is about 71 s, and the golden test re-runs whole-region runs. Watch it as stages are added.

## Cross-Story Dependencies

- 5.2 needs 5.1's dividend lines and per-location state. 5.3 needs the `dominanceBonus` from the conquered record (Story 4.3) and is independent of 5.1 and 5.2 otherwise. 5.4 needs 5.3's Shares and supplies the `counterStrength` hook (Story 4.6).
- The `dividend` and `moveOn` stage producers and the CI `--phase-exit` switch-on land with the dividend stories, and 5.2 owns the dividend-band target.
- Depends on Epic 4 (win, Move on, departure record, `counterStrength` hook, harness stages, `activeHeld`) and Epic 3 (targets, stall detection).
- Feeds Epic 6 (offline settle credits dividends and Shares), Epic 7 (save payload for dividends, Shares and tree levels; the persisted events-countered count), Epic 8 (Shares-earned counters and dividend achievements such as Dividend Day, Loyalty Card Scheme x1.25 on dividend income) and Epic 9 (Open Late consumed by the customer interval).
- Open deferred-work entries owned by Epic 5 (read `deferred-work.md` before starting): the `dividend`, `moveOn` and location producers and a real multi-location scenario, the `move-on-delay` measurement and `--phase-exit` in CI, and the `winCheck` property test.
