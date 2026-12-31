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

**Approach:** Apply OD2 by adding `Cache-Control: public, max-age=0, must-revalidate, no-transform` to the existing `/*` rule. Cloudflare documents that `no-transform` suppresses the injection in [JavaScript Detections, Limitations](https://developers.cloudflare.com/cloudflare-challenges/challenge-types/javascript-detections/) and [Origin Cache Control, Interaction with other Cloudflare features](https://developers.cloudflare.com/cache/concepts/cache-control/). This serves PRD goal G1, the hosted test build.

## Boundaries & Constraints

- Keep the CSP byte-for-byte, including `script-src 'self'` (ASVS 5.0.0 3.4.3, AC3–AC4). `public/_headers` is the source for the preview mirror, build and deploy. The deployment check must still fail on Cloudflare-injected script or a differing header (AC2–AC3).
- `SCHEMA_VERSION` stays at 4 because only hosting and deployment behaviour changes. The save payload and allowed values are unaffected. The golden balance report stays unchanged under OD1, checked by `tests/make/ci-files.test.ts` → `matches a fresh report of every seed in fields, target rows and config hash, so it is regenerated when balance changes`.
- Owner approval of the production workflow is required for the custom-domain proof. Zone configuration, browser UI and workflow edits are outside this fix. Core failure paths are inapplicable to a hosting-header change.

## I/O & Edge-Case Matrix

`CACHE` below means the full expected Cache-Control value above. `DEFAULT` means the observed Pages value without `no-transform`.

| Given an unaltered, HTTP 200 page with all other expected headers | When `liveCheck` sees Cache-Control | Then, in the `cache-control` cases in `tests/make/deploy-pages.test.ts` (AC2) |
| --- | --- | --- |
| One complete expected value | `CACHE` | Passes |
| Two complete, identical expected values | `CACHE, CACHE` | Passes |
| Missing header | No Cache-Control | Fails with the missing-header diagnostic |
| A different value or a default combined with the expected value | `DEFAULT`, `DEFAULT, CACHE` or `CACHE, DEFAULT` | Fails with the value-mismatch diagnostic |

</frozen-after-approval>

## Code Map

- `public/_headers` has the sole wildcard rule. `parseHeaders` in `scripts/pages-headers.mjs` captures the full value and `previewHeaders` preserves it for the Vite preview.
- `readDist` in `scripts/deploy-pages.mjs` checks the build copy against the source and supplies `previewHeaders` to both deploy paths. `liveCheck` compares page bytes before checking whole joined header values, then verifies the entry script's status and encoding. `ZONE_SCRIPT` identifies injection when HTML differs. `deploy` checks both production addresses before `prune`.
- `WATCHED` in `scripts/deploy-test.mjs` includes `public/`. `deployTest` shares `readDist` and `liveCheck` for the throwaway `pages.dev` deployment in the `deploy-test` CI job.
- `tests/make/deploy-pages.test.ts` covers Cache-Control copies, custom-domain injection and entry-script compression. The throwaway-project cases in `tests/make/deploy-test.test.ts` cover the same shared check and cleanup. The Cache-Control preview case in `tests/make/pages-headers.test.ts` and the hosted-header and inline-script cases in `tests/e2e/csp.spec.ts` cover the preview, built copy and strict policy.

## Tasks & Acceptance

**Execution:** Write the regression tests first. See the header and complete duplicate cases fail before making them pass. The rejection cases are controls. Group 1–2 and 3–5 so each packet ends green. Existing coverage remains in place.

1. [x] `tests/make/pages-headers.test.ts` — add `declares the full Cache-Control policy for the preview` with the literal expected value. Reuse the mode checks. **AC1**.
2. [x] `public/_headers` — add the exact `/*` value. Verify `declares the full Cache-Control policy for the preview` and the existing `serves the production headers on the page and on its assets` and `ships the headers file in the build, unchanged` browser cases. **AC1, AC4**.
3. [x] `tests/make/deploy-pages.test.ts` — exercise the AC2 `cache-control` matrix through a production deploy fixture with matching source and built `_headers` files. Keep the existing single-value duplicate/mismatch controls and the existing inline-loader case for the injection diagnostic and no-prune result. **AC2, AC3**.
4. [x] `tests/make/deploy-test.test.ts` — add a throwaway-project case for a complete duplicate Cache-Control value and a combined-default case. Assert successful cleanup for the complete copies and the mismatch plus cleanup for the combined default. **AC5**.
5. [x] `scripts/deploy-pages.mjs` — compare whole joined values in `liveCheck`, retaining the existing exact-value and identical-copy checks for all headers. Use the AC2 matrix, existing zone-script tests, and AC5 throwaway-project fake tests. Keep other live checks and preflight wired as they are. **AC2, AC3, AC5**.
6. [x] `docs/deploy.md` — update Custom domain to explain that injection persists with Bot Fight Mode off on Free, why the header suppresses it and that `PUT /zones/<zone>/bot_management` with `enable_js: false` is an owner action. Verify against the supplied sources and the deployed-domain acceptance check. **AC6**.
7. [x] `_bmad-output/planning-artifacts/game-architecture.md` — update §18 Hosting headers/Hosting for OD2 and link to the runbook. Verify against the AC1 header check and the AC6 runbook check. **AC1, AC6**.

**Acceptance Criteria**

- **AC1:** Given the shipped wildcard rule, when Vite builds and preview serves the page and entry asset, then the build contains the exact `Cache-Control` value and both responses carry it. Tests: `declares the full Cache-Control policy for the preview` and the two existing browser cases named in task 2.
- **AC2:** Given matching public and built headers, when production preflight and `liveCheck` verify the deployment, then Cache-Control follows the matrix, including strict rejection of the combined default. Tests: task 3 `cache-control` matrix and the existing duplicate and differing-copy tests.
- **AC3:** Given a matching header set but altered HTML containing the inline JavaScript Detections loader, when production checks the custom domain, then `ZONE_SCRIPT` reports Cloudflare injection and production fails without pruning. Tests: `names the custom domain when Cloudflare adds … to its page`. On the first owner-approved production deploy, `liveCheck` requires both hosts to serve the unaltered HTML with all declared headers and a compressed HTTP 200 entry script. The entry-script fixture cases cover Brotli, gzip, absent encoding and a compressed non-200.
- **AC4:** Given the strict CSP, when preview loads the app and the deliberate inline-script control runs, then the header is served unchanged and the control reports a violation. Tests: `serves the production headers on the page and on its assets` and `reports a violation for an inline script, so the watcher and the policy are both live` in `tests/e2e/csp.spec.ts`, plus the CSP diff check.
- **AC5:** Given a deploy-relevant PR, when `deploy-test` runs `liveCheck` on a throwaway Pages deployment, then the exact policy passes, a merged default fails and the project is cleaned up. Tests: task 4 fake deploy-test cases and the real `deploy-test` CI job. If the service merges its default, record the job failure and report it to the owner with the check intact.
- **AC6:** Given an operator reads Custom domain, when they look up the injection and its configuration, then the runbook explains the observed Free-plan behaviour, the shipped header and the owner-only alternative. Test: manual runbook and architecture check against OD2 and the linked Cloudflare sections.

## Implementation Notes

- `776e294` introduces the preview-header regression before `97b3939` ships the header. `9c4ffb1` introduces the joined-header regression before `c2dfc9f` updates `liveCheck`.
- The production fixture cases exercise every matrix entry plus a third identical copy, a differing third copy, malformed delimiters, an extra space before a copy, a case-changed copy, an empty value and repeated Referrer-Policy. The throwaway fixtures also exercise the complete policy, identical copies and a mixed default, including project cleanup.
- Owner to confirm before production: whether to authorise an HTML-only `no-transform` rule and extend the preview mirror for two rules. The wildcard candidate failed the real Pages compression gate. Once that gate passes, the first approved production deploy can confirm exact HTML and its policy plus entry-script compression on the custom domain (AC3).

## Spec Change Log

- 2026-12-31, owner guidance G1/G8 (E1–E4): The original production AC3 follow-up expected the full policy on the custom-domain entry asset. The zone already sets `max-age=14400` on the content-hashed asset while preserving the page's Cache-Control (E4). Production now checks exact headers on HTML at both addresses and requires the entry script to return HTTP 200 with Brotli or gzip at both. This supersedes the manual full-policy assertion on the asset. The wildcard rule, strict CSP and frozen AC2 matrix still apply.

## Review Triage Log

Build review: not run. Owner instruction (2026-12-31): no review during the story; the independent bmad-code-review pass is the story's review.

Independent `bmad-code-review` on `b9d0d9e`: Blind Hunter, Edge Case Hunter, Verification Gap and Acceptance Auditor each ran as a separate subagent. Acceptance Auditor verdict **PASS WITH FINDINGS**. Verification Gap killed 16 of 19 mutants in the review. C2 mutation checks killed M4 (one loop iteration), M8 (trimming the last comparison) and M9 (case-insensitive comparison). Fetch `Headers` removes outer whitespace, so the trailing-separator case cannot expose M8. A joined value with an extra space before the final copy retains that internal space and exposes M8 through real `Headers`.

| Finding | Disposition |
| --- | --- |
| 1. Wildcard `no-transform` can disable compression | Added the shared HTTP 200 and Brotli/gzip entry-script gate under G1 and documented E1, E2 and E4. The throwaway Pages deployment failed the compression gate. Retained the wildcard and escalated a possible HTML-only rule for the owner's decision. |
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

## Design Notes

- Resolved by the frozen AC2 matrix and OD2: the identical-copy allowance applies to complete comma-bearing values. A combined value containing the differing Pages default fails.
- Dispatch fits the separate tests, host configuration, shared deploy comparator and runbook. The external proof uses the existing temporary Pages deployment and the owner-approved production gate. PR CI tests Pages' header handling. The custom-domain zone is exercised after deployment.
- Required deferred-work search found zero matches. The related HTTP-to-HTTPS redirect entry remains open because this fix changes responses served over HTTPS.

## Verification

- `scripts/toolchain-check.sh`, `make lint unit` and `npm test -- tests/make/{pages-headers,deploy-pages,deploy-test}.test.ts` must pass, with the golden comparison green.
- `npm run build` must ship the source `_headers` verbatim. `make integration` runs the existing Playwright CSP checks and balance harness.
- The real `deploy-test` job for `c2dfc9fac0ff6b2672063e021de840597e6db83a` passed. It verified the build and headers on the temporary `pages.dev` address and deleted the project. This rules out a differing merged default on that deployment. The log does not count complete identical copies. [Deploy-test job](https://github.com/Ziggiyzoo/SausageClickerIdle/actions/runs/53029453336/job/164202301314)
- Measured on pages.dev by deploy-test, run 53036191645 on `cdd395e`. The root HTML and declared headers passed. The entry script returned HTTP 200 without an accepted `Content-Encoding` after 25 attempts. The job reported `the entry script is not compressed` and deleted the throwaway project. Under G1 this blocks the wildcard candidate. The owner decision is whether to use an HTML-only rule with a two-rule mirror in `scripts/pages-headers.mjs`. [Deploy-test measurement](https://github.com/Ziggiyzoo/SausageClickerIdle/actions/runs/53036191645/job/164224485466)
- E1 and E2 document that `no-transform` disables Cloudflare edge compression for origin responses that arrive uncompressed and that Pages serves Brotli and gzip when possible. [Origin Cache Control](https://developers.cloudflare.com/cache/concepts/cache-control/#gzip-and-other-compression) and [Serving Pages](https://developers.cloudflare.com/pages/configuration/serving-pages/#behavior).
- E3 confirms the two Cloudflare anchors for JavaScript Detections. E4 is the live baseline from 2026-12-31 at 20:37Z. Both hosts sent Brotli for HTML and the entry script before this fix. The custom-domain entry script sent `max-age=14400` while both home pages and the Pages entry script sent `max-age=0`. The custom-domain HTML still contained the injected loader with Bot Fight Mode off.
- After owner-approved production deployment, `liveCheck` checks both hosts for exact HTML and its policy, and for HTTP 200 with Brotli or gzip on the entry script. The custom-domain HTML must match the deployed build and contain no injected loader (AC3).
