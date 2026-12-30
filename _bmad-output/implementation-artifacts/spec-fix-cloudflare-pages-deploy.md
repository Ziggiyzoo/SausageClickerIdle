---
title: 'Deploy the build to Cloudflare Pages'
type: 'feature'
created: '2026-12-30'
status: 'done'
baseline_commit: '954201814908c1ea9cf7b454a1cb036360b36bf8'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/standards/security.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Friends cannot play the Phase 1 build: `scripts/deploy.sh` exits with "no deploy configured", and the security headers the architecture plans (§15 V3, V12) sit in `docs/proposed-ci/public/_headers`, unshipped. The owner answered PRD open question 13 on 2026-12-30: Cloudflare Pages, set up now (pulled forward from P2-E6).

**Approach:** `deploy.sh` hands over to a tested Node helper that deploys `dist/` to the Pages project `sausage-clicker-idle` (production branch `main`) with only `DEPLOY_TOKEN`, then checks the live site serves this build with its headers. `public/_headers` ships in the build, and `vite preview` serves its `/*` headers, so every e2e flow runs under the production CSP.

Decisions (the agent's recommendation, taken under the owner's standing instruction of 2026-12-26): project name `sausage-clicker-idle`; wrangler pinned in its own `deploy/` package; the account is the one the token can see.

## Boundaries & Constraints

**Always:** `deploy.yaml` passes only `DEPLOY_TOKEN`, so the account is found from the token. No log line from the helper or from wrangler carries the token, the account ID, the account name or an email address (the repository is public; ASVS 13.3, security.md). Wrangler's install runs without install scripts and without `DEPLOY_TOKEN` in its environment. A deploy refuses a `dist/` whose `_headers` differs from `public/_headers`. Wrangler metrics are off.

**Never:** edit `.github/workflows/` or `.github/dependabot.yml` (both go in the PR for the owner); add wrangler to the root `package.json`; mirror headers in the dev server; loosen the CSP; deploy from a PR.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Test |
|---|---|---|---|
| First deploy | one account, no project | project created (branch `main`), wrangler deploys, live check passes | `deploy-pages.test.ts` "creates the project" |
| Later deploy | project exists | no create; deploy; live check | "reuses the project" |
| Token sees 0 or 2+ accounts | `/accounts` | exit 1 before wrangler; message names no account | "refuses 0 and 2 accounts" |
| API or network failure | `success: false`, HTTP 5xx, timeout | exit 1, redacted message | "fails on an API error" |
| Bad `dist/` | no `index.html`, or `_headers` missing or different | exit 1 before any request | "refuses a dist" |
| Wrangler fails | non-zero exit | its status, output redacted | "passes wrangler's status" |
| Secret in wrangler output | ID split across chunks | `[redacted]` | "redacts across chunks" |
| Live site stale or headers missing | after the retry window | exit 1 | "fails the live check" |

</frozen-after-approval>

## Code Map

- `scripts/deploy.sh` -- keep the `DEPLOY_TOKEN` guard line; replace the failure with `exec node scripts/deploy-pages.mjs`.
- `.github/workflows/deploy.yaml` -- read only: builds `dist/`, runs `check-release-bundle.mjs dist`, then `deploy.sh` with `DEPLOY_TOKEN`.
- `docs/proposed-ci/public/_headers` -- `git mv` to `public/_headers` (Vite copies `public/` into the build); reword its header comment.
- `tests/make/ci-files.test.ts:16` -- `HEADERS` path changes to `public/_headers`, a setup change to list in the PR.
- `vite.config.ts` -- add `preview.headers` from `public/_headers`; `vitest.config.ts` is separate and unaffected.
- `playwright.config.ts` -- uses `vite preview`, so it gets the headers; no edit. (`playwright.perf.config.ts` serves its build with `tests/perf/serve.ts`, not `vite preview`, so the perf run sends no `_headers`; unchanged, follow-up in `deferred-work.md`.)
- wrangler 4.177.0 (`wrangler-dist/cli.js`) -- `pages deploy` reads `dist/_headers` and does not upload it as an asset; `CLOUDFLARE_ACCOUNT_ID` skips its own account lookup; its API errors print `/accounts/<id>/...`.
- `scripts/check-release-bundle.mjs`, `scripts/smoke.mjs` -- unchanged; their fixture tests have no `_headers`.
- `scripts/toolchain-check.sh` -- checks `engines.node` of every `package.json`, so `deploy/package.json` names Node 26.
- Architecture §15 (V3, V12 rows), §18 (hosting line, dependabot); GDD line 725 ("host of the owner's choice"); epics.md P2-E6 line 260.
- `src/debug/DebugPanel.tsx`, `src/debug/MiniGameCheck.tsx`, `src/debug/index.ts`, `src/debug/debug.css` -- the focus-ring `<style>` moves to a file (Spec Change Log).
- `tests/e2e/debug.spec.ts`, `reflow.spec.ts`, `settings.spec.ts`, `tests/e2e/support/user-style.ts` -- style injection moves from a `<style>` element to a constructed stylesheet (Implementation Notes).
- GDD `decision-log.md` (D54), `docs/release-checklist.md` (rollback pointer), `deferred-work.md` (entries resolved by this fix).
- `eslint.config.js`, `tests/lint/rules.test.ts` -- a `<style>` element or a style attribute written as text in `src/` is a lint error, for the flows `csp.spec.ts` does not drive (build review, widened in the independent review).

## Tasks & Acceptance

**Execution:**
- [x] `tests/make/deploy-pages.test.ts`, `tests/make/pages-headers.test.ts`, `tests/e2e/csp.spec.ts` -- write first, see each fail.
- [x] `scripts/pages-headers.mjs` -- parse `_headers`; `previewHeaders` returns the `/*` rule and throws on any other rule, a header before a path, a malformed line or a line over 2,000 characters.
- [x] `scripts/deploy-pages.mjs` -- preflight, account, project, install, wrangler, live check; `fetch`, process runner, clock and logger injected.
- [x] `deploy/package.json`, `deploy/package-lock.json` -- `wrangler` exactly `4.177.0`, `private`, `engines.node` `>=26 <27`; the lockfile made with `--package-lock-only --ignore-scripts`.
- [x] `scripts/deploy.sh`, `public/_headers`, `vite.config.ts`, `tests/make/ci-files.test.ts` -- as in the Code Map.
- [x] `docs/deploy.md` (new), architecture §15 and §18, GDD hosting line, epics.md P2-E6 -- the owner's one-off setup, how a deploy runs, rollback.

**Acceptance Criteria:**
- Given `vite preview`, when any page is fetched, then the response carries every `/*` header of `public/_headers` (`csp.spec.ts` "serves the production headers").
- Given the e2e build under that CSP, when the play, tab, buy, export, settings, Sausage Catch, failed-load and debug-panel flows run, then no `securitypolicyviolation` fires (`csp.spec.ts` "raises no CSP violation"), and an injected inline script does fire one (the watcher's control).
- Given a build, then `dist-e2e/_headers` equals `public/_headers` (`csp.spec.ts` "ships the headers file").
- Given the `deploy/` package, then it pins wrangler exactly, its lockfile matches it, and the root `package.json` has no wrangler (`deploy-pages.test.ts` "pins wrangler to one exact version, with a lockfile that matches" and "keeps wrangler out of the root package").
- Given the helper's install step, then npm runs `ci --prefix deploy --ignore-scripts` without `DEPLOY_TOKEN` in its environment (`deploy-pages.test.ts` "installs wrangler without install scripts or the token in its environment").

## Implementation Notes

- Planning gates (2026-12-30), taken by the owner's standing instruction to take the recommended option: the spec is about 1,770 tokens, over the 1,600 guide, and is kept whole because shipping the CSP without running the game under it could put a broken build live; Checkpoint 1 "Approve and continue".
- **Test setup changes (existing tests).** Under the production CSP, `page.addStyleTag` and a `<style>` element made in `page.evaluate` are blocked (`style-src 'self'`), so three existing specs could no longer inject their user styles: `debug.spec.ts` (the WCAG 1.4.12 spacing check on the debug panel), `reflow.spec.ts` (the 1.4.12 spacing and 200% text runs) and `settings.spec.ts` (the reduced-motion animation probe). Each now calls `addStyle` (`tests/e2e/support/user-style.ts`), which adds a constructed `CSSStyleSheet` to `document.adoptedStyleSheets` through the CSSOM, which the policy allows. The CSS text is unchanged. An adopted sheet comes after the document's own sheets in the cascade, as a user style would. `bypassCSP` was not used: it would take those runs out of the production policy. `tests/make/ci-files.test.ts`: the `HEADERS` path changes from `docs/proposed-ci/public/_headers` to `public/_headers`, the describe block and its path test are renamed to match, and a new row asserts HSTS `includeSubDomains`.
- **Duplicate check dropped.** A first draft of `deploy-pages.mjs` refused a `dist/index.html` with inline script or style. `check-release-bundle.mjs` already does that (`deploy.yaml` runs it on `dist` before `deploy.sh`), so the copy was removed and the test notes where the check lives.
- **Wrangler against a fake API.** With `deploy/` installed by `npm ci --ignore-scripts` in a temp folder, `wrangler --version` prints 4.177.0, and `wrangler pages deploy` against a local fake Cloudflare API (through `CLOUDFLARE_API_BASE_URL` and `runRedacted`) exits 0. It read the project, uploaded the three assets, and sent `_headers` (byte-equal to `public/_headers`) and `branch=main` with the deployment. A failing run printed `/accounts/[redacted]/...` and `[redacted email]`, and neither the synthetic token nor the account ID appeared.
- **Mutations.** Each was caught by at least one test, and the restored code passes: the token left in the install's environment; redaction without line buffering; a missing header accepted by the live check; secret redaction off; containment instead of equality for the page body (caught by "a page the host altered"); `vite preview` without the headers (the header test and the inline-script control fail; the no-violation tests pass alone, which is why the control exists). In `pages-headers.mjs`, dropping the 2,000-character, duplicate-header and header-before-path checks each fails its test.
- **Live check time.** Each live-check request times out after 10 s (the API calls keep 30 s), so a site that never answers ends the check in about 6 minutes (25 tries, 24 gaps of 5 s), well inside `deploy.yaml`'s 20-minute job limit with the installs and the upload. With one 30 s timeout for both, the worst case was about 14.5 minutes.
- **Matrix test audit.** Each I/O row maps to tests in `tests/make/deploy-pages.test.ts` that ran and passed in `make unit` (4,293 tests): first deploy, "creates the project on the first deploy, then deploys dist/ and checks the live site"; later deploy, "reuses the project when it exists"; 0 or 2+ accounts, "refuses a token that sees no account / two accounts" and "refuses an account list that says there are more accounts than it returned"; API or network failure, "fails on a refusal / a server error that is not JSON / a network failure from the API"; bad `dist/`, the five "refuses a dist" cases; wrangler fails, "passes on wrangler's exit status and skips the live check"; split secret, "redacts a child's output line by line, even when a secret is split across writes"; stale site or missing headers, the six "fails the live check when the site keeps serving" cases. The `csp.spec.ts` criteria passed in the full e2e run (556 tests).
- **Build review patches (2026-12-30).** Each new or changed check was seen to fail on a mutation of the code it covers, and passes on the patched code: redaction before the 300-character cut; the live page's body read inside the retried request; a repeated header accepted only when every copy is ours (was: when any copy is); the Git-connected project refusal; the network error's cause in the message; a redactor that snapshots the secrets before the account is known (the fake child now prints the token, account ID and name through the redactor it is given); `deploy.sh` run as a process with `process.exitCode` dropped; an HTTP 200 with `success: false`; the API request without its timeout signal; the `<style>` lint selectors renamed so they never match; `outline-offset` 1 px in `src/debug/debug.css`. `deploy-pages.test.ts` has 47 tests (was 38).
- **"Always" claims, mapped (independent review).** The frozen Boundaries name no tests, so each claim maps here. "`deploy.yaml` passes only `DEPLOY_TOKEN`": `.github/workflows/deploy.yaml:35-37`, which agents only read (no test reads workflow files; independent review row BH5). The account found from the token: "creates the project on the first deploy, then deploys dist/ and checks the live site" and "refuses a token that sees %s, before wrangler and without naming one". No log line carries the token, the account ID, the account name or an email address: every `deploy()` case asserts `leaks(out)` is empty, plus "redacts the account in a project error, even where the message is cut short", "redacts a child's output line by line, even when a secret is split across writes", "the production adapter writes only redacted output to this process" and "redacts an email address with an internationalized domain, and leaves a package version alone"; the one exception is in the Spec Change Log. Wrangler's install without install scripts or `DEPLOY_TOKEN`, and wrangler metrics off: "installs wrangler without install scripts or the token in its environment" (it asserts `--ignore-scripts`, no token in npm's environment and `WRANGLER_SEND_METRICS: 'false'`). A `dist/` whose `_headers` differs is refused: "refuses a dist whose _headers differs from public/_headers, before any request" and "refuses a dist with no _headers, before any request".
- **ASVS per acceptance criterion (independent review).** The frozen criteria cite no IDs, so they are listed here and in the PR: AC1 and AC3, 3.4.1 (HSTS), 3.4.3 (CSP), 3.4.4 (nosniff), 3.4.5 (Referrer-Policy) and 3.4.6 (`frame-ancestors`); AC2, 3.4.3; AC4 and AC5 cite none (the pin and the install's environment follow `docs/standards/security.md`, dependencies and secrets). 12.2.1 (TLS only) has no test: `public/_headers:15` sends HSTS, and `pages.dev` is on the browsers' HSTS preload list. 13.3.1 and 16.2.5 (no secret in a log) are the redaction tests above.
- **Independent review patches (2026-12-30).** Each new check was seen to fail on a mutation and passes on the patched code. ESLint: the six new `tests/lint/rules.test.ts` rows (`h("style")`, Preact's `createElement("style")`, `"STYLE"`, a template literal, `createElementNS`, `setAttribute("style")`) fail on the build's selectors. `pages-headers.mjs` reads lines as Cloudflare does (trim, skip comments and blanks, then measure; a rule is a line starting with `/` or `scheme://`, wherever it is indented): "reads lines as Cloudflare does" and "refuses an indented absolute URL rule" fail on the old parser. `deploy-pages.mjs`: the production `run` adapter is exported as `runChild`, and "the production adapter writes only redacted output to this process" fails with redaction off in it; a 404 whose `errors` is not a list says "could not read the Pages project" (the new row fails without the `Array.isArray` guard, which gave "stopped: ... .some is not a function"); the email pattern matches Unicode domains (the new test fails on the ASCII pattern). `csp.spec.ts` now plays Sausage Catch (a key press, a falling item, Paused, Resume) and finishes the test mini-game under the watcher; a style attribute written as text in the Paused overlay fails it with `style-src-attr`. `debug.spec.ts` asserts the debug ring colour, which fails with `import './debug.css'` removed (the ring falls back to app.css's purple). `deploy-pages.test.ts` has 50 tests (was 47), `pages-headers.test.ts` 17 (was 15) and `rules.test.ts` 205 (was 199).
- **Release build.** `npm run build` puts `_headers` in `dist/`, and `dist/` has no debug CSS. `check-release-bundle.mjs dist`: 71,985 of 150,000 bytes. `csp.spec.ts` adds about 2.4 s of test time over both Playwright projects. The full e2e run (556 tests) passes.

## Spec Change Log

- 2026-12-30, during implementation, before the code that builds on it. **False claim:** the planning notes said the debug panel and the mini-game check set styles only through style objects, which the CSP allows. Both also render a `<style>` element for their focus ring (`src/debug/DebugPanel.tsx:81`, `src/debug/MiniGameCheck.tsx:28`), and the first `csp.spec.ts` run reported two `style-src-elem` violations, so the frozen acceptance criterion "no violation across the ... debug-panel flows" could not pass. A release build has no `src/debug`, so players were never affected. **Change:** the two rules move to `src/debug/debug.css`, imported by `src/debug/index.ts`, which `main.ts` loads with a dynamic `import()` behind `__DEBUG__`. Vite links that file only in a debug build, through a `<link>` that `style-src 'self'` allows. The CSP and the acceptance criterion are unchanged. Two files outside the Code Map change: `DebugPanel.tsx` and `MiniGameCheck.tsx`. For the owner to confirm in the PR.
- 2026-12-30, independent review (Acceptance Auditor finding 1), before merge. **Unachievable as written:** "No log line ... carries ... the account name" has no exception, but `redactor()` skips any secret under 3 characters, so an account renamed to one or two characters would print as it is. Redacting a one- or two-character string would replace it wherever it appears in wrangler's output and make the log unreadable, and the token and account ID are always longer. A default account name is "<email>'s Account", which the email pattern also catches. **Change:** none to the code; the claim holds for account names of 3 characters or more ("ignores empty and very short secrets, which would shred the log"). For the owner to confirm in the PR.

## Review Triage Log

**Build's own review (bmad-build step 4, 2026-12-30, on the uncommitted tree from `9542018`).** Layers that ran, as independent subagents at the session's model: Blind Hunter, Edge Case Hunter and Verification Gap. The build workflow has no Acceptance Auditor; that layer runs in the independent `bmad-code-review` pass. The review diff left out `deploy/package-lock.json` (generated by npm) and, from the Blind Hunter and Verification Gap, this spec, as the workflow asks. Groups share a root cause; one row per finding.

| # | Layer | Finding | Verdict | Disposition |
|---|---|---|---|---|
| 1 | Blind Hunter | A Git-connected Pages project would let Cloudflare build `main` without the approval, and nothing refuses one | medium | patched with 19: refused when the project's `source` has a type; `docs/deploy.md` names Direct Upload and a failure row; test "refuses a Git-connected project" |
| 2 | Blind Hunter | Only `csp.spec.ts` fails on a violation, but the docs say the suite "fails on any violation" | medium | patched with 28: wording narrowed in architecture V3, `docs/deploy.md`, `public/_headers` and the `deferred-work.md` resolved lines; ESLint bans `<style>` elements and `createElement('style')` in `src/` (`tests/lint/rules.test.ts`) |
| 3 | Blind Hunter | The release bundle never runs in a browser under the CSP, so the Playwright-and-smoke entry is not literally resolved | false | The production bundle is the e2e bundle without the `__DEBUG__` and `MODE === 'e2e'` branches (`src/app/main.ts:197`); no code path runs only in production, so the e2e run under the production CSP covers every production path. Rejected |
| 4 | Blind Hunter | Wrangler has never run before the production deploy | false | The build installed `deploy/` with `npm ci --ignore-scripts` on Node 26 and ran `wrangler pages deploy` against a fake API (Implementation Notes). Auto-merged wrangler updates are the deferred owner decision; a CI job for `deploy/**` is proposed in the PR as a workflow change. Rejected |
| 5 | Blind Hunter | The docs say the live check takes 2 minutes; the worst case is about 6 | low | patched with 22 and 29: `docs/deploy.md`, architecture §18, the code comment and Design Notes give both figures |
| 6 | Blind Hunter | No test shows the redactor given to npm and wrangler hides the account ID and name | medium | patched with 27: the fake child prints every secret through `o.redact`; the first test asserts `[redacted]` and no leak |
| 7 | Blind Hunter | The live check fetches only `/`, so a deployment missing its entry script would pass | false | That state needs Vite to write an `index.html` naming an asset it did not write, or wrangler to exit 0 without uploading a file; wrangler uploads every `dist/` file and exits non-zero on a failed upload, and the body check pins the deployment. Rejected |
| 8 | Blind Hunter | A repeated header passes when any copy is ours, though browsers apply the first HSTS and the last Referrer-Policy | low | patched with 21: every copy must be ours; test "a second copy of a header that differs from ours" |
| 9 | Blind Hunter | Moving friends to another address loses their saves | low | patched: `docs/deploy.md` says to fix the address before sharing, or export and import |
| 10 | Blind Hunter | Custom-domain advice misses Rocket Loader, Email Address Obfuscation, Zaraz and Browser Insights | low | patched: `docs/deploy.md` lists them as off for a custom domain |
| 11 | Blind Hunter | "Re-run the job" can put an older build back live | low | patched: `docs/deploy.md` says to re-run only the latest deploy run |
| 12 | Blind Hunter | "PRD open question 13" is not on this branch; PR #126 still shows it open with the old `_headers` path | low | patched: architecture §18 and D54 cite PR #126; PR #126 records the answer after this PR opens |
| 13 | Blind Hunter | The token advice says "add nothing else" and later says to add Account Settings Read | low | patched: step 1 names the one exception. Whether a Pages-only token sees its account is unverified without a real token; the first deploy's message says which case holds |
| 14 | Blind Hunter | The CSP is tested in Chromium only, not WebKit | low | deferred (pre-existing: both Playwright projects predate this fix; `owner: owner decision`) |
| 15 | Blind Hunter | The moved focus-ring rule is barely tested: no `outline-offset` check, no mini-game check ring | low | patched in part: `debug.spec.ts` asserts `outline-offset` of at least 2 px (fails at 1 px), and since the independent review the ring colour too, which only `debug.css` sets. A test of the mini-game check ring was rejected: it shares the same rule and is debug-only |
| 16 | Blind Hunter | Four branches untested: a 404 that is not "not found", a 200 with `success: false`, the `stopped:` path, the request timeouts | low | patched: four tests, each failing on its mutation |
| 17 | Blind Hunter | The review diff leaves out `deploy/package-lock.json` and the spec | false | Both are committed. The workflow gives the spec only to the Edge Case Hunter, and the lockfile is checked by "pins wrangler to one exact version, with a lockfile that matches"; the PR names its size. Rejected |
| 18 | Edge Case Hunter | A body read that fails after the headers escapes `check()` and ends the live check early | medium | patched: the body is read inside the request's `try`; "waits for the new build to go live" covers it |
| 19 | Edge Case Hunter | A Git-connected project bypasses the approval | medium | patched with 1 |
| 20 | Edge Case Hunter | Cloudflare's error detail is cut at 300 characters before redaction, so a fragment of the ID or an email can survive | medium | patched: redacted before the cut; test "redacts the account in a project error, even where the message is cut short" |
| 21 | Edge Case Hunter | A second Referrer-Policy or HSTS copy passes the check | low | patched with 8 |
| 22 | Edge Case Hunter | The live check can run about 6 minutes, not 2 | low | patched with 5 |
| 23 | Edge Case Hunter | Node's fetch says only "fetch failed", without the network error the docs promise | low | patched: the cause's code and message are added; test "names the network error behind a failed request" |
| 24 | Edge Case Hunter | An account name inside the project or subdomain would mangle the printed address | low | Over-redaction fails safe (no leak), needs an account renamed to a word inside `sausage-clicker-idle`, and the fix adds branches. Rejected |
| 25 | Edge Case Hunter | A percent-encoded email or account name would pass the redactor | false | Wrangler prints an email only as plain text (`associated with the email ${chalk.blue(user.email)}`), which the email pattern catches, and puts neither the email nor the account name in a URL. Rejected |
| 26 | Edge Case Hunter | `csp.spec.ts` reads its violations before a queued report from the last action fires | low | patched: the read waits a frame and a task |
| 27 | Verification Gap | No test checks that the account ID and name are redacted in child output and later errors | medium | patched with 6 and 20 |
| 28 | Verification Gap | Screens `csp.spec.ts` does not open run under the CSP unchecked, and the docs claim more | medium | patched with 2 |
| 29 | Verification Gap (other) | `docs/deploy.md` and the code comment say "up to 2 minutes" | low | patched with 5 |
| 30 | Verification Gap | Nothing runs `deploy.sh` as a process, so a lost exit status would go unseen | medium | patched: tests "exits non-zero when the helper fails, from any working directory" and "exits non-zero without DEPLOY_TOKEN" |

Totals: 30 findings. 23 were patched (17 distinct fixes; row 15 in part), 6 rejected (3, 4, 7, 17, 24, 25) and 1 deferred (14). No intent gap or spec defect, so no loopback (`review_loop_iteration` stays 0).

**Independent review (`bmad-code-review`, 2026-12-30, on `71dcb88`: the diff from `9542018`, lockfile left out, with this spec).** Layers that ran, as independent subagents at the session's model, review mode full: Blind Hunter (finding floor 10 for a 120 kB diff; 14 findings), Edge Case Hunter (11), Verification Gap (2 findings and 2 others) and Acceptance Auditor. **Acceptance Auditor verdict: pass with low-severity findings.** All five criteria and all eight matrix rows are met, and every "Never" holds. One row per finding; rows that share a fix say so.

| # | Layer | Finding | Verdict | Disposition |
|---|---|---|---|---|
| BH1 | Blind Hunter | The ESLint ban misses `h('style')`, Preact's `createElement('style')`, a template literal and `setAttribute('style')` | medium | patched: selectors widened to those forms, `createElementNS` and any case; six rows in `tests/lint/rules.test.ts`; the docs say "`<style>` elements and style attributes written as text" |
| BH2 | Blind Hunter | Only `csp.spec.ts` watches for violations; an auto fixture would make every spec fail on one | low | A fixture in every spec changes the setup of the whole e2e suite, which is outside this fix; `csp.spec.ts` drives the flows that set styles from script, and ESLint now catches the literal forms elsewhere. Rejected here; the PR lists it as a possible follow-up |
| BH3 | Blind Hunter | "Every Playwright flow/test runs under the production CSP" is false: the perf run has no headers | medium | patched: "every `npm run test:e2e` flow" in `docs/deploy.md`, architecture V3 and the `deferred-work.md` resolved line, each noting the perf run; the perf server itself stays deferred (VG2) |
| BH4 | Blind Hunter | The Dependabot step turns on wrangler auto-merge before that is decided | medium | patched in part: `docs/deploy.md` step 3 says to decide first, and that Dependabot security updates already cover `deploy/`; the deferred entry says the decision is due before the entry is added. The `classify-pr.sh` change stays the owner's decision (`owner: owner decision`): the script came from the base template, and the fix is outside this scope |
| BH5 | Blind Hunter | No test pins the `deploy.yaml` steps the design relies on | low | Agents cannot change the workflow and no test reads workflow files; the owner's edit is the only way it changes, and the deploy's own preflight fails on a missing build. Evidence is cited by line in Implementation Notes. Rejected |
| BH6 | Blind Hunter | Nothing stops the debug CSS reaching a release build | low | Debug CSS in a release would restyle nothing players see (its selectors match only debug elements), and `src/debug` is reached only through the `__DEBUG__` import, which the release check covers. Rejected |
| BH7 | Blind Hunter | `addStyle` never checks the injected rules applied | low | `addStyleTag`, which the helper replaced, had no positive control either, so coverage is unchanged; and `settings.spec.ts` shows through the same helper that Chromium applies the sheet under this CSP (its probe reads `e2e-probe`). Rejected |
| BH8 | Blind Hunter | The failure table leaves out seven messages | low | patched: rows for the missing token, the three preflight messages, project creation, the API shape messages, the wrangler install and `stopped:` |
| BH9 | Blind Hunter | The frozen claims name no real tests; the criteria cite no ASVS IDs | low | patched: Implementation Notes map each "Always" claim and give the ASVS IDs per criterion; the frozen text is unchanged |
| BH10 | Blind Hunter | `status: done` without this review; row 15 counted as patched; totals unclear | low | patched: this table; row 15 says "patched in part"; the totals say 23 findings patched |
| BH11 | Blind Hunter | `runRedacted` buffers a partial line with no cap, and wrangler has no timeout | low | A stall ends at the job's 20-minute limit as a timed-out run, which the owner sees; a cap and a child timeout add code for an unlikely case. Rejected |
| BH12 | Blind Hunter | Every deployment keeps a public hash address, and the rollback docs do not say so | low | patched: `docs/deploy.md` Rollback says so and how to delete one |
| BH13 | Blind Hunter | The `_headers` extras entry is due but has no recommendation | low | patched: a `recommended:` note in `deferred-work.md` (Permissions-Policy and the exact Referrer-Policy test; no CSP reporting or `upgrade-insecure-requests`; HSTS preload only for a custom apex) |
| BH14 | Blind Hunter | A 404 whose `errors` is not a list throws instead of "could not read the Pages project" | low | patched: `Array.isArray` guard; new row in "fails when the project read gets %s" |
| ECH1 | Edge Case Hunter | `h('style')`, Preact `createElement('style')`, uppercase or template tag names pass lint | medium | patched with BH1 |
| ECH2 | Edge Case Hunter | `setAttribute('style', ...)` passes lint | medium | patched with BH1 |
| ECH3 | Edge Case Hunter | An indented `https://` rule is read as a header and merged into `/*` | low | patched: a line starting with `/` or `scheme://` is a rule wherever it is indented, as in Cloudflare's parser; test "refuses an indented absolute URL rule" |
| ECH4 | Edge Case Hunter | A long comment, or indentation, counts towards the 2,000 characters | low | patched: comments and blanks are skipped first and the trimmed line is measured; test "reads lines as Cloudflare does" |
| ECH5 | Edge Case Hunter | A hung `npm ci` or wrangler runs to the job limit with no message | low | rejected with BH11 |
| ECH6 | Edge Case Hunter | A `total_count` of 0 or not a number makes the account refusal misleading | low | Cloudflare returns a number, and the deploy still refuses safely. Rejected |
| ECH7 | Edge Case Hunter | An email with an internationalized domain passes the redactor | medium | patched: a Unicode-aware email pattern; test "redacts an email address with an internationalized domain, and leaves a package version alone" |
| ECH8 | Edge Case Hunter | Claim "ESLint catches the rest" is overstated | high | patched with BH1 |
| ECH9 | Edge Case Hunter | Claim "parses the file as Cloudflare Pages does" is false for indentation and length | medium | patched with ECH3 and ECH4; the resolved line in `deferred-work.md` is reworded |
| ECH10 | Edge Case Hunter | Claim "every Playwright flow/test" is false | high | patched with BH3 |
| ECH11 | Edge Case Hunter | The matrix audit says four "refuses a dist" cases; there are five | high | patched with AA7 |
| VG1 | Verification Gap | No test runs the production `run` adapter, so its redaction could be dropped unseen | medium | patched: `runChild` exported and used by the entry point; test "the production adapter writes only redacted output to this process" |
| VG2 | Verification Gap | The perf run serves the release bundle without the production headers | low | deferred: the existing entry in `deferred-work.md` (fix cloudflare-pages-deploy section); the wording is patched with BH3 |
| VG3 | Verification Gap (other) | The ESLint ban misses `h('style')` and Preact `createElement` | medium | patched with BH1 |
| VG4 | Verification Gap (other) | The `outline-offset` check passes without `debug.css`, because app.css sets the same ring | low | patched: the debug ring colour is asserted (fails without `debug.css`), and the `debug.css` comment says app.css sets the width and offset |
| AA1 | Acceptance Auditor | Account names under 3 characters are not redacted, though the "Always" claim has no exception | low | patched: Spec Change Log entry, for the owner to confirm |
| AA2 | Acceptance Auditor | `csp.spec.ts` only opens and closes Sausage Catch | low | patched: it plays, pauses, resumes and closes Sausage Catch and finishes the test mini-game under the watcher |
| AA3 | Acceptance Auditor | The ESLint ban misses `h('style')` and other forms | low | patched with BH1 |
| AA4 | Acceptance Auditor | The criteria cite no ASVS IDs; 12.2.1 has no file:line evidence | low | patched with BH9; the PR's 12.2.1 line cites `public/_headers:15` |
| AA5 | Acceptance Auditor | The "Always" claims name no tests; matrix test names do not exist | low | patched with BH9 |
| AA6 | Acceptance Auditor | `epics.md:281` still says `_headers` waits for the owner to copy | low | patched: the row says it ships |
| AA7 | Acceptance Auditor | Counts: five "refuses a dist" and six live-check cases; the PR says wrangler is about 270 MB, not 230 | low | patched: the matrix audit and the PR body |
| AA8 | Acceptance Auditor | "recognises" in a code string | low | patched: "recognizes" |
| AA9 | Acceptance Auditor | `status: done` before the independent review is recorded | low | patched with BH10: recorded here before the PR is marked ready |

Totals: 38 findings. 30 were patched (BH4 in part), 7 rejected (BH2, BH5, BH6, BH7, BH11, ECH5, ECH6) and 1 deferred (VG2). No intent gap, so no loopback.

## Design Notes

The live check fetches `https://<project subdomain>/` up to 25 times, 5 s apart (about 2 minutes; about 6 when every request times out at 10 s). It passes when the body equals `dist/index.html`, whose hashed asset names change with every build, and each `/*` header matches. A deploy that went up but serves the wrong build or no CSP turns the run red, so the owner sees it without a manual check.

`SCHEMA_VERSION` does not change: no save field or saved value moves.

## Verification

**Commands:**
- `scripts/toolchain-check.sh && make lint unit` -- expected: pass.
- `npm run test:e2e` -- expected: pass, including `csp.spec.ts`.
- `npm ci --prefix <temp copy of deploy/> --ignore-scripts`, then `wrangler --version` and `pages deploy --help` -- expected: wrangler runs without its install scripts.
