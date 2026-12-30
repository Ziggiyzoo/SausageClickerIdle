---
title: 'Delete old Pages deployments and check the custom domain'
type: 'feature'
created: '2026-12-30'
status: 'in-review'
baseline_commit: '59b8b39420eec7d4076545eae9da7a4872a6c071'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/standards/security.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Every Pages deployment keeps a public `<hash>.sausage-clicker-idle.pages.dev` address, and the public Actions log prints each one, so every old build stays playable. The owner asked on 2026-12-30 for the deploy to delete them. Friends will play at the custom domain `https://sausage-clicker.ziggiyzoo.uk`, which the live check never fetches. That address already serves a script Cloudflare injects (Bot Fight Mode's JavaScript detections, under `/cdn-cgi/challenge-platform/`), and the CSP blocks it.

**Approach:** The live check fetches both the `pages.dev` address and the custom domain. Only after both serve this build unaltered does the script re-read the project and delete every deployment except the live one (`canonical_deployment`).

Decisions: the agent recommended each one, and it was taken under the owner's standing instruction of 2026-12-26.
- Delete every other deployment, production and preview alike, with `force=true` so a branch alias cannot block a delete.
- The custom domain is a constant in the script, so a change of address is reviewed.
- A failed delete turns the run red. The site stays live and the message says so.
- The custom domain gets the same strict check as `pages.dev`, with no allowance for Cloudflare's injected script. The owner turns Bot Fight Mode off on the zone; on the Free plan its JavaScript detections cannot be turned off separately.
- Rollback becomes: re-run the last good Deploy run, or revert on `main`.
- `SCHEMA_VERSION` does not change, because no save changes.

## Boundaries & Constraints

**Always:**
- Use only `DEPLOY_TOKEN`. Cloudflare Pages: Edit covers listing and deleting deployments.
- Nothing is deleted unless every address has passed, the project has been re-read, a canonical ID has been found, and the whole deployment list has been read and contains that ID.
- Every deployment ID must match the UUID pattern before it goes into a URL.
- Log lines give counts, never IDs. The existing redaction still applies to every line.

**Never:**
- Edit `.github/` files.
- Add a token permission.
- Tolerate injected scripts.
- Delete anything when the deploy, the live check or any listing step fails.
- Fold in out-of-scope work, which goes in the PR instead: the docs Dependabot step 3 text, wrangler auto-merge routing, Permissions-Policy.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Test (`tests/make/deploy-pages.test.ts`) |
|---|---|---|---|
| Normal deploy | both addresses pass; 3 deployments, 1 canonical | 2 DELETEs with `force=true`; exit 0; the log gives the count | "deletes every deployment but the live one" |
| Nothing to delete | only the canonical deployment | no DELETE; exit 0 | "deletes nothing when only the live deployment exists" |
| Paged list | `total_pages: 2` | both pages read before the first DELETE | "reads every page before deleting" |
| Custom domain altered | body has a `/cdn-cgi/` script | exit 1 after 25 tries; message names the domain and Cloudflare; no project re-read, no DELETE | "names the custom domain when Cloudflare alters its page" |
| Custom domain stale or down | old page, or a network error | exit 1; no DELETE | "fails the live check when the custom domain …" |
| Live check fails | `pages.dev` stale | no re-read, no list, no DELETE | existing "fails the live check" (also asserts no DELETE) |
| No canonical, or canonical not listed | missing id, or not in the list | exit 1, "none was deleted" | "deletes nothing when it cannot tell which deployment is live" |
| Bad deployment id | id not a UUID | exit 1; no DELETE | same `it.each` |
| List fails | HTTP 5xx or network error | exit 1; no DELETE | same `it.each` |
| One delete fails | 1 of 2 DELETEs answers 500 | the other is still deleted; exit 1; message: "live", count, re-run advice; redacted | "reports a delete that fails, after trying the rest" |

</frozen-after-approval>

## Code Map

- `scripts/deploy-pages.mjs`:
  - Add an exported `DOMAIN`.
  - The live loop (lines 238-274) becomes one loop of `LIVE.tries` over the addresses that have not yet passed.
  - In `check`, a body containing `/cdn-cgi/` or `cloudflareinsights` gives the Cloudflare-alteration reason.
  - After success, prune using the existing `call`, `succeeded` and `describeFailure`.
  - Keep the account and redaction flow unchanged.
- `tests/make/deploy-pages.test.ts`:
  - `okRoutes` gains the custom-domain route, the second project read (with `canonical_deployment`) and the deployment list. That is a setup change, so the PR lists it.
  - The exact call list in "creates the project" grows.
- `docs/deploy.md`: the intro address, "Custom domain", "How a deploy runs", "Rollback" and the failure table.
- `_bmad-output/planning-artifacts/game-architecture.md`: the §18 Hosting line, and V12 (the custom domain redirects HTTP to HTTPS, checked 2026-12-30).

## Tasks & Acceptance

**Execution:**
- [x] `tests/make/deploy-pages.test.ts`: write the matrix tests first and see them fail.
- [x] `scripts/deploy-pages.mjs`: implement the custom-domain check and the prune.
- [x] `docs/deploy.md` and `game-architecture.md`: update them as the Code Map lists.

**Acceptance Criteria:**
- Given a successful deploy, when the run ends, then only the canonical deployment remains and the log names both live addresses. Tests: "deletes every deployment but the live one" and the matrix.
- Given any failure before the prune, then no DELETE request is made. Tests: the matrix rows for a failing live check, list or canonical.
- Given any run, then no log line carries the token, the account ID, the account name or an email address. Test: `leaks()` in every new test.

### Review Findings

Independent `bmad-code-review` pass, 2026-12-30: 0 `decision-needed`, 15 `patch` (all applied), 0 `defer`, 8 rejected. The table under Review Triage Log has every finding by layer.

- [x] [Review][Patch] The project re-read's network failure is untested [scripts/deploy-pages.mjs:126]
- [x] [Review][Patch] The added-script message sends a `pages.dev` failure to a zone setting; there it is the project's Web Analytics [scripts/deploy-pages.mjs:333]
- [x] [Review][Patch] Only one deployment ID is asserted absent from the log [tests/make/deploy-pages.test.ts:160]
- [x] [Review][Patch] The test AC1 cites does not check that the log names both addresses [scripts/deploy-pages.mjs:361]
- [x] [Review][Patch] "passes on wrangler's exit status" does not assert no list request, as the Implementation Notes say [tests/make/deploy-pages.test.ts:378]
- [x] [Review][Patch] Architecture §18 rules out the dashboard's Rollback, which `docs/deploy.md` rightly allows after a failed live check [_bmad-output/planning-artifacts/game-architecture.md:840]
- [x] [Review][Patch] A recreated project has no custom domain, so its first deploy fails, and the docs do not say so [docs/deploy.md:137]
- [x] [Review][Patch] The zone settings to keep off leave out the zone's HSTS and HTML caching, and the failure row sends a wrong page or header only to the project's Web Analytics [docs/deploy.md:71]
- [x] [Review][Patch] The warning to use a subdomain, not an apex, was lost [docs/deploy.md:76]
- [x] [Review][Patch] The failure row says the new build is live when Cloudflare still names the old deployment [docs/deploy.md:143]
- [x] [Review][Patch] A failure on a later page of the deployment list is untested [tests/make/deploy-pages.test.ts:596]
- [x] [Review][Patch] The Review Triage Log lacks this pass, and its patches would land after the status commit [_bmad-output/implementation-artifacts/spec-fix-pages-prune-deployments.md]
- [x] [Review][Patch] The intro says no older build stays reachable, which a failed deploy contradicts [docs/deploy.md:4]
- [x] [Review][Patch] The PR description lists none of the items this spec says the PR lists [PR #130 description]
- [x] [Review][Patch] Bot Fight Mode is still on, so the next deploy fails unless the owner turns it off first [PR #130 description]

**Rejected:**
- The acceptance criteria cite no ASVS IDs: low; the fix edits the spec under review. The PR lists them (build row 12).
- Without a page count, a list that ignores `page` and returns a cut-short page passes as complete: low; Cloudflare documents `total_pages`, this is the fallback branch, and a fix adds a branch (as build row 17).
- An existing project with no canonical deployment switches the earlier-canonical guard off: false; with no canonical before the run, any canonical the re-read names appeared during the run, and none at all stops the prune.
- With no page count, a list exactly 50 pages long is reported as running past 50: low; it needs about 1,250 deployments with no `total_pages`, and the outcome is a red run that deletes nothing.
- The prune never proves the canonical deployment is this run's: low; a different one needs someone uploading or rolling back in the dashboard during an approved run, the site then serves what they chose, and a proof needs a commit-hash parameter and a branch. The no-earlier-canonical half is false, as above.
- The re-read is not retried, so a slow promotion turns a docs-only deploy red: low; wrangler exits only after it sees the deployment succeed or after about 31 s, the outcome is a red run that deletes nothing and says to re-run, and a retry loop adds a branch. If such red runs appear, a bounded re-read is the follow-up.
- A page that is both stale and injected is reported only as injected: low; the owner meets the second reason on the re-run, and telling them apart needs a stripped comparison.
- The spec names no PRD goal, and `feat:` sits on an `agent/fix/` branch: rejected; the fix edits the spec under review. The PR names what it serves: PRD open question 13 (hosting), the playtest goal, and the security NFR (architecture V12).

## Implementation Notes

**Red phase.** 19 tests failed against the baseline script: 18 new ones, plus "creates the project" with its longer call list. A second run had 2 more failures, which came from the test helper. Passing `undefined` to `deployments(ids, info)` takes the default `{ total_pages: 1 }`, so "no page count" is now `null`.

**Mutation check.** The script was mutated seven ways, and each mutation failed at least one test:
- dropping the canonical-in-list guard (1 test);
- deleting the live deployment too (10);
- skipping the UUID check (1);
- no Cloudflare message (1);
- no prune at all (14);
- ignoring a custom-domain failure (10);
- reading only one page (3).

**Script** (`scripts/deploy-pages.mjs`):
- `DOMAIN`, `MAX_PAGES` and the `ZONE_SCRIPT` reason are added.
- The live loop checks the addresses that have not yet passed, and prints one line per failing address.
- `prune()` re-reads the project, pages the list, validates each ID, then makes the DELETEs (`force=true`, one at a time). It counts failures and keeps going.

**Changed existing tests** (listed in the PR):
- `okRoutes` gains the custom-domain, list and delete routes. Its project route becomes two replies: the first read names the deployment live before the run (`OLD[0]`), the re-read names `LIVE_ID` (review rows 1 and 16; before the review, one reply naming `LIVE_ID`).
- "creates the project": the project route becomes `[404, project()]`, the call list grows from 4 entries to 8, and the auth assertion now covers every API call.
- "fails the live check" and "passes on wrangler's exit status" also assert no list and no DELETE; "fails the live check" also asserts one project read (review row 6). "passes on wrangler's exit status" also asserts one project read and no custom-domain fetch (independent review I6; until then it asserted no DELETE but not the missing list request).

**Docs:**
- `docs/deploy.md`: the intro, Custom domain (Bot Fight Mode found on 2026-12-30), How a deploy runs, Rollback (re-run or revert), the failure table (three new rows) and the re-run note.
- `game-architecture.md`: §18 Hosting and V12.

**Review patches (2026-12-30).** Each new check was seen to fail on a mutation of the code it covers, and passes on the patched code: no pre-deploy canonical guard (1 test fails), no `cloudflareinsights.com` in `ZONE_SCRIPT` (1), no `MAX_PAGES` cap (1), no `gone.problem` branch (1), a project re-read after a failed live check (9), only the first failing address printed (1). `deploy-pages.test.ts` has 72 tests (was 68). Docs: the failure table's "is not live" and "no deployment was deleted" rows, the prune bullet, architecture V12 and §18, `docs/release-checklist.md`, decision log D55 and D56, and one `deferred-work.md` entry (the automated 301 check).

**Independent review patches (2026-12-30).** The check message for an added script names both sources, "Web Analytics on the project or a zone setting on the custom domain". The old message fails the new test "points to the project setting when the pages.dev page carries the Web Analytics beacon"; it was seen to fail before the message changed. Three cases join "deletes nothing when %s": the re-read fails on the network, and a later page of the list is refused or fails on the network. The success and delete-failure tests now assert that no deployment ID is logged, and the success test asserts the line naming both addresses. Each new check fails on a mutation of the code it covers:
- no re-read network branch: 1 test fails;
- a later-page failure ends the list: 2;
- the log names one address: 2;
- the success line names the live ID: 1;
- the failure line names an ID: 2;
- a list request after wrangler fails: 1;
- the old zone-only message: 1.

`deploy-pages.test.ts` has 76 tests (was 72). Docs: the `docs/deploy.md` intro, the zone settings list (the zone's HSTS and HTML caching), the subdomain-not-apex warning, and four failure rows (Git-connected, not live, added script, no deployment deleted). Architecture §18 now says when the dashboard's Rollback still applies. The status commit was made again after these patches, so it is the branch's last.

**Checks:** `scripts/toolchain-check.sh` passed; `make lint unit` passed, 184 files and 4,341 tests (4,337 before the independent review's patches, 4,333 before the build review's).

**Left out of scope**, for the PR's follow-ups:
- `docs/deploy.md` step 3 and architecture §18 `dependabot.yml` still say the owner must add the `/deploy` entry. The owner added it in a5692ba.
- That makes the wrangler auto-merge entry in deferred-work (owner decision) live now.

## Spec Change Log

- 2026-12-30, build (naming only, no change in behaviour). The frozen matrix calls the no-canonical, not-listed, bad-ID and list-failure rows "deletes nothing when it cannot tell which deployment is live" / "same `it.each`", with the message "none was deleted". The build covers all of them in one `it.each`, "deletes nothing when %s", with seven cases: no canonical, canonical not listed, bad ID, not a list, refused, network error, and a failed second project read. The message reads "the site is live, but …; no deployment was deleted." The behaviour matches each row. The PR lists this for the owner to confirm. KEEP: the "the site is live, but" prefix, which tells the owner the build is up.

- 2026-12-30, build review (naming and one added condition). Two tests the frozen matrix names became `it.each` cases: "names the custom domain when Cloudflare alters its page" is now "names the custom domain when Cloudflare adds %s to its page" (a `/cdn-cgi/` script and the Web Analytics beacon), and "reports a delete that fails, after trying the rest" is now "reports a delete that %s, after trying the rest" (refused, and failed on the network). The prune also deletes nothing when the re-read names the deployment that was live before the run (review rows 1 and 16). Every frozen claim still holds; this adds a condition to the "Always" list in practice. The PR lists both for the owner to confirm.

## Review Triage Log

**Build's own review (bmad-build step 4, 2026-12-30, on `dd7de22` against `59b8b39`, a 49,692-byte diff).** Layers that ran, as independent subagents at the session's model: Blind Hunter, Edge Case Hunter and Verification Gap. The build workflow has no Acceptance Auditor; that layer runs in the independent `bmad-code-review` pass. 28 findings: 17 patched in 12 root-cause groups, 11 rejected, none routed to the spec (no loopback). Two checks settled findings: a Node 26 fetch of the custom domain from this sandbox's datacenter address, with the script's headers, got HTTP 200 with no `cf-mitigated` header, no redirect and the `/cdn-cgi/` script in the body; and wrangler's `pages deploy` (`deploy/node_modules/wrangler/wrangler-dist/cli.js`) polls the new deployment five times (about 31 s), then exits 0 even when it "couldn't ascertain the final status".

| # | Layer | Finding | Verdict | Disposition |
|---|---|---|---|---|
| 1 | Blind Hunter | The prune never checks that `canonical_deployment` is this run's deployment; an `index.html` that matches the last build passes the live check on the old deployment, and the new one could be deleted | medium | patched (root cause shared with 16): the build stamps nothing per commit (`vite.config.ts` defines only `__DEBUG__`, and `public/` holds only `_headers`), so a docs-only merge reaches the prune at once, possibly before Cloudflare names the new deployment. The script keeps the canonical ID from its first project read and deletes nothing when the re-read names the same one. Test: "deletes nothing when Cloudflare still names the deployment from before this run", which fails without the guard. Graded medium, not low: if Cloudflare promoted the new deployment mid-prune and allowed its deletion, the site would go down; that is unverified |
| 2 | Blind Hunter | Node's default fetch from a datacenter address may get a Bot Fight Mode challenge, not the injected page | false | The sandbox fetch above got HTTP 200 with the injected `/cdn-cgi/` script, which is what the test simulates. Rejected |
| 3 | Blind Hunter | The failure table has no row for the custom domain's own failures (a 403 challenge, 52x, TLS, DNS) | low | patched (root cause shared with 22): the "is not live" row in `docs/deploy.md` maps `HTTP 403` or `503` on the custom domain to zone security settings, and `the request failed` to DNS or TLS and the domain's status under Custom domains |
| 4 | Blind Hunter | `cloudflareinsights.com` in `ZONE_SCRIPT` is never tested | low | patched with 27 |
| 5 | Blind Hunter | The third criterion says `leaks()` runs in every new test; six new tests lacked it | low | patched: `leaks()` added to the six, so the criterion holds |
| 6 | Blind Hunter | The "Live check fails" matrix row says "no re-read", and no test asserts it | low | patched: "fails the live check when the site keeps serving %s" asserts one project read (an added assertion on an existing test, listed in the PR). A mutation that re-reads the project on failure fails 9 tests |
| 7 | Blind Hunter | Architecture V12 says the live check confirms the custom domain's HTTP-to-HTTPS 301, which it never fetches | low | patched (root cause shared with 21): V12 says the 301 was checked by hand on 2026-12-30 and nothing repeats it. Automating it is in `deferred-work.md`, `owner: owner decision` |
| 8 | Blind Hunter | The 20-minute job budget leaves out the prune and the steps before the script | low | rejected: 10.5 minutes is the failing case, where the prune never runs. A passing run spends about 3 to 4 minutes before the check, and the prune makes 3 or 4 API calls. A failed read or list stops the prune at the first timeout, so only DELETE timeouts (30 s each) add up: it would take 11 or more after a last-try pass. A kill there leaves the site live and the rest for the next deploy |
| 9 | Blind Hunter | A delete that fails on the network is never tested | low | patched with 26 |
| 10 | Blind Hunter | The new decisions are not in the GDD decision log | low | patched: D55 (the owner's request, Settled) and D56 (the recommendations, [ASSUMPTION] accepted by standing instruction) |
| 11 | Blind Hunter | `docs/release-checklist.md` still asks for the previous release as if the dashboard kept it | low | patched: the field asks for the commit and the URL of its deploy run, and notes GitHub's 30-day re-run limit |
| 12 | Blind Hunter | The acceptance criteria cite no ASVS IDs | low | rejected: the fix edits this build's spec. The PR lists them: AC1, 3.4.1, 3.4.3, 3.4.4, 3.4.5 and 3.4.6 (the headers checked on both addresses) and 12.2.1 (HTTPS only); AC2, none; AC3, 13.3.1 and 16.2.5 |
| 13 | Blind Hunter | The architecture and `docs/deploy.md` list different zone settings | low | patched: architecture §18 points to the list in `docs/deploy.md` instead of repeating part of it |
| 14 | Blind Hunter | The Review Triage Log is empty | false | This step writes it, and the independent `bmad-code-review` pass is recorded here before the PR is marked ready. Rejected |
| 15 | Blind Hunter | Recovering from a partial delete failure needs a whole redeploy | false | The failure row in `docs/deploy.md` already offers deleting the rest under Deployments in the dashboard, with no redeploy. A prune-only mode would add an entry point for a rare case. Rejected |
| 16 | Edge Case Hunter | `canonical_deployment` can be stale, so the deployment just uploaded is deleted | medium | patched with 1 |
| 17 | Edge Case Hunter | Without `total_pages`, a page that repeats earlier IDs while later pages exist ends the paging early, leaving deployments and exiting 0 | low | rejected: Cloudflare documents `total_pages` in `result_info`, so this is the fallback branch; it needs a whole page repeated mid-list, and the leftovers go at the next deploy. A `total_count` cross-check would add a branch |
| 18 | Edge Case Hunter | Without `total_pages`, an error for the page past the end turns every prune red | low | rejected: the same fallback, and the outcome is a red run that deletes nothing, which the failure table names |
| 19 | Edge Case Hunter | A DELETE that answers 404 (already gone) or 429 (rate limited) counts as a failure | low | rejected: only this job deletes, inside `deploy.yaml`'s concurrency group, so a 404 needs someone deleting in the dashboard during the run; a prune makes a handful of requests, far below Cloudflare's API rate limit. The outcome is a red run that says the site is live |
| 20 | Edge Case Hunter | A Cloudflare delete error could echo a deployment ID or hash address into the log | low | rejected: neither is a secret (wrangler prints each hash address when it deploys), the redactor still removes the token, account and email addresses, and whether Cloudflare echoes an ID is unknown. Filtering would add a redaction rule |
| 21 | Edge Case Hunter | V12 says the 301 is checked, but the live check fetches only HTTPS | low | patched with 7 |
| 22 | Edge Case Hunter | A Bot Fight Mode or WAF challenge (403 or 503 with `cf-mitigated`) gets a generic HTTP message | low | patched with 3, in the failure table rather than a new branch |
| 23 | Edge Case Hunter | After a slow live check, a slow API can push the prune past the 20-minute job limit | low | rejected, as 8 |
| 24 | Edge Case Hunter | Fetch follows redirects, so an address that redirects elsewhere could pass | low | rejected: neither address redirects (the sandbox fetch saw `redirected: false`), and a redirect that ends on this build's page with every header is what a browser follows too, so players get what was checked. A redirect check would add a branch |
| 25 | Verification Gap | The `MAX_PAGES` test passes without the cap | low | patched: it asserts the "runs past 50 pages" message and exactly 50 list requests; removing the cap fails it |
| 26 | Verification Gap | No test covers a DELETE network error | low | patched: "reports a delete that %s, after trying the rest" covers HTTP 500 and a network error; removing the `gone.problem` branch fails it |
| 27 | Verification Gap | `cloudflareinsights.com` in `ZONE_SCRIPT` is untested | low | patched: "names the custom domain when Cloudflare adds %s to its page" covers the Web Analytics beacon; dropping it from `ZONE_SCRIPT` fails it |
| 28 | Verification Gap | No test makes both addresses fail | low | patched: "fails the live check at both addresses, naming each"; printing only the first failing address fails it |

**Independent review (`bmad-code-review`, 2026-12-30, on `59b8b39..897acdc`, a 68,174-byte diff, with this spec and `security.md`).** Layers that ran, as independent subagents at the session's model: Blind Hunter, Edge Case Hunter, Verification Gap and Acceptance Auditor. **Acceptance Auditor verdict:** the code meets the frozen intent, the Always and Never rules and all ten matrix rows; its findings concern the PR description, how tests map to claims, and the docs, none above medium. No layer failed. There were 29 findings, merged into 23 entries by shared root cause. 15 were patched (13 in code, tests and docs; 2 in the PR description) and 8 rejected. None was deferred, none went back to the spec (no loopback), and none needed a decision.

| # | Layer | Finding | Verdict | Disposition |
|---|---|---|---|---|
| I1 | Verification Gap | The prune's project re-read can fail on the network, and no test covers it. Dropping that branch turns the message into `stopped: Cannot read properties of undefined` | low | patched: case "the second project read fails on the network"; dropping the branch fails it |
| I2 | Verification Gap (other findings) | `ZONE_SCRIPT` also applies on `pages.dev`, where the beacon comes from the project's Web Analytics, yet the message and failure row named only a zone setting. Before this change, that case pointed to the project setting | low | patched: the message names both sources, and the failure row names each by address. "points to the project setting when the pages.dev page carries the Web Analytics beacon" fails on the old message |
| I3 | Acceptance Auditor | The PR description has none of the items the spec says "the PR lists": Spec Change Log entries 1 and 2, the changed test setup, the ASVS IDs, `SCHEMA_VERSION`, follow-ups, and the hand-checked 301 with file:line evidence (`security.md`) | low | patched: the PR description is written from the template before the PR is marked ready, with each item |
| I4 | Acceptance Auditor | The acceptance criteria cite no ASVS IDs, and build row 12's reason (the spec is frozen) is wrong, because the criteria sit outside the frozen block | low | rejected: the fix edits the spec under review, and the review rejects that whether or not the part is frozen. The PR lists the IDs |
| I5 | Acceptance Auditor | Only `OLD[0]` is asserted absent from the log. A Cloudflare delete error could echo an ID | low | patched (the test half): `ids()` asserts that no deployment ID appears in the success and delete-failure logs. A mutation logging the live ID fails 1 test; one logging a failed ID fails 2. The echo half is rejected as in build row 20: whether Cloudflare echoes an ID is unknown, an ID is not a secret, and filtering would add a redaction rule |
| I6 | Acceptance Auditor | The Implementation Notes say "passes on wrangler's exit status" asserts no list request, but it asserts only no DELETE | low | patched: the test now asserts no list request, one project read and no custom-domain fetch. A list request after wrangler fails fails it |
| I7 | Acceptance Auditor | Architecture §18 says rollback is "not the dashboard's Rollback", while `docs/deploy.md` uses the dashboard after a failed live check | low | patched: §18 says the dashboard's Rollback has an earlier build only after a deploy whose live check failed |
| I8 | Acceptance Auditor | Without a page count, a list that ignores `page` and returns a cut-short page passes as complete, and nothing in the Spec Change Log records this against the frozen "whole list" rule | low | rejected, as in build row 17: it needs Cloudflare to drop its documented `total_pages`, and a fix adds a branch. A Spec Change Log entry would edit the spec under review |
| I9 | Acceptance Auditor | The test AC1 cites does not check that the log names both live addresses | low | patched with I20 |
| I10 | Acceptance Auditor | Same as I2 | low | patched with I2 |
| I11 | Edge Case Hunter | Same as I2 | low | patched with I2 |
| I12 | Edge Case Hunter | When the first read of an existing project has no canonical deployment, the earlier-canonical guard is skipped silently | false | With no canonical before the run, any canonical the re-read names appeared during the run, which a concurrency group keeps to this run's upload; with none at all, `keep()` stops the prune. Rejected |
| I13 | Edge Case Hunter | A project recreated by the deploy has no custom domain, so that first deploy fails on it, while the "creates the project" test passes | low | patched in docs: the "is connected to Git" row says that run fails on the custom domain, and to add the domain and re-run. The red run is the correct, loud outcome, so the script is unchanged |
| I14 | Edge Case Hunter | With no `total_pages`, a list exactly 50 pages long is reported as running past 50 | low | rejected: it needs about 1,250 deployments with no page count, the outcome is a red run that deletes nothing, and a fix adds a branch |
| I15 | Edge Case Hunter | The zone's HSTS, or a managed transform, can change a header on the custom domain, and the failure row points only to the project's Web Analytics | low | patched (root cause shared with I27): the zone settings list adds the zone's HSTS and HTML caching, and the "is not live" row maps a wrong page or header on the custom domain to that list |
| I16 | Edge Case Hunter | Same as I6 | low | patched with I6 |
| I17 | Edge Case Hunter | The rewrite dropped the warning to use a subdomain, not an apex, which matters for HSTS `includeSubDomains` | low | patched: restored in "To change the address" |
| I18 | Blind Hunter | Bot Fight Mode is still on: the custom domain still carries `/cdn-cgi/challenge-platform/scripts/jsd/main.js`, so the first deploy after merging goes red. Turning it off affects every site in the zone | medium | patched in the PR description: turning Bot Fight Mode off is listed as an owner step before the next deploy is approved, with the zone-wide trade-off stated, and the hand-off to the owner says the same. D56 stays an [ASSUMPTION] for the owner to confirm |
| I19 | Blind Hunter | The prune never proves the canonical deployment is this run's: a dashboard upload or Rollback during the run also changes it, and with no earlier canonical the guard is off | low | rejected: it needs someone acting in the dashboard during an approved run, the site then serves what they chose, and a proof needs a commit-hash parameter and a branch. The no-earlier-canonical half is false, as in I12 |
| I20 | Blind Hunter | AC1 cites "deletes every deployment but the live one", which does not check that the log names both addresses | low | patched: the test asserts the `live at https://… and https://… with this build` line. A log naming one address fails 2 tests |
| I21 | Blind Hunter | The project is re-read once, with no wait, so a slow promotion on a docs-only merge turns the run red | low | rejected: wrangler exits after it sees its deployment succeed, or after about 31 s; the outcome is a red run that deletes nothing and says to re-run; and a retry loop adds a branch. If such red runs appear, a bounded re-read is the follow-up |
| I22 | Blind Hunter | The "no deployment was deleted" row says the new build is live, but when Cloudflare still names the old deployment the new one may have failed at Cloudflare | low | patched: the row says to check the newest deployment's status under Deployments before re-running |
| I23 | Blind Hunter | Same as I2 | low | patched with I2 |
| I24 | Blind Hunter | A page both stale and injected is reported only as injected | low | rejected: the owner meets the second reason on the re-run, and telling the two apart needs a stripped comparison |
| I25 | Blind Hunter | A failure on page 2 or later of the deployment list is untested. A mutation that treats it as the end of the list deletes page 1's deployments, and every test passes | low | patched: cases "a later page of the list is refused" and "… fails on the network"; that mutation fails 2 tests |
| I26 | Blind Hunter | The Review Triage Log lacks the independent review while the spec says `done`, and its patches would land after the status commit | low | patched: this block. The unpushed status commit `897acdc` was dropped and made again after the patch commit, so it is the branch's last |
| I27 | Blind Hunter | The zone settings list leaves out the zone's HSTS and Cache or Page Rules that cache HTML | low | patched with I15 |
| I28 | Blind Hunter | The spec names no PRD goal or FR, and `feat:` sits on an `agent/fix/` branch | low | rejected: the fix edits the spec under review. The PR names what it serves: PRD open question 13, the playtest goal, and the security NFR (V12) |
| I29 | Blind Hunter | A deployment that failed its live check stays reachable, and the intro says no older build stays reachable | low | patched: the intro says a failed deploy deletes nothing, and the next one that passes deletes them |

## Design Notes

The deployment list's order and `per_page` limit are not documented, and wrangler reads only one page. The script therefore collects every page by `page=N` before deleting, de-duplicates by ID, and stops at `total_pages` when Cloudflare gives it. Otherwise it stops at an empty page, or a page with no new IDs. It is capped at 50 pages, and a run that reaches the cap deletes nothing.

Worst case for the live check: 25 × (10 s + 10 s + 5 s), about 10.5 minutes when neither address answers. That still fits `deploy.yaml`'s 20-minute limit.

## Verification

**Commands:**
- `npx vitest run tests/make/deploy-pages.test.ts`: expected all pass.
- `scripts/toolchain-check.sh && make lint unit`: expected all pass.
