---
title: 'Story 10.8: Performance and bundle gates'
type: 'feature'
created: '2026-12-27'
baseline_commit: '7703082038ab4c725367b324a743e0e74e5c9a2c'
status: 'review'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/standards/testing.md'
  - '{project-root}/docs/standards/security.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Architecture 7.4 and GDD D14 set the targets (60 fps over 10 minutes of active play, first load under 3 s, an 8 hour catch-up under 1 s, a web bundle under 150 kB gzip) but nothing measures the first, third or fourth in a browser and nothing stops the bundle growing past the limit. The owner's phone check has no checklist. Serves NFR1, NFR2, NFR3. ASVS 13.4.2 and 15.2.3.

**Approach:** A separate Playwright run (`npm run perf`, not in `test:e2e` or per-PR CI) plays the production build for 10 minutes under 4x CPU throttle and the Chrome "Slow 4G" profile, samples `requestAnimationFrame` intervals and writes a report; its pass/fail maths is a unit-tested module. `make lint` gains a gzip size gate beside the release-bundle scan. An e2e case boots a save that was left 8 hours ago under a faked clock. The iPhone SE checklist goes in the PR, unticked.

## Boundaries & Constraints

**Always:** No balance constant moves and the golden report does not change (OD2). `SCHEMA_VERSION` stays 4: no payload field, cap or band changes. No new dependency (Node `zlib`, existing Playwright). The run measures the production build (`vite build`, mode `production`), never the e2e build, and is served gzip-compressed, as the host serves it. The limit is config (`scripts/bundle-budget.json`), 150 kB read as 150,000 bytes. A threshold is never loosened to pass: a failure is reported with its numbers. The proposed scheduled workflow is a complete YAML in the PR, not a file in `.github/workflows/`.

**Never:** Edit `.github/workflows/`; tick the iPhone SE checklist (OD4); refactor the test suites for speed; scope the mini-game redraw before it is measured; fold in Story 10.9.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Frames pass | 95% or more of intervals at 20 ms or less | pass, share and p95 in the report | N/A |
| Frames fail | under 95% at 20 ms or less (20.0 counts as inside) | fail, exit non-zero | the report still names the numbers |
| No frames | no intervals, or a stalled sampler | fail, not a pass of nothing | N/A |
| First load | cold context, Slow 4G, 4x CPU | complete (page `load` and the Click Grill Master button in the DOM) within 3,000 ms | over 3,000 ms fails |
| Bundle under limit | JS and CSS gzip sum at or below the limit | `make lint` passes, prints the size | N/A |
| Bundle over limit | the sum above the limit | `make lint` fails, naming each file's gzip size and the limit | a missing or malformed budget file fails |
| 8 hour catch-up | save last seen 8 h ago, fixed clock, browser boot | Welcome back dialog shown within 1,000 ms of page start | over 1,000 ms fails |

</frozen-after-approval>

## Code Map

- `scripts/check-release-bundle.mjs` -- the production-build scan `make lint` runs (and `integration.mjs` runs on `dist`); gains the gzip size gate and a `--budget <file>` option for fixtures. `scripts/lint.mjs`, `tests/make/targets.test.ts` shims are unchanged.
- `scripts/bundle-budget.json` -- new: the limit.
- `tests/make/release-bundle.test.ts` -- cases added for both gate paths.
- `tests/perf/frame-stats.ts`, `.test.ts` -- new: interval maths, thresholds, report text (unit-tested; vitest `include` gains `tests/perf`).
- `tests/perf/serve.ts` -- new: gzip static server for `dist-perf` (path traversal refused).
- `tests/perf/driver.ts` -- new: the in-page active player (clicks, buys, Move on, dialogs, Sausage Catch keys).
- `tests/perf/perf.spec.ts`, `playwright.perf.config.ts` -- new: cold loads and the session; writes `reports/perf.json` and `reports/perf.md`.
- `tests/e2e/catch-up.spec.ts` -- new: the 8 hour case (fixed clock as in `welcome-back.spec.ts`).
- `src/sim/offline-benchmark.test.ts` -- the core's 8 h settle under 1 s (Story 6.1); not changed.
- `src/app/offline-offers-controller.ts` -- the once-a-second wait redraw (deferred entry); read, changed only if the run shows a cost.

## Tasks & Acceptance

**Execution:**
- [x] Failing tests first, own `test:` commit (frame maths, bundle gate, serve, catch-up)
- [x] `tests/perf/*`, `playwright.perf.config.ts`, `package.json` `perf` -- the run and its maths
- [x] `scripts/check-release-bundle.mjs`, `scripts/bundle-budget.json` -- the size gate in `make lint`
- [x] `tests/e2e/catch-up.spec.ts` -- the browser catch-up case
- [x] Run `npm run perf` once in full; record the numbers
- [x] `deferred-work.md` (two entries owned by this story), architecture 7.4, this spec

**Acceptance Criteria (test that checks each):**
- AC 1, 4x CPU, Slow 4G, 10 minutes, at least 95% of frames within 20 ms, first load within 3 s -> `tests/perf/perf.spec.ts` (the run) and `tests/perf/frame-stats.test.ts` (the verdict maths).
- AC 2, `make lint` fails over the limit -> `tests/make/release-bundle.test.ts` (under, over, tiny budget, bad budget, shipped limit is 150,000) and the lint run itself.
- AC 3, 8 hour catch-up in the browser -> `tests/e2e/catch-up.spec.ts`; core cost `src/sim/offline-benchmark.test.ts`.
- AC 4, iPhone SE checklist -> the PR, unticked (owner-to-confirm).
- ASVS 13.4.2, 15.2.3 -> the run asserts the served build has no debug markers and no probe (`perf.spec.ts`), `check-release-bundle.mjs` on `dist-perf`; the server serves only that folder (`tests/perf/serve.test.ts`).

## Implementation Notes

**SCHEMA_VERSION: no bump.** Nothing in a save changes (no field, cap, `maxLevel`, band or location), `sc:settings` stays at version 2, no file under `src/data` changes and the golden report is untouched (OD2). No new dependency: Node's `zlib` for the size, the Playwright already installed for the run, and a Node server of about 100 lines for the compressed host (alternatives: `size-limit` for the gate, `vite-plugin-compression` or `sirv` with a compress option for the host; both rejected because the need is small and a dependency is the owner's to approve). No workflow change in this PR; the scheduled job is proposed in the PR under "Workflow changes needed" (OD5, OD8).

**What the criteria were read as (owner to confirm, OD10).**
1. "A 10-minute active session plays": an in-page driver that works the screen's own controls, not a hook: Grill Master ten times a second, the dearest affordable purchase each second, Move on, a customer's free reward or its Sausage Catch offer, the welcome-back offer once, arrow keys and Space in Sausage Catch, a look at another tab every 30 s. The save the session starts from is a mid-game save that was left 2 hours ago, so a welcome-back offer and Sausage Catch are in the run. A player who plays differently (for example one who never opens a tab) is not measured.
2. "At least 95% are 20 ms or less": the share of `requestAnimationFrame` intervals, 20.0 ms counting as inside, with a floor of 30 sampled frames per second of the session so a page that stops drawing cannot pass on one long interval. The 30 is mine (half of 60) and the documents do not say it. The floor counts frames; it does not bound the time the slow intervals take (a run of 18,900 frames with 900 of a third of a second passes both rules with about half the session slow, pinned in `frame-stats.test.ts`), so the report gives `slowTimeShare` and the slowest interval and judges neither. The other conditions that fail the run, all in `judgeSession`: the page was hidden at any moment while sampling, the frame buffer overflowed, the driver's clicks and keys came to under half the session's 100 ms ticks, its idle ticks were over a tenth, and (full run only) it bought nothing, opened no tab or never opened Sausage Catch. A load quicker than the throttle's own latency fails too: the throttle did not apply.
3. "First load completes": the page's `load` event has finished and the Click Grill Master button is in the DOM, measured in the page from the start of navigation. Three cold loads (a new browser context each, no cache, the server sends `no-store`), and the worst must be within 3,000 ms; the session's own load is reported as a fourth, also judged.
4. "Slow 4G": the DevTools preset, 1.6 Mbps down and 0.75 Mbps up each at 90%, 150 ms x 3.75 latency (devtools-frontend `NetworkManager.ts`, `Slow4GConditions`, the preset called "Fast 3G" until May 2024). The CPU rate is 4.
5. "The bundle": every `.js`, `.mjs` and `.css` file in the production build, each gzipped at level 9, added up; the page, images and source maps are not counted. 150 kB is read as 150,000 bytes. Other readings (a single entry chunk; 150 x 1024) move the limit by 2% and are a one-line change in `scripts/bundle-budget.json`.
6. "The catch-up target": under 1 s (D14, architecture 7.4). The browser case measures from the start of navigation to the Welcome back dialog being drawn, so it includes the page load; it is therefore stricter than the settle alone. The case runs in every pull request (unthrottled) and in `npm run perf` under 4x CPU.
7. The driver's purchase is the last affordable Buy button in the page's order (not the dearest). The perf host compresses with gzip, not brotli. A real host that sends brotli sends less, so the first-load figure is conservative.

**ASVS.** 13.4.2 (debug modes disabled in production) and 15.2.3 (production holds only what the application needs): the run measures the production build, and `perf.spec.ts` asserts it has no `__sausageProbe`, no "DEBUG BUILD" strip and no debug panel, and the web server command runs `scripts/check-release-bundle.mjs dist-perf` (the debug and test-game markers and the size) before serving. The perf server serves only `dist-perf/` and refuses anything that climbs out of it (`tests/perf/serve.test.ts`, seven traversal forms, a symlink out of the folder and a NUL byte). The performance scripts live under `tests/` and `scripts/`, never in the shipped bundle (the size gate and the marker scan prove that). The phone check has no ASVS item.

**Failure paths (docs/standards/failure-paths.md).** Not applicable to the core, runtime, adapters or subscribers: no file under `src/` changes. The new scripts' bad input is tested: a missing, unreadable, non-JSON, zero, negative, non-finite or string budget fails `check-release-bundle.mjs` (`tests/make/release-bundle.test.ts`); `--budget` with no file fails; a non-finite or negative frame interval or timestamp throws (`frame-stats.test.ts`); a `PERF_SESSION_SECONDS` below 10 or not a number stops the config; a missing report is never read as a pass, because `scripts/perf.mjs` deletes the last one first (`tests/make/perf.test.ts`) and a run that stops early still writes a failing report.

**Results of the full run (2026-12-27, `npm run perf`, Chromium 161 headless, 375 x 667 at 2x, 4x CPU, Slow 4G, the sandbox's 5-core VM with nothing else running; it is not a phone). `reports/` is not committed, so the figures are copied here.** Final run, after the independent-review patches: PASS. 35,783 frames, 99.9% at 20 ms or less over the whole session (100.0% while Sausage Catch was open: 3,601 frames, max 16.8 ms), p50 16.7, p95 16.7, p99 16.8, max 1,700 ms, 4 intervals over 50 ms, 0.6% of the time in intervals over 20 ms. First loads 1,787, 1,685, 1,704 and 1,692 ms (worst 1,787 against 3,000; all above the 562.5 ms throttle latency floor). 8 hour catch-up under 4x CPU 182 ms against 1,000. Bundle 71,985 bytes of gzip against 150,000 (48%). The driver ran 5,965 of 6,000 ticks (5,361 clicks, 412 purchases, 600 Sausage Catch keys over two openings, 2 free rewards, 19 tab looks, no Move on, 0 idle ticks), the page stayed visible and no frame was dropped. Long tasks of 50 ms or more: 5, the longest 1,342 ms, four of them (455 to 1,342 ms) in a cluster at 81.4 to 84.6 s that gave the 1,700 ms worst frame. Earlier, before the patches, a run passed with 99.8%, max 783 ms and 6 intervals over 50 ms, with stalls near purchases elsewhere; the stalls move from run to run and are unattributed (`owner decision` entry in `deferred-work.md`). Earlier disturbed and stopped runs are not counted. The control: at 25x CPU the run failed (90.0% of frames, 3,248 ms load, 1,200 ms catch-up).

**Mutation checks** (each on a committed tree under `.orchestrator/mutation.lock`, restored with `git checkout` and `git diff --exit-code`): killed: the size gate `>` as `>=` (the exact-limit case), the size gate no longer failing the exit (5 cases), a zero limit allowed (2 cases), the traversal guard removed from `serve.ts` (2 cases), `FRAME_SHARE` 0.9, `<` for `<=` at 20 ms, `reportPasses` ignoring the catch-up (2), `worstFrames` ascending, `perf.mjs` keeping a stale report, the core settle slowed by 1.5 s (`catch-up.spec.ts` fails on its 1,000 ms bound), and the throttle at 25x (the run exits 1: 90.0% of frames, loads 3,248 ms, catch-up 1,200 ms). One equivalent mutant survived: removing `typeof limit !== 'number'` from the budget check (a string fails `Number.isFinite` anyway). The new tests for `worstFrames`, `reportPasses` and the budget cases were written after the code they check, not red first; the mutants above show each can fail.

**Mutation checks of the review patches** (resolve and fix pass, each on the committed tree under `.orchestrator/mutation.lock`, restored and `git diff --exit-code` clean): all killed by one case each: `.cjs` dropped from the sized list, `count >= wanted` as `>`, `no-store` as `max-age=3600`, `perf.mjs` exiting 0, the window split exclusive at `from` and at `to`, `gap < 0` as `< -1`, the buys, throttle-latency, hidden-page and overflow checks of `judgeSession` and `judgeLoads` removed, `judgeCatchUp` `<=` as `<`, the `realpathSync` guard removed from `serve.ts`, the inline script and style failure removed from the gate (4 cases), and `npx --no-install` as `npx`. Not mutation-checked, only run: the in-page changes in `tests/perf/driver.ts` and `tests/e2e/support/absence.ts` (the next-frame stamp, the enabled-button click count, the `overflowed` and `everHidden` flags), which exist only in a browser; the full run and the e2e case exercise them.

**Test time (local, this VM).** `make lint unit` 168 s (budget 120 s; the unit suite alone 146 s, 181 files, 4,207 tests; Story 10.7 measured 3 m 09 s, so no increase shows, though the runs differ in machine load; the new files are `tests/perf` at about 0.3 s, `perf.test.ts` at 0.5 s and one real production build in `release-bundle.test.ts` at about 3 s). `npm run test:e2e` 546 passed in 5.4 minutes (326 s; budget 90 s; the added `catch-up.spec.ts` runs in two projects and takes under 1 s each). `make integration` exit 0 in 344 s (5 m 44 s; budget 120 s): build, bundle scan, smoke, the e2e suite, the harness and the compare against the golden report, every metric change 0 (OD2). `npm run perf` 12 minutes in all (10 minute session, three cold loads, the catch-up, the build). The test-suite budgets are not this story's criterion and nothing was refactored for them.

**iPhone SE (3rd generation), Safari: owner checklist (Story 10.8 AC 4; OD4, never ticked by an agent).** Use the Phase 1 release build as the owner would deploy it (the deployed site, or `npm run build && npm run preview -- --host` on the same network).

- [ ] Cold load on mobile data (Wi-Fi off, Safari private tab so nothing is cached): the Click Grill Master button is usable in 3 s or less. Time it with a stopwatch from pressing Go. Note the figure: ______ s.
- [ ] 10-minute active session: keep clicking Grill Master, buy equipment and play Sausage Catch when offered. The motion looks smooth throughout (no visible stutter). If you can, use Safari's Web Inspector from a Mac (Timelines, Frames) and note the share of frames at 20 ms or less: ______ %.
- [ ] Recalibrate the proxy throttle: compare this phone's result with the table in the PR (proxy: Chromium, 4x CPU, Slow 4G, 99.9% of frames at 20 ms or less over the session at the time of writing). If the phone is slower than the proxy, raise the CPU rate in `tests/perf/profile.ts` until the proxy fails where the phone does, and say so in the PR; if the phone is faster, the proxy stays. Record the rate you settle on: ______ x.
- [ ] `localStorage` saves survive a reload: buy something, wait for the autosave (30 s) or switch tab, reload the page; the game continues from the save. Repeat in a normal and a private tab and say what private mode does.
- [ ] A tab returning from the background is settled correctly: play, lock the phone or switch app for 2 minutes, return. The Welcome back dialog (or the live game) shows a sensible credit and no jump or freeze. Try a short (under 2 minutes) and a long (over 10 minutes) absence.
- [ ] Does `performance.now` advance through device sleep (architecture 7.4 and 8.3 "Decided" point 3)? Lock the phone for 5 minutes with the game open, unlock, and say whether the game treats the gap as an absence (Welcome back appears) or as nothing.
- [ ] No WebKit-only layout break at 320 CSS px: in Safari, with the page at 320 CSS px wide (iPhone SE in portrait is 375, so use Responsive Design Mode on a Mac, or Settings > Safari > Page Zoom 150% to approximate), every tab and dialog fits with no sideways scroll, nothing clipped, buttons reachable.

## Spec Change Log

Added by the Story 10.8 independent review (finding 12), 2026-12-27. The frozen block is unchanged; each line is a claim that did not hold or was not stated, with the reason.

- **Catch-up bound.** The frozen row says "over 1,000 ms fails", so exactly 1,000 passes. The build compared with `<` (in `catch-up.spec.ts` and `perf.spec.ts`), so exactly 1,000 failed, and the first-load check was inclusive. Corrected: `judgeCatchUp` in `tests/perf/frame-stats.ts` (inclusive, boundary test at 1,000 and 1,000.001) is used by both. The frozen claim stands; the build had deviated from it.
- **Frame floor.** The frozen "No frames, or a stalled sampler" row does not name the floor of 30 frames per second of the session. It is an addition of the build (owner to confirm, item 2 above); its comment had claimed it bounds the time share, which it does not (see item 2).
- **Serve test, red commit 9c0d42b to now.** The first fixture `"x".repeat(500)` could not gzip below 40 bytes, so the compression case was moved before it passed: fixture 500 to 2,000 characters, bound `body.length < 40` to `< 200` (a 2,000 character script gzips to about 40 to 60 bytes; 200 still fails an uncompressed body).
- **Spec text.** "five traversal forms" was seven in the test, and the server "60-line" is about 100 lines: corrected in Implementation Notes (not frozen).

## Review Triage Log

**Correction to the build review, row 11 (independent finding 2).** The row says `.cjs` and case were "patched ... (`release-bundle.test.ts`)". They were not tested: both fixtures held one script, so the script stopped at "no built scripts" before the size gate and dropping `.cjs` from the sized list survived. Now each fixture has a small `.js` beside it and the case asserts the size message and the file name; a `.cjs`-only build is a built bundle. The row's "inline script and style cannot exist under the CSP" is replaced by a gate: `check-release-bundle.mjs` fails on an inline `<script>` (no `src`) or a `<style>` in any page.

**Independent review (`bmad-code-review`) of PR #115 at fd1ed80, 2026-12-27.** Layers that ran: Blind Hunter (14 findings), Edge Case Hunter (21), Verification Gap (5 and more) and Acceptance Auditor (verdict MET WITH FINDINGS: AC 1 to 3 met with caveats, AC 4 owner-to-confirm under OD4, ASVS mapping honest), all on Sonnet at high effort. Not solo. The reviewer also launched one extra Haiku "wait" placeholder agent that made no tool calls (a slip, no effect on the findings). The reviewer ran 23 mutants (21 valid): 14 killed and these survived: `.cjs` dropped, `count >= wanted` as `>`, `no-store` as `max-age`, `perf.mjs` exiting 0, gzip level 9 as 1, the window split's exclusive bound, `gap < 0` as `< -1`. Verdicts below are the resolve and fix agent's.

| # | Finding | Disposition |
|---|---|---|
| 1 | spec `status` was `done` while sprint-status said `review` | patched: `review`; the status commit sets both `done` |
| 2 | the `.cjs` and upper-case test never reached the size gate | patched: see the correction above; mutant `.cjs` dropped now killed |
| 3 | catch-up bound `<` against a frozen "over 1,000 ms fails" | patched: `judgeCatchUp`, boundary tests, `<=` in both specs, `shownAt > 0` in the perf case; Spec Change Log |
| 4 | buys, tab switches, Sausage Catch opens never asserted; a disabled click counted | patched: `judgeSession` (full run), the grill click counts only when enabled |
| 5 | nothing proved the network throttle applied | patched: `judgeLoads` fails a load under the 562.5 ms latency |
| 6 | visibility read only at the end | patched: the driver records any hidden moment while sampling; `judgeSession` |
| 7 | the floor does not bound the time share (and Q1) | patched: comment and spec reworded, test pins it; the fail conditions are in testing.md, architecture 7.4 and epics.md; owner to confirm whether to judge `slowTimeShare` or the maximum |
| 8 | deploy now fails over the limit | patched in docs (architecture 7.4, testing.md); owner to confirm; no workflow edit |
| 9 | deferred-work wording contradicted the owner-decision entry | patched: wording, key figures copied into Results (`reports/` is not committed) |
| 10 | driver clicks not noted for the long-task report | patched: `note()` on the Sausage Catch and customer clicks |
| 11 | "99.9% of frames" was the Sausage Catch subset | patched: "99.8% over the session (99.9% while Sausage Catch was open)" |
| 12 | spec said five traversal forms and a 60-line server; serve test fixture moved | patched: spec text; Spec Change Log lists before and after |
| 13 | `perf.mjs` `process.exit(0)` survived | patched: stand-in CLI exiting 3, argument hand-over, real CLI and config exist, config refuses a short session (`tests/make/perf.test.ts`); mutant killed |
| 14 | `no-store` as `max-age` survived | patched: `serve.test.ts` asserts the header on both kinds of 200; mutant killed |
| 15 | gate comment cited a proposal; symlink escape; `npx` could download | patched: inline `<script>` and `<style>` fail the gate (test); `realpathSync` check in `serve.ts` (test); `npx --no-install` (test) |
| 16 | per-test timeout against four 60 s waits | patched: the ready wait is 30 s, so four are 120 s inside the 240 s margin |
| 17 | frames past the buffer dropped silently | patched: `overflowed` flag, returned by `stop()`, fails `judgeSession` |
| 18 | observer stamped DOM insertion, not a draw, and missed text changes | patched: `characterData` observed and the stamp taken in the next `requestAnimationFrame` (driver and `absence.ts`); the in-page code is proved only by the real run and the e2e case |
| 19 | restating comments, "dearest" for "last affordable" | patched |
| 20 | real-build test reads the limit from the budget file | patched: comment points at the pin; kept |
| 21 | gzip level 9 about 1% optimistic; `.json`, `.wasm`, `.woff2`, `.svg` escape the sum | deferred: `owner decision` (immaterial at 71,985 of 150,000) |
| 22 | Move on never exercised; location change and end-of-slice draws unmeasured; driver interval cost counts as frame cost | deferred: `owner decision` |
| 23 | the epics.md "As built" paragraph | dismissed: an as-built note, not a criterion (Stories 9.2 and 10.7 precedent); it points to the spec |
| 24 | measurement-resolved entries, perf.yaml, cleanup, red-commit disclosure, Triage Log shape | dismissed: acceptable as built |

Extra boundary tests asked by the orchestrator, added: the window split's inclusive edges and the `gap < 0` step of a thousandth of a millisecond (`frame-stats.test.ts`); both mutants killed.

Questions: 1 keep the interval rule, report `slowTimeShare` and the maximum, owner to confirm a bound; 2 weekly and non-required, owner to confirm; 3 navigation start to the dialog's frame, kept (stricter); 4 150,000 bytes over every `.js`, `.mjs`, `.cjs` and `.css`, deploy failing over it is owner to confirm; 5 owner to confirm with finding 22; 6 the integration time is reported in the PR, with #114's proposed raise.

**Build's own review (bmad-build step 4), 2026-12-27.** Layers that ran, as subagents on Sonnet at high effort: Blind Hunter, Edge Case Hunter and Verification Gap. The Acceptance Auditor does not run in `bmad-build` and did not run here. Not solo. Verdicts are mine; the reviewers' severities were disregarded. Patches are in the commit after the first perf run (`fix: patch the Story 10.8 build review`).

| # | Layer | Finding | Verdict, disposition |
|---|---|---|---|
| 1 | Gap, Blind, Edge | `reportPasses` and a failing or missing catch-up result are untested; a missing result passed | medium, patched: `frame-stats.test.ts` "reportPasses" (slow catch-up fails with its figure; none fails); `reportPasses` now fails a missing catch-up |
| 2 | Gap, Blind | three of five traversal inputs never reach the server (`fetch` tidies `..`) and only `not 200` is asserted | medium, patched: `serve.test.ts` sends seven forms with a raw `http.request`; the body must not hold the outside file |
| 3 | Gap | `perf.test.ts` reads the config as text | low, patched: it imports both configs and checks `testDir` |
| 4 | Gap, Blind, Edge | UK spellings in comments (serialised, normalising) | low, patched |
| 5 | Gap, Blind, Edge | comments that restate the code | low, partly patched: `splitByWindows` and `PerfHandle` comments reduced; "nearest rank" kept (it is the percentile definition) and the `percent()` round-down reason added |
| 6 | Gap, Blind | the gzip assertion ran inside a response callback | low, patched: the raw helper returns headers and body to the test |
| 7 | Gap, Blind, Edge | the report's duration was the configured one, 0 for a failed run | low, patched: measured; a run that never reached its session says "did not finish" |
| 8 | Blind | `expectProduction` has no positive control | low, dismissed with a comment: `debug.spec.ts` and `runtime.spec.ts` assert the strip, the panel marker and `__sausageProbe` in the e2e build; the check now also runs on each cold load (Edge 16) |
| 9 | Blind | the 8 hour case is unthrottled on CI, a 1 s bound that is almost never at risk | low, dismissed: measured 82 ms against 1,000 (12 times the margin); the throttled twin is in `npm run perf`; the case never retries |
| 10 | Blind, Edge | the docs said three loads and the run judges four (the session's own is a returning player's) | medium, patched in the docs: four judged, and why |
| 11 | Blind, Edge | the gate leaves out `.cjs`, an upper-case extension, inline script and style, wasm and fonts | low, patched for `.cjs` and case (`release-bundle.test.ts`); inline script and style cannot exist under the CSP (comment); no wasm or font is in the build |
| 12 | Blind | driver rates (10 clicks a second) drift under throttle, and the report does not say | medium, patched: the report gives ticks run against ticks a 100 ms timer would give, and the run fails if the driver played under half the session |
| 13 | Blind | the session is one early-game save | medium, owner to confirm, not patched: Phase 1 is region 1 and the session buys the dearest affordable item every second, so the state grows through the run (reported under owner-to-confirm) |
| 14 | Blind, Edge | `serve.ts`: no stream error handler, the first gzip paid on the first request, a duplicate `node:fs` import | medium, patched: error handler, files compressed at start, one import |
| 15 | Blind | `AGENTS.md` does not list `npm run perf` | low, deferred as a follow-up in the PR (an agent-context file, so not edited here) |
| 16 | Blind | `release-bundle.test.ts` hard-codes 150,000 and an unexplained floor | low, patched: reads the budget and explains the floor; the extra real build is the pattern of the file's other cases and stays |
| 17 | Edge | `clicks` counted every tick, so "the driver never played" was vacuous | medium, patched: a click counts only when the button exists |
| 18 | Edge | an idle or stuck page passes the frame share | medium, patched: the run fails if clicks and keys are under half the ticks or idle ticks are over a tenth |
| 19 | Edge | the return to the Map hangs on `tick % 300` and a skipped tick leaves the page away | medium, patched: the return counts ticks from the switch |
| 20 | Edge | `judgeFrames` skips its floor for a NaN, zero or negative duration | low, patched with a test |
| 21 | Edge | the pass rule counts intervals, so a run stalled for about half its time can pass | medium, owner to confirm, partly patched: the report gives the share of time in slow intervals (`slowTimeShare`, unit-tested) and the 30 frames a second floor bounds it; not a pass rule, as the criterion counts intervals |
| 22 | Edge | the session context is left open when the run throws | low, patched |
| 23 | Edge | `MutationObserver` without `characterData` could miss the button | false: the button is inserted as an element by Preact and its text never changes before it exists |
| 24 | Edge | `querySelector` finds only the first dialog | low, patched: every dialog is checked |
| 25 | Edge | a mistyped option is taken for the folder | low, patched with a test |
| 26 | Edge | `perf.test.ts` passes on any non-zero exit | low, patched: the failure must name Playwright |
