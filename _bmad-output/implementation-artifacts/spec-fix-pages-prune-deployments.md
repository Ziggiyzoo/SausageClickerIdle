---
title: 'Delete old Pages deployments and check the custom domain'
type: 'feature'
created: '2026-12-30'
status: 'in-progress'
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
- `okRoutes` gains the custom-domain, list and delete routes, and its project reply gains `canonical_deployment`.
- "creates the project": the project route becomes `[404, project()]`, the call list grows from 4 entries to 8, and the auth assertion now covers every API call.
- "fails the live check" and "passes on wrangler's exit status" also assert no list and no DELETE.

**Docs:**
- `docs/deploy.md`: the intro, Custom domain (Bot Fight Mode found on 2026-12-30), How a deploy runs, Rollback (re-run or revert), the failure table (three new rows) and the re-run note.
- `game-architecture.md`: §18 Hosting and V12.

**Checks:** `make lint unit` passed, 184 files and 4,333 tests.

**Left out of scope**, for the PR's follow-ups:
- `docs/deploy.md` step 3 and architecture §18 `dependabot.yml` still say the owner must add the `/deploy` entry. The owner added it in a5692ba.
- That makes the wrangler auto-merge entry in deferred-work (owner decision) live now.

## Spec Change Log

- 2026-12-30, build (naming only, no change in behaviour). The frozen matrix calls the no-canonical, not-listed, bad-ID and list-failure rows "deletes nothing when it cannot tell which deployment is live" / "same `it.each`", with the message "none was deleted". The build covers all of them in one `it.each`, "deletes nothing when %s", with seven cases: no canonical, canonical not listed, bad ID, not a list, refused, network error, and a failed second project read. The message reads "the site is live, but …; no deployment was deleted." The behaviour matches each row. The PR lists this for the owner to confirm. KEEP: the "the site is live, but" prefix, which tells the owner the build is up.

## Review Triage Log

## Design Notes

The deployment list's order and `per_page` limit are not documented, and wrangler reads only one page. The script therefore collects every page by `page=N` before deleting, de-duplicates by ID, and stops at `total_pages` when Cloudflare gives it. Otherwise it stops at an empty page, or a page with no new IDs. It is capped at 50 pages, and a run that reaches the cap deletes nothing.

Worst case for the live check: 25 × (10 s + 10 s + 5 s), about 10.5 minutes when neither address answers. That still fits `deploy.yaml`'s 20-minute limit.

## Verification

**Commands:**
- `npx vitest run tests/make/deploy-pages.test.ts`: expected all pass.
- `scripts/toolchain-check.sh && make lint unit`: expected all pass.
