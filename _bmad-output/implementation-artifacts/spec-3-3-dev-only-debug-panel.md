---
title: 'Story 3.3: Dev-only debug panel'
type: 'feature'
created: '2026-12-16'
baseline_commit: '14a9d7b996a0b9edcdf6adb25a5f201f69746325'
status: 'review'
route: 'dispatch'
review_loop_iteration: 1
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The owner cannot reach a late game state without playing for hours, and playtest notes cannot be trusted if time or cash was skipped. Serves FR45, AR11, G2 (epics.md, Story 3.3). ASVS 13.4.2, 15.2.3.

**Approach:** A panel in `src/debug`, dynamically imported by `app/main.ts` behind the build flag `__DEBUG__`, offers time skip, grant Cash, set item level and reset `highWater`. Its hooks sit in `runtime`, only when the flag is true. Any use sets `state.debugUsed`. A bundle check in `make lint` fails if a production build contains the sentinel `__SC_DEBUG_PANEL__`.

## Boundaries & Constraints

**Always:** No debug action in `core` (only the plain `debugUsed` field); hooks exist only when `__DEBUG__` is true; the panel meets WCAG 2.2 A and AA (keyboard, names, 320 px reflow, no colour-only cues); the offline skip option and reset `highWater` are shown disabled with a reason until Epic 6 and the save work provide them.

**Never:** `settleOffline`, `highWater` or diagnostics (Epics 6 and 7); `.github/workflows/` edits; shipping any debug code in a production build.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Skip full rate | `skip(600)` | state advances 600 s through `core.step`; `debugUsed` true | N/A |
| Skip bad value | negative, NaN, infinite | nothing changes | message in the panel |
| Grant Cash | `grantCash(Big)` | cash increases; income cache refreshed; `debugUsed` true | negative or non-finite refused |
| Set level | known item id or Grill Master, integer at least 0 | level set, costs and income re-derived | unknown id or bad level refused |
| Flag off | `__DEBUG__` false | `runtime.debugHooks` is undefined | N/A |
| Production build | `--mode production` | no `__SC_DEBUG_PANEL__` in output | check fails the lint run |

</frozen-after-approval>

## Code Map

- `src/core/state/types.ts`, `state.ts` -- add `debugUsed` (initial false, in `serializeState`). No action.
- `src/runtime/runtime.ts` -- `debugHooks` (`skip`, `grantCash`, `setLevel`) behind `__DEBUG__`; each marks `debugUsed`.
- `src/debug/` -- `DebugPanel.tsx` (UI, sentinel), `index.ts` (`mountDebugPanel`).
- `src/app/main.ts` -- `if (__DEBUG__)` dynamic import. `vite.config.ts` -- `define`. `src/env.d.ts` -- the global.
- `scripts/check-release-bundle.mjs`, `scripts/lint.mjs` -- bundle check, run by `make lint`.
- `tests/e2e/debug.spec.ts` -- panel in the e2e (debug) build.

## Tasks & Acceptance

**Execution:**
- [x] `debugUsed` in state, tests first
- [x] Runtime hooks and flag-off test, tests first
- [x] Bundle check script with a fixture test, tests first
- [x] Panel, main wiring, e2e and accessibility checks
- [x] Docs, sprint-status

**Acceptance Criteria:** those of Story 3.3 in `epics.md`; mapping in the PR.

## Implementation Notes

- Red runs (ATDD): `state.test.ts` (new `debugUsed` key and saved field) and `src/app/debug.test.ts` failed first (`debugHooks` and `debugUsed` undefined, then `__DEBUG__` not defined until `vitest.config.ts` defined it). `tests/make/release-bundle.test.ts` failed with the script missing; `tests/make/targets.test.ts` failed with the new `bundle` check missing from `make lint`. The e2e spec was written after the panel and passed at once, so it was mutation-checked: disabling the mount in `main.ts` failed 5 of 5 desktop tests; making the hooks unconditional failed the flag-off test. Both mutations were reverted.
- Positive control for the release check: `vite build --mode e2e` puts `__SC_DEBUG_PANEL__` in a separate `debug-*.js` chunk; `--mode production` has no such chunk and no `grantCash` or `settleOffline` text, so the dynamic import and the hooks are tree-shaken.
- `debugUsed` is plain data in `GameState` (and `serializeState`); the only code that sets it is in `runtime`. A debug action settles to now, changes state, bumps `revision` and publishes at once. Skip runs `core.step` then clears `pending`.
- Decisions the epic left open. The owner reviewed them: item 1 was changed; the rest are accepted as written (caps, session-only `debugUsed` until Story 7.1, no boundary or milestone re-derivation by `setLevel` or `grantCash`, Grill Master in Set item level, plain or exponent Cash, no `replaceState`, automated text-spacing check, 44 px radios). Only the axe-core dependency is still open:
  1. DECIDED (owner): `scripts/check-release-bundle.mjs` is a Node script (ported from a `sh` script) so `make lint` and Windows contributors need no `sh`. `make lint` reaches it through `npm run check:release-bundle`. It builds into a temp folder, so `dist/` is untouched.
  2. "Set item level" includes Grill Master (id `grill-master`) as well as the eight items; levels are whole numbers from 0 to `MAX_DEBUG_LEVEL` (1e6); skip seconds are 0 to `MAX_DEBUG_SKIP_SECONDS` (1e9); the Cash exponent is capped at 6 digits.
  3. Grant Cash takes a plain or exponent number (`5000`, `1e9`); skip takes seconds from 0 to `MAX_DEBUG_SKIP_SECONDS` (decision 2).
  4. Hooks are `skip(seconds, mode)`, `grantCash`, `setLevel`; the architecture's `replaceState` was not built (nothing needs it). Reset `highWater` has no hook yet: Epic 6 and 7 add `highWater`.
  5. The panel sits below the app and the strip above it, in normal flow (no overlay), and uses inline styles plus one `<style>` rule for the 3 px focus ring.
  6. `vitest.config.ts` runs tests as a debug build (`__DEBUG__` true).
- Accessibility evidence: Playwright checks names, disabled controls with visible reasons, keyboard operation, focus outline present and 320 px reflow. axe-core is not a dependency yet, so no automated axe run; follow-up for the owner (new dependency).
- CI Change needed: none. The bundle check runs inside `make lint`, which CI's `test` job already runs.

## Review Triage Log

Three independent reviewers ran (blind hunter, edge case hunter, verification gap), as subagents.

| Finding | Verdict | Evidence / action |
|---|---|---|
| Sentinel never shown present in a debug build (check could pass vacuously) | medium, patched | e2e asserts the sentinel attribute in the debug build |
| Keyboard e2e did not assert focus order | medium, patched | asserts Full rate, Skip, Amount, Grant by label, and outline |
| Empty Seconds or Level field ran as 0 | medium, patched | `parseNumber` refuses empty; e2e test added |
| grep error read as clean bundle; build with no scripts passed | medium, patched | exit codes handled; scan requires a `.js` file; fixture tests added |
| Reset highWater reason not tied to the button | low, patched | `aria-describedby`; e2e asserts the description |
| Failed `core.step` still marks `debugUsed` | patched (review 1 was wrong to call it false) | The old order stepped first, so a failed step left `debugUsed` false. `skip` now marks first, then steps; the publish is in a `finally`; tested with a throwing `core.step` |
| Time can run backwards after skip | false | `advance` reads the monotonic clock gap, not `state.time` |
| Hooks in `runtime` carry no sentinel | patched | `__SC_DEBUG_HOOKS__` sits in the hooks object; the script fails on either marker; fixtures per marker; a debug build was checked to contain it |
| No upper bound on skip seconds or level | patched | caps and a finite-Cash check before commit; tests |
| `debugUsed` has no loader or migration yet | defer | Story 7.1 owns loading; noted |
| Double `revision` bump on skip | false | harmless: revision only needs to change |
| `Full rate` radio is fixed, mode hard-coded | low | offline is unavailable; wire the mode with Epic 6 |

### Review round 2 (patches applied)

Items fixed: hooks marker and two-marker bundle check; 44 px radio targets (label `minHeight`); `noValidate` on all forms with e2e for `-1` and `1.5`; `debugUsed` marked before stepping and published in a `finally`; bounds; status text remounted per action and naming the item; `radiogroup` "Skip mode"; stronger keyboard e2e (3 px focus ring, level asserted via the probe's `grillMaster`); automated 1.4.12 text-spacing e2e; decimal-only `parseNumber` with `badInput` ("not a valid number"); `skip` rejects unknown modes; hooks refuse once the runtime is not running; `setLevel(id, 0)` deletes the entry; a source test that `src/core` has no debug code besides `debugUsed`; script uses `npx --no-install`, registers INT/TERM/HUP handlers (best effort: they cannot run during the blocking build), and scans `.js` and `.mjs` through `files()` with a visited set (follows symlinks, survives a loop) and `readFileSync().includes`; mount guard, effect resync, disabled Set level with no item, visible "DEBUG PANEL FAILED" banner (e2e by aborting the chunk).

- (Now Node.) The no-argument (build) path of `check-release-bundle.mjs` runs in CI through `make lint` (`npm run check:release-bundle`); the fixture tests cover the folder-argument path.
- Not re-derived after a level or Cash jump: `boundaries` and `clickTokenAt` (and milestone state) are not recomputed by `setLevel` or `grantCash`. Debug-only; accepted by the owner as dev-tool behaviour.
- The mount guard in `src/debug/index.ts` has no automated test (no DOM environment in vitest); the e2e asserts exactly one panel.
- Deferred: `debugUsed` loader (older saves load false; Story 7.1); axe-core (new dependency; the one open owner question); double `revision` bump on skip.

### Review round 3 (PR 35)

- Fixed: a real debug build (`--mode e2e`) is scanned and must report both markers; `debugChange` marks `debugUsed` before it settles the clock gap, so a failing gap step cannot leave it false (tests: a non-zero gap that throws, and the step called with the requested seconds); Grant Cash's success text is documented as the typed text, trimmed (e2e asserts it); the bounds test now asserts the cash bound; `vite.config.ts` allow-lists `development`, `e2e` and `test` for `__DEBUG__` (release builds use `production`; an unlisted mode is tested to be marker-free); the bundle check names an unreadable file instead of crashing; its signal-handler comment no longer overclaims.
- Skip at the cap: a test shows `skip(MAX_DEBUG_SKIP_SECONDS)` does not halt the runtime today, because no boundary handlers exist yet, so the 100-pass limit in `finishPending` is never reached. It is kept as a regression guard. When Epic 4 adds recurring boundaries, `MAX_DEBUG_SKIP_SECONDS` must be re-checked against `MAX_PENDING_PASSES` x `MAX_BOUNDARIES_PER_STEP` (a one-second boundary would exhaust it in 50,000 s).
- Owner decisions: `debugUsed` is lost on reload until Story 7.1 (accepted); the `__SC_DEBUG_HOOKS__` marker is recorded in the architecture document only (the epic's acceptance criteria stay as written, since checking both markers is a superset); axe-core is the one question still open.
- Deferred (see `deferred-work.md`): async spawn so signal handlers can clean up mid-build; quoting a temp path with spaces on Windows; `mountDebugPanel` guard keeping the old runtime on hot reload; manual accessibility pass (status re-announcement, 44 px radio targets vertical only, radio `checked` without `onChange`, contrast); parser edge-case tests (`1e999`, `1e-3`, `5.`, `+5`), the grantCash "too large" path, the no-argument script path.
