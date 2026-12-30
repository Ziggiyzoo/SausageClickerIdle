---
title: 'Deploy test: deploy each deploy-relevant PR to a throwaway Pages project, check it, delete it'
type: 'feature'
created: '2026-12-30'
status: 'in-review'
baseline_commit: '82b3b94e5af40fb7f2d5cfe26bb9446409f531c7'
route: 'dispatch'
review_loop_iteration: 1
context:
  - '{project-root}/docs/standards/security.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Wrangler's patch and minor updates merge themselves on green CI, and the owner accepted that on 2026-12-30. But CI never runs wrangler or Cloudflare. A wrangler, Node, Vite or `public/_headers` change that breaks the deploy is found only when the owner approves a production deploy. The owner's words: "perhaps a deploy test added to the CI for wrangler and other version changes. Test that it deploys correctly to "test page", and then delete "test page"".

**Approach:** Add a new `scripts/deploy-test.mjs`, which two proposed jobs in `ci.yaml` run on every PR (amended 2026-12-30, Spec Change Log entry 1). When the PR changes a deploy-relevant path:
1. the `deploy-test-build` job, which has no secret, builds the game with `node scripts/deploy-test.mjs build` and passes `dist/` on as an artifact;
2. the `deploy-test` job deploys that `dist/` with the pinned wrangler to a new Pages project, `sausage-clicker-ci-<run id>-<attempt>`, in a separate Cloudflare test account;
3. it runs the production live check on the project's `pages.dev` address;
4. it always deletes that project; when the run is cancelled, a clean-up step (`node scripts/deploy-test.mjs clean-up`) does.

The steps it shares with `scripts/deploy-pages.mjs` (dist checks, account lookup, upload, live check) become exported functions there. The production deploy's behaviour and messages stay the same.

Decisions. Owner: the separate test account; a token with Cloudflare Pages Edit, scoped to that account; the secret `DEV_DEPLOY_SECRET` in the `development` environment. Agent recommendations, taken under the owner's standing instruction of 2026-12-26:
- When nothing relevant changed, the job passes at once, so it can be a required check. It fails closed: a change it cannot read counts as relevant, and a relevant change with no secret fails.
- The script refuses to run when `DEPLOY_TOKEN` is also set, or when the account holds the production project `sausage-clicker-idle`.
- After the test, the script deletes leftover `sausage-clicker-ci-*` projects created more than an hour earlier, for example by cancelled runs.
- Amended 2026-12-30 (Spec Change Log entry 1; it replaces "The script builds the game itself"): the build runs in its own job, which has no secret. `npm ci` runs every dependency's install script and the build runs Vite's plugins, and on Linux any same-user process can read another's starting environment from `/proc/<pid>/environ`, so taking the secret out of a child's environment does not keep it from that child. The `deploy-test` job runs `deploy-test` even when the build job fails, and fails unless that job succeeded, because a skipped job counts as a passed check.
- No `SCHEMA_VERSION` bump, because no save changes.

## Boundaries & Constraints

**Always:**
- `deploy-pages.mjs` keeps its behaviour. The proof is that its 76 tests pass unchanged.
- Children never see the secret, except wrangler. The job that holds the secret runs no third-party code but wrangler and npm installing it with scripts off (amended 2026-12-30, entry 1).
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

Rows marked * were added or changed on 2026-12-30 (Spec Change Log entry 1). The modes are `build`, the default (deploy) and `clean-up`.

| Scenario | Input / State | Expected | Test (`tests/make/deploy-test.test.ts`) |
|---|---|---|---|
| Build job* | `build`, relevant change, no secret | writes `relevant=true`, then npm ci, build and bundle check run; exit 0 | "builds a deploy-relevant pull request for the deploy-test job" |
| Build job, not relevant* | `build`, only `src/` or docs changed | writes `relevant=false`; no child process; exit 0 | "passes at once when no deploy file changed" |
| Build job with a secret* | `build`, `DEV_DEPLOY_SECRET` or `DEPLOY_TOKEN` set, even empty | exit 1; no child process; nothing written | "refuses to build while %s is set" |
| Build fails* | `build`; npm ci, build or bundle check exits non-zero | exit 1 | "stops when the build fails (step %i)" |
| Normal* | deploy, relevant change, secret, `BUILD_RESULT=success`, `dist/` from the build job, one account, no production project | no build step runs; wrangler is installed with scripts off and deploys with `--branch main`; the live check passes; the project is deleted; exit 0; nothing leaks; no child but wrangler gets the secret, git included | "deploys to a throwaway project, checks it and deletes it" |
| Not relevant | deploy or `clean-up`, only `src/` or docs changed | exit 0; no child process but git, no request | "passes at once when no deploy file changed" |
| Unreadable change | git cannot say, or listing throws | treated as relevant | "treats a change it cannot read as deploy-relevant (%s)" |
| No secret | deploy, relevant change, secret unset or empty | exit 1; no child process, no request | "fails closed without DEV_DEPLOY_SECRET when it is %s" |
| Build job did not succeed* | deploy, `BUILD_RESULT` failure, cancelled, skipped or unset | exit 1; no request | "stops before Cloudflare when the build job did not succeed (%s)" |
| Production token present | `DEPLOY_TOKEN` set | exit 1; no request | `it.each` "refuses to start when …" |
| Bad run id | `GITHUB_RUN_ID` or `GITHUB_RUN_ATTEMPT` not digits | exit 1; no request | same `it.each` |
| No build output | deploy, no `dist/index.html` | exit 1; no request | "stops before Cloudflare when dist/ has no index.html" |
| Production account | the project list holds `sausage-clicker-idle` | exit 1; no create, deploy or DELETE | "refuses a token whose account holds the production project (%s)" |
| Test fails after create | wrangler fails, or the live check fails | the project is still deleted; exit 1 | `it.each` "deletes the project when …" |
| Delete fails | DELETE answers 500 or the network fails | exit 1; the message says a later run's sweep removes it after an hour | "reports a project it could not delete (%s)" |
| Sweep | prefix projects 2 h and 10 min old; another name; a bad name; a bad date | only the 2 h one is deleted | "sweeps leftover test projects older than an hour, and nothing else" |
| Cancelled* | `clean-up`, relevant change, secret, `BUILD_RESULT=success` | the production-project guard, then this run's project is deleted by name (a 404 is fine), then the sweep; no create, no child process but git | "clean-up deletes this run's project and sweeps" |
| Cancelled before anything was made* | `clean-up` with no secret, or `BUILD_RESULT` not success | exit 0; no request | "clean-up has nothing to delete when %s" |
| Changed files | real git repo with a merge commit, a rename and a non-ASCII name | every path listed raw; no merge parent means unknown | "lists a PR's files from its merge commit, with both sides of a rename"; "cannot say when HEAD is not a merge, or there is no repository" |
| Watched paths* | the list in the Code Map | `touchesDeploy` matches each, and `docs/deploy.md` lists exactly them | "watches the deploy paths and only those"; "docs/deploy.md lists exactly the watched paths" |
| Proposed YAML* | the block in `docs/deploy.md` | the secret and `environment` appear only in `deploy-test`; `deploy-test-build` runs the `build` mode; `deploy-test` needs it and runs on `!cancelled()`; a clean-up step runs on `cancelled()`; both check out with `fetch-depth: 2` | "docs/deploy.md proposes a build job without the secret and a deploy job with it"; `fetch-depth: 2`: "checks out the merge and its parent in both jobs, and pins every action" (Spec Change Log entry 2) |
| Command line* | `node scripts/deploy-test.mjs [build\|clean-up\|other]` in a copy with no git | fails closed with the same messages; an unknown mode exits 1 | "runs from the command line and fails closed (%s)" |

</frozen-after-approval>

## Code Map

- `scripts/deploy-pages.mjs`:
  - export `readDist(root)`, `cloudflare({ fetch, token })`, `findAccount(...)` (takes the secret's name for its messages), `upload(...)` (strips a named variable from children's env) and `liveCheck(...)` (`addresses`, returns the problems still pending);
  - `deploy()` composes them, and its messages stay identical;
  - export `SUBDOMAIN`, `PROJECT_NOT_FOUND`, `succeeded`, `describeFailure` and `reason`.
- `scripts/deploy-test.mjs` (new):
  - `PREFIX`, `WATCHED`, `touchesDeploy(files)`;
  - `changedFiles(cwd, env)`: `git rev-parse --verify HEAD^2`, then `git diff -z --name-only --no-renames --no-ext-diff HEAD^1 HEAD`, with `env` (the process's, minus both secrets);
  - `buildForTest(io)`, the `build` mode: refuses either secret, writes `relevant=true|false` through `io.output` (appended to `GITHUB_OUTPUT` when set), then runs `npm ci --no-audit --no-fund`, `npm run build` and `node scripts/check-release-bundle.mjs dist`;
  - `deployTest(io)`, the default mode, and `cleanUp(io)`, the `clean-up` mode: `io` adds `changes` and `now` to deploy()'s io. Both read `BUILD_RESULT`. They share the account lookup, the project list (`GET /accounts/{id}/pages/projects?per_page=10&page=N`, as wrangler pages it, capped at `MAX_PAGES`), delete (`DELETE /accounts/{id}/pages/projects/{name}`) and the sweep;
  - the command line reads the mode from `process.argv[2]`.
- `WATCHED`:
  - the `deploy/` folder;
  - `public/`;
  - `package.json`, `package-lock.json`, `toolchain.env`, `index.html`, `vite.config.ts`;
  - the scripts `deploy.sh`, `deploy-pages.mjs`, `deploy-test.mjs`, `pages-headers.mjs`, `check-release-bundle.mjs` and `toolchain-check.sh` (it picks the jobs' Node);
  - `.github/workflows/ci.yaml` and `deploy.yaml`;
  - `functions/`, `wrangler.toml`, `wrangler.json`, `wrangler.jsonc` and `.wrangler/`, which wrangler reads from the repository root when it deploys (review rows 25 and 36);
  - `.env`, `.env.local`, `.env.production`, `.env.production.local`, `.npmrc` and `tsconfig.json`: wrangler loads the first two into every command's environment, Vite's production build reads all four, the build's npm install reads `.npmrc` and its TypeScript transform reads `tsconfig.json` (independent review, row 54).
- `tests/make/support/cloudflare-fake.ts` (new): `fakeFetch`, `json` and `cfError`, moved from `deploy-pages.test.ts`. That file changes only its imports.
- Proposed YAML: `deploy-test-build` (checkout with `fetch-depth: 2`, Node, `node scripts/deploy-test.mjs build`, then `actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2` with `include-hidden-files: true` when `relevant` is `true`) and `deploy-test` (`needs` it, `if: ${{ !cancelled() && github.event_name == 'pull_request' }}`, `environment: development`, checkout with `fetch-depth: 2`, Node, `actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2` when the build job succeeded and found the change relevant, the script with `DEV_DEPLOY_SECRET` and `BUILD_RESULT`, then `if: cancelled()` the `clean-up` mode). Each job has `timeout-minutes: 15`, which with GitHub's 5 minutes after a cancel stays under the sweep's hour. The pins are the ones `ci.yaml` uses, and the release tag's commit for download-artifact, which `ci.yaml` does not use yet.
- `docs/deploy.md`:
  - step 3 now says the `/deploy` entry exists and that auto-merge is accepted;
  - a new "Deploy test" section covers the two jobs, the test account, the token, the secret (environment rule `refs/pull/*/merge`, and a Dependabot secret of the same name), the job YAML, one green run before making `deploy-test` required, the limits, and the failure rows.
- `game-architecture.md` §18:
  - the `dependabot.yml` bullet becomes done;
  - a new deploy-test bullet.
- GDD `decision-log.md`: D57. `docs/standards/testing.md`: a deploy-test line.
- `deferred-work.md`: the wrangler auto-merge entry records the decision, and that the gate holds only once the owner has added the jobs and made `deploy-test` required.

## Tasks & Acceptance

**Execution:**
- [x] `tests/make/support/cloudflare-fake.ts`, `tests/make/deploy-test.test.ts`: the matrix tests, written first. Each must be seen failing.
- [x] `scripts/deploy-pages.mjs`: extract the shared steps; the existing tests stay green.
- [x] `scripts/deploy-test.mjs`: the gate, the guards, the `build` mode, create, upload, the live check, delete, the sweep and the `clean-up` mode.
- [x] Docs, architecture, GDD, testing.md and deferred-work as in the Code Map, with the two-job YAML.

**Acceptance Criteria:**
- Given the proposed YAML, when the owner adds it, then `deploy-test-build` runs `node scripts/deploy-test.mjs build` with no secret, and `deploy-test` runs `node scripts/deploy-test.mjs` with `DEV_DEPLOY_SECRET` from the `development` environment. The PR and `docs/deploy.md` carry the same YAML (amended 2026-12-30, entry 1).
- Given any run, then no log line holds the secret, the account ID, the account name or an email address. Every test asserts this (ASVS 13.3.1, 16.2.5).
- The test account isolates wrangler's token use (ASVS 13.3.2, 15.2.5). Hand-checked in the PR.

## Design Notes

Limits:
- The test catches a broken wrangler, not a malicious one. A hostile release still meets `DEPLOY_TOKEN` once it is merged and the owner approves a deploy.
- Its guards are the pull request's own code. A pull request from a branch of this repository can change the script and print the secret, so what keeps the secret harmless is the token's scope (Pages on a throwaway account), not the script.
- It runs the steps `deploy-pages.mjs` shares with it, not the production-only ones: `deploy.sh`, `deploy.yaml`, the project read and its Connect-to-Git refusal, the custom-domain check and the prune. They are watched so that changing them tests the shared steps.
- The custom domain's zone settings are not covered, because only the production deploy checks them.
- A run cancelled within its last few seconds, or before Node is set up, can leave its project to the sweep, which runs only in a later run that deploys.

## Verification

**Commands:**
- `scripts/toolchain-check.sh` and `make lint unit` -- expected: pass.
- `npx vitest run tests/make` -- expected: every new test passes, and deploy-pages's 76 pass unchanged.

## Implementation Notes

- The spec up to these notes is about 2,100 words (roughly 2,800 tokens), over the usual size. It was kept whole rather
  than split, under the owner's standing instruction to take the recommended option (2026-12-26).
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
- Re-derivation, loop 1 (Spec Change Log entry 1). Test first again: `tests/make/deploy-test.test.ts` was rewritten for
  the two jobs, and 50 of its 71 tests failed against the loop-0 script. The 21 that passed check behaviour the loop-0
  script already had.
- Changes to this PR's own tests from loop 0 (none of them is on `main`):
  - the deploy cases no longer expect the build's three commands before wrangler's install, because the build moved to
    `buildForTest`, so the failing-run statuses moved from `[0, 0, 0, 0, 1]` (wrangler) and `[0, 0, 0, 1]` (install) to
    `[0, 1]` and `[1]`, and the production-project and failed-create cases expect no child process instead of the build;
  - "stops before Cloudflare when the build fails (step %i)" became the build mode's "stops when the build fails (step
    %i)", with the same statuses;
  - the account-count case now matches `DEV_DEPLOY_SECRET must see exactly one account and it sees 2` instead of
    `exactly one account`, and the list cases match `could not list the Pages projects` instead of `could not list`;
  - the leak check also looks for the production token now, and runs at 25 call sites instead of 6;
  - the docs test compares the listed paths with `WATCHED` as sets instead of checking that each is mentioned.
- Mutants, loop 1. 24 mutants of the new code, and the 19 guard mutants of loop 0 re-applied to the moved code, were
  each caught, as was removing `-z`. One survives, as an equivalent mutant: removing `remove()`'s own `TEST_PROJECT`
  check. Both callers pass only names that already match (the run's name is built from checked digits, and the sweep
  filters by the pattern), so the check cannot be reached. It stays as the single place the frozen rule is enforced.
- Beyond the Code Map, loop 1:
  - git and the build get the environment without either secret, through one `withoutSecrets`;
  - the build mode writes `relevant=true` before it builds, because the answer does not depend on the build;
  - `deployTest` and `cleanUp` share `testAccount`, which holds the list, the guarded delete and the sweep (`tidy`);
  - `BUILD_RESULT` is printed only when it is a known job result (`success`, `failure`, `cancelled`, `skipped`),
    otherwise as `not a job result` or `not set`;
  - the clean-up mode exits 0 when the deploy step cannot have created a project (no secret, or the build job did not
    succeed), because the job is already failing as cancelled;
  - each job has `timeout-minutes: 15`, and the sweep's hour still exceeds it with GitHub's 5-minute cancellation
    timeout;
  - the deploy job installs no Node packages through `setup-node`'s cache (no `cache: npm`), and its YAML test checks
    that it names no npm;
  - the YAML was parsed with PyYAML to confirm it is valid.
- Review loop 1 patches (rows 25 to 45), each test seen failing first, either against the old code or against a mutant
  of correct code:
  - new tests: "refuses DEPLOY_TOKEN before it reads the changed files" (both modes, set and empty), "limits each job's
    time to less than the sweep's hour", and in `deploy-pages.test.ts` "names DEPLOY_TOKEN in the account-count
    message"; the 76 `deploy-pages` tests already there are unchanged;
  - "reports a project it could not delete" gains two cases, a 404 with code 7003 and a 404 whose `errors` is not a list;
  - "watches the deploy paths and only those" gains five watched files and three unwatched ones;
  - the YAML test also checks `include-hidden-files: true`;
  - changes to this PR's own tests (none is on `main`): the expected message for a 404 on this run's project goes from
    `/was never created, so there is nothing to delete/` to `/does not exist \(it was never created, or is already
    deleted\), so there is nothing to delete/`, and that clean-up case's title from "it was never created" to "it does not
    exist"; the `GITHUB_OUTPUT` test's refused call sets `DEPLOY_TOKEN` to the synthetic production token instead of
    `''`, so its new leak check can fail;
  - 14 mutants, each caught by the test aimed at it: production naming another secret; any 404, or a 404 without an
    errors list, counted as gone; `DEPLOY_TOKEN` checked after the change list, in each mode; a 60-minute job; each of
    the five new watched paths dropped; `include-hidden-files` removed; the old wording; and the build refusal printing
    the token unredacted;
  - `deploy-test.test.ts` has 76 tests, `deploy-pages.test.ts` 77.
- Messages start `deploy-test:` and go through the production redactor. The secret's name is passed to `findAccount` and
  `upload`, so production's messages still read `DEPLOY_TOKEN` and the test's read `DEV_DEPLOY_SECRET`.
- Owner steps found while building, and written into `docs/deploy.md` and the PR:
  - the `development` environment allows only the `main` branch, so a pull request's job (ref `refs/pull/N/merge`)
    would be refused until the branch rule `refs/pull/*/merge` is added;
  - a run started by Dependabot reads only Dependabot secrets, so `DEV_DEPLOY_SECRET` is also needed as a Dependabot
    secret.
- Independent review patches (rows 46 to 69). Tests went first: two failed for the expected reasons before the code
  changed ("watches the deploy paths and only those" on `.env`, and the new sweep-count test, which got "deleted 2
  leftover"). The tests that passed at once were each seen failing against a mutant: 10 mutants, all caught
  (`cleanUp` returning 0 on an account problem, `cleanUp` saying "nothing was created", `cleanUp` passing a list
  failure, the account-count message printing the accounts, the download under another name, the download path `.`,
  the download ignoring the build result, `retention-days: 7`, `if-no-files-found: warn`, and the download after the
  deploy step).
  - new tests: "counts only the leftovers it deleted, not those another run already deleted" and "hands dist/ from the
    build job to the deploy job under one name";
  - "watches the deploy paths and only those" gains the six new watched files and two unwatched ones (`.env.example`,
    `src/.env`);
  - changes to this PR's own tests (none is on `main`): "creates nothing when %s" becomes "creates and deletes nothing
    when %s", gains a fourth column (`listing`: false for the two-accounts case, true for the four list cases) and runs
    in both modes instead of the deploy mode only, expecting `; nothing was deleted.` in clean-up where the deploy mode
    expects `; nothing was created.`;
  - change to an existing test on `main`: none. In `deploy-pages.test.ts` this PR's own "names DEPLOY_TOKEN in the
    account-count message" gains a `leaks()` check; the 76 tests from `main` are unchanged;
  - `deploy-test.test.ts` has 78 tests, `deploy-pages.test.ts` 77, and `tests/make` 292.
- Beyond the Code Map, independent review: the sweep counts a 404 on delete as gone but not as this run's deletion, so
  its message counts only real deletions; and the build mode's `readDist` check (row 53), listed in the PR.

## Spec Change Log

- 2026-12-30, build review, loop 1 (frozen decision replaced; the PR lists this for the owner to confirm). Triggering
  findings: review rows 6 and 18 (high), and rows 7 and 24 (medium).
  - What was false. The frozen decision "The script builds the game itself. That keeps the job's YAML to checkout,
    Node and one command." cannot hold beside the frozen rule "Children never see the secret, except wrangler". The
    script removed `DEV_DEPLOY_SECRET` from each child's environment, but on Linux a process can read the starting
    environment of any same-user process from `/proc/<pid>/environ`. `npm ci` runs every dependency's install script,
    and the build runs Vite's plugins, so third-party code could read the secret from the script's own process, or
    leave a process behind that reads wrangler's. git, the change reader, also inherited the secret.
  - What was amended (the recommended option, taken under the owner's standing instruction of 2026-12-26):
    - the build moves to its own job, `deploy-test-build`, which has no secret, runs `node scripts/deploy-test.mjs
      build`, and uploads `dist/` as an artifact;
    - the `deploy-test` job holds the secret and downloads `dist/`. It runs no third-party code but npm installing
      wrangler with scripts off, and wrangler; git gets an environment without the secret;
    - `deploy-test` runs even when the build job fails (`!cancelled()`) and fails unless `BUILD_RESULT` is `success`,
      because GitHub counts a skipped job as a passed required check;
    - a last step with `if: cancelled()` runs `node scripts/deploy-test.mjs clean-up`, which deletes this run's project
      and sweeps. `ci.yaml` cancels a pull request's run on every new push, so without it most leftovers would wait for
      a later run's sweep (rows 7 and 24). GitHub runs steps whose condition holds after a cancellation, within its
      5-minute cancellation timeout (docs: Workflow cancellation);
    - the matrix rows marked *, the first acceptance criterion and the Design Notes' limits follow from these.
  - Known-bad state avoided: the secret within reach of every npm dependency's install script and every Vite plugin.
  - The re-derivation edits the pushed commits' code in new commits rather than reverting them, because the commits are
    already on the pull request; the KEEP list says what carries over.
  - KEEP: the guard order (`DEPLOY_TOKEN` first, then the change list, the secret, then any request); the
    production-project guard before any create or DELETE; the `TEST_PROJECT` check on every DELETE path; a DELETE by
    name after any create attempt, with a 404 of code 8000007 counted as gone; the sweep's ISO-date and hour rules; the
    shared `deploy-pages.mjs` functions with production's messages unchanged; `-z`, `--no-renames` and `--no-ext-diff`;
    the redactor on every line; the synthetic test data and the fake Cloudflare API.
- 2026-12-30, build review, loop 1 (frozen matrix, test column only; the PR lists this for the owner to confirm).
  Triggering finding: review row 35. The "Proposed YAML" row claims both jobs check out with `fetch-depth: 2`, but the
  test it names does not check that; "checks out the merge and its parent in both jobs, and pins every action" does.
  AGENTS.md asks each frozen claim to name the test that checks it, so the row now names both. No behaviour changes, and
  no code builds on it.
- 2026-12-30, independent review (frozen wording found loose; the PR lists this for the owner to confirm). Triggering
  findings: rows 52 and 41.
  - What was false. The amended decision (line 31) says `deploy-test` "fails unless that job succeeded". That holds only
    when a watched path changed: the frozen guard order puts the change list before the secret and `BUILD_RESULT`, and
    the matrix row "Not relevant" passes a pull request with nothing relevant at once, whatever the build job did. The
    matrix row "Build job, not relevant*" says "no child process", but git runs to list the changes; the row "Not
    relevant" says the same thing correctly ("no child process but git").
  - What is meant: when a watched path changed, `deploy-test` fails unless the build job succeeded; when none changed,
    both jobs pass at once, running only git.
  - No code changes and no code builds on the loose wording: the code follows the frozen guard order and the "Not
    relevant" row, and "passes at once when no deploy file changed (%s)" checks all three modes. This replaces row 41's
    rejection, because AGENTS.md asks for a frozen claim found false to be logged here.

## Review Triage Log

**Build's own review, loop 0 (bmad-build step 4, 2026-12-30, on `4f7dcf3` against `82b3b94`, a 90,938-byte diff).**
Layers that ran, as independent subagents at the session's model: Blind Hunter, Edge Case Hunter and Verification Gap.
The build workflow has no Acceptance Auditor; that layer runs in the independent `bmad-code-review` pass. 24 findings:
one intent_gap group (rows 6, 18) and one bad_spec group (rows 7, 24), which looped back (Spec Change Log entry 1);
15 patched in 11 groups as part of the re-derivation; 4 rejected; 1 deferred. Two checks settled findings: git without
`-z` prints `"public/na\303\257ve.txt"` and `"public/tab\tname.txt"`, quotes included; and GitHub's Workflow
cancellation page says steps whose `if` still holds keep running after a cancel, within a 5-minute timeout.

| # | Layer | Finding | Verdict | Disposition |
|---|---|---|---|---|
| 1 | Verification Gap | Removing any `WATCHED` entry but `deploy/` passes every test, because the tests loop over `WATCHED` itself | medium | patched (with 5): the test checks one literal file for each Code Map entry, independent of `WATCHED`. Pre-verified gap |
| 2 | Verification Gap | The command-line entry point is never run | medium | patched: a process-level test runs each mode from a copy of `scripts/` with no git and checks that it fails closed; the modes make the entry point a branch of its own. Pre-verified gap |
| 3 | Verification Gap | No test checks that the account-count message names `DEV_DEPLOY_SECRET` | low | patched: the case matches `DEV_DEPLOY_SECRET must see exactly one account`. Pre-verified gap |
| 4 | Verification Gap | The criterion says every test asserts no leaks; nine do not | medium | patched (with 14, 23): every `deployTest`, `cleanUp` and `buildForTest` case checks `leaks()`, so the criterion holds |
| 5 | Verification Gap | The matrix's watched-paths row is not really verified | medium | patched with 1 |
| 6 | Blind Hunter | The build's third-party code (install scripts, Vite plugins) can read `DEV_DEPLOY_SECRET` from `/proc/$PPID/environ`, so "children never see the secret" holds in form only | high | intent_gap (with 18): the script process holding the secret is the build's parent, and a same-user read of `/proc/<pid>/environ` needs only ptrace read access, which Yama does not restrict. The frozen decision to build in the script is the cause. Spec Change Log entry 1. The same exposure in `deploy.yaml`, whose `npm ci` and build run in the job before `DEPLOY_TOKEN`'s step, predates this fix and is deferred, `owner: owner decision` |
| 7 | Blind Hunter | `ci.yaml`'s cancel-in-progress cancels runs routinely, and nothing deletes a cancelled run's project | medium | bad_spec (with 24): the Design Notes accepted a gap the intent's "always deletes" does not; the fix is a new mode, so not a patch. Spec Change Log entry 1 |
| 8 | Blind Hunter | "The next run's sweep" may be far off: only a run that deploys sweeps | low | patched (with 19): the messages and `docs/deploy.md` say a later run that deploys sweeps it, and the clean-up step covers cancelled runs. Sweeping on every run would break the frozen "no request when nothing relevant changed" |
| 9 | Blind Hunter | Leaving out `fetch-depth: 2` silently makes every pull request relevant, and nothing checks the proposed YAML | low | rejected: it fails closed (every pull request is deployed, and the log says the files could not be listed), and the fix would add a check of its own. The re-derived design checks the YAML anyway (matrix row "Proposed YAML") |
| 10 | Blind Hunter | The guards are the pull request's own code, so "fails closed" overstates what protects the secret | medium | patched: the Limits in `docs/deploy.md` say a branch pull request can change the script, and that the token's scope, not the script, keeps the secret harmless; setup asks for nothing but this secret in `development` |
| 11 | Blind Hunter | Watched production-only paths (`deploy.sh`, `deploy.yaml`, the project read, the Git refusal, the custom domain, the prune) are never exercised, and the Limits do not say so | low | patched: the Limits name them |
| 12 | Blind Hunter | The docs test is weak: seven paths appear elsewhere in the doc, and it checks one direction only | low | patched: it compares the "paths it watches" list with `WATCHED` as sets |
| 13 | Blind Hunter | No test needs `-z`: a non-ASCII or tab name would be quoted without it | medium | patched: the merge test adds `public/naïve.txt` and expects it raw; without `-z` git quotes it, so a change to `public/` alone would pass untested. A tab name was left out, because `test-windows` runs these tests and Windows forbids tabs in file names; the non-ASCII name alone fails the test when `-z` is removed |
| 14 | Blind Hunter | The leak criterion is not met | medium | patched with 4 |
| 15 | Blind Hunter | The failure table lacks the environment refusal, `could not list the Pages projects`, the 50-page limit and "not a list", and its production-branch advice does not fit a test project | low | patched: rows for each, and for the new build-job and `BUILD_RESULT` messages |
| 16 | Blind Hunter | The deferred-work entry is marked resolved before the owner steps are done; setup should ask for one green real run before the check is required; real-API assumptions are untested | medium | patched: the entry says the gate holds only once the jobs are added and `deploy-test` is required, and setup step 5 asks for a green run on a pull request that touches `deploy/` first |
| 17 | Blind Hunter | Spec bookkeeping: matrix test names, "table" against a list in the Code Map, an empty Review Triage Log | low | rejected: the fix edits this build's spec. The matrix was rewritten in Spec Change Log entry 1, and this step writes the log |
| 18 | Edge Case Hunter | Same as row 6 | high | intent_gap with 6 |
| 19 | Edge Case Hunter | A run with nothing relevant returns before the sweep, so leftovers stay | low | patched with 8 |
| 20 | Edge Case Hunter | HEAD may be a merge other than GitHub's test merge, so the first parent is wrong and the check fails open | low | rejected: the jobs run only on `pull_request`, where checkout checks out `refs/pull/N/merge`, a merge of the head into the base. Another merge needs a YAML change, and the fix would add a guard |
| 21 | Edge Case Hunter | A brand-new project's `pages.dev` address may take longer than the live check's 25 tries (about 2 minutes) | maybe-false | deferred (medium if true, unverified): the production deploy's first run created a new project and passed the same check. The first real runs settle it; setup step 5 asks for one green run before the check is required |
| 22 | Edge Case Hunter | `scripts/toolchain-check.sh`, which picks the jobs' Node, is not watched | low | patched: added to `WATCHED` and the docs |
| 23 | Edge Case Hunter | The leak criterion is not met | medium | patched with 4 |
| 24 | Edge Case Hunter | "Always deletes" is false when the run is cancelled | medium | bad_spec with 7 |

**Build's own review, loop 1 (bmad-build step 4, 2026-12-30, on `193b04e` against `82b3b94`, a 141,200-byte diff).**
Layers that ran, as independent subagents at the session's model: Blind Hunter, Edge Case Hunter and Verification Gap.
The Acceptance Auditor runs in the independent `bmad-code-review` pass. 21 findings: none routed to intent_gap or
bad_spec, so no loopback; 13 patched in 11 groups; 7 rejected; 1 carried (row 16); none deferred. Checks that settled
findings: the installed wrangler 4.177.0 builds `join(cwd(), "functions")` (`wrangler-dist/cli.js`, line 179962), reads
`wrangler.json`, `wrangler.jsonc` or `wrangler.toml` from its working folder (line 3520) and follows
`.wrangler/deploy/config.json` (line 3496), and `deploy-pages.mjs` runs it with `cwd: root`; wrangler's upload skips only
`.DS_Store`, `node_modules`, `.git` and `.wrangler` among dotfiles (line 179622); `actions/upload-artifact`'s README says
`include-hidden-files` defaults to `false`, and that a name that exists fails without `overwrite: true`, but not how re-run
attempts are scoped; GitHub's workflow-syntax and Workflow cancellation pages do not say whether a job that reaches
`timeout-minutes` runs `if: cancelled()` steps; the `development` environment's rules are the branch `main` and the tag
`test-deploy`. CI on `193b04e` passed `test`, `test-windows` and `integration`.

| # | Layer | Finding | Verdict | Disposition |
|---|---|---|---|---|
| 25 | Blind Hunter | `functions/` and wrangler's config files (`wrangler.toml`, `.json`, `.jsonc`, `.wrangler/deploy/config.json`) change what production deploys but are not watched | medium | patched (with 36): added to `WATCHED`, the docs list and the Code Map; the test checks a literal file for each, and `src/functions/a.ts`, `sub/wrangler.toml` and `wrangler.toml.md` stay unwatched |
| 26 | Blind Hunter | The wrangler auto-merge entry in `deferred-work.md` is marked resolved while the owner steps are still open | medium | carried: row 16, patched in loop 0. The entry still says the gate holds only once the owner has added the jobs, seen one green run and made `deploy-test` required, and that until then wrangler updates merge on CI alone |
| 27 | Blind Hunter | Nothing checks the jobs once they are in `ci.yaml`, and nothing pins `timeout-minutes` even in the docs copy, though the sweep's hour depends on it | low | patched in part: "limits each job's time to less than the sweep's hour" checks each job's `timeout-minutes` plus GitHub's 5 cancellation minutes against `SWEEP_AGE_MS`. A test of `ci.yaml` itself is a follow-up in the PR: the jobs are not there yet, so it would pass without checking anything until the owner adds them |
| 28 | Blind Hunter | Re-running `deploy-test` alone after the 1-day artifact expires fails at the download with no failure row; re-running the build job may hit a same-name artifact conflict | low | patched (with 40): a failure row for the expired artifact (push a commit, or re-run all jobs). The name conflict is unverified, because the README does not say how re-run attempts are scoped, so `overwrite: true` was not added; the PR tells the owner it is the fix if a re-run reports the conflict |
| 29 | Blind Hunter | `if: cancelled()` may not run when the job reaches `timeout-minutes`, leaving the project | maybe-false | rejected (low if true): GitHub's pages do not say. If it does not run, the deploy step's own delete still runs unless that step is the one that hung, and a later deploying run's sweep removes the project once it is an hour old. A run that times out settles it |
| 30 | Blind Hunter | The docs never tell the owner to keep `development` free of other secrets, though `refs/pull/*/merge` opens it to every branch pull request; the environment also has a tag rule `test-deploy` | medium | patched: setup step 3 says to keep nothing else in `development`, and why. The tag rule is the owner's, noted in the PR; agents cannot create tags |
| 31 | Blind Hunter | A 404 for this run's project always prints "was never created", which is false when the deploy step deleted it before the clean-up step ran | low | patched: the message says the project does not exist (it was never created, or is already deleted) |
| 32 | Blind Hunter | `remove()`'s own `TEST_PROJECT` check, the one place the frozen rule is enforced, has no test | low | rejected: an equivalent mutant. Both callers pass only matching names: this run's name is built from checked digits, and the sweep filters with `TEST_PROJECT` (`deploy-test.mjs`, the `stale` filter), while the sweep test checks that nothing else is deleted. The fix would export a new function. Recorded in the Implementation Notes |
| 33 | Blind Hunter | The Implementation Notes' "about 2,200 tokens" is stale | low | rejected as a route: the fix edits this spec. The figure is corrected in the Implementation Notes, which this build writes |
| 34 | Blind Hunter | Architecture §18 says the project is deleted "in every case", which the Limits contradict | low | patched: it says the project is deleted whatever happened after the create, and that a failed delete or a run cancelled in its last seconds leaves one for a later sweep |
| 35 | Blind Hunter | The "Proposed YAML" matrix row names a test that does not check its `fetch-depth: 2` claim | low | rejected as a route: the fix edits this spec. Because AGENTS.md asks each frozen claim to name its test, Spec Change Log entry 2 adds the second test to the row |
| 36 | Edge Case Hunter | Same as row 25 | medium | patched with 25 |
| 37 | Edge Case Hunter | A page shorter than `per_page` ends the project list, so a server cap below 10 would make the production guard and the sweep miss later pages | maybe-false | rejected (low if true): whether Cloudflare caps this endpoint below 10 is not known here. If it did, the guard could miss the production project in a production account, and the run would create and delete only its own `sausage-clicker-ci-` project there; the sweep deletes only that pattern. Cloudflare's documented page limit for the endpoint settles it |
| 38 | Edge Case Hunter | A create that times out on the client but completes later gets a 404 on the immediate delete, leaving the project | low | rejected: it needs a create slower than the 10-second request timeout that then succeeds; the sweep removes the project once it is an hour old; the fix (wait and retry) adds branches. The log's wording is fixed by row 31 |
| 39 | Edge Case Hunter | `upload-artifact` leaves out dotfiles by default, so a dotfile in `public/` would be deployed by production but not by the test | low | patched: `include-hidden-files: true` on the upload step, checked by the YAML test |
| 40 | Edge Case Hunter | Same as row 28's expired artifact | low | patched with 28 |
| 41 | Edge Case Hunter | "Fails unless that job succeeded" is untrue on a pull request with nothing relevant, where the relevance check comes first | low | rejected: the wording is the spec's; `docs/deploy.md` steps 4 and 5 give the real order, which is the frozen guard order. The fix edits this spec |
| 42 | Edge Case Hunter | The criterion says every test checks for leaks, but the `GITHUB_OUTPUT` command-line test does not | low | patched: it checks both runs' output, and its refused run now carries the synthetic production token so the check can fail. The `changedFiles`, `touchesDeploy` and YAML tests print nothing |
| 43 | Verification Gap | No test checks that production's account-count message names `DEPLOY_TOKEN` | low | patched: "names DEPLOY_TOKEN in the account-count message" in `deploy-pages.test.ts`. Pre-verified gap |
| 44 | Verification Gap | No test sends a DELETE a 404 other than "project not found", so counting any 404 as gone would pass | medium | patched: two cases in "reports a project it could not delete", in both modes. Pre-verified gap |
| 45 | Verification Gap | No test checks that `DEPLOY_TOKEN` fails a pull request with nothing relevant, in the deploy and clean-up modes | medium | patched: "refuses DEPLOY_TOKEN before it reads the changed files", which also checks that git never ran. Pre-verified gap |

**Independent review (`bmad-code-review`, 2026-12-30, on `d2a70c3` against `82b3b94`, a 155,882-byte diff).** Layers
that ran, as independent subagents at the session's model, in parallel: Blind Hunter, Edge Case Hunter (with the commit
messages as its claims file), Verification Gap and Acceptance Auditor. None failed. The Verification Gap layer found no
gaps. The Acceptance Auditor's verdict: the code matches the spec, both test files pass (153 tests), and the action pins
are right, but the first criterion fails while the PR description carries the old one-job YAML, and the PR lacks the
hand-check, the Spec Change Log entries and the new action's name. 24 findings: 17 patched in 16 groups, 7 rejected, and
one item deferred from row 49's check; none needed an owner decision. Checks that settled findings: the installed wrangler
4.177.0 loads `.env` and `.env.local` from its working folder into `process.env` for every command
(`wrangler-dist/cli.js`, lines 73715 and 220017); `npm run build` is `vite build`, whose production mode reads
`.env.production` and `.env.production.local` too, and the release-bundle check builds with `--mode production`;
wrangler's own `listProjects` (line 180719) pages the project list 10 at a time and stops at the first short page;
`deploy-pages.mjs` sets `TIMEOUT_MS = 30_000` for API calls and `LIVE.timeoutMs = 10_000` for the live check; with
`toolchain.env`'s `NODE` line removed, `toolchain-check.sh --get NODE` prints an empty line and the full check passes. CI
on `d2a70c3` passed `test`, `test-windows` and `integration`.

| # | Layer | Finding | Verdict | Disposition |
|---|---|---|---|---|
| 46 | Acceptance Auditor | The PR description still carries the old one-job YAML (`timeout-minutes: 20`, no build job, no `BUILD_RESULT`, no download or clean-up step), so the PR and `docs/deploy.md` differ (first criterion) | high | patched: the PR description is replaced, with the YAML copied from `docs/deploy.md` |
| 47 | Acceptance Auditor | The PR has no hand-check of ASVS 13.3.2 and 15.2.5 with file:line evidence (third criterion), and does not name the new action `actions/download-artifact` (security.md) | medium | patched: the PR's security section has both |
| 48 | Acceptance Auditor | The PR lists neither Spec Change Log entry, nor the notes rows 27, 28 and 30 promise, and says `deploy-pages.test.ts` changed only its imports; the Code Map and the loop-0 note say the same | medium | patched in the PR description. The spec's part is rejected as a route (the fix edits this spec): the loop-1 notes already record the 77th test |
| 49 | Acceptance Auditor | Architecture V13 says only that the deploy token lives in `production`; it does not mention `DEV_DEPLOY_SECRET`, where it lives or who can read it | medium | patched: the V13 row names the test token, where it is kept, that a branch pull request's code can read it, and that the deploy test redacts it. Checking it showed that AGENTS.md's "Deploy secrets exist only in the `production` environment" is no longer true; AGENTS.md is the owner's, so that is deferred (`deferred-work.md`, owner decision) |
| 50 | Acceptance Auditor | The unknown-mode message is written with `console.error`, past the redactor ("Every line goes through the redactor") | low | patched: it goes through the reporter. The text is constant, so no output changes; the command-line test "an unknown mode" still covers it |
| 51 | Acceptance Auditor | "names DEPLOY_TOKEN in the account-count message" does not check for leaks (second criterion) | low | patched: it checks `leaks()`, seen failing against a message that prints the accounts |
| 52 | Acceptance Auditor | The amended frozen sentence "fails unless that job succeeded" is untrue when nothing relevant changed, where the relevance check comes first; the matrix row "Build job, not relevant*" says "no child process", but git runs | low | patched as Spec Change Log entry 3, which records both for the owner to confirm. No code changes: the code follows the frozen guard order and row "Not relevant". This replaces row 41's rejection, because AGENTS.md asks for a frozen claim found false to be logged |
| 53 | Acceptance Auditor | Build mode also checks `readDist` (not in the Code Map), and the failure row for `dist/index.html is missing` explains only `deploy-test`'s meaning | low | patched: the row gives the build job's meaning too. The Code Map part is rejected as a route (the fix edits this spec) and is listed in the PR |
| 54 | Blind Hunter, Edge Case Hunter | `.env`, `.env.local` (read by wrangler and Vite), `.env.production`, `.env.production.local` (read by Vite's production build), `.npmrc` (the build's `npm ci`) and `tsconfig.json` (the build's transforms) change what production deploys but are not watched | medium | patched: added to `WATCHED`, the docs list and the Code Map; the test checks each literal file, and `.env.example` and `src/.env` stay unwatched |
| 55 | Blind Hunter | `import.meta.main` is undefined before Node 22.18 and on 23 and 24.0 to 24.1, so the script can exit 0 doing nothing if the jobs get an old Node from an empty `NODE` line | low | rejected: it needs `toolchain.env`'s `NODE` line removed, which then gives every CI job the runner's Node, and the `test` job's command-line tests, which run the real entry point and expect exit 1, would fail it. `deploy-pages.mjs` and `ci.yaml` use the same pattern. The fix adds a guard |
| 56 | Blind Hunter, Edge Case Hunter | The two jobs list the changed files separately, so git failing in one job only makes them disagree | low | rejected: both run git on the same merge commit. If only `deploy-test`'s git fails, it counts the change as relevant and fails closed (with a misleading `dist/index.html is missing`); if only the build job's fails, `deploy-test`'s answer comes from a working git and is the true one. The fix adds a parameter |
| 57 | Blind Hunter | `deploy-test` gets the secret and a `development` deployment on every pull request, even docs-only ones; a job-level condition on the build job's output would avoid both | low | rejected: the pull request's own code decides relevance in either design, so an author who wants the secret makes the pull request relevant; the gain is fewer deployment entries in the timeline, for a change to the frozen YAML |
| 58 | Blind Hunter, Edge Case Hunter | Nothing shows the deploy step fits `timeout-minutes: 15`; wrangler has no timeout of its own, and a job that times out may skip the `if: cancelled()` step | maybe-false | rejected (low if true): the slowest run without a hang is about 10 minutes (checkout, Node and download about 1, installing wrangler 1 to 2, upload about 1, the live check 25 × (10 s + 5 s) = 6.25). A hang that reaches the limit leaves a project that a later deploying run's sweep deletes after an hour (row 29). Wrangler's missing timeout is production's too (`upload()` is shared) |
| 59 | Blind Hunter | The YAML tests do not check the artifact handoff: the name in both steps, the download's `path` and condition, `if-no-files-found`, `retention-days`; nor do they compare the pins with `ci.yaml` | low | patched: the YAML test checks the handoff. Comparing pins with `ci.yaml` is rejected: Dependabot's action updates change `ci.yaml` alone, so the test would fail every update; row 27's follow-up covers `ci.yaml` |
| 60 | Blind Hunter, Edge Case Hunter | The project list ignores `result_info`, so a short page that is not the last would hide the production project from the guard | false | rejected: wrangler's own `listProjects` pages 10 at a time and stops at the first short page (`cli.js`, line 180719), so Cloudflare's own client relies on the same contract. This settles row 37 |
| 61 | Blind Hunter | The Limits call the leaked secret "harmless", but a Pages Edit token can publish any page under the test account's `pages.dev`; also: no token expiry, the Dependabot copy, and three actions run in the secret's job | medium | patched: the Limits say what a leaked token can do, and to roll it if a run prints it. The rest is rejected: an expiry would fail the check when it lapses (the owner's choice); Dependabot secrets reach only runs Dependabot starts; the three actions are GitHub's, pinned, and none runs while a step holds the secret |
| 62 | Blind Hunter, Edge Case Hunter | The Limits say a run cancelled "before Node is set up" can leave its project, which cannot happen, and omit the cases that can | low | patched: the bullet names a failed delete, a run cancelled in its last seconds, and a job stopped at its time limit or by a lost runner |
| 63 | Blind Hunter | No open `deferred-work.md` entry tracks the owner's remaining setup (the jobs, one green run, the required check, then the `ci.yaml` test of row 27) | medium | patched: an open entry, owner decision |
| 64 | Blind Hunter | "creates nothing when %s" runs only the deploy mode, so `cleanUp`'s account and list failures (`; nothing was deleted.`) are untested | medium | patched: the cases run in both modes and check each mode's ending; seen failing against `cleanUp` returning 0 on an account problem |
| 65 | Blind Hunter | "It makes the same checks as steps 4 to 6" hides that clean-up passes where step 5 fails | low | patched: the docs say clean-up passes and does nothing where step 5 fails |
| 66 | Edge Case Hunter | If the deploy step's git failed (counted relevant, project created) and the clean-up step's git works (not relevant), clean-up leaves the project | low | rejected: it needs git to fail in one step and work in the next on the same checkout, and the sweep deletes the project after an hour. The fix drops clean-up's gate |
| 67 | Edge Case Hunter | The sweep says it deleted every stale project, counting ones another run already deleted (404) | low | patched: the message counts only deletions; seen failing first |
| 68 | Edge Case Hunter | Claim: the Code Map says `deploy-pages.test.ts` changes only its imports, but it gained a test | low | patched with 48 |
| 69 | Edge Case Hunter | Claim: row 38 says the create's request timeout is 10 seconds; it is `TIMEOUT_MS`, 30 seconds (10 s is the live check's) | low | rejected as a route: the fix edits this spec. This row records the correction; row 38's rejection stands, since the window is narrower |

### Review Findings

From the independent `bmad-code-review` pass above; row numbers refer to its table.

- [ ] [Review][Patch] The PR description carries the old one-job YAML (row 46) [PR #132 description]
- [ ] [Review][Patch] The PR lacks the ASVS hand-check and the new action's name (row 47) [PR #132 description]
- [ ] [Review][Patch] The PR lists no Spec Change Log entry and miscounts `deploy-pages.test.ts` (rows 48, 68) [PR #132 description]
- [x] [Review][Patch] Architecture V13 does not mention `DEV_DEPLOY_SECRET` (row 49) [_bmad-output/planning-artifacts/game-architecture.md:795]
- [x] [Review][Patch] The unknown-mode message bypasses the redactor (row 50) [scripts/deploy-test.mjs:412]
- [x] [Review][Patch] The account-count test does not check for leaks (row 51) [tests/make/deploy-pages.test.ts:194]
- [x] [Review][Patch] Record the loose frozen wording as Spec Change Log entry 3 (row 52) [_bmad-output/implementation-artifacts/spec-fix-pages-deploy-test.md:31]
- [x] [Review][Patch] The `dist/index.html is missing` row omits the build job's meaning (row 53) [docs/deploy.md:267]
- [x] [Review][Patch] Watch the `.env` files, `.npmrc` and `tsconfig.json` (row 54) [scripts/deploy-test.mjs:53]
- [x] [Review][Patch] Check the artifact handoff in the YAML test (row 59) [tests/make/deploy-test.test.ts:722]
- [x] [Review][Patch] Say what a leaked test token can do (row 61) [docs/deploy.md:147]
- [x] [Review][Patch] Name the real ways a project is left behind (row 62) [docs/deploy.md:153]
- [x] [Review][Patch] Track the owner's remaining setup in an open deferred entry (row 63) [_bmad-output/implementation-artifacts/deferred-work.md]
- [x] [Review][Patch] Run "creates nothing when %s" in the clean-up mode too (row 64) [tests/make/deploy-test.test.ts:403]
- [x] [Review][Patch] Say clean-up passes where step 5 fails (row 65) [docs/deploy.md:126]
- [x] [Review][Patch] Count only the leftovers the sweep deleted (row 67) [scripts/deploy-test.mjs:227]
- [x] [Review][Defer] AGENTS.md says deploy secrets exist only in `production`, which `DEV_DEPLOY_SECRET` makes untrue (from row 49) [AGENTS.md] — deferred: the fix edits an agent-context file, which is the owner's

Rejected:
- Row 55, low: an old Node needs `toolchain.env`'s `NODE` line removed, and the `test` job's command-line tests would then fail; the fix adds a guard.
- Row 56, low: both jobs read the same merge commit; a one-sided git failure fails closed or gives the true answer; the fix adds a parameter.
- Row 57, low: the pull request's code decides relevance in either design; the gain is fewer timeline entries, for a change to the frozen YAML.
- Row 58, maybe-false (low if true): the slowest run without a hang is about 10 of 15 minutes; a hang's leftover is swept after an hour.
- Row 60, false: wrangler's own `listProjects` stops at the first short page of 10 too.
- Row 66, low: needs git to fail in one step and work in the next on one checkout; the sweep removes the leftover.
- Row 69, low: the fix edits this spec; the row records the 30-second correction, and row 38's rejection stands.
