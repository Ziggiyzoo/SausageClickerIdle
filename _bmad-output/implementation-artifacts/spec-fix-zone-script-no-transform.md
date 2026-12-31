---
title: 'Keep the zone from injecting script into the hosted page'
type: 'bugfix'
created: '2026-12-31'
status: 'in-progress'
baseline_commit: '39e9abdb837d3aa21864dd4f30bf204ad2bad159'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/standards/security.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Third-party [issue #142](https://github.com/Ziggiyzoo/SausageClickerIdle/issues/142) reports a CSP violation on every hosted page load. The supplied 2026-12-31 19:11Z check of the [custom domain](https://sausage-clicker.ziggiyzoo.uk/) saw a line 12 inline loader for `/cdn-cgi/challenge-platform/scripts/jsd/main.js` even after the owner turned Bot Fight Mode off. The [Pages address](https://sausage-clicker-idle.pages.dev/) served unaltered HTML and sent `cache-control: public, max-age=0, must-revalidate` for HTML and assets. The [PR #141](https://github.com/Ziggiyzoo/SausageClickerIdle/pull/141) deploy separately failed with `https://sausage-clicker.ziggiyzoo.uk is not live with this build after 25 tries: it answered HTTP 403`. Bot Fight Mode blocked that runner. The HTTP 403 is operational context and needs no code change.

**Approach:** Apply amended OD2 by adding a `/` rule with `Cache-Control: public, max-age=0, must-revalidate, no-transform`. Keep the security headers on `/*`. The hashed entry script receives the security headers and uses Pages’ normal cache and compression policy. Cloudflare documents that `no-transform` suppresses the injection in [JavaScript Detections, Limitations](https://developers.cloudflare.com/cloudflare-challenges/challenge-types/javascript-detections/) and [Origin Cache Control, Interaction with other Cloudflare features](https://developers.cloudflare.com/cache/concepts/cache-control/). This serves PRD goal G1, the hosted test build.

## Boundaries & Constraints

- Keep the CSP byte-for-byte, including `script-src 'self'` (ASVS 5.0.0 3.4.3, AC3–AC4). `public/_headers` is the source for the preview mirror, build and deploy. The deployment check must still fail on Cloudflare-injected script or a differing header (AC2–AC3).
- `SCHEMA_VERSION` stays at 4 because only hosting and deployment behaviour changes. The save payload and allowed values are unaffected. The golden balance report stays unchanged under OD1, checked by `tests/make/ci-files.test.ts` → `matches a fresh report of every seed in fields, target rows and config hash, so it is regenerated when balance changes`.
- Owner approval of the production workflow is required for the custom-domain proof. Zone configuration, browser UI and workflow edits are outside this fix. Core failure paths are inapplicable to a hosting-header change.

## I/O & Edge-Case Matrix

| Request | Declared headers | Verification |
| --- | --- | --- |
| Home page at `/` | Security headers from `/*` and the complete Cache-Control from `/` | `declares the full Cache-Control policy for the preview page` and the hosted-header browser case (AC1, AC4). `liveCheck` applies the matrix below (AC2, AC5). |
| Content-hashed entry script under `/assets/` | Security headers from `/*`. Any Cache-Control on this response is free of `no-transform`. | Hosted-header browser case (AC1, AC4). The deploy entry-script cases and real Pages job require HTTP 200 with Brotli or gzip (AC3, AC5). |

`CACHE` below means the full Cache-Control from the `/` rule. `DEFAULT` means the observed Pages value without `no-transform`.

| Given an unaltered, HTTP 200 page with all other expected headers | When `liveCheck` sees Cache-Control | Then, in the `cache-control` cases in `tests/make/deploy-pages.test.ts` (AC2) |
| --- | --- | --- |
| One complete expected value | `CACHE` | Passes |
| Two complete, identical expected values | `CACHE, CACHE` | Passes |
| Missing header | No Cache-Control | Fails with the missing-header diagnostic |
| A different value or a default combined with the expected value | `DEFAULT`, `DEFAULT, CACHE` or `CACHE, DEFAULT` | Fails with the value-mismatch diagnostic |

</frozen-after-approval>

## Code Map

- `public/_headers` declares the security headers on `/*` and the cache policy on `/`. `parseHeaders` in `scripts/pages-headers.mjs` captures the rules. `previewHeaders` validates the mirror and returns the wildcard headers, the root rule’s own headers and the merged page headers. `vite.config.ts` validates the file when the config loads, so a malformed file fails `vite build`, and its `pagesPreviewHeaders` plugin applies the wildcard headers to every preview response and the root headers at pathname `/`.
- `readDist` in `scripts/deploy-pages.mjs` checks the build copy against the source, requires CSP in `/*` and supplies the merged page headers to both deploy paths. `liveCheck` compares page bytes before checking whole joined header values, then verifies the entry script's status and encoding. `ZONE_SCRIPT` identifies injection when HTML differs. `deploy` checks both production addresses before `prune`.
- `WATCHED` in `scripts/deploy-test.mjs` includes `public/`. `deployTest` shares `readDist` and `liveCheck` for the throwaway `pages.dev` deployment in the `deploy-test` CI job.
- `tests/make/deploy-pages.test.ts` covers Cache-Control copies, custom-domain injection and entry-script compression. The throwaway-project cases in `tests/make/deploy-test.test.ts` cover the same shared check and cleanup. The rule validation, three header-set cases, the preview middleware cases and the config-load case in `tests/make/pages-headers.test.ts` and the hosted-header and inline-script cases in `tests/e2e/csp.spec.ts` cover the preview, built copy and strict policy.

## Tasks & Acceptance

**Execution:** Commit the regression tests for the two-rule mirror, browser responses and merged deploy expectations before implementing amended OD2. Confirm failure first and mutation-check the changed cases after the implementation is committed.

1. [x] `tests/make/pages-headers.test.ts` — cover the wildcard, root and merged header sets, reject unsupported rules and duplicate names, and retain the preview mode and dev checks. **AC1**.
2. [x] `public/_headers`, `scripts/pages-headers.mjs` and `vite.config.ts` — ship and mirror both rules. Verify `declares the full Cache-Control policy for the preview page` and the browser cases `serves the production headers on the page and on its assets` and `ships the headers file in the build, unchanged`. **AC1, AC4**.
3. [x] `tests/make/deploy-pages.test.ts` — exercise the AC2 `cache-control` matrix through a production deploy fixture with matching source and built two-rule `_headers` files. Reject a CSP declared only in the root rule at preflight. Keep the existing single-value duplicate/mismatch controls and the existing inline-loader case for the injection diagnostic and no-prune result. **AC2, AC3**.
4. [x] `tests/make/deploy-test.test.ts` — exercise complete duplicate Cache-Control and a combined default through the two-rule throwaway-project fixture. Assert successful cleanup for the complete copies and the mismatch plus cleanup for the combined default. **AC5**.
5. [x] `scripts/deploy-pages.mjs` — require the wildcard CSP in `readDist` and supply the merged root response headers to the unchanged whole-copy comparison in `liveCheck`. Use the AC2 matrix, existing zone-script tests, and AC5 throwaway-project fake tests. Keep other live checks and preflight wired as they are. **AC2, AC3, AC5**.
6. [x] `docs/deploy.md` — update Custom domain to explain that injection persists with Bot Fight Mode off on Free, why the header targets only `/`, the unknown-path fallback limit and that `PUT /zones/<zone>/bot_management` with `enable_js: false` is an owner action. Verify against the supplied sources and the deployed-domain acceptance check. **AC6**.
7. [x] `_bmad-output/planning-artifacts/game-architecture.md` — update §18 Hosting headers/Hosting for OD2 and link to the runbook. Verify against the AC1 header check and the AC6 runbook check. **AC1, AC6**.

**Acceptance Criteria**

- **AC1:** Given the shipped `/*` and `/` rules, when Vite builds and preview serves the page and entry asset, then the build copies both rules verbatim. The page carries the merged headers including the exact `Cache-Control` value. The entry asset carries the wildcard headers and any Cache-Control is free of `no-transform`. Tests: the header-set unit cases and both browser cases named in tasks 1–2.
- **AC2:** Given matching public and built headers, when production preflight and `liveCheck` verify the deployment, then preflight requires the CSP in `/*` and Cache-Control at `/` follows the whole-copy matrix, including strict rejection of the combined default. Tests: task 3 `cache-control` matrix and the existing duplicate and differing-copy tests.
- **AC3:** Given a matching header set but altered HTML containing the inline JavaScript Detections loader, when production checks the custom domain, then `ZONE_SCRIPT` reports Cloudflare injection and production fails without pruning. Tests: `names the custom domain when Cloudflare adds … to its page`. On the first owner-approved production deploy, `liveCheck` requires both hosts to serve the unaltered HTML with all declared headers and a compressed HTTP 200 entry script. The entry-script fixture cases cover Brotli, gzip, absent encoding and a compressed non-200.
- **AC4:** Given the strict CSP on `/*`, when preview loads the home page and the entry asset, then both carry the CSP unchanged. The page alone carries the root cache policy. The deliberate inline-script control reports a violation. Tests: `serves the production headers on the page and on its assets` and `reports a violation for an inline script, so the watcher and the policy are both live` in `tests/e2e/csp.spec.ts`, plus the CSP diff check.
- **AC5:** Given a deploy-relevant PR, when `deploy-test` runs `liveCheck` on a throwaway Pages deployment, then the exact policy passes, a merged default fails and the project is cleaned up. Tests: task 4 fake deploy-test cases and the real `deploy-test` CI job. If Pages drops the root policy or joins it with a differing default, record the job failure and report it to the owner with the check intact.
- **AC6:** Given an operator reads Custom domain, when they look up the injection and its configuration, then the runbook explains the observed Free-plan behaviour, the shipped header and the owner-only alternative. Test: manual runbook and architecture check against OD2 and the linked Cloudflare sections.

## Implementation Notes

- `776e294` introduces the preview-header regression before `97b3939` ships the header. `9c4ffb1` introduces the joined-header regression before `c2dfc9f` updates `liveCheck`.
- The production fixture cases exercise every matrix entry plus a third identical copy, a differing third copy, malformed delimiters, an extra space before a copy, a case-changed copy, an empty value and repeated Referrer-Policy. The throwaway fixtures also exercise the complete policy, identical copies and a mixed default, including project cleanup.
- The orchestrator chose the HTML-only policy under the owner’s standing instruction (see Spec Change Log). Owner confirmation of that decision and the first approved production deploy remain open. The production deploy verifies exact HTML and its policy plus entry-script compression on the custom domain (AC3).

## Spec Change Log

- 2026-12-31, owner guidance G1/G8 (E1–E4): The original production AC3 follow-up expected the full policy on the custom-domain entry asset. The zone already sets `max-age=14400` on the content-hashed asset while preserving the page's Cache-Control (E4). Production now checks exact headers on HTML at both addresses and requires the entry script to return HTTP 200 with Brotli or gzip at both. This supersedes the manual full-policy assertion on the asset. The strict CSP and frozen AC2 matrix still apply. The wildcard rule applied to Cache-Control only until the amended OD2 entry below moved that header to `/`; it still carries the security headers.

- 2026-12-31, amended OD2 (owner to confirm): deploy-test runs [53036191645](https://github.com/Ziggiyzoo/SausageClickerIdle/actions/runs/53036191645) and [53037603885](https://github.com/Ziggiyzoo/SausageClickerIdle/actions/runs/53037603885) served the entry script without Content-Encoding on all 25 attempts with `no-transform` on `/*`. The orchestrator checked that main’s live build serves the same asset with Brotli on both hosts using Node fetch with the same options. Under the owner’s standing instruction to go with recommended decisions, the orchestrator answered yes to an HTML-only rule and selected `/` as its path. AC1 and AC4 now name the page and the asset separately. AC2 still compares whole copies at `/`, and AC3 and AC5 retain the entry-script compression gate.

  Owner to confirm. The amendment edited text inside `<frozen-after-approval>`, each edit a consequence of the HTML-only rule, in these places:
  1. Approach: it now adds a `/` rule, keeps the security headers on `/*` and gives the entry script Pages' normal cache and compression policy, instead of adding the header to the existing `/*` rule.
  2. I/O & Edge-Case Matrix: a new request table (home page at `/`, entry script under `/assets/`) precedes the `liveCheck` matrix, whose rows are unchanged.
  3. The `CACHE` definition: it now means the full Cache-Control from the `/` rule, not "the full expected Cache-Control value above".
  4. AC1: the build copies both rules, the page carries the merged headers, and the asset carries the wildcard headers with any Cache-Control free of `no-transform`.
  5. AC4: the page and asset are named separately, and the page alone carries the root cache policy.

  Acceptance criteria AC2 and AC5 were also reworded to match: AC2 says preflight requires the CSP in `/*`, and AC5 says what to report if Pages drops the root policy. Neither changes what the check compares. Recommended answer: accept.

## Review Triage Log

Build review: not run. Owner instruction (2026-12-31): no review during the story; the independent bmad-code-review pass is the story's review.

Independent `bmad-code-review` on `b9d0d9e` (first review, wildcard design): Blind Hunter, Edge Case Hunter, Verification Gap and Acceptance Auditor each ran as a separate subagent. Acceptance Auditor verdict **PASS WITH FINDINGS**. Verification Gap killed 16 of 19 mutants in the review (wildcard design, superseded). C2 mutation checks killed M4 (one loop iteration), M8 (trimming the last comparison) and M9 (case-insensitive comparison). Fetch `Headers` removes outer whitespace, so the trailing-separator case cannot expose M8. A joined value with an extra space before the final copy retains that internal space and exposes M8 through real `Headers`.

| Finding | Disposition |
| --- | --- |
| 1. Wildcard `no-transform` can disable compression | Added the shared HTTP 200 and Brotli/gzip entry-script gate under G1 and documented E1, E2 and E4. The throwaway Pages deployment failed the compression gate. Retained the wildcard and escalated a possible HTML-only rule for the owner's decision. Superseded by the HTML-only rule; see the second review. |
| 2. Redundant inline-loader fixture | Removed. The existing fixture demonstrates the diagnostic and pruning guard. Suppression of injection is first verified by the owner-approved production deploy. The live check reports the zone-script failure if injection persists. |
| 3. Joined-header verification gaps | Patched. Covered triple copies, repeated Referrer-Policy, a different third copy, invalid separators, an extra space before a copy, a case-changed copy and an empty value, with the mutation outcomes above. |
| 4. Rationale for joining copies | Patched. Explained the host's identical copies and the deliberately rejected differing Pages default in `liveCheck`. |
| 5. Rationale for the wildcard rule | Patched. Explained the Pages defaults and JavaScript Detections in `public/_headers`, with the runbook reference. |
| 6. Scope of `no-transform` | Patched. The runbook and §18 describe Cloudflare's documented JavaScript Detections, compression and Polish behaviour and require custom-domain confirmation. The runbook still lists Rocket Loader and Email Address Obfuscation among the separate zone settings. |
| 7. Bot Management API alternative | Patched. Documented GET followed by the full PUT with only `enable_js` changed, possible refusal on Free and its unverified status on this zone. |
| 8. Browser Cache TTL and Cache Rules | Patched. Documented the observed custom-domain asset TTL, exact comparison at `/`, mismatch diagnostic and HTML exemption or respect-existing-headers setting. |
| 9. `ZONE_SCRIPT` attribution | Patched. The comment now attributes JavaScript Detections to the zone. |
| 10. Deploy-time asset response headers | Deferred to `owner: unassigned`. The encoding check landed under finding 1. The custom zone's content-hashed asset Cache-Control differs by design. |
| 11. Spec status, references and owner queries | Code Map names symbols and cases. The PR records both original confirmation items and their dispositions. Status remains `in-progress` while the measured Pages compression failure blocks closure under G1. |

The review dismissed outer whitespace as a separate failure case because Fetch normalises it. It found no code spelling issue, save schema change or frozen AC2 matrix change. The added asset routes and exact request expectations are recorded in the PR test setup.

### Second review, 2026-12-31 (delta review of the scope change, `17207cd..355eb74`)

Independent delta review of the move of `no-transform` from `/*` to the HTML-only `/` rule. Blind Hunter, Edge Case Hunter, Verification Gap and Acceptance Auditor each ran as a separate subagent, all Sonnet at high effort. Blind Hunter ran context-free by design: it got the diff, the extra categories and the risky areas, but no spec path and no OD2. Acceptance Auditor verdict **PASS WITH FINDINGS**: AC1 to AC5 are implemented and tested. About 30 mutants were run across Edge Case Hunter, Verification Gap and Acceptance Auditor, and all were killed except the `/index.html` one (finding 4), which the FIX run then killed. `parseHeaders` is unchanged, `readDist` takes the CSP from `/*` only, and the review found no UK spelling in code, no vacuous assertion and no `SCHEMA_VERSION` change. The CLOSE run applied the fixes without a further review. It mutation-checked the changed tests against the committed state. Widening the preview match to every path failed `sends only the wildcard headers for an asset and leaves its own Cache-Control alone`. Widening it to `/index.html` failed the `/index.html` assertion in `serves the production headers on the page and on its assets`. Removing the eager `previewHeaders` call from `vite.config.ts` failed `fails when vite.config.ts loads, not only when the preview starts`. Each was restored with `git checkout`.

Commits: `b13525a` (tests, written first and red for findings 9 and 11), `5884d8f` (config and rename), `6d72236` (docs and comments), `a63bfc8` (lint fix to the new test).

| Finding | Disposition |
| --- | --- |
| 1. `docs/deploy.md` says the mirror reads one `/*` rule | Patched in `6d72236`. It names the `/*` rule plus at most one `/` rule and the refusals. |
| 2. Deploy step list says the address serves every header | Patched in `6d72236`. It names the merged `/*` and `/` headers at `/`. |
| 3. Preview test weakened to a plugin-presence check | Patched. The `it.each` assertion changed from `config.preview.headers` deep-equalling `previewHeaders(SHIPPED)` to checking that the `pages-preview-headers` plugin has a `configurePreviewServer` function, and it is renamed `installs the preview header middleware in mode %s`. `b13525a` adds `the preview middleware` cases that call the hook with a fake `middlewares`, `req` and `res`: `/` and `/?q=1` get the merged headers and keep the root `Cache-Control` over Vite's later `no-cache`, and `/assets/x.js` gets the wildcard headers only. The PR lists the renames and the `.all` to `.wildcard` change. |
| 4. `/index.html` mutant survived | Patched in `b13525a`. The e2e case requests `/index.html` and asserts it has the wildcard headers and no `no-transform`. Killed by the mutation check above. |
| 5. Spec Change Log omitted the frozen-block edits | Patched in the CLOSE docs commit. The amended-OD2 entry lists each edit for the owner to confirm, and the older entry's wildcard sentence is corrected. |
| 6. Review Triage Log rewritten in place; PR body stale | Patched in the CLOSE docs commit and the PR body rewrite. The first review's entry is restored to its original wording, with a cross-reference on finding 1, and this entry is added. |
| 7. Unproven claims in `docs/deploy.md` and the `/` rule comment | Patched in `6d72236`. The unknown-path fallback is documented behaviour, not measured by deploy-test. The compression loss is "measured with the whole value on `/*`", which does not separate `no-transform` from any `Cache-Control` rule. |
| 8. HTML compression not covered | Patched in `6d72236`, in `docs/deploy.md` and §18. The live check gates the entry script's encoding only, and the page, 405 bytes, may arrive uncompressed under `no-transform`. |
| 9. `previewHeaders` JSDoc and the `all` key | Patched. `b13525a` renames `all` to `wildcard` in the tests, red first. `5884d8f` renames it in `scripts/pages-headers.mjs`, `vite.config.ts` and `readDist`, and the JSDoc now states the both-rules constraint. |
| 10. Comments on `HEADERS` and the setHeader wrapper | Patched in `5884d8f` (`vite.config.ts`) and `b13525a` (`tests/e2e/csp.spec.ts` header comment). They say why `preview.headers` is not used. |
| 11. Header validation moved into the preview hook | Patched. `5884d8f` calls `previewHeaders` once at config load. `b13525a` holds the red test. |
| 12. `public/_headers` top comment | Patched in `6d72236`. The "not served itself" constraint is back, and the run numbers moved out of the file into this spec and `docs/deploy.md`. |
| 13. Sentence fragment in `docs/deploy.md` | Patched in `6d72236`. "See Cloudflare's" is restored before the two links. |
| 14. `csp.spec.ts` hand-parsed headers | Patched in `b13525a`. It uses `previewHeaders` and its `root` value, so the test shares the module's validation. |
| 15. A shipped `_headers` with no `/` rule drops `no-transform` silently | Dismissed, no deferred entry. `declares the full Cache-Control policy for the preview page` pins the shipped `/` rule, so removing it fails `make unit`, and the production `ZONE_SCRIPT` check fails a deploy that lets the zone inject. A fixture without a `/` rule is a legal configuration. |
| 16. Wildcard-era Verification lines | Patched in the CLOSE docs commit. The lines are marked "wildcard design, superseded". |

Questions. Q1, whether a Pages `/` rule matches only the root: resolved as documented behaviour plus observation. Pages matches rules on the URL path, so a query string does not change the match, and `/index.html` answers 308 to `/` on both hosts (E4). deploy-test on `355eb74` got the merged headers at `/`. It is assumed from Cloudflare's documentation and not measured for unknown paths. Q2, injection at unknown paths and whether `no-transform` on `/` stops it on the custom domain: owner to confirm, settled by the owner-approved production deploy, whose live check runs the `ZONE_SCRIPT` check at `/`. Recommended answer: accept, since players load only `/`. Q3, HTML compression under `no-transform`: resolved with no code change, because `dist/index.html` is 405 bytes, and the docs say the live check gates only the entry script's encoding. Q4, the frozen-block edits and the orchestrator-amended OD2: owner to confirm, listed in the Spec Change Log and the PR. Recommended answer: accept.

## Design Notes

- Resolved by the frozen AC2 matrix and OD2: the identical-copy allowance applies to complete comma-bearing values. A combined value containing the differing Pages default fails.
- Dispatch fits the separate tests, host configuration, shared deploy comparator and runbook. The external proof uses the existing temporary Pages deployment and the owner-approved production gate. PR CI tests Pages' header handling. The custom-domain zone is exercised after deployment.
- Required deferred-work search found zero matches. The related HTTP-to-HTTPS redirect entry remains open because this fix changes responses served over HTTPS.

## Verification

- `scripts/toolchain-check.sh`, `make lint unit` and `npm test -- tests/make/{pages-headers,deploy-pages,deploy-test}.test.ts` must pass, with the golden comparison green.
- `npm run build` must ship the source `_headers` verbatim. `make integration` runs the existing Playwright CSP checks and balance harness.
- (Wildcard design, superseded.) The real `deploy-test` job for `c2dfc9fac0ff6b2672063e021de840597e6db83a` passed. It verified the build and headers on the temporary `pages.dev` address and deleted the project. This rules out a differing merged default on that deployment. The log does not count complete identical copies. [Deploy-test job](https://github.com/Ziggiyzoo/SausageClickerIdle/actions/runs/53029453336/job/164202301314)
- (Wildcard design, superseded by the two-rule design below.) Measured on pages.dev by deploy-test, run 53036191645 on `cdd395e`. The root HTML and declared headers passed. The entry script returned HTTP 200 without an accepted `Content-Encoding` after 25 attempts. The job reported `the entry script is not compressed` and deleted the throwaway project. Under G1 this blocks the wildcard candidate. Run 53037603885 reproduced the failure. See the Spec Change Log for the two-rule decision. [Deploy-test measurement](https://github.com/Ziggiyzoo/SausageClickerIdle/actions/runs/53036191645/job/164224485466)
- Measured on pages.dev by deploy-test, run 53040598424 on `e5c16fa`. The two-rule policy passed the whole-copy comparison at `/` and the entry script returned HTTP 200 with Brotli or gzip. The job cleaned up the throwaway project. [Deploy-test measurement](https://github.com/Ziggiyzoo/SausageClickerIdle/actions/runs/53040598424/job/164238939921)
- E1 and E2 document that `no-transform` disables Cloudflare edge compression for origin responses that arrive uncompressed and that Pages serves Brotli and gzip when possible. [Origin Cache Control](https://developers.cloudflare.com/cache/concepts/cache-control/#gzip-and-other-compression) and [Serving Pages](https://developers.cloudflare.com/pages/configuration/serving-pages/#behavior).
- E3 confirms the two Cloudflare anchors for JavaScript Detections. E4 is the live baseline from 2026-12-31 at 20:37Z. Both hosts sent Brotli for HTML and the entry script before this fix. The custom-domain entry script sent `max-age=14400` while both home pages and the Pages entry script sent `max-age=0`. The custom-domain HTML still contained the injected loader with Bot Fight Mode off.
- After owner-approved production deployment, `liveCheck` checks both hosts for exact HTML and its policy, and for HTTP 200 with Brotli or gzip on the entry script. The custom-domain HTML must match the deployed build and contain no injected loader (AC3).
