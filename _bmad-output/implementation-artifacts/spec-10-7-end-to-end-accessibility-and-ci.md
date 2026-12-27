---
title: 'Story 10.7: End-to-end, accessibility and CI'
type: 'feature'
created: '2026-12-27'
baseline_commit: '364bdaea7984814ceb624d59a8479f0497416fca'
status: 'in-review'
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
- [x] `eslint.config.js` -- ban `*.testing.ts` imports from non-test source -- finding 14 of the Story 9.6 review
- [x] `src/app/main.ts` -- a reasoned `eslint-disable` on its one dynamic import
- [x] Mutation checks of the new e2e cases and of `scripts/integration.mjs`
- [x] `deferred-work.md`, architecture, epics note, this spec

**Acceptance Criteria (test that checks each):**
- AC 1, `make integration` runs the harness and the e2e suite and fails if either fails -> existing `tests/make/targets.test.ts` ("exits non-zero when e2e fails", "exits non-zero when the harness fails and still compares and runs the other checks", "make integration, through make" `it.each`); both paths re-proved with a throwaway mutation of `scripts/integration.mjs` (Implementation Notes).
- AC 2, e2e covers boot, buy, win, Move on, save and reload, export and import, the offline welcome-back with a faked clock -> existing: `shell.spec.ts`, `play.spec.ts` ("Grill Master and buying", "a won location"), `saves.spec.ts` ("a new page continues from the save"), `transfer.spec.ts` ("an import shows a preview..."), `welcome-back.spec.ts` (`page.clock.setFixedTime`); the whole path in one run is the new `journey.spec.ts`.
- AC 3, a keyboard-only test plays a location to Move on without a pointer -> new `journey.spec.ts` "a location is played from boot to Move on by keyboard alone, with no pointer event" and "the pointer recorder sees a mouse click".
- AC 4, axe on every tab reports no violations -> existing `tabs.spec.ts` (play screen of each tab), new `axe.spec.ts` (whole page, each tab, the debug panel, a planted violation, Sausage Catch paused).
- AC 5, the PR notes `ci.yaml` already installs Chromium -> `ci.yaml` read; stated in the PR (no test).
- Entries -> `failures.spec.ts`, the added `reflow.spec.ts` cases, `accessibility.spec.ts` "forced colors", `end-of-slice.spec.ts` "does not take focus from a text field", `tests/lint/rules.test.ts` "ESLint testing-file import ban".

## Implementation Notes

**SCHEMA_VERSION: no bump.** No payload field, cap, `maxLevel`, band fraction or location changes, and `sc:settings` stays at version 2. No file under `src/data` changes and the golden report is untouched (OD2). No new dependency: the lint rule uses `no-restricted-imports` and `no-restricted-syntax`, and `@axe-core/playwright` came with Story 10.2. No workflow change: `ci.yaml` already runs `npx playwright install --with-deps chromium` in the `integration` job and `npx playwright install chromium` in the Windows job before `make integration` (read, not edited), so there is nothing to put under "Workflow changes needed".

**Most criteria were met before this story.** AC 1 is `tests/make/targets.test.ts`; AC 2's six flows are in the specs of Stories 7.2, 7.4, 10.2 and 10.5; the tab scans of AC 4 are in `tabs.spec.ts`. The new tests build only what was missing, and none repeats an existing one.

**Product code changed in two places only:** `eslint.config.js` (the rule) and one reasoned `eslint-disable-next-line` in `src/app/main.ts`. No test found a defect in the screens.

**Faults without hooks.** Every failure case replaces a built-in after load (`performance.now`, the `data` setter of `CharacterData`, `TextEncoder.prototype.encode`, `Date.now` on the first load only). The first version of the core-failure case threw in `Math.expm1`, which a selector also reads, so the shell boundary answered and a mutant that removed the runtime's `problems.halted` call survived; it now uses a clock that returns NaN, which only the runtime reads (commit "test: stop the core failure case through the runtime's clock check").

**Mutation checks** (each on a committed tree, under `.orchestrator/mutation.lock`, restored with `git checkout` and `git diff --exit-code`): killed: a no-op `reportError` at `commitToGame` and at `createTransferController`; a no-op `onError` on `ShellBoundary`; removing `problems.halted` in `routeFailures`; dropping the `focusIsFree` guard in `EndOfSlice`; replacing the forced-colors `Highlight`; Move on on `pointerdown` (the keyboard journey); a no-op Reload on `BootFailed`; a 400 px boost panel, Paused group and import preview (the added reflow cases); removing the page-level settings parts in `App`; removing a label in the debug panel (axe). `scripts/integration.mjs`: ignoring the e2e result fails "exits non-zero when e2e fails" (plain and through `make`), and ignoring the harness result fails "exits non-zero when the harness fails".

**After the independent review (2026-12-27).** Each patched test was seen to fail against the reviewer's surviving mutant, or a like one, on a committed tree: the `wcag22aa` tag dropped from `tests/e2e/support/axe.ts` (the 24 px target case fails); the undecided-contrast filter emptied (the gradient case fails); `wcag2aa` dropped (the low-contrast case fails); the untrusted-click branch and the `wheel` entry dropped from the pointer recorder (the control cases fail); a script-fired `click()` on Move on in the journey (fails on "untrusted click"); a `saveExport` key added to `createBareDiagnostics` (the failed-boot case fails, where the old `not.toHaveProperty('save')` passed); the `(\.ts)?` and `?#` parts and the template-literal selector of the `ImportExpression` rule dropped (3 and 2 lint cases fail). No existing assertion's bound, count, time or seed moved; the welcome-back and end-of-slice axe cases now scan the whole page with the shared helper (a wider scan plus the enhanced-contrast and undecided checks) and still find nothing.

**Test time.** See the PR for the measured delta.

**Owner-to-confirm (OD10, simplest reading taken).**
1. "Plays a location to Move on without a pointer": the win comes from the debug panel (levels set from its Level field with Enter), as in every other spec, because a real win takes minutes of play against a rival. The player's own steps (the click, the buy, Tab to Move on, Enter) and the panel's are all keys; the page records any pointer event and the test fails on one. Alternative: a seeded save near the win.
2. "axe on every tab" is read as the whole page for each of the five tabs, plus the debug panel and Sausage Catch paused; the dialogs and the customer state already have scans (Stories 10.2, 10.5). The playing Sausage Catch is not scanned (its sausages move, so a contrast result would be about the frame), only the paused state.
3. A fault at module evaluation (an invalid config, `createWebPlatform` throwing) has no browser test (a new `owner decision` entry in `deferred-work.md`, recommended: accept).
4. A dynamic `import()` of a `*.testing.ts` file is also banned (a `no-restricted-syntax` selector), which the epic's entry did not ask for; `src/app/main.ts` has the one disable. Alternative: ban only static imports.

## Spec Change Log

1. **The core-failure case was rewritten after a mutant survived** (see Implementation Notes, "Faults without hooks"). Known-bad state avoided: a failure test that passes whichever of the two stop routes answers. KEEP: the case still checks the alert, the page-level settings, no import control, the diagnostics, axe and Reload.
2. **Two frozen claims were corrected, none unknown.** The frozen I/O row "Core throws | `Math.expm1` throws after load" is superseded by Log 1: a `Math.expm1` fault is also read by a selector and so can reach the shell boundary instead of the core's failure route, so the case replaces `performance.now` (the clock only the runtime reads) with one that returns NaN. The frozen "Faults are injected after load" has one exception (Log 3). The two I/O rows about "a module-level fault" were not claimed (the matrix has none); the gap is the new deferred entry. Found by the independent review (finding 2); the owner is asked to confirm.
3. **The frozen "Faults are injected after load" has one exception.** The failed-boot case installs its fault with `addInitScript` (the boot path runs before any test code can). Found by the Edge Case Hunter. The claim is otherwise true; the exception is recorded here and in the header of `failures.spec.ts`. Owner to confirm.
4. **The dynamic `import()` ban applies to test files too.** The frozen row says "a test file, a testing file and `tests/` may import one" and the Boundaries say a non-test file under `src` may not import one "statically or by `import()`". The built selector sits in the block every `src` file shares, so a `*.test.ts` file's `import()` of a testing file is reported as well (`tests/lint/rules.test.ts` pins `src/ui/a.test.ts`). No test or testing file uses a dynamic import of one (a test imports it statically), and a stricter ban cannot let a testing file into a release build. Kept as built after the review (question 1); the owner is asked to confirm. The ban also covers a static template literal and a `?query` or `#hash` suffix (finding 6).
5. **The keyboard journey's win comes from the debug panel.** The frozen row says "a win" without saying how. Only the walk from the stand to Move on is a real Tab walk; the rest moves focus programmatically (`focus()`) and drives the debug panel's Level field by keys to shorten the win. Judged acceptable as "plays a location to Move on"; the alternative is a seeded near-win save (review finding 5, question 2). Owner to confirm.

## Review Triage Log

**Build's own review (bmad-build step 4), 2026-12-27.** Layers that ran, as subagents on Sonnet at high effort: Blind Hunter, Edge Case Hunter and Verification Gap. The Acceptance Auditor does not run in `bmad-build` and did not run here. Not solo. Verdicts are mine; the reviewers' severities were disregarded.

| # | Layer | Finding | Verdict, disposition |
|---|---|---|---|
| 1 | Gap, Blind | the `src/core/big` ban block has no test | medium, patched: `tests/lint/rules.test.ts` "src/core/big has its own import rules"; mutant (block without the ban) killed |
| 2 | Gap, Blind, Edge | the dynamic-import selector also flags test files; untested | low, patched: the behaviour is pinned (`it.each` incl. `src/ui/a.test.ts`) and the config comment says it |
| 3 | Gap, Blind, Edge | the one-shot `TextEncoder` fault can be taken by the autosave between arming and the click | medium, patched: armed and clicked in one script task, both cases; mutants re-run and killed |
| 4 | Gap, Blind, Edge | the Food critic loop falls through to an unclear locator error, and `nextCustomerAt!` | low, patched: null check and `expect(critic, 'no Food critic arrived in 14 visits')` |
| 5 | Blind | `sourceOnly` is misnamed | low, patched: `testFiles` |
| 6 | Blind | the ban does not cover a directory outside `importRules` or a file directly in `src/` | low, dismissed: `src/` holds only the nine listed directories and `env.d.ts`; a new directory needs its own import rules by architecture 5.1 before this matters |
| 7 | Blind | `export from`, `import type`, `.testing.tsx` and run-time-built `import()` paths | low, partly patched: `export {..} from`, `export * from` and `import type` are tested and reported; `.tsx` testing files and computed paths are not seen, said in the config comment (no `.testing.tsx` exists; `src/AGENTS.md` keeps `.tsx` to `ui/`) |
| 8 | Blind | nothing asserts the release bundle lacks the helper | low, dismissed: the finding's own alternative is the entry's "or"; `tests/make/release-bundle.test.ts` already guards the fixture game, and the new lint rule is the entry's chosen fix |
| 9 | Blind | axe skips the dialogs, overlays and the import preview | medium, partly patched: the import preview is scanned (`axe.spec.ts`); the welcome-back and end-of-slice dialogs, the rival event, the boost and the customer already have scans in `welcome-back.spec.ts`, `end-of-slice.spec.ts` and `play.spec.ts`; the Sausage Catch result and dark scheme are not scanned (no criterion asks) |
| 10 | Blind, Edge | `waitForTimeout(150)` between Enter and Space can hit the click cap | medium, patched: Space is pressed in a poll until it counts |
| 11 | Blind, Edge | the select's type-ahead may stop at a space | low, patched: the checked option is asserted before the level is set |
| 12 | Blind | the journey skips the tab bar, save and reload by keyboard | low, dismissed: the criterion is "plays a location to Move on"; those flows are other cases |
| 13 | Blind | helpers duplicated across specs | low, dismissed: the existing convention (Story 10.6 triage row 27); only the new shared scan is in `support/` |
| 14 | Blind | the forced-colors probe may not resolve `Highlight` | false: the case passes with the mode on and its control differs with it off, and a mutant that replaces `Highlight` fails it |
| 15 | Blind, Edge | `passes.length > 5` is arbitrary; the planted test's `toEqual` is brittle | low, patched: asserts the rule id `button-name` ran; the planted test uses `toContainEqual` |
| 16 | Blind | other incomplete results are dropped | low, dismissed: the same scan as Stories 10.2 and 10.3; only contrast "incomplete" is a failure there, and a wider rule needs the owner |
| 17 | Edge | `waitForFunction` on animations can hang on an infinite animation | false: every scan ran, and the Sausage Catch scan is taken paused |
| 18 | Edge | forced-colors case may read before the fill exists | low, patched: `toBeAttached` (it has zero width at 0% share, so not visible) |
| 19 | Edge | end-of-slice loop may clamp a level or flip a tick late | low, dismissed: it stops at the first win and the dialog is awaited with `POLL`; `winLast` in the same file does the same |
| 20 | Edge | claim: faults are all injected after load | low, patched: Spec Change Log 3 |
| 21 | Blind | deferred-work `owner:` of the ESLint entry still `epic 10`; the module-level entry stays owned by 10.7 | low, patched: owner `story 10.7` with a `re-owned:` line; the module-level remainder is its own `owner decision` entry |
| 22 | Blind | no mention of CI runtime; a long comment line | low, dismissed: the PR states the runtime; Prettier passes |

**Independent `bmad-code-review` pass, 2026-12-27, at `c5c0998`.** Layers that ran, as subagents on Sonnet at high effort: Blind Hunter, Edge Case Hunter, Verification Gap and Acceptance Auditor. Not solo. Auditor verdict: PASS WITH FINDINGS (AC 1, 2, 4 and 5 met; AC 3 met with a caveat, findings 4 and 5). Reviewer slips, recorded as an incident and without effect on the findings: one `npx vitest` run under `timeout` (it ended normally) and one empty placeholder agent launched by mistake (no work). 18 mutants run by the reviewer; the survivors are findings 3, 4 and 6. The reviewer did not run the diagnostics save-leak mutant; the fix pass did (finding 1). Dispositions are the fix pass's.

| # | Finding | Disposition |
|---|---|---|
| 1 | `failures.spec.ts` `not.toHaveProperty('save')` can never fail: the save is under `saveExport` | medium, patched: the case seeds a valid save and asserts no key of the copied text matches `/save/i`; a `saveExport` leak into `createBareDiagnostics` fails it (it passed the old assertion). The "no save" wording in the deferred entry and architecture now rests on a check that can fail |
| 2 | frozen row "Core throws, `Math.expm1`" superseded without a log entry; Log 2 contradicted Logs 1 and 3 | medium, patched: Spec Change Log 2 reworded, Log 4 and 5 added; on the PR's owner-to-confirm list |
| 3 | axe helper: only `button-name` planted; mutants dropping `wcag22aa` and the undecided-contrast filter survived | medium, patched: three planted cases in `axe.spec.ts` (low-contrast text, two 10 px buttons for `target-size`, text over a gradient for an undecided contrast result); each mutant now fails one |
| 4 | `recordPointer` could not see `el.click()` or `dispatchEvent('click')` | medium, patched: an untrusted click is recorded; `pointermove`, `pointerover`, `mouseover`, `dblclick`, `auxclick`, `contextmenu` and `wheel` added; a describe of control tests asserts each by name; the script-fired Move on mutant now fails the journey |
| 5 | only the stand-to-Move-on walk is a real Tab walk | low, patched (docs): Spec Change Log 5 and the PR's owner-to-confirm item 1 |
| 6 | the `ImportExpression` selector missed a template literal, a `?query` or `#hash` suffix, and an extensionless path was untested | low, patched: selector and regex widened, 5 forms plus 3 allowed forms in `tests/lint/rules.test.ts`; both selector mutants killed. The config comment names `import.meta.glob` and a bare `require()` as not covered |
| 7 | deferred-work `resolved:` lines overstate (Sausage Catch result, boot `dispose()`s) | low, patched: the lines say what was covered; two new `owner decision` entries |
| 8 | dialog specs and private scan copies scan with tags only | low, patched: `welcome-back.spec.ts` and `end-of-slice.spec.ts` use `axeViolations(page)`; no new violation appeared. The private copies in `play.spec.ts` and `tabs.spec.ts` already check enhanced contrast and undecided results and scan `.play-screen`; left as they are |
| 9 | stale or restating comments | low, patched: `playwright.config.ts`, `journey.spec.ts`, `eslint.config.js`, `claim-by-band.testing.ts`, and "(Story 10.7)" removed from the lint message |
| 10 | architecture 9 says the integration target runs all checks "even if one fails" | low, patched: "after a successful build" |
| 11 | forced-colors case title says the ring "keeps its computed style" | low, patched: retitled "has an outline of at least 2 px in forced colors" |
| 12 | CI time: the `integration` job at 6 m 41 s of a 10-minute limit | medium, deferred, `owner decision`: complete proposed `ci.yaml` (timeout 10 to 15) under the PR's "Workflow changes needed"; `globalTimeout` and the desktop-only option untouched (Story 10.8 owns test time) |
| 13 | `tests/make/targets.test.ts` shim keyed on the literal `npm run test:e2e`; nothing pins `package.json` | low, deferred, `unassigned` (existing code) |
| 14 | dismissed items: the `rules.test.ts` non-empty assertions, the Food critic fixture, the type-ahead flake, the core-versus-boundary alert, the later `no-restricted-imports` blocks, no existing test weakened | dismissed by the reviewer; agreed |

Questions: 1 (the `import()` ban in test files) kept as built, Spec Change Log 4. 2 (debug-panel win) kept, Log 5. 3 (Sausage Catch result screen) an `owner decision` entry. 4 (timeout) finding 12. 5 (dialog states under whole-page axe with enhanced contrast): the two dialogs through finding 8, and a customer offer and a rival event added to `axe.spec.ts` (one scan each, under 1 s).
