---
title: 'Epic 2 retrospective fixes'
type: 'chore'
created: '2026-12-16'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The Epic 2 retro (F8, F9, F13-F15) and open Epic 1 action items (4, 6, 8, 9) left test gaps, unvalidated config, latent runtime hazards and stale docs. The owner asked for all outstanding fixes in one PR.

**Approach:** One branch (`agent/fix/epic-2-retro-fixes`), one commit per item, tests first. Not a story: no story key, no sprint-status change.

## Boundaries & Constraints

**Always:** Tests fail before code; formula tests are mutation-checked. UK English prose, American English code.

**Never:** Locked-region buying (F6), PR #25-27 design confirmations (F7), outbox ordering (F11), `AGENTS.md` and `epics.md` edits, `.github/workflows` edits, `BACKGROUND_MAX_GAP_SECONDS` handling, boundary handlers, threading entitlements (F3, deferred).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error handling |
|----------|---------------|----------|----------------|
| Missing signature item | config without `tea-urn` | `ConfigError` with path `items` | rejected |
| Bad SIG bound | `SIG_URN_EVENT` 0 or 1.5 | rejected | `ConfigError` path `balance.SIG_URN_EVENT` |
| Pending time | `pending > 0` at dispatch | step until `pending` is 0 before apply | throws if still pending after the step cap |
| Non-finite clock | `monotonicNow()` NaN or Infinity | no state change | throws, runtime halts |
| Aliased override | `CLICK_CAP` and `balance.CLICK_CAP` | rejected | `ConfigError` "override given twice" |

</frozen-after-approval>

## Tasks & Acceptance

**Execution:** items 1-9 of the owner's fix list, one commit each, in order.

**Acceptance Criteria:**
- Given each fix item, when its tests run, then they pass and were seen failing before the code (see Implementation Notes).
- Given the branch, when `scripts/toolchain-check.sh` and `make lint unit` run, then both pass.

## Implementation Notes

(Appended per item.)

- Item 1 (F13): tests in `cap.test.ts`, `milestone.test.ts`, `step.test.ts`. Red evidence: mutating `apply.ts` to ignore `clickCapMultiplier` failed 2 tests; replacing each of `smallEvery`, `bigEvery`, `hugeEvery` (and the `crossed` and `tier` sites) by its literal failed 2 to 4; making derive ignore milestone multipliers or the Big global factor failed the `step` test.
- Item 2 (F14): config tests failed first (8 red), then schema and fixture changed. Hash changed because the fixture gained two items.
- Item 3 (F15): the memo-key test fails when derive reads `state.time` (mutation). F3 recorded as deferred.
- Item 4: `dispatch` runs `finishPending` (simplest safe reading of "apply only when `pending` is 0": step by 0 until clear, cap of 100 passes, then halt and throw). Clock guard halts the runtime. `parseOverridePairs` already rejected repeats; `applyOverrides` now rejects aliased keys. Not done: `BACKGROUND_MAX_GAP_SECONDS` (Story 6.2), boundary handlers, handler invariant guard (no one-line guard fits).
- Item 5: `scripts/lint.mjs` replaces the inline recipe. `make integration` and `make lint` run through `make` in `tests/make/targets.test.ts` (migrate/seed and the integration script were already covered); `smoke.mjs` runs against fixture `dist/` directories. `make lint` through make passed on the old recipe too (characterisation); the `scripts/lint.mjs` test was red first; mutating smoke's empty-script check fails its test.
- Item 6: skipped. The shell renders a static placeholder and exposes no snapshot, so the browser cannot observe state. Needs either UI that renders runtime state (Epic 10) or a test hook exposing `runtime.getSnapshot()` from `src/app/main.ts` that is stripped from the production build; both are product changes.
- Item 7: `docs/standards/failure-paths.md`, loaded through `_bmad/custom/bmad-build.toml`.
- Item 8: specs 2-3 to 2-5 `done` with full SHAs; `game-architecture.md` `core.apply` without `rng`.
- Owner to confirm: the 100-pass cap in `finishPending`; that `dispatch` fails (halts the runtime) rather than applying when pending cannot clear; the `SIG_*` bounds (0, 1]; that a missing signature item reports at path `items`.

## Spec Change Log

## Review Triage Log
