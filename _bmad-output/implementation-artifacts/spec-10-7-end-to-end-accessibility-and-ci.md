---
title: 'Story 10.7: End-to-end, accessibility and CI'
type: 'feature'
created: '2026-12-27'
baseline_commit: '364bdaea7984814ceb624d59a8479f0497416fca'
status: 'in-progress'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/standards/testing.md'
  - '{project-root}/docs/standards/accessibility-web.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Stories 10.1 to 10.6 built the screens and most of the browser tests, but the epic's last verification gaps are open: no test plays a location to Move on without a pointer, axe scans only `.play-screen` (not the header, the tab bar or the debug panel), several failure paths have no browser test (a stopped game, a throwing re-render, a boot that is reloaded, a failed load's settings, the `reportError` hand-over in `main.ts`), the 320 px runs leave out screens, forced-colors is checked only by reading CSS, and nothing stops a source file importing a `*.testing.ts` helper. Serves AR14, NFR4, NFR11. WCAG 2.1.1, 4.1.2.

**Approach:** Map each of the epic's criteria to the test that already meets it and build only the gaps, as Playwright and lint tests: a keyboard-only journey that records pointer events, whole-page axe on every tab, the debug panel and the failure screens, the failure-path cases, the missing reflow screens and a computed-style forced-colors case, and an ESLint rule for `*.testing.ts` imports. No product code changes unless a new test finds a defect.

## Boundaries & Constraints

**Always:** No balance constant, item, region, event, franchise or target moves and the golden report does not change (OD2). `SCHEMA_VERSION` stays 4 (no payload field, cap or band changes). No workflow change: `.github/workflows/ci.yaml` already installs Chromium for Playwright (OD8). No new dependency: `@axe-core/playwright` came with Story 10.2 (OD3) and the lint rule uses `no-restricted-imports` already in `eslint.config.js` (OD7). No axe rule is disabled and nothing is excluded from a scan. No timeout is raised. A keyboard-only test uses no `page.mouse` and no `click()`, and fails if the page saw a pointer event. Faults are injected after load by replacing a built-in the failing code uses, never by a hook added to the shipped code.

**Never:** Edit `.github/workflows/`; loosen or move an existing test's bound; change `src/data`; fold in the performance work (Story 10.8) or the manual screen-reader pass (OD4).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Keyboard journey | boot, Enter and Space, a digit buy, a win, Tab to Move on, Enter | location 1, status region focused, no pointer event recorded | the recorder is itself shown to fire on a mouse click |
| Whole-page axe | each of the five tabs, the debug panel, Sausage Catch paused | no violation, no undecided contrast result | a planted unnamed button is found by the panel scan and the page scan |
| Core throws | `Math.expm1` throws after load | "The game has stopped" alert, no error text on screen, settings and export on the page, no import, Reload restarts | the cause is in Copy diagnostics |
| Re-render throws | a text write in `.play-screen` throws | the same alert, through the shell boundary | the cause is in Copy diagnostics |
| Boot fails once | `Date.now` throws on the first load | "could not start" alert, diagnostics hold the cause and no save, Reload starts the game | N/A |
| Import commit rejects | the save encoder throws once | "nothing was imported", no error text on screen | the cause is in Copy diagnostics |
| `*.testing.ts` import | a non-test file under `src` imports one, statically or by `import()` | `no-restricted-imports` or `no-restricted-syntax` reports it | a test file, a testing file and `tests/` may import one |

</frozen-after-approval>

## Code Map

- `scripts/integration.mjs`, `tests/make/targets.test.ts` -- `make integration` runs build, bundle scan, smoke, e2e, harness and compare and exits non-zero if any fails; the tests already pin each failure ("exits non-zero when e2e fails", "exits non-zero when the harness fails", and through `make`). Not changed.
- `tests/e2e/support/axe.ts` -- new: the shared scan (A and AA tags, enhanced contrast, undecided is a failure, a scan that ran no rules fails).
- `tests/e2e/axe.spec.ts`, `journey.spec.ts`, `failures.spec.ts` -- new specs.
- `tests/e2e/reflow.spec.ts`, `accessibility.spec.ts`, `end-of-slice.spec.ts` -- cases added; no existing case changed.
- `eslint.config.js`, `tests/lint/rules.test.ts` -- the `*.testing.ts` import rule and its fixtures; `src/app/main.ts` holds the one dynamic import of a testing file (the debug build's test game).
- Existing coverage kept as is: boot (`shell.spec.ts`), buy and win and Move on (`play.spec.ts`), save and reload (`saves.spec.ts`), export and import (`transfer.spec.ts`), offline welcome-back with a faked clock (`welcome-back.spec.ts`, `page.clock.setFixedTime`), axe on the play screen, the tabs and the dialogs (`play.spec.ts`, `tabs.spec.ts`, `welcome-back.spec.ts`, `end-of-slice.spec.ts`).

## Tasks & Acceptance

**Execution:**
- [x] Failing tests first, own `test:` commit (the lint fixtures fail; the e2e cases cover shipped behaviour and are shown to fail by mutation)
- [ ] `eslint.config.js` -- ban `*.testing.ts` imports from non-test source -- finding 14 of the Story 9.6 review
- [ ] `src/app/main.ts` -- a reasoned `eslint-disable` on its one dynamic import
- [ ] Mutation checks of the new e2e cases and of `scripts/integration.mjs`
- [ ] `deferred-work.md`, architecture, epics note, this spec

**Acceptance Criteria (test that checks each):**
- AC 1, `make integration` runs the harness and the e2e suite and fails if either fails -> existing `tests/make/targets.test.ts` ("exits non-zero when e2e fails", "exits non-zero when the harness fails and still compares and runs the other checks", "make integration, through make" `it.each`); both paths re-proved with a throwaway mutation of `scripts/integration.mjs` (Implementation Notes).
- AC 2, e2e covers boot, buy, win, Move on, save and reload, export and import, the offline welcome-back with a faked clock -> existing: `shell.spec.ts`, `play.spec.ts` ("Grill Master and buying", "a won location"), `saves.spec.ts` ("a new page continues from the save"), `transfer.spec.ts` ("an import shows a preview..."), `welcome-back.spec.ts` (`page.clock.setFixedTime`); the whole path in one run is the new `journey.spec.ts`.
- AC 3, a keyboard-only test plays a location to Move on without a pointer -> new `journey.spec.ts` "a location is played from boot to Move on by keyboard alone, with no pointer event" and "the pointer recorder sees a mouse click".
- AC 4, axe on every tab reports no violations -> existing `tabs.spec.ts` (play screen of each tab), new `axe.spec.ts` (whole page, each tab, the debug panel, a planted violation, Sausage Catch paused).
- AC 5, the PR notes `ci.yaml` already installs Chromium -> `ci.yaml` read; stated in the PR (no test).
- Entries -> `failures.spec.ts`, the added `reflow.spec.ts` cases, `accessibility.spec.ts` "forced colors", `end-of-slice.spec.ts` "does not take focus from a text field", `tests/lint/rules.test.ts` "ESLint testing-file import ban".

## Implementation Notes

## Spec Change Log

## Review Triage Log
