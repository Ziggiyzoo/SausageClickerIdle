# Deploying to Cloudflare Pages

The game is a static site on Cloudflare Pages, in the project `sausage-clicker-idle`, whose production branch is `main`.
Friends play it at `https://sausage-clicker.ziggiyzoo.uk`, the project's custom domain. The project's own address,
`https://sausage-clicker-idle.pages.dev`, serves the same build. Each deploy checks both, and once both pass it deletes
every earlier deployment, so no older build stays reachable at its own address. A deploy that fails deletes nothing;
the next one that passes deletes them.

## One-off setup (owner)

1. **API token.** In the Cloudflare dashboard, go to My Profile, API Tokens, Create Token, then Create Custom Token.
   - Permissions: Account, Cloudflare Pages, Edit. Add nothing else, unless the first deploy reports that the token
     sees 0 accounts (see [When a deploy fails](#when-a-deploy-fails)).
   - Account Resources: Include, then the one account the game lives in. The deploy refuses a token that can see none
     or more than one account.
   - Leave Client IP Address Filtering empty, because GitHub's runners have no fixed addresses.
   - An expiry date is optional. Without one, renew the token when you rotate your other secrets.
2. **Secret.** In GitHub, go to Settings, Environments, `production`, then add an environment secret named
   `DEPLOY_TOKEN` holding the token. Keep yourself as the environment's required reviewer: that approval is the only
   gate between a merge and the live site.
3. **Dependabot.** `.github/dependabot.yml` updates the `deploy/` package weekly, grouping patch and minor
   updates as the root entry does (added 2026-12-30). As with every npm update, `dependabot-automerge.yaml` merges
   wrangler's patch and minor updates on green CI, which you accepted on 2026-12-30. The
   [deploy test](#deploy-test) deploys each of them to a throwaway project before it can merge, once you make
   `deploy-test` a required check. If Dependabot security updates are on for the repository, they cover `deploy/`
   too, and the same workflow merges a security update that is a patch or minor one.
4. **Leave Web Analytics off** for the Pages project. Cloudflare would inject its beacon script into the page.
   The CSP blocks that script, the deploy's live check fails because the page no longer matches the build, and the
   GDD promises no telemetry.

The first deploy creates the project as a Direct Upload project. You do not need to create it in the dashboard first.
If you do create it there, choose Direct Upload, not Connect to Git, name it `sausage-clicker-idle` and keep the
production branch `main`. A Git-connected project would have Cloudflare build every push to `main` without your
approval or the release-bundle check, and publish a preview of every other branch, so the deploy refuses one.

### Custom domain

The custom domain is `sausage-clicker.ziggiyzoo.uk`, added under the project's Custom domains tab. Saves live in each
player's browser, under the address they play at, so a friend who moves from the `pages.dev` address to the custom
domain starts again unless they export their save in Settings first and import it at the new address.

`public/_headers` sends HSTS with `includeSubDomains`, which tells browsers to use only HTTPS for every subdomain of the
game's host for a year. The `ziggiyzoo.uk` zone's settings apply to the game too.

Keep **Bot Fight Mode** off for the zone (Security, Settings, Bot traffic) because it can block the deploy runner.
On this Free-plan zone, Cloudflare still injected the JavaScript Detections loader for
`/cdn-cgi/challenge-platform/scripts/jsd/main.js` after Bot Fight Mode was turned off. The CSP blocked the inline
loader. The Free-plan dashboard has no separate JavaScript Detections switch.

`public/_headers` sets the security headers on `/*` and adds
`Cache-Control: public, max-age=0, must-revalidate, no-transform` only on the game page at `/`. Cloudflare documents
that `no-transform` stops JavaScript Detections injection. Confirm that on the custom domain with the first approved
deploy. The live check requires the HTML and its merged headers at `/` to match the build. See Cloudflare's
[JavaScript Detections limitations](https://developers.cloudflare.com/cloudflare-challenges/challenge-types/javascript-detections/#if-your-origin-sends-a-no-transform-header)
and [Origin Cache Control](https://developers.cloudflare.com/cache/concepts/cache-control/#javascript-detections).

The directive also disables Polish and Cloudflare's edge compression. Measured with the whole `Cache-Control` value
on `/*`, Pages served the entry script without Content-Encoding on all 25 attempts in each deploy-test run. That
measurement does not separate `no-transform` from any `Cache-Control` rule on assets. Assets therefore carry no
`Cache-Control` rule and use Pages' normal compression policy. The live check requests both encodings and requires the
content-hashed entry script at each address to return HTTP 200 with Brotli or gzip. It does not read the HTML's
`Content-Encoding`: the built `dist/index.html` is 405 bytes, so the page may arrive uncompressed under `no-transform`
without cost.
[Origin Cache Control](https://developers.cloudflare.com/cache/concepts/cache-control/#gzip-and-other-compression),
[Serving Pages](https://developers.cloudflare.com/pages/configuration/serving-pages/#behavior),
[run 53036191645](https://github.com/Ziggiyzoo/SausageClickerIdle/actions/runs/53036191645) and
[run 53037603885](https://github.com/Ziggiyzoo/SausageClickerIdle/actions/runs/53037603885).

For an unknown path, Pages is documented to fall back to `index.html` with only the `/*` headers, so the zone may
inject JavaScript Detections there. That is documented behaviour, not measured by deploy-test. Players enter at `/`,
which is the page the live check covers.
[Single-page application rendering](https://developers.cloudflare.com/pages/configuration/serving-pages/#single-page-application-spa-rendering).

If injection persists, the zone owner can consider updating the Bot Management configuration. GET the current
`/zones/<zone>/bot_management` configuration first, then PUT the full configuration object with only `enable_js`
changed to `false`. Cloudflare may refuse the change on the Free plan. The API alternative is unverified on this zone.
[Cloudflare Bot Management API](https://developers.cloudflare.com/api/bot-management/methods/update/).

The following settings can also change the page or its headers at the custom domain and fail the live check.

- Rocket Loader, Email Address Obfuscation, Zaraz and Web Analytics (Browser Insights).
- Any Transform Rule that changes headers.
- The zone's own HSTS (SSL/TLS, Edge Certificates), unless its values match the `Strict-Transport-Security` line in
  `public/_headers`.
- Any Cache Rule or Page Rule that caches HTML at the edge, which would keep serving an older `index.html`.
- Browser Cache TTL or a Cache Rule can rewrite Cache-Control. The custom domain's existing Browser Cache TTL sets
  `max-age=14400` on the content-hashed entry script. The live check compares declared headers only at `/`. If a
  rule rewrites that response, exempt HTML or set the zone to respect existing headers.
  [Browser Cache TTL](https://developers.cloudflare.com/cache/how-to/edge-browser-cache-ttl/#browser-cache-ttl).

To change the address, add the new domain in the dashboard first, then change `DOMAIN` in `scripts/deploy-pages.mjs`
in a pull request. Keep it a subdomain, not the apex of a domain you use for anything else, because the HSTS header's
`includeSubDomains` would force HTTPS on every other subdomain of it. The live check fetches only the address in the
script, not the project's domain list, so a new address is reviewed before deploys rely on it.

## How a deploy runs

A merge to `main` starts `.github/workflows/deploy.yaml`, which waits for your approval in the `production`
environment. It then:

1. builds `dist/` and runs `scripts/check-release-bundle.mjs dist`. The check fails on debug code, on a bundle over the
   size limit, and on any inline `<script>` or `<style>` that the CSP would block;
2. runs `scripts/deploy.sh`, which hands over to `scripts/deploy-pages.mjs`. That script:
   - refuses a `dist/` without `index.html`, or whose `_headers` differs from `public/_headers`;
   - asks Cloudflare which account the token can see, and stops unless it sees exactly one;
   - reads the Pages project, or creates it with the production branch `main`;
   - installs wrangler from `deploy/package-lock.json`, with install scripts off and the token out of the environment;
   - runs `wrangler pages deploy dist --branch main`, with wrangler's metrics off;
   - checks both addresses, the `pages.dev` one and the custom domain, up to 25 times, 5 seconds apart. Each attempt
     allows 10 seconds per address for both requests. An address passes when its HTML matches this build's
     `index.html`, serves the merged `/*` and `/` headers of `public/_headers` at `/`, and its content-hashed entry script returns HTTP 200
     with Brotli or gzip. A failed live check preserves the earlier builds for rollback;
   - reads the project again to find the live deployment, reads the whole deployment list, and deletes every other
     deployment, production or preview. It deletes nothing unless the live deployment is named, is not the one that
     was live before this run, and appears in the list. A run that ends red here leaves the site live with the new
     build; the message says how many deployments remain.

The log never shows the token, the account ID, the account name or an e-mail address. The script replaces them with
`[redacted]` in its own messages and in wrangler's output, because the repository's Actions logs are public. Never add
`set -x` to `deploy.sh`.

## Deploy test

CI never runs wrangler or Cloudflare, so without this test a pull request that breaks the deploy (a wrangler, Node or
Vite update, a change to `public/_headers`) would pass and fail only at your next production deploy.
`scripts/deploy-test.mjs`, run by two jobs on every pull request, deploys the pull request's build to a throwaway Pages
project in a separate test account, checks it, and deletes it.

The build runs third-party code: `npm ci` runs every dependency's install script, and the build runs Vite's plugins.
On Linux a process can read the starting environment of the job's other processes, so keeping the secret out of a
child's environment would not keep it from that child. The build therefore has a job of its own with no secret, and the
job that holds the secret runs no third-party code but wrangler, and npm installing it with install scripts off.

`deploy-test-build` runs `node scripts/deploy-test.mjs build`:

1. It refuses to run if `DEV_DEPLOY_SECRET` or `DEPLOY_TOKEN` is set, even empty.
2. It lists the files the pull request changes. If none is one of the paths below, it passes at once and builds
   nothing. If git cannot say, it counts as a change.
3. It runs `npm ci`, `npm run build` and the release-bundle check. The job then uploads `dist/` as an artifact, kept
   for a day.

`deploy-test` starts once the build job has finished, whether it passed or not, and runs `node scripts/deploy-test.mjs`:

4. It refuses to run if `DEPLOY_TOKEN` is set, even empty, because a pull request job must never hold the production
   token. It lists the changed files as step 2 does, and passes at once if none is watched.
5. It stops if `DEV_DEPLOY_SECRET` is missing, so a pull request from a fork, which gets no secrets, cannot pass. It
   stops if the build job did not succeed: a job skipped after a failed build would pass a required check, so this one
   runs and fails instead.
6. With the job's copy of `dist/`, it asks Cloudflare which account the token sees, stops unless it sees exactly one,
   and lists the account's Pages projects. If `sausage-clicker-idle` is among them, the token belongs to the production
   account, so it stops without creating or deleting anything.
7. It creates `sausage-clicker-ci-<run id>-<attempt>`, deploys `dist/` to it with the pinned wrangler, exactly as the
   production deploy does, and runs the production deploy's live check on the project's `pages.dev` address.
8. Whatever happened from step 7 on, it deletes the project. It then deletes any other `sausage-clicker-ci-*` project
   created more than an hour earlier, which a failed or cancelled run leaves behind. It deletes no project with any
   other name.

If the run is cancelled, for example by a new push to the pull request, GitHub stops the deploy step and runs the job's
last step, `node scripts/deploy-test.mjs clean-up`. It makes the checks of steps 4 to 6, then deletes this run's
project, if there is one, and sweeps as in step 8. Where step 5 would fail (no secret, or a build job that did not
succeed), the deploy step cannot have created a project, so clean-up passes and does nothing.

The paths it watches:

- `deploy/`, the wrangler package and its lockfile;
- `public/`, which Vite copies into the build, the headers file included;
- `package.json`, `package-lock.json`, `toolchain.env`, `index.html` and `vite.config.ts`, which decide the build;
- `scripts/deploy.sh`, `scripts/deploy-pages.mjs`, `scripts/deploy-test.mjs`, `scripts/pages-headers.mjs` and
  `scripts/check-release-bundle.mjs`;
- `scripts/toolchain-check.sh`, which picks the jobs' Node;
- `.github/workflows/ci.yaml` and `.github/workflows/deploy.yaml`;
- `functions/`, `wrangler.toml`, `wrangler.json`, `wrangler.jsonc` and `.wrangler/`, which wrangler reads from the
  repository root when it deploys: it builds a `functions/` folder into a Worker, and takes settings from its config.
- `.env`, `.env.local`, `.env.production`, `.env.production.local`, `.npmrc` and `tsconfig.json`: wrangler loads the
  first two into its environment for every command, Vite's production build reads all four, the build's npm install
  reads `.npmrc`, and its TypeScript transform reads `tsconfig.json`.

It has limits:

- It catches a broken wrangler, not a malicious one: a hostile release would still meet `DEPLOY_TOKEN` once it is
  merged and you approve a deploy.
- Its guards are the pull request's own code. `deploy-test` runs the pull request's copy of the script with the secret,
  so a pull request from a branch of this repository could change the script and print the secret. What limits the
  damage is the token's scope: Cloudflare Pages, Edit, on an account that holds nothing else. A leaked token could
  still publish any page at a `pages.dev` address in the test account, so if a run ever prints it, roll the token in
  Cloudflare and update both copies of the secret.
- It runs only the steps the production deploy shares with it. `deploy.sh`, `deploy.yaml`, the check that the project
  is not connected to Git, the custom-domain check and the prune of old deployments run only in production. They are
  watched so that changing them still tests the shared steps.
- It does not check the custom domain, so a zone setting that alters the page (see [Custom domain](#custom-domain))
  still shows only in the production deploy.
- A run can leave its project behind when its delete fails, when it is cancelled in its last few seconds, or when the
  job is stopped at its 15-minute limit or loses its runner. A later run that deploys deletes it once it is an hour old.
- It only works if the token belongs to a separate account: a token with Cloudflare Pages, Edit can change or delete
  every Pages project in its account, so a test token for the game's own account would put the live site in reach of
  every pull request.

### Setup (owner)

1. **Test account.** Create a second Cloudflare account, used for nothing else. The free plan is enough.
2. **Token.** In that account, create a custom token as in step 1 of the main setup. Permissions: Account, Cloudflare
   Pages, Edit. Account Resources: Include, then the test account only. Add Account, Account Settings, Read only if a
   run reports that the token sees 0 accounts.
3. **Secret.** Add the token in two places, both named `DEV_DEPLOY_SECRET`:
   - Settings, Environments, `development`, as an environment secret (done 2026-12-30). The environment needs no
     required reviewer. Under Deployment branches and tags, add a branch rule with the name pattern
     `refs/pull/*/merge` beside `main`: a pull request's job runs on that ref, and the environment refuses any job whose
     ref no rule matches. Keep nothing else in `development`: once that rule is added, a job in any pull request from a
     branch of this repository can read every secret and variable in it.
   - Settings, Secrets and variables, Dependabot, as a repository secret. A job that Dependabot starts reads only
     Dependabot secrets, so without this every wrangler update would fail the check.
4. **Jobs.** Add these two jobs to `.github/workflows/ci.yaml`, under `jobs:` (agents cannot edit workflows):

   ```yaml
     deploy-test-build:
       name: deploy-test-build
       if: github.event_name == 'pull_request'
       runs-on: ubuntu-24.04
       timeout-minutes: 15
       outputs:
         relevant: ${{ steps.build.outputs.relevant }}
       steps:
         - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
           with:
             persist-credentials: false
             # The merge commit and its first parent, which the script compares to list the pull request's files.
             fetch-depth: 2
         - id: node
           run: echo "version=$(scripts/toolchain-check.sh --get NODE)" >> "$GITHUB_OUTPUT"
         - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
           with:
             node-version: ${{ steps.node.outputs.version }}
             cache: npm
         - id: build
           run: node scripts/deploy-test.mjs build
         - if: steps.build.outputs.relevant == 'true'
           uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
           with:
             name: deploy-test-dist
             path: dist/
             if-no-files-found: error
             # The action leaves out dotfiles by default, and wrangler deploys them (a .well-known/ in public/, say).
             include-hidden-files: true
             retention-days: 1
     deploy-test:
       name: deploy-test
       needs: deploy-test-build
       # Runs after a failed build too, because a skipped job would pass the required check; the script then fails it.
       if: ${{ !cancelled() && github.event_name == 'pull_request' }}
       runs-on: ubuntu-24.04
       timeout-minutes: 15
       environment: development
       steps:
         - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
           with:
             persist-credentials: false
             fetch-depth: 2
         - id: node
           run: echo "version=$(scripts/toolchain-check.sh --get NODE)" >> "$GITHUB_OUTPUT"
         - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
           with:
             node-version: ${{ steps.node.outputs.version }}
         - if: needs.deploy-test-build.result == 'success' && needs.deploy-test-build.outputs.relevant == 'true'
           uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
           with:
             name: deploy-test-dist
             path: dist
         - run: node scripts/deploy-test.mjs
           env:
             DEV_DEPLOY_SECRET: ${{ secrets.DEV_DEPLOY_SECRET }}
             BUILD_RESULT: ${{ needs.deploy-test-build.result }}
         # When the run is cancelled, GitHub stops the step above; this deletes the project it may have created.
         - if: cancelled()
           run: node scripts/deploy-test.mjs clean-up
           env:
             DEV_DEPLOY_SECRET: ${{ secrets.DEV_DEPLOY_SECRET }}
             BUILD_RESULT: ${{ needs.deploy-test-build.result }}
   ```

   The pins are the ones `ci.yaml` already uses, except `download-artifact`, which it does not use yet: that commit is
   the one its `v8.0.2` release tag points to.
5. **First run, then the required check.** Run both jobs on a pull request that touches `deploy/`, and check that
   `deploy-test` reports the project live and then deleted. Then add `deploy-test` to the `main` ruleset's required
   checks, so that auto-merge waits for it. A pull request that touches none of the watched paths passes it without
   building anything.

Each run of `deploy-test` that uses the environment shows in the pull request as a deployment to `development`.

### When the deploy test fails

Its messages start `deploy-test:`. The ones it shares with the production deploy, such as `wrangler pages deploy exited
with N` or `Cloudflare added a script to the page`, mean what [When a deploy fails](#when-a-deploy-fails) says, except
that the account is the test account and there is no custom domain.

| Message | Meaning |
|---|---|
| `DEPLOY_TOKEN is set` | The job was given the production token. Remove it from the job; only `deploy.yaml` may use it. |
| `DEV_DEPLOY_SECRET is set; the build runs third-party code` (in `deploy-test-build`) | The build job was given the secret. Remove it from that job; only `deploy-test` may read it. |
| `DEV_DEPLOY_SECRET is not set` | The pull request changes a watched path, and the job has no secret: a pull request from a fork, a job without `environment: development`, or a Dependabot run without the Dependabot secret (setup step 3). |
| `deploy-test` fails before its first step, refused by the `development` environment | The environment refuses the pull request's ref. Add the `refs/pull/*/merge` branch rule (setup step 3). |
| `npm ci exited with N`, `npm run build exited with N`, `the release-bundle check exited with N` (in `deploy-test-build`) | The pull request breaks the build. Nothing was built or deployed. |
| `the deploy-test-build job did not succeed (BUILD_RESULT is ...)` | The build job failed or was skipped; its log says why. `not set` means the job is missing its `BUILD_RESULT` line, as in setup step 4. Nothing was deployed. |
| `GITHUB_RUN_ID is not a run number`, `GITHUB_RUN_ATTEMPT is not an attempt number` | The script was run outside GitHub Actions. |
| `unknown mode` | The job runs the script with an argument other than `build` or `clean-up`. Copy the steps from setup step 4. |
| `deploy-test` fails at its download step: no artifact named `deploy-test-dist` | The job was re-run alone more than a day after the build job, and the build's artifact, kept for a day, has gone. Push a commit, or re-run all jobs. |
| `dist/index.html is missing`, `dist/_headers is missing or differs from public/_headers` | In `deploy-test`: the job has no build, because the download step is missing or did not run. Check it against setup step 4. In `deploy-test-build`: the build finished without making them, so the pull request breaks the build or `public/_headers`. |
| `the account holds the production project sausage-clicker-idle` | `DEV_DEPLOY_SECRET` holds a token for the game's own account. Nothing was created or deleted. Revoke that token, and replace the secret with one for the test account. |
| `DEV_DEPLOY_SECRET must see exactly one account` | Set the token's Account Resources to the test account only. If it sees 0, add Account Settings, Read (setup step 2). |
| `could not list the Pages projects: ...` | Check that the token has Cloudflare Pages, Edit on the test account; Cloudflare's errors follow the status. Nothing was created. |
| `the project list runs past 50 pages`, `the project list Cloudflare returned is not a list` | The test account holds more projects than it should, or Cloudflare's answer changed. Nothing was created; look at the test account's dashboard. |
| `could not create the test project: ...` | Check that the token has Cloudflare Pages, Edit; Cloudflare's errors follow the status. If sweeps have been failing, the test account may have reached Cloudflare's limit on Pages projects. |
| `the test project ... has a production branch other than main`, `the test project ... has no pages.dev address this script recognizes` | Cloudflare created the project differently from what the script asked. It was deleted; re-run the job, and if it recurs, Cloudflare's API has changed. |
| `could not delete the test project ...` | The test ran, but its project is still there. A later run that deploys deletes it once it is an hour old, or delete it in the test account's dashboard. |
| `N of M leftover test projects could not be deleted`, `the sweep for leftover test projects stopped` | Older test projects remain. Re-run the job, or delete them in the test account's dashboard. |

## Rollback

A deploy that passes its live check deletes every earlier deployment, so the dashboard has no earlier build to roll
back to. Deploy the good build again instead:

- **Re-run the last good deploy.** In GitHub, go to Actions, `deploy`, open the last run that deployed a good build,
  choose Re-run all jobs, and approve it. A re-run deploys its own commit, so the older build goes live, and its
  prune deletes the bad build's deployment. A run from before deploys pruned (2026-12-30) leaves that deployment in
  place until the next deploy. GitHub lets you re-run a run for 30 days after it ran.
- **Revert on `main`.** Merge a revert of the bad change; the deploy it starts puts the build without it live. Do this
  after a re-run too, or the next approved deploy brings the bad change back.

A deploy that goes up but fails its live check deletes nothing. In that case the dashboard (Workers & Pages,
`sausage-clicker-idle`, Deployments) still has the build before it: open it and choose Rollback to this deployment,
then revert on `main`.

A rollback past a build that raised `SCHEMA_VERSION` meets saves that the newer build wrote. The older build refuses
them rather than downgrading them (architecture 9.3), so friends see the could-not-load screen until you roll forward.
Ask them not to start a new game from that screen in the meantime.

## When a deploy fails

| Message | Meaning |
|---|---|
| `DEPLOY_TOKEN is not set` | The job ran without the `production` environment's secret. Add it (step 2 of the setup). |
| `dist/index.html is missing`, `dist/_headers is missing or differs from public/_headers`, `public/_headers has no Content-Security-Policy` | The build did not produce what the deploy checks before it uploads anything. `deploy.yaml` builds first, so look for a change on `main` that broke the build or `public/_headers`. |
| `DEPLOY_TOKEN must see exactly one account and it sees N` | Set the token's Account Resources to one account. If it says 0 with one account set, add Account, Account Settings, Read to the token. |
| `could not list accounts: ...`, `could not read the Pages project: ...` | Cloudflare refused the token or did not answer. The message gives the HTTP status and Cloudflare's errors, or the network error. Check the token has not expired, then re-run the job (see below). |
| `could not create the Pages project: ...` | The first deploy could not create the project. Check that the token has Cloudflare Pages, Edit; Cloudflare's errors follow the status. |
| `the account ID Cloudflare returned is not 32 hex digits`, `has no pages.dev address this script recognizes` | Cloudflare's API answered in a shape `scripts/deploy-pages.mjs` does not know. Re-running will not help: the script needs fixing. |
| `is connected to Git` | The project was created with Connect to Git. Delete it in the dashboard (Settings, Delete project) and re-run the job, which creates it as Direct Upload. Friends keep the address only if no other account has taken the name since. A new project has no custom domain, so that run fails its live check on `sausage-clicker.ziggiyzoo.uk`: add it under the project's Custom domains, then re-run the job. |
| `has a production branch other than main` | Change the project's production branch to `main` in the dashboard (Settings, Builds and deployments). |
| `installing wrangler from deploy/package-lock.json failed` | npm's output above it says why: a network error (re-run the job) or a lockfile out of step with `deploy/package.json` (fix it on `main`). |
| `wrangler pages deploy exited with N` | Wrangler's own output above it says why. |
| `is not live with this build after 25 tries` | The deploy went up and that address failed the live check. Nothing was deleted. Check the reported reason. For a different page or a wrong or missing header, check project Web Analytics on `pages.dev` and the [zone settings](#custom-domain) on the custom domain. An `HTTP 403` or `503` on the custom domain points to a zone security setting such as Bot Fight Mode, Security Level, Browser Integrity Check or a WAF rule. For `the request failed`, check DNS, TLS and whether the domain is Active under the project's Custom domains. Then re-run the job (see below). |
| `Cloudflare added a script to the page` | The CSP blocks the added script. On `pages.dev`, turn off project Web Analytics (setup step 4). For the custom domain, check the [zone settings](#custom-domain), including the JavaScript Detections fallback, then re-run the job. |
| `cache-control is not the value in public/_headers` | Check Browser Cache TTL and Cache Rules for rewrites at `/`. Exempt HTML or set the zone to respect existing headers. A differing Pages default combined with the declared policy also fails this check. See [Custom domain](#custom-domain). |
| `the entry script is not compressed`, `the entry script answered HTTP N` | The entry script must return HTTP 200 with Brotli or gzip. Keep `no-transform` off `/*`. Check the content-hashed path in the build, Pages' asset response and any custom-domain compression or cache rules. See [Custom domain](#custom-domain). |
| `the site is live, but ...; no deployment was deleted` | The new build is live at both addresses, but the script could not tell which deployment is live, Cloudflare still named the one from before this run, or it could not read the whole deployment list, so it deleted nothing. The reason follows "but". Re-run the job if it was the network or Cloudflare; if the list runs past 50 pages, delete old deployments in the dashboard. If Cloudflare still named the one from before this run, check the newest deployment's status under Deployments before re-running: the page passed because it matches the last build's, so a deployment that failed at Cloudflare shows only there. |
| `the site is live, but N of M earlier deployments could not be deleted` | The new build is live and the other deletions went through. Re-run the job while it is the latest deploy run, or delete the rest under Deployments in the dashboard. |
| `stopped: ...` | Something the script did not expect, named after the colon. Re-running may help if it was the network; otherwise the script needs fixing. |

Re-run a failed job only while it is the latest deploy run. A re-run deploys its own commit, so re-running an older
run after a newer merge has deployed puts the older build back live, its live check passes, and it deletes the newer
build's deployment. If a newer run exists, approve that one instead.

## Changing the headers

Edit `public/_headers`. Vite copies it into the build, Cloudflare Pages applies it, and `vite preview` serves the
same headers, so every `npm run test:e2e` flow runs under the production CSP (the `npm run perf` session does not yet).
`tests/e2e/csp.spec.ts` fails on a CSP violation in the flows it drives, and ESLint bans `<style>` elements and style
attributes written as text in `src/`. The mirror in `scripts/pages-headers.mjs` reads the `/*` rule plus at most one `/` rule. It refuses other paths,
splats and placeholders, and a header name set in both rules, because Cloudflare would join the values. Cloudflare
Pages reads at most 100 rules, with lines of up to 2,000 characters.
