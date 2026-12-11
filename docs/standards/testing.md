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
| `migrate` | Applies all migrations to `DATABASE_URL` |
| `seed` | Loads synthetic data only; never real or personal data |
| `integration` | Tests against the migrated, seeded database and other service containers |

Until the architecture phase defines them, every target fails with "not
configured yet". That is deliberate: CI must never pass without running tests.

## Databases in CI

- Service containers, created fresh per job and destroyed afterwards.
- Same engine and major version as production. `ci.yaml` defaults to
  PostgreSQL 17; the owner changes it to match the architecture.
- The password in `ci.yaml` is a throwaway for a database inside the job, not
  a secret.

## Reading results

```
gh pr checks <pr>                  # pass or fail per check
gh run view <run-id> --log-failed  # output of failing steps
```

Fix failures on the same branch and push again. Treat a check that is missing
or still pending as not passing.
