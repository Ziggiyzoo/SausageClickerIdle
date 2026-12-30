---
title: 'Deploy test: deploy each deploy-relevant PR to a throwaway Pages project, check it, delete it'
type: 'feature'
created: '2026-12-30'
status: 'in-progress'
baseline_commit: '82b3b94e5af40fb7f2d5cfe26bb9446409f531c7'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/standards/security.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Wrangler's patch and minor updates merge themselves on green CI, and the owner accepted that on 2026-12-30. But CI never runs wrangler or Cloudflare. A wrangler, Node, Vite or `public/_headers` change that breaks the deploy is found only when the owner approves a production deploy. The owner's words: "perhaps a deploy test added to the CI for wrangler and other version changes. Test that it deploys correctly to "test page", and then delete "test page"".

**Approach:** Add a new `scripts/deploy-test.mjs`, which a proposed `deploy-test` job in `ci.yaml` runs on every PR. When the PR changes a deploy-relevant path, the script:
1. builds the game;
2. deploys `dist/` with the pinned wrangler to a new Pages project, `sausage-clicker-ci-<run id>-<attempt>`, in a separate Cloudflare test account;
3. runs the production live check on its `pages.dev` address;
4. always deletes that project.

The steps it shares with `scripts/deploy-pages.mjs` (dist checks, account lookup, upload, live check) become exported functions there. The production deploy's behaviour and messages stay the same.

Decisions. Owner: the separate test account; a token with Cloudflare Pages Edit, scoped to that account; the secret `DEV_DEPLOY_SECRET` in the `development` environment. Agent recommendations, taken under the owner's standing instruction of 2026-12-26:
- When nothing relevant changed, the job passes at once, so it can be a required check. It fails closed: a change it cannot read counts as relevant, and a relevant change with no secret fails.
- The script refuses to run when `DEPLOY_TOKEN` is also set, or when the account holds the production project `sausage-clicker-idle`.
- After the test, the script deletes leftover `sausage-clicker-ci-*` projects created more than an hour earlier, for example by cancelled runs.
- The script builds the game itself. That keeps the job's YAML to checkout, Node and one command.
- No `SCHEMA_VERSION` bump, because no save changes.

## Boundaries & Constraints

**Always:**
- `deploy-pages.mjs` keeps its behaviour. The proof is that its 76 tests pass unchanged.
- Children never see the secret, except wrangler.
- Every line goes through the redactor.
- A project name must match `^sausage-clicker-ci-\d+-\d+$` before it goes into a DELETE path.
- The script deletes only projects this run created, plus prefix-matching ones older than an hour.

**Never:**
- Edit `.github/`.
- Touch a custom domain.
- Delete a project with any other name.
- Make any Cloudflare request before the build passes and the secret is present.
- Add the job as required. That is the owner's step.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Test (`tests/make/deploy-test.test.ts`) |
|---|---|---|---|
| Normal | relevant change, secret, one account, no production project | npm ci, build and bundle check run without the secret; the project is created; wrangler deploys it with `--branch main`; the live check passes; the project is deleted; exit 0; nothing leaks | "deploys to a throwaway project, checks it and deletes it" |
| Not relevant | only `src/` or docs changed | exit 0; no child process, no request | "passes at once when no deploy file changed" |
| Unreadable change | no merge parent, or git fails | treated as relevant | "treats a change it cannot read as deploy-relevant" |
| No secret | relevant change, secret unset | exit 1; no child process, no request | "fails closed without DEV_DEPLOY_SECRET" |
| Production token present | `DEPLOY_TOKEN` set | exit 1; no request | `it.each` "refuses to start when …" |
| Bad run id | `GITHUB_RUN_ID` or `GITHUB_RUN_ATTEMPT` not digits | exit 1; no request | same `it.each` |
| Production account | the project list holds `sausage-clicker-idle` | exit 1; no create, deploy or DELETE | "refuses a token whose account holds the production project" |
| Build fails | npm ci, build or bundle check exits non-zero | exit 1; no request | "stops before Cloudflare when the build fails" |
| Test fails after create | wrangler fails, or the live check fails | the project is still deleted; exit 1 | `it.each` "deletes the project when …" |
| Delete fails | DELETE answers 500 or the network fails | exit 1; the message says the next run's sweep removes it after an hour | "reports a project it could not delete" |
| Sweep | prefix projects 2 h and 10 min old; another name; a bad name; a bad date | only the 2 h one is deleted | "sweeps leftover test projects older than an hour, and nothing else" |
| Changed files | real git repo with a merge commit, including a rename | both rename paths listed; no merge parent means unknown | "lists a PR's files from its merge commit" |
| Watched paths | the table in the Code Map | matches `touchesDeploy` | "watches the deploy paths and only those"; "docs/deploy.md lists every watched path" |

</frozen-after-approval>

## Code Map

- `scripts/deploy-pages.mjs`:
  - export `readDist(root)`, `cloudflare({ fetch, token })`, `findAccount(...)` (takes the secret's name for its messages), `upload(...)` (strips a named variable from children's env) and `liveCheck(...)` (`addresses`, returns the problems still pending);
  - `deploy()` composes them, and its messages stay identical;
  - export `SUBDOMAIN`, `succeeded`, `describeFailure` and `reason`.
- `scripts/deploy-test.mjs` (new):
  - `PREFIX`, `WATCHED`, `touchesDeploy(files)`;
  - `changedFiles(cwd)`: `git rev-parse --verify HEAD^2`, then `git diff --name-only --no-renames HEAD^1 HEAD`;
  - `deployTest(io)`, where `io` adds `changes` and `now` to deploy()'s io;
  - project list: `GET /accounts/{id}/pages/projects?per_page=10&page=N`, as wrangler pages it, capped at `MAX_PAGES`;
  - delete: `DELETE /accounts/{id}/pages/projects/{name}`.
- `WATCHED`:
  - the `deploy/` folder;
  - `public/`;
  - `package.json`, `package-lock.json`, `toolchain.env`, `index.html`, `vite.config.ts`;
  - the scripts `deploy.sh`, `deploy-pages.mjs`, `deploy-test.mjs`, `pages-headers.mjs` and `check-release-bundle.mjs`;
  - `.github/workflows/ci.yaml` and `deploy.yaml`.
- `tests/make/support/cloudflare-fake.ts` (new): `fakeFetch`, `json` and `cfError`, moved from `deploy-pages.test.ts`. That file changes only its imports.
- `docs/deploy.md`:
  - step 3 now says the `/deploy` entry exists and that auto-merge is accepted;
  - a new "Deploy test" section covers the test account, the token, the secret (environment rule `refs/pull/*/merge`, and a Dependabot secret of the same name), the job YAML, making `deploy-test` required, the limits, and the failure rows.
- `game-architecture.md` §18:
  - the `dependabot.yml` bullet becomes done;
  - a new deploy-test bullet.
- GDD `decision-log.md`: D57. `docs/standards/testing.md`: a deploy-test line.
- `deferred-work.md`: `resolved:` on the wrangler auto-merge entry.

## Tasks & Acceptance

**Execution:**
- [x] `tests/make/support/cloudflare-fake.ts`, `tests/make/deploy-test.test.ts`: the matrix tests, written first. Each must be seen failing.
- [x] `scripts/deploy-pages.mjs`: extract the shared steps; the existing tests stay green.
- [x] `scripts/deploy-test.mjs`: the gate, the guards, build, create, upload, the live check, delete and the sweep.
- [x] Docs, architecture, GDD, testing.md and deferred-work as in the Code Map.

**Acceptance Criteria:**
- Given the proposed YAML, when the owner adds it, then `deploy-test` runs `node scripts/deploy-test.mjs` with `DEV_DEPLOY_SECRET` from the `development` environment. The PR and `docs/deploy.md` carry the same YAML.
- Given any run, then no log line holds the secret, the account ID, the account name or an email address. Every test asserts this (ASVS 13.3.1, 16.2.5).
- The test account isolates wrangler's token use (ASVS 13.3.2, 15.2.5). Hand-checked in the PR.

## Design Notes

Limits: the test catches a broken wrangler, not a malicious one. A hostile release still meets `DEPLOY_TOKEN` once it is merged and the owner approves a deploy. The custom domain's zone settings are not covered, because only the production deploy checks them. A cancelled run leaves its project until a later run's sweep.

## Verification

**Commands:**
- `scripts/toolchain-check.sh` and `make lint unit` -- expected: pass.
- `npx vitest run tests/make` -- expected: every new test passes, and deploy-pages's 76 pass unchanged.

## Implementation Notes

- The spec is about 2,200 tokens, over the usual size. It was kept whole rather than split, under the owner's standing
  instruction to take the recommended option (2026-12-26).
- Test first. `tests/make/deploy-test.test.ts` was run before `scripts/deploy-test.mjs` existed and failed on the
  import. After the build, 19 mutants of the script's guards were each caught by at least one test:
  - the production guard;
  - the sweep's age, date shape, own-name and name checks, and `>=` at the age bound;
  - the secret left in the build's environment;
  - the `DEPLOY_TOKEN` refusal;
  - an unreadable change that passes;
  - a folder watched without its `/`;
  - skipping the delete; a 404 on delete counted as a failure; a cleanup failure ignored;
  - no page cap; no short-page stop;
  - unchecked run ID; ignored build failure; no `readDist`; no `--no-renames`.
- Existing tests. `tests/make/deploy-pages.test.ts` changed only its imports: `fakeFetch`, `json`, `cfError` and the
  `Reply` and `Call` types moved byte for byte to `tests/make/support/cloudflare-fake.ts`. No bound, count or setup
  changed, and its 76 tests pass.
- Beyond the Code Map:
  - `deploy-pages.mjs` also exports `PROJECT_NOT_FOUND`. A DELETE that answers 404 with that code counts as gone, because
    the goal is that the project does not exist. A create that fails or is lost on the network is still followed by a
    DELETE by name, which then answers 404.
  - `changedFiles` adds `-z`, for names with spaces or newlines, and `--no-ext-diff`, so no diff driver runs.
  - The sweep reads the list through the same function as the first guard. A production project in it stops the sweep
    too.
  - The sweep skips a `created_on` that is not ISO-shaped, because `Date.parse('123')` reads it as the year 123.
  - A project exactly an hour old is kept.
  - A failed delete or sweep exits 1, like a failed test.
  - The build is `npm ci --no-audit --no-fund`, `npm run build` and `node scripts/check-release-bundle.mjs dist`. These
    are the steps `deploy.yaml` runs, and the build's environment has no secret.
- Messages start `deploy-test:` and go through the production redactor. The secret's name is passed to `findAccount` and
  `upload`, so production's messages still read `DEPLOY_TOKEN` and the test's read `DEV_DEPLOY_SECRET`.
- Owner steps found while building, and written into `docs/deploy.md` and the PR:
  - the `development` environment allows only the `main` branch, so a pull request's job (ref `refs/pull/N/merge`)
    would be refused until the branch rule `refs/pull/*/merge` is added;
  - a run started by Dependabot reads only Dependabot secrets, so `DEV_DEPLOY_SECRET` is also needed as a Dependabot
    secret.

## Spec Change Log

## Review Triage Log
