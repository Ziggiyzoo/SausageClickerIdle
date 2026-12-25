# Testing standard

## Two tiers

| Tier | Where | Runs | When |
|---|---|---|---|
| Fast | The agent's own environment | `make lint unit` | Before every push |
| Full | GitHub Actions, fresh hosted runner per job | `test` (`make lint unit`) and `integration` (`make migrate seed integration`) | Every PR and every push to `main` |

The `main` ruleset requires the `test` and `integration` checks, posted by
GitHub Actions, on an up-to-date branch. Check names are fixed: renaming a job
in `ci.yaml` blocks every merge until the ruleset is changed to match.

## Make targets

Each target exits non-zero on failure and never passes without running what it
names.

| Target | Contract |
|---|---|
| `lint` | Static checks and formatting, no network |
| `unit` | Tests with no external services |
| `migrate` | Applies all migrations to `DATABASE_URL`. A product with no database defines it as a documented no-op (see below) |
| `seed` | Loads synthetic data only; never real or personal data. A product with no database defines it as a documented no-op (see below) |
| `integration` | Tests against the built product, the migrated and seeded database where one exists, and other service containers |

Until the architecture phase defines them, every target fails with "not
configured yet". That is deliberate: CI must never pass without running tests.

## Products with no database

A product whose architecture records that it has no database may define
`migrate` and `seed` as documented no-ops. Each prints
`no database in this product` and exits 0.

- This is the only case where a target may exit 0 without running tests, and it
  covers these two targets only.
- `lint`, `unit` and `integration` must still run real checks and exit non-zero
  on failure. `integration` runs against the built product, for example a
  smoke test of the production build, a balance harness or browser end-to-end
  tests.
- The architecture states that the product has no database, and the owner
  approves the exception in the PR that defines the targets.

The golden balance report is a snapshot; regenerate it after an accepted balance change with `node src/sim/cli.ts run --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5 --out tests/fixtures/reports/phase1.json`.
The CI arguments live in `scripts/ci-sim-args.mjs`; `scripts/integration.mjs` and the golden test use it, and a test fails if this paragraph stops matching it.
`make unit` compares the golden with a fresh run: decisions, clicks, the conquered locations with their dominance, last-sample income, first purchase, each target's status and `actual`, and the verdict, as well as the config hash. Pacing drift with an unchanged config fails there.

In CI, `make integration` also prints the `compare` table against the golden to the log and appends it to the job summary under "Comparison with the golden report". It is information only and never gates.

## What the Phase 1 integration gate asserts today

The harness step of `make integration` runs the `idle`, `active`, `baseline` and `activeHeld` profiles and fails on:

- income that is not finite, or that decreases within a location (the income-curve target; the check restarts at each Move on, which resets income to 0, and reads income before timed event effects, so a rival event cutting income is not a fall);
- a first purchase later than its bound;
- a Phase 1 formula group that the run did not exercise (items, Grill Master, milestones, click cap, signature effects);
- a run that stops early or does not finish within `--max-sim-days` (`no-stall`). A run lasts until the final location of region 1 is won and at least `INCOME_CURVE_HORIZON_S` (3,600 s); about 9,300 s for `idle` and about 3,860 s for `active` today, well inside the 14-day cap;
- `first-location-win`, `first-region-complete`, `location-attainable` (idle only), `stall-ratio`, `dividend-band` and, for `activeHeld`, `move-on-delay`, which are measured and can fail: the bot wins and leaves each of the four locations, and the final win completes the region (Stories 4.2 and 4.4).

One target is `not-yet-available`: `milestone-1000-reachable` on every profile, which needs later regions. `dividend-band` and `move-on-delay` are measured since Story 5.2. The `dividend` stage is the dividend share of income (dividend income over total income, summed over time) across every location of a region except its first and last (D21: locations 2 and 3 of region 1), for `idle`, `active` and `baseline`; the shipped values put it at about 0.10 to 0.11 on seeds 1 to 5. `move-on-delay` pairs the `activeHeld` run (a wait of `DOMINANCE_TIME_CAP` at each win) with an `active` run on the same seed: the `moveOn` stage's value is the held region 1 time over the `active` one, and waiting may finish at most 10% faster (min 0.9, 0.81 with the tolerance); it is about 1.2 today.

**`activeHeld` is judged only on the move-on-delay ratio and the stall rule (`stall-ratio`, `no-stall`), no longer on the timing targets** (owner decision 2026-12-21, OD3). It waits at every win on purpose, so first-location-win, first-region-complete and the income curve are not its to meet. This is a deliberate change of what the profile is judged on, not a loosening of any target: no bound, `TOLERANCE` or evaluator changed, and `active`, `baseline` and `idle` are held to every target they were. The group is `held` in `profileGroups` (`src/data/targets/phase1.ts`); a test pins it.

CI does not pass `--phase-exit` (owner decision 2026-12-21, OD4(d)). An exit run also fails on every required stage that is `not-yet-available` for the profile's group (`moveOn` is asked only of the held profile) and on a `stall-ratio` that could not be measured; a test runs it on the shipped config for the four CI profiles and it passes, so the switch-on is a workflow change for the owner. Without it, a run that completed region 1 still fails when a stage with a producer is missing for a profile that carries its target: the `dividend` stage for `idle`, `active` and `baseline` (`dividend-band`), the `moveOn` stage for `activeHeld` (`move-on-delay`); the flag is `failsIfAbsent` in `stageDefs`. A pairing partner that stopped early is a harness fault (exit 3), because it did not play the region the ratio compares with. The `activeHeld` profile runs in CI and reports the dominance it earns; `longRun` does not run in CI. Every run plays with the game open, so rival events start (the counts per profile are in decision-log D29). `idle` never clicks and counters none; `active` clicks through the real bucket and counters about two thirds of the ones it meets (Story 4.6; counts in decision-log D29). A unit test pins the cost of events to `active` at 0.5 to 1.5% of region 1 time on every seed 1 to 5, measured against the same run with no event ever starting (owner decision 2026-12-21, decision-log D29). That test replaces the earlier one asking that a clicking player take at least half of each event's duration to counter it, which was a proxy for larger counter factors; the owner retired it deliberately and it is not a weakening. The seconds-to-counter figures stay in the report; the report lists events started and countered per run, with the mean and maximum seconds from an event's start to its counter (`stats.events.counterSeconds`, report version 3 onwards, architecture 13.5; read at the end of a step of at most `EVENT_SLICE_SECONDS`, 0.25 s, so late by at most that). `compare` refuses a report of another version, so a golden and a fresh run from before and after a version bump cannot be compared; regenerate the golden. A green `integration` check means the checks above held, not that pacing is right.

Achievements (Story 8.1) have no target of their own either. Report version 8 (version 9 adds the family counts, below) adds `stats.achievements` to every run (the unlocked count of the config's list, their ids and the counters at the end: clicks, events countered, customers served, locations conquered, Cash and Shares earned, highest income per second) and an Achievements section to the Markdown. Story 8.2 ships the eleven hand-made achievements, so the per-PR harness unlocks three on `idle` and four on `active`, `baseline` and `activeHeld` (Hot Off the Grill, Dividend Day, Fete Worse Than Death, and Mustard Keen where the bot clicks); Regular Custom, Not Today, Chippy, Back in Business and the four Thousand Island items are not reached by those profiles, and are covered by `src/sim/hand-made-achievements.test.ts` (the nightly `mixed` and `longAbsence` profiles do unlock Back in Business). Story 8.3 adds the three hidden jokes: with them the per-PR harness unlocks five on every profile (`idle` gains Cod Almighty, which it earns by never clicking, and Mushy Pea Soup; `active`, `baseline` and `activeHeld` gain Mushy Pea Soup, for a promotion they leave to run out; Wrong Sauce is not reached, and is covered by `src/core/achievements/hidden.test.ts` and `src/sim/hidden-achievements.test.ts`). The `activeHeld` profile finishes region 1 936 to 1,083 s sooner (4,600 to 4,648 s before, 3,565 to 3,694 s now) because the last location's win sits on a knife-edge, so `move-on-delay` fell from 1.24 to 1.26 to 0.969 to 1.003 against its minimum of 0.9 (Story 8.4 moved it up again, below). Also moved: `idle` first-region-complete 6,941 to 7,050 s -> 6,798 to 6,906 s (about 2% sooner); `active` and `baseline` first-region-complete 3,688.6 to 3,697.9 s -> 3,671.8 to 3,685.0 s (2.0% to 2.4% over the 3,600 s minimum); `activeHeld` stall ratio on seeds 2, 4 and 5 1.47 to 1.54 -> 1.88 to 1.92 (bound 3). The three-location mini-config in `src/sim/scenario.test.ts` now holds no achievements, so a bonus a story adds cannot move its region time across a bound (Mushy Pea Soup took `active` from 3,257 s to 3,215 s against 3,240 s). The bonus lifts income and the rival's share with it, which put `active` and `baseline` below the lower bound of `first-region-complete`, so the item cost growth was retuned (`ITEM_COST_GROWTH` 1.07 to 1.0735, owner decision OD3b, to be confirmed by the owner).

Story 8.4 adds seven generated families (config key `families`; threshold `n` is `base * step^n`), each unlocked threshold paying the same bonus. Report version 9 adds `stats.achievements.families` (`total` and `byFamily`, every family of the config in order) and a Family unlocks column to the Achievements section, and `sim compare` a "family achievements unlocked" row. The per-PR harness unlocks 2 family thresholds on every run (Cash earned 1e6 and highest income per second 1e3) since the base of total clicks became 1e5 (post-Epic-8 fix, below; Story 8.4 built it at 1000, which gave 4 on `active`, `baseline` and `activeHeld` and 2 on `idle`, the bot's 29,000 clicks never reaching 1e5); the customers, events-countered, locations-conquered (5 needed, region 1 has 4) and Shares-earned families are not reached by region 1 and are covered by `src/core/achievements/families.test.ts` and `src/sim/families.test.ts`. What moved against Story 8.3, no target, stage status or verdict changed: `idle` first-region-complete 6,798 to 6,906 s -> 6,657 to 6,758 s (about 2% sooner), first-location-win 1,824 to 1,892 s -> 1,813 to 1,880 s (still over the nominal 1,800 s maximum, inside the tolerance bound of 1,980 s); `active` and `baseline` first-region-complete 3,672 to 3,685 s -> 3,383 to 3,385 s (8% sooner, which is now below the nominal 3,600 s minimum and above the tolerance bound of 3,240 s by 143 to 145 s, 4.4%); `activeHeld` region time 3,565 to 3,694 s -> 3,535 to 3,552 s and `move-on-delay` 0.969 to 1.003 -> 1.044 to 1.049 (minimum 0.9); `activeHeld` also unlocks one more hand-made achievement, Cod Almighty (6). The largest stage-time change is `active` seed 1 location 4, 3,685 s -> 3,385 s. Decisions differ by under 3% on every run. The owner chose to raise the bases of highest income per second and total clicks to 1e5 (P0 #91 Q1) so that `active` stays at its nominal minimum. With both at 1e5 the unit test pinning the cost of events to `active` at 0.5 to 1.5% of region 1 time (owner decision 2026-12-21, above) failed on seed 4 (0.399%), so on 2026-12-25 the owner narrowed it to "clicks only". The post-Epic-8 fix therefore raised the base of total clicks to 1e5 and left highest income per second at 1e3, and the golden report holds those numbers. Only the total clicks base moves region time: `active` and `baseline` first-region-complete 3,383 to 3,385 s -> 3,632 to 3,646 s (above the nominal 3,600 s minimum, 392 to 406 s above the tolerance bound of 3,240 s), `activeHeld` `move-on-delay` 1.044 to 1.049 -> 0.971 to 0.976, and the cost of events to `active` is 0.74 to 1.14% of region 1 time across seeds 1 to 5. `idle` is unchanged (first-location-win 1,813 to 1,880 s, first-region-complete 6,657 to 6,758 s), `activeHeld` keeps its 6 hand-made unlocks (its stage times move by 7 s at most), and `active`, `baseline` and `activeHeld` lose the two total-clicks family thresholds (4 -> 2). Decisions differ by under 1% on `active` and `baseline` (largest: seed 1, 3,985 -> 4,010) and by under 1% on `activeHeld` (largest: seed 4, 3,981 -> 3,957); the largest stage-time change is `active` and `baseline` seed 1 location 4, 3,385 s -> 3,646 s (+261 s). No target, stage status or verdict changed.

Story 8.5 adds bulk-buy and the auto-counter, and neither changes the per-PR report: the bot buys one level at a time (`buy` without an `amount`), and Not Today, Chippy needs 50 countered events, which no Phase 1 run reaches (epics.md Open Item 12), so the golden report and `scripts/ci-sim-args.mjs` are unchanged. The auto-counter is tested by a sim option instead: `runOne(core, profile, seed, { autoCounter: true })` (CLI `--auto-counter`, which marks the report with `meta.autoCounter: true` and no other report carries the key) starts with the achievement that carries the `auto-counter` unlock, which is test setup and also adds that achievement's income bonus. `src/sim/auto-counter.test.ts` runs `active` and `baseline` over seeds 1 to 5 with it and asserts every target passes. With the option on (seeds 1 to 5) region 1 completes in 3,385 to 3,400 s against 3,632 to 3,646 s without it (3,253 to 3,266 s against 3,383 to 3,385 s before the post-Epic-8 fix, 13 s above the 3,240 s lower bound; now 145 s above it, 4.5%, below the nominal 3,600 s minimum and inside its tolerance); running the same with `AUTO_COUNTER_RATE=0` gives 3,387 to 3,390 s, so the shift is the unlock's 1% bonus and not the auto-counter (a 250 s shift for a 1% bonus is large: the region's last location sits near the win line, the same knife-edge as the Story 8.3 `move-on-delay` entry; owner-to-confirm). The unlock option and its twin run now stop at the same time (`endTime` 3,600 s in the countered-events test), because a run that stops at region completion would otherwise end at different times with and without the bonus. `AUTO_COUNTER_RATE` stays at its placeholder 2: no target failed with the option on (owner decision OD3). At 2 against the clicking bot's 8 equivalent clicks per second it counters 0 to 4 more events per `active` run (summed over seeds 1 to 5, 69 with the option against 58 without; 66 against 57 before the post-Epic-8 fix) and none for `idle`, because the shipped `counterFactor` values put the goal at 58 to 220 times the location's income; `src/sim/auto-counter.test.ts` asserts the sum rises, so a dead auto-counter cannot hide behind the 1% bonus. Bulk-buy on the shipped config is checked in `src/sim/bulk-buy.test.ts`, and the unlocked Buy amount control in `tests/e2e/settings.spec.ts` from a save built by the real core, so no test-only unlock route exists.

Shares (Story 5.3) have no target of their own. Since the Franchise (Story 5.4) they are spent on upgrades that feed income (Franchise Handbook, Float in the Till), so the harness bot spends them (by payback, before any Cash purchase) and the pacing and band figures move with when it can afford an upgrade. Each sample carries `shares` (held, after spending), `sharesEarned` and `sharesPerSecond` (report version 6) and the Markdown has a Shares section with the Franchise levels bought; a non-finite Shares figure stops the run as a harness fault. The Franchise base costs of Float in the Till (40) and the Handbook (100) are a retune (OD1) from the GDD's 20 and 50, owner-confirmed on 2026-12-21 and now in the GDD: at the old costs, the idle bot's Float won location 3 on arrival and the active bot's Handbook cut region 1 below its target; the numbers are in the Story 5.4 spec and PR. The cost of rival events to `active` (0.5 to 1.5%) is sensitive to when the bot's first Franchise purchase lands, so a change to the Franchise costs must re-run that test.

The `stages` unit test (`src/sim/stages.test.ts`) runs the shipped config and requires every required stage kind that a single run produces to yield a finite time and every target that reads one to yield a number, and the dividend band and the whole verdict to pass; the kinds a single run does not produce (`moveOn`, built from a pair in the CLI) are listed there, so adding one fails the test until the list changes.

The `scenario` unit test (`src/sim/scenario.test.ts`) runs a three-location mini-config under `make unit`, so a broken location or region stage fails there too (its dividend window is location 2 alone, so the band is measured there but not asked to pass): it asserts the location and region targets pass for the payback bot and fail for a rival that is beaten at once, a location that is too hard, one that exceeds `LOCATION_MAX_SECONDS`, and a region that is over too soon or not complete inside the cap.

`baseline` is `active` with no ads and no entitlements, plus a Night Shift pattern (Story 6.5: one hour of play, then twelve away, as placeholders the owner accepted on 2026-12-22). At the shipped price the payback bot never buys a level in region 1: the first level repays in 98,526 s of a `baseline` cycle and in 150,000 s of a `mixed` one, whatever the income (price and gain both scale with it; `src/sim/night-shift-policy.test.ts` pins both), against under 40,000 s for an item, so its report still equals `active` row for row. The owner accepted this on 2026-12-22 (all recommended): the baseline criterion of Story 6.5 is met by the policy test and the 0.02 hour run, and no profile buys a level in region 1 at the shipped price. The same file shows the bot buying a level in a late-game state and, with the price cut to 0.02 hours, inside region 1. When ads or entitlements land, `baseline` and `active` should diverge, and a test should then pin the difference as deliberate.

**`mixed` and `longAbsence` (Story 6.6, D22) run nightly, not per PR.** `mixed` is active play for 20 minutes then 8 hours away, repeated; `longAbsence` plays until the first location is won, leaves at the end of the step in which the win is held, before Move on (`atFirstWin`), is away three days once, then plays on to the end (the lengths and the trigger are profile data in `src/sim/profiles.ts`; the 20 minute and 8 hour lengths of `mixed` and the three days are placeholders accepted by the owner on 2026-12-22, and leaving at the first win was the owner's decision the same day, because share is worth measuring only once it is high). They take real absences through `settleOffline`, claim the before-you-go boost before each absence and the welcome-back x2 on each return (scripted bands, as `active` does), and have no pass range: the only target is `no-stall`, and a non-finite state or a location won while away stops the run as a harness fault. Their report carries an `offline` section (the share lost to `RIVAL_OFFLINE_RATE` per absence, the boost and x2 earnings, the time to region complete on the wall clock, which includes the time away, and on the game clock) and the Markdown has an "Offline absences" table. Stage times in any report are on the wall clock, which is the game clock for every profile without an absence. `sim compare` shows their offline totals and region-complete times as rows when either report has the section. A test drives the `longAbsence` absence down the runtime's wake-up route as well (`src/app/offline-wakeup-path.test.ts`) and requires the same summary and state as the harness driver's direct settle. Run them with `npm run sim:nightly` (`scripts/nightly-sim.mjs`, arguments in `scripts/ci-sim-args.mjs`); `.github/workflows/nightly.yaml` runs it on a schedule, report-only. The per-PR `integration` run keeps `idle,active,baseline,activeHeld` only.

Seeds drive the `events` stream, so seeds 1 to 5 give different reports (they differ in the rival events that start, and so in the exact times and income), and each seed is deterministic: the same seed twice is identical, which the CLI's self-check and a `run.test.ts` test assert. The golden test re-runs all five seeds of each profile, and a second test asserts that a profile's five seeds give five distinct sequences. CI runs seeds 1 to 5 (owner decision recorded in the Epic 3 retro, open question 3: seeds now drive the `events` stream, so they are no longer inert).

## Test-time budget

A soft budget, reported and not gated (owner decision 2026-12-23), measured locally:

| Command | Budget |
|---|---|
| `make lint unit` | 120 s |
| `npm run test:e2e` | 90 s |
| `make integration` | 120 s |

A PR that goes over a budget names its ten slowest test files (`npx vitest run --reporter=verbose`, sorted by duration, or the Playwright list reporter), and either shrinks the new test or records an exception the owner has approved. Nothing in CI fails on the budget.

## Databases in CI

- Service containers, created fresh per job and destroyed afterwards. Products with no database have none.
- Same engine and major version as production. `ci.yaml` defaults to PostgreSQL 17; the owner changes it to match the architecture, or removes the service when the product has no database.
- The password in `ci.yaml` is a throwaway for a database inside the job, not
  a secret.

## Reading results

```
gh pr checks <pr>                  # pass or fail per check
gh run view <run-id> --log-failed  # output of failing steps
```

Fix failures on the same branch and push again. Treat a check that is missing
or still pending as not passing.
