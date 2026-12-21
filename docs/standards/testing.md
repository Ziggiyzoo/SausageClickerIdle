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
- a run that stops early or does not finish within `--max-sim-days` (`no-stall`). A run lasts until the final location of region 1 is won and at least `INCOME_CURVE_HORIZON_S` (3,600 s); about 10,900 s for `idle` and about 4,220 s for `active` today, well inside the 14-day cap;
- `first-location-win`, `first-region-complete`, `location-attainable` (idle only) and `stall-ratio`, which are measured and can fail: the bot wins and leaves each of the four locations, and the final win completes the region (Stories 4.2 and 4.4).

Three targets are `not-yet-available`: `dividend-band` and `milestone-1000-reachable` on every profile, and `move-on-delay` on the `active` group. `dividend` needs Epic 5: Story 5.1 pays the dividends and every sample reports `dividendShare` (report version 4), and Story 5.2 builds the stage and the band target; `move-on-delay` compares region 1 completion with and without a wait of `DOMINANCE_TIME_CAP`, and it is built in Story 5.2 (owner decision 2026-12-21), because only once dividends can be upgraded does the paired run mean something. The `activeHeld` profile (the wait of `DOMINANCE_TIME_CAP` at each win) runs in CI and reports the dominance it earns; `longRun` does not run in CI. CI does not pass `--phase-exit`: an exit run also fails on every required stage that is `not-yet-available` (`dividend`, `moveOn` today) and on a `stall-ratio` that could not be measured, so it should be switched on when Epic 5 lands. Every run plays with the game open, so rival events start (the counts per profile are in decision-log D29). `idle` never clicks and counters none; `active` clicks through the real bucket and counters about two thirds of the ones it meets (Story 4.6; counts in decision-log D29). A unit test pins the cost of events to `active` at 0.5 to 1.5% of region 1 time on every seed 1 to 5, measured against the same run with no event ever starting (owner decision 2026-12-21, decision-log D29). That test replaces the earlier one asking that a clicking player take at least half of each event's duration to counter it, which was a proxy for larger counter factors; the owner retired it deliberately and it is not a weakening. The seconds-to-counter figures stay in the report; the report lists events started and countered per run, with the mean and maximum seconds from an event's start to its counter (`stats.events.counterSeconds`, report version 3 onwards, architecture 13.5; read at the end of a step of at most `EVENT_SLICE_SECONDS`, 0.25 s, so late by at most that). `compare` refuses a report of another version, so a golden and a fresh run from before and after a version bump cannot be compared; regenerate the golden. A green `integration` check means the checks above held, not that pacing is right.

The `stages` unit test (`src/sim/stages.test.ts`) runs the shipped config and requires every required stage kind that has a producer to yield a finite time and every target that reads one to yield a number; the kinds without a producer are listed there, so adding one fails the test until the list changes.

The `scenario` unit test (`src/sim/scenario.test.ts`) runs a three-location mini-config under `make unit`, so a broken location or region stage fails there too: it asserts the location and region targets pass for the payback bot and fail for a rival that is beaten at once, a location that is too hard, one that exceeds `LOCATION_MAX_SECONDS`, and a region that is over too soon or not complete inside the cap.

`baseline` is `active` with no ads and no entitlements. Neither exists yet, so its report equals `active` row for row. When ads or entitlements land, the two should diverge, and a test should then pin the difference as deliberate.

Seeds drive the `events` stream, so seeds 1 to 5 give different reports (they differ in the rival events that start, and so in the exact times and income), and each seed is deterministic: the same seed twice is identical, which the CLI's self-check and a `run.test.ts` test assert. The golden test re-runs all five seeds of each profile, and a second test asserts that a profile's five seeds give five distinct sequences. CI runs seeds 1 to 5 (owner decision recorded in the Epic 3 retro, open question 3: seeds now drive the `events` stream, so they are no longer inert).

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
