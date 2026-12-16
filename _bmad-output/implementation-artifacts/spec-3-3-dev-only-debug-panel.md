---
title: 'Story 3.3: Dev-only debug panel'
type: 'feature'
created: '2026-12-16'
baseline_commit: '14a9d7b996a0b9edcdf6adb25a5f201f69746325'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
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
- `scripts/check-release-bundle.sh`, `scripts/lint.mjs` -- bundle check, run by `make lint`.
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
- Decisions the epic leaves open, simplest reading taken, owner to confirm:
  1. `scripts/check-release-bundle.sh` needs `sh`. `make lint` reaches it through `npm run check:release-bundle`; Windows needs Git's `sh` (the repo's other gates are Node scripts for portability). The script builds into a temp folder, so `dist/` is untouched.
  2. "Set item level" includes Grill Master (id `grill-master`) as well as the eight items; levels are whole numbers of 0 or more; no upper bound.
  3. Grant Cash takes a plain or exponent number (`5000`, `1e9`); skip takes any finite seconds of 0 or more.
  4. Hooks are `skip(seconds, mode)`, `grantCash`, `setLevel`; the architecture's `replaceState` was not built (nothing needs it). Reset `highWater` has no hook yet: Epic 6 and 7 add `highWater`.
  5. The panel sits below the app and the strip above it, in normal flow (no overlay), and uses no stylesheet, only inline styles.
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
| Failed `core.step` still marks `debugUsed` | false | `guarded` halts the runtime and rethrows, so `marked` never runs |
| Time can run backwards after skip | false | `advance` reads the monotonic clock gap, not `state.time` |
| Hooks in `runtime` carry no sentinel, so the check proves only the panel is gone | maybe-false | Checked once by hand: production bundle has no `grantCash` text. Deferred. |
| No upper bound on skip seconds or level (1e300) | low, deferred | debug only; one exact step, no loop; derive may go non-finite |
| `debugUsed` has no loader or migration yet | defer | Story 7.1 owns loading; noted |
| Double `revision` bump on skip | false | harmless: revision only needs to change |
| `Full rate` radio is fixed, mode hard-coded | low | offline is unavailable; wire the mode with Epic 6 |
