---
title: 'Story 10.8: Performance and bundle gates'
type: 'feature'
created: '2026-12-27'
baseline_commit: '7703082038ab4c725367b324a743e0e74e5c9a2c'
status: 'in-progress'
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
- [ ] Failing tests first, own `test:` commit (frame maths, bundle gate, serve, catch-up)
- [ ] `tests/perf/*`, `playwright.perf.config.ts`, `package.json` `perf` -- the run and its maths
- [ ] `scripts/check-release-bundle.mjs`, `scripts/bundle-budget.json` -- the size gate in `make lint`
- [ ] `tests/e2e/catch-up.spec.ts` -- the browser catch-up case
- [ ] Run `npm run perf` once in full; record the numbers
- [ ] `deferred-work.md` (two entries owned by this story), architecture 7.4, this spec

**Acceptance Criteria (test that checks each):**
- AC 1, 4x CPU, Slow 4G, 10 minutes, at least 95% of frames within 20 ms, first load within 3 s -> `tests/perf/perf.spec.ts` (the run) and `tests/perf/frame-stats.test.ts` (the verdict maths).
- AC 2, `make lint` fails over the limit -> `tests/make/release-bundle.test.ts` (under, over, tiny budget, bad budget, shipped limit is 150,000) and the lint run itself.
- AC 3, 8 hour catch-up in the browser -> `tests/e2e/catch-up.spec.ts`; core cost `src/sim/offline-benchmark.test.ts`.
- AC 4, iPhone SE checklist -> the PR, unticked (owner-to-confirm).
- ASVS 13.4.2, 15.2.3 -> the run asserts the served build has no debug markers and no probe (`perf.spec.ts`), `check-release-bundle.mjs` on `dist-perf`; the server serves only that folder (`tests/perf/serve.test.ts`).

## Implementation Notes

## Spec Change Log

## Review Triage Log
