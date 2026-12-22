---
title: 'Story 7.6: Settings and Copy diagnostics'
type: 'feature'
created: '2026-12-22'
baseline_commit: '46d98ff99b751b1f364dd914eb6d7b99a499204a'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 1
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A player cannot choose a number format, switch motion or sound off, or lengthen timers, and cannot hand a developer the facts of a problem. Serves FR34, FR35, AR10, NFR4, NFR5 (epics.md, Story 7.6). ASVS 14.2.3, 14.3.3, 16.5.1; WCAG 2.2.1, 2.3.3. Not balance-affecting; no change to `src/core` or `src/data`.

**Approach:** Device settings in their own key `sc:settings` (small version, strict valibot read, defaults on anything invalid, never written by a read, never in a save or an export), plain Preact components in the placeholder shell, an app-root `reduced-motion` class, `timeScale` from `RELAXED_TIME_SCALE`, a Copy diagnostics button, and a plain shell message for unexpected errors with the error text kept for diagnostics. Owner decisions OD3b to OD3e (2026-12-22) bind.

## Boundaries & Constraints

**Always:** Settings are read and written only through `app/settings.ts`. Stored text is `{ version: 1, numberFormat, buyAmount, reducedMotion, sound, relaxedTiming, keyboardShortcuts }`, a strict object; any other shape, an unknown version, an unknown key, a non-object, text over 4,096 characters or a failed read gives the defaults. A read writes nothing; only a change writes. Defaults: named, 1, motion on (reduced off), sound on, relaxed off, shortcuts on. `reduced-motion` is on the app root when the setting is on or `prefers-reduced-motion: reduce` matches. `timeScale` is `RELAXED_TIME_SCALE` when relaxed is on, else 1. The buy-amount control is not drawn while bulk-buy is locked (OD3c); the value is kept and written. Diagnostics hold exactly `gameVersion`, `schemaVersion`, `configHash`, `userAgent`, `debugUsed`, `highWater`, `savedAt`, `saveExport` and the recent error messages; the interface says the save is included. A shell error shows a fixed plain message, never a stack or the error text (OD3e); the text goes to the diagnostics `errors` list as a message only, bounded.

**Never:** Settings inside the payload, an export or an import (`sc:settings` is neither read nor written by import). A new dependency. A change to `src/core`, `src/data` or the lockfile's dependencies. Sound or shortcut behaviour (no audio or shortcuts exist: Epic 10). Boot-failure and full fatal-error routing (Story 10.1). HTML interpolation of any stored or error string.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error Handling |
|----------|--------------|----------|----------------|
| First visit | no `sc:settings` | defaults; nothing written | N/A |
| Valid | stored v1 text | those values | N/A |
| Invalid | bad JSON, wrong type, unknown key (`__proto__`), version 2, over 4,096 characters | defaults, key untouched | never throws |
| Read fails | storage rejects | defaults | never throws |
| Change | player sets a field | state and text update; whole object written | write fails: kept in memory, notice says it will not last |
| Import | friend's save committed | stored settings byte-identical and still read back | N/A |
| Relaxed | on / off | `timeScale` = 2 / 1 | N/A |
| Copy | button | text copied, status says so | clipboard fails: text shown in a read-only box, status says so |
| Save write fails | autosave reports not stored | persistent alert naming storage; cleared by the next stored save | logged to diagnostics |
| Unexpected error | thrown in a handler, a promise or a render | plain message, no stack; text in diagnostics | a render that throws falls back to plain DOM text |

</frozen-after-approval>

## Code Map

- New `src/app/settings.ts`: `Settings`, `DEFAULT_SETTINGS`, `SETTINGS_KEY`, `SETTINGS_VERSION`, `parseSettings` (valibot `strictObject`), `readSettings(storage)`, `createSettingsStore` (get, set, subscribe, `timeScale`, `format`), `bulkBuyUnlocked`. `NumberFormat` reused from `src/ui/format` (new `NUMBER_FORMATS` list there).
- New `src/app/settings-controller.ts`: props for `ui/SettingsPanel.tsx`; write-failure notice.
- New `src/app/diagnostics.ts`: `createDiagnostics` (text from one snapshot of `runtime.getSaveInput()`, `core.save.exportText`, `core.configHash`, `SCHEMA_VERSION`); copy controller state; bounded error log.
- New `src/app/problems.ts`: error log, `unexpected`, `saveFailing`; props for `ui/Problems.tsx`.
- `src/app/transfer.ts`: export the snapshot helper `createExport` already uses. `src/runtime/autosave.ts`: `SaveWriteError`, optional `onResult`; `src/app/boot.ts` passes `onSaveResult`.
- `src/app/main.ts` wires; `src/app/version.ts` and `package.json` `version` (test: equal). `src/ui/App.tsx`, `SettingsPanel.tsx`, `Diagnostics.tsx`, `Problems.tsx`, `app.css`.
- Reuse: `ui/format` `format`, `app/transfer.ts` `createExport`, `platform` memory storage. Not changed: `src/core`, `src/data`, `.github/workflows`.
- Docs: architecture 9.1 and 9.4 "As built (Story 7.6)", epics.md 7.6, `deferred-work.md`.

## Tasks & Acceptance

**Execution:**
- [x] Tests first, own `test:` commit, red for the right reason (assertions, not missing modules).
- [x] `settings.ts`, `settings-controller.ts`, `diagnostics.ts`, `problems.ts`, autosave and boot hooks, UI components, CSS, `main.ts`, version.
- [x] Real-settings import check (OD3b) in `src/app/transfer.test.ts`; e2e uses a real settings value.
- [x] Docs, deferred-work (close and re-own), spec and sprint status to `in-review`.

**Acceptance Criteria:**
- AC1 Settings open: number format, buy amount only once unlocked, reduced motion, sound, Relaxed timing, keyboard shortcuts each have a labelled control.
- AC2 A change is stored at `sc:settings` with `version`; the save text and an export never contain it; import leaves it byte-identical and readable.
- AC3 Reduced motion on or the media query set gives the root class `reduced-motion`; CSS removes animation and transition under it.
- AC4 `timeScale` is 2 with Relaxed on and 1 off, read from the config key.
- AC5 Copy diagnostics holds the nine fields (the eight of architecture 9.4 plus `errors`), no personal data, and the UI says it includes the save.
- AC6 An unexpected error shows a plain message with no stack; its text is in diagnostics.
- AC7 Untrusted `sc:settings` never crashes and falls back to defaults.

## Implementation Notes

- Built as specced. Tests came first in their own `test:` commit with inert stubs (the stubs fixed the types and failed every new test on an assertion or a not-implemented error). `app/settings.ts` also exports `serializeSettings`, `readSettings`, `bulkBuyUnlocked`; `SettingsStore` gained `relaxedScale()` (the screen says how much Relaxed timing adds) and `format()`.
- Owner decisions followed: OD3b (real-settings import check in `src/app/transfer.test.ts` and `tests/e2e/transfer.spec.ts`), OD3c (buy amount stored, control hidden until Epic 8, pinned by tests in `src/ui/settings.test.ts`, `src/app/settings.test.ts` and `tests/e2e/settings.spec.ts`), OD3d (`timeScale`, unit-tested; consumed in Epic 9), OD3e (plain message, text in diagnostics; boot failure stays with Story 10.1).
- The unknown-key test of valibot's `strictObject` walks the prototype chain, so own property names are checked before the schema (a test with `__proto__` and `constructor`).
- The data test "never assigns a balance key a numeric literal in src" reads `balance.RELAXED_TIME_SCALE : 1` as an assignment; `timeScale` is written as an early return instead.
- The notice regions use `aria-live="polite"`, not `role="status"`: `tests/e2e/debug.spec.ts` addresses the debug panel's status as the page's only `getByRole('status')`.
- `GAME_VERSION` stays a literal; `package.json` (and the lockfile root) gained `version` and `src/app/version.test.ts` pins them equal. No dependency changed.
- `autosave.ts`: `SaveWriteError` (a refused write) and the optional `onResult`; `boot.ts`: `onSaveResult`. `onResult(false)` is also told when a trigger rejects (a state or clock that cannot be written), because that game is not being saved either.
- Vacuous or decided criteria: buy amount hidden (OD3c); `timeScale` unconsumed (OD3d); sound and keyboard shortcuts are switches with nothing behind them; CSS has no animations to remove yet (the e2e test injects one). All listed owner-to-confirm in the PR.

## Spec Change Log

## Review Triage Log

- Build review (bmad-build, three reviewers): 23 findings, 14 patched in `fix: close Story 7.6 review findings...`, 1 already in deferred-work.md, 8 rejected. Only the counts were kept; the individual findings were not recorded beyond the commit and the PR body.
- Independent review (bmad-code-review, four reviewers: Blind Hunter, Edge Case Hunter, Verification Gap, Acceptance Auditor): 27 findings, none High. Patched: 1, 2, 3, 5, 6, 7, 8, 9 (notice emptied on a new press), 10, 11 (wording and props built inside the guard), 12 (props in the guard), 13, 14, 15, 17, 18, 19, 20, 21, 23, 24, 26. Deferred in deferred-work.md: 4 (`owner: epic 10`), 16 (epic 10), 22 (hints reworded now; the switches' wiring is epic 10), 25 (epic 10), 27 (unassigned, already recorded); the stopped-runtime and blank-page halves of 11 and 12 join the story 10.1 entry. Owner-to-confirm questions are on the PR.

## Design Notes

Failure paths (docs/standards/failure-paths.md): a subscriber that throws is reported through `problems` and the others run (the store's listeners are called in a `try`); storage read or write rejecting is handled above; bad input is the strict schema (non-finite numbers cannot pass `literal` and `picklist`); stopped or never started is not applicable (settings have no loop); time is not applicable.

Settings sit in `app/` because they need `ui/format`'s `NumberFormat` (runtime may not import ui) and the platform storage port. `sc:settings` is read once at start; the page never re-reads it, so another tab's change is seen after a reload.

Owner-to-confirm assumptions: defaults (sound on, shortcuts on, relaxed off); the whole object falls back to defaults rather than field by field; a newer-version stored value is read as defaults and replaced by the next change; `buyAmount` choices are x1, x10, x100, max (GDD Settings); a dismissed-free save-failure alert that clears on the next stored save.

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit`, `npm run test:e2e` -- expected: pass.
