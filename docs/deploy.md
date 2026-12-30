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

### Custom domain

The custom domain is `sausage-clicker.ziggiyzoo.uk`, added under the project's Custom domains tab. Saves live in each
player's browser, under the address they play at, so a friend who moves from the `pages.dev` address to the custom
domain starts again unless they export their save in Settings first and import it at the new address.

`public/_headers` sends HSTS with `includeSubDomains`, which tells browsers to use only HTTPS for every subdomain of the
game's host for a year. The `ziggiyzoo.uk` zone's settings apply to the game too. Each of the following changes the
page or its headers at the custom domain, so the live check fails while it is on. The first two add script that the
CSP blocks:

- **Bot Fight Mode** (Security, Settings, Bot traffic). On the Free plan its JavaScript detections cannot be turned
  off on their own, so turn Bot Fight Mode off for the zone. That applies to every site in the zone. It was on when the
  custom domain was added on 2026-12-30: the page carried a `/cdn-cgi/challenge-platform/` script, and the browser
  reported the CSP blocking it.
- Rocket Loader, Email Address Obfuscation, Zaraz and Web Analytics (Browser Insights).
- Any Transform Rule that changes headers.
- The zone's own HSTS (SSL/TLS, Edge Certificates), unless its values match the `Strict-Transport-Security` line in
  `public/_headers`.
- Any Cache Rule or Page Rule that caches HTML at the edge, which would keep serving an older `index.html`.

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
   - fetches the page at both addresses, the `pages.dev` one and the custom domain, up to 25 times, 5 seconds apart:
     about 2 minutes, or about 10.5 if neither answers, because each request waits up to 10 seconds. Each address
     passes when its page is this build's `index.html` (its asset names change with every build), unaltered, and
     every header in `public/_headers` is served. A run that ends red here means the deploy went up but the site does
     not serve it as built. Nothing is deleted, so the build before it is still there to roll back to;
   - reads the project again to find the live deployment, reads the whole deployment list, and deletes every other
     deployment, production or preview. It deletes nothing unless the live deployment is named, is not the one that
     was live before this run, and appears in the list. A run that ends red here leaves the site live with the new
     build; the message says how many deployments remain.

The log never shows the token, the account ID, the account name or an e-mail address. The script replaces them with
`[redacted]` in its own messages and in wrangler's output, because the repository's Actions logs are public. Never add
`set -x` to `deploy.sh`.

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
| `is not live with this build after 25 tries` | The deploy went up, but that address serves a different page or lacks a header. Nothing was deleted. The reason follows the colon. A different page or a wrong or missing header: on the `pages.dev` address, check that Web Analytics is off for the project; on the custom domain, check the zone settings listed under [Custom domain](#custom-domain). On the custom domain, `HTTP 403` or `503` means a zone security setting (Bot Fight Mode, Security Level, Browser Integrity Check or a WAF rule) challenged the check; `the request failed` means DNS or TLS, so check the domain is still Active under the project's Custom domains. Then re-run the job (see below). |
| `Cloudflare added a script to the page` | Cloudflare alters the page at that address, and the CSP blocks what it adds. On the `pages.dev` address it is the project's Web Analytics (setup step 4); on the custom domain, a zone setting (see [Custom domain](#custom-domain)). Turn it off, then re-run the job. |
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
attributes written as text in `src/`. The mirror in `scripts/pages-headers.mjs` reads one `/*` rule only and refuses anything else. Cloudflare
Pages reads at most 100 rules, with lines of up to 2,000 characters.
