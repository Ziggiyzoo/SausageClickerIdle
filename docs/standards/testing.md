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

The golden balance report is a snapshot; regenerate it after an accepted balance change with `node src/sim/cli.ts run --phase 1 --profile idle,active,baseline --seeds 1-5 --out tests/fixtures/reports/phase1.json`.
The CI arguments live in `scripts/ci-sim-args.mjs`; `scripts/integration.mjs` and the golden test use it, and a test fails if this paragraph stops matching it.
`make unit` compares the golden with a fresh run: decisions, clicks, the conquered locations with their dominance, last-sample income, first purchase, each target's status and `actual`, and the verdict, as well as the config hash. Pacing drift with an unchanged config fails there.

In CI, `make integration` also prints the `compare` table against the golden to the log and appends it to the job summary under "Comparison with the golden report". It is information only and never gates.

## What the Phase 1 integration gate asserts today

The harness step of `make integration` runs the `idle`, `active` and `baseline` profiles and fails on:

- income that is not finite, or that decreases within a location (the income-curve target; the check restarts at each Move on, which resets income to 0, and reads income before timed event effects, of which none exist yet);
- a first purchase later than its bound;
- a Phase 1 formula group that the run did not exercise (items, Grill Master, milestones, click cap, signature effects);
- a run that stops early or does not finish within `--max-sim-days` (`no-stall`; with a 3,600 s horizon under the 14-day cap, only an early stop can fail it today).

It does not validate balance as a whole. Since Story 4.2 the bot wins and leaves locations, so `first-location-win`, `location-attainable` (idle only) and `stall-ratio` are measured and can fail. The run still ends at `INCOME_CURVE_HORIZON_S` (3,600 s), so `idle` wins one location in it and its `stall-ratio` stays `not-yet-available` (a ratio needs two stages); `active` wins three. Four targets are `not-yet-available` (`first-region-complete`, `dividend-band`, `milestone-1000-reachable`, and `move-on-delay` for `active`), because the region and dividend stages do not exist yet (Stories 4.4 and 5.x): `move-on-delay` compares region 1 completion with and without the wait, and the `activeHeld` profile (a wait of `DOMINANCE_TIME_CAP` at each win, Story 4.3) already runs and reports the dominance it earns. CI does not pass `--phase-exit`, so those never fail it; they start to count when those stories land, and `--phase-exit` should be switched on then. A green `integration` check means the checks above held, not that pacing is right.

The `scenario` unit test (`src/sim/scenario.test.ts`) runs a three-location mini-config under `make unit`, so a broken location stage fails there too: it asserts the location targets pass for the payback bot and fail for a rival that is beaten at once, a location that is too hard, and one that exceeds `LOCATION_MAX_SECONDS`.

`baseline` is `active` with no ads and no entitlements. Neither exists yet, so its report equals `active` row for row. When ads or entitlements land, the two should diverge, and a test should then pin the difference as deliberate.

Seeds change nothing until customers or events consume the RNG, so seeds 1 to 5 give identical reports today (five runs for one result). The golden test asserts this, and re-runs seed 1 only. How many seeds CI runs is the owner's decision.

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
