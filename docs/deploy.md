# Deploying to Cloudflare Pages

The game is a static site on Cloudflare Pages, in the project `sausage-clicker-idle`, whose production branch is `main`.
Friends play it at `https://sausage-clicker-idle.pages.dev`. If another Cloudflare account already has that name,
Cloudflare adds a suffix to the address. The first deploy log prints the address, and so does the dashboard.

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
3. **Dependabot.** Decide first whether wrangler's updates should merge themselves (see the end of this step), then
   add the `deploy/` package to `.github/dependabot.yml` (agents cannot edit that file). This entry matches the root
   one:

   ```yaml
     - package-ecosystem: "npm"
       directory: "/deploy"
       schedule:
         interval: "weekly"
       commit-message:
         prefix: "chore"
         include: "scope"
       groups:
         deploy-minor-and-patch:
           applies-to: "version-updates"
           update-types: ["minor", "patch"]
           patterns: ["*"]
   ```

   As with every npm update, `dependabot-automerge.yaml` merges wrangler's patch and minor updates on green CI.
   Wrangler is the one package that holds the deploy token, so you may prefer to review its updates yourself.
   That needs a change to `scripts/classify-pr.sh`, which is a separate decision. If Dependabot security updates are
   on for the repository, they already cover `deploy/` without this entry, and the same workflow merges a security
   update that is a patch or minor one.
4. **Leave Web Analytics off** for the Pages project. Cloudflare would inject its beacon script into the page.
   The CSP blocks that script, the deploy's live check fails because the page no longer matches the build, and the
   GDD promises no telemetry.

The first deploy creates the project as a Direct Upload project. You do not need to create it in the dashboard first.
If you do create it there, choose Direct Upload, not Connect to Git, name it `sausage-clicker-idle` and keep the
production branch `main`. A Git-connected project would have Cloudflare build every push to `main` without your
approval or the release-bundle check, and publish a preview of every other branch, so the deploy refuses one.

### Custom domain (optional)

Decide on the address before you share it. Saves live in each player's browser, under the address they play at, so a
friend who moves from the `pages.dev` address to a custom domain starts again unless they export their save in
Settings first and import it at the new address.

Add one under the project's Custom domains tab. Use a subdomain such as `play.example.com`, not the apex of a domain
you use for anything else. `public/_headers` sends HSTS with `includeSubDomains`, which tells browsers to use only
HTTPS for every subdomain of the game's host for a year. The domain's zone settings then apply to the game too: keep
Rocket Loader, Email Address Obfuscation, Zaraz and Web Analytics (Browser Insights) off for it, and add no Transform
Rule that changes headers. Each of these injects or rewrites script that the CSP blocks. The live check tests only the
`pages.dev` address, so it would not notice.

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
   - fetches the live page up to 25 times, 5 seconds apart: about 2 minutes, or about 6 if the site does not answer,
     because each request waits up to 10 seconds. It passes when the page is this build's `index.html`
     (its asset names change with every build) and every header in `public/_headers` is served.
     A run that ends red here means the deploy went up but the site does not serve it as built.

The log never shows the token, the account ID, the account name or an e-mail address. The script replaces them with
`[redacted]` in its own messages and in wrangler's output, because the repository's Actions logs are public. Never add
`set -x` to `deploy.sh`.

## Rollback

In the dashboard, go to Workers & Pages, `sausage-clicker-idle`, Deployments. Open an earlier production deployment and
choose Rollback to this deployment. Then revert the bad change on `main`, or the next approved deploy brings it back.

Every deployment also keeps its own public address, `<hash>.sausage-clicker-idle.pages.dev`, after a rollback or a
newer deploy. To take a bad build out of reach, delete that deployment under Deployments once it is no longer the live
one.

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
| `is connected to Git` | The project was created with Connect to Git. Delete it in the dashboard (Settings, Delete project) and re-run the job, which creates it as Direct Upload. Friends keep the address only if no other account has taken the name since. |
| `has a production branch other than main` | Change the project's production branch to `main` in the dashboard (Settings, Builds and deployments). |
| `installing wrangler from deploy/package-lock.json failed` | npm's output above it says why: a network error (re-run the job) or a lockfile out of step with `deploy/package.json` (fix it on `main`). |
| `wrangler pages deploy exited with N` | Wrangler's own output above it says why. |
| `is not live with this build after 25 tries` | The deploy went up, but the site serves a different page or lacks a header. Check that Web Analytics is off for the project, then re-run the job (see below). |
| `stopped: ...` | Something the script did not expect, named after the colon. Re-running may help if it was the network; otherwise the script needs fixing. |

Re-run a failed job only while it is the latest deploy run. A re-run deploys its own commit, so re-running an older
run after a newer merge has deployed puts the older build back live, and its live check passes. If a newer run exists,
approve that one instead.

## Changing the headers

Edit `public/_headers`. Vite copies it into the build, Cloudflare Pages applies it, and `vite preview` serves the
same headers, so every `npm run test:e2e` flow runs under the production CSP (the `npm run perf` session does not yet).
`tests/e2e/csp.spec.ts` fails on a CSP violation in the flows it drives, and ESLint bans `<style>` elements and style
attributes written as text in `src/`. The mirror in `scripts/pages-headers.mjs` reads one `/*` rule only and refuses anything else. Cloudflare
Pages reads at most 100 rules, with lines of up to 2,000 characters.
