# Proposed change to `docs/standards/testing.md`

Owner decision needed, then the owner applies it. The agent does not edit the standard.

**Why.** Sausage Clicker has no database (architecture §2, §18). `make migrate` and `make seed` have nothing to run, but `ci.yaml` and the standard both require them to exist and not fail. Without an exception they either fail every PR or become stubs that pretend to test.

## 1. Replace the "Make targets" table

| Target | Contract |
|---|---|
| `lint` | Static checks and formatting, no network |
| `unit` | Tests with no external services |
| `migrate` | Applies all migrations to `DATABASE_URL`. A product with no database defines it as a documented no-op (see below) |
| `seed` | Loads synthetic data only; never real or personal data. A product with no database defines it as a documented no-op (see below) |
| `integration` | Tests against the built product, the migrated and seeded database where one exists, and other service containers |

The sentence after the table ("Until the architecture phase defines them, every target fails with \"not configured yet\"...") stays as written.

## 2. Add a section after "Make targets"

```markdown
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
```

## 3. Edit "Databases in CI"

Change the first bullet to:

> - Service containers, created fresh per job and destroyed afterwards. Products with no database have none.

and the PostgreSQL bullet to:

> - Same engine and major version as production. `ci.yaml` defaults to PostgreSQL 17; the owner changes it to match the architecture, or removes the service when the product has no database.

## 4. No workflow change

`.github/workflows/ci.yaml` already has no database service and already runs `make migrate seed integration`, so nothing there changes.
