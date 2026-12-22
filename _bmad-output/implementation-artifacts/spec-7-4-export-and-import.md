---
title: 'Story 7.4: Export and import'
type: 'feature'
created: '2026-12-22'
baseline_commit: '158fc138632b3acb53a614cbd81172c735a3bfd2'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A player cannot move a save between devices or keep their own copy, and a save that arrives from outside is untrusted input that must never reach the live game unchecked. Serves FR31, AR9, NFR6 (ASVS 1.5.2, 2.2.1, 2.2.3, 3.2.2, 5.2.1, 5.2.2, 15.3.5, 15.3.6; WCAG 3.3.1, 3.3.3, 3.3.6; epics.md, Story 7.4). Not balance-affecting.

**Approach:** `core/save` gains the `SC1:` text codec and an import entry point that runs size check, base64url, `decode` (parse, forbidden keys, strict envelope, migrate, payload schema and semantic checks) and returns a typed `SaveError`. The app prepares a preview (nothing is written), and only on confirmation backs up the running game (`saveNow('import')`), stops the game, writes the imported state to `current` and reloads the page, so the imported game boots through the normal load path. Plain Preact components (export, import) mount in the placeholder shell and in `LoadFailed`'s `importSlot`.

## Boundaries & Constraints

**Always:** Export text is `SC1:` plus base64url (no padding) of the UTF-8 envelope JSON; file export is the same JSON, named `sausage-clicker-<date>.json`. Import rejects over 1,048,576 characters before decoding, and again after. A failed check shows the `SaveError` message only (no stack, no library text) with how to fix it, and writes nothing. Nothing changes until the player confirms a preview of dimension, location and saved time. The replaced game is in backup 1 before `current` is replaced; if that backup cannot be written the import stops and the game is untouched. `sc:settings` is never read or written by an import. Imported strings render as text only. `gameVersion` and `configHash` are restricted by pattern. `'migration'` leaves `SaveReason`.

**Never:** A balance key, a new dependency, `.github/workflows/`, a change to the payload shape or `SCHEMA_VERSION`, `Object.assign` or `innerHTML` of imported data, settings (Story 7.6), the Epic 10 layout.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Export text | running game | `SC1:` + base64url of `encode` output; round trips | N/A |
| Export file | running game | `sausage-clicker-YYYY-MM-DD.json`, same envelope JSON | N/A |
| Valid import | SC1 text or file JSON | preview (dimension, location, saved time); nothing written | N/A |
| Confirm | preview shown, running game | backup 1 = replaced game, `current` = imported, `sc:settings` byte-identical, reload | backup write fails: stop, game untouched |
| Confirm, failed screen | every key failed | `current` = imported, reload; no backup (no game) | write fails: message, keys as they were |
| Oversized | over 1 MiB input or decoded | `too-large`, no decode attempted for the input case | message, game untouched |
| Malformed base64 | bad characters, length, padding, bad UTF-8 | `unreadable` | message, game untouched |
| Forbidden key | `__proto__`, `constructor`, `prototype` anywhere | `invalid`; `Object.prototype` untouched | message, game untouched |
| Wrong format | other `format`, other prefix, empty | `format` | message, game untouched |
| Unknown item ID | `owned` names an unknown item | `invalid` | message, game untouched |
| Negative Cash | `cash` below zero | `invalid` | message, game untouched |
| HTML in a meta string | `gameVersion` or `configHash` with markup | `format` (pattern) | message, game untouched |
| Runtime not running | halted or stopped game | backup cannot be taken: stop, game untouched | message names reload |

## Failure paths (docs/standards/failure-paths.md)

Subscribers: not applicable (no listener added; autosave and runtime are stopped before the write). Mid-loop step: not applicable. Stopped runtime: a forced `saveNow` resolves `ok: false`, so the import stops. Bad input: the matrix. Unfinished time: the imported `highWater` and `savedAt` are kept, so the load path settles the absence as for any save.

</frozen-after-approval>

## Code Map

- New `src/core/save/transfer.ts`: `EXPORT_PREFIX`, `toBase64Url`, `fromBase64Url` (strict), `unwrapTransfer(input)` returning envelope JSON text. `src/core/save/index.ts`: `metaSchema` patterns; `exportText`, `importText` on the object `createSave` returns (`decode` stays the one reader). `src/core/index.ts` re-exports.
- `src/runtime/autosave.ts`: drop `'migration'` from `SaveReason` and `FORCED`; fix the comment.
- New `src/app/transfer.ts`: `prepareImport` (preview, message), `commitImport` (backup, retire, write), `exportFileName`, the view state for the shell. `src/app/boot.ts`: `BootFailed` gains `store`. `src/app/main.ts`: wires export, import, download, clipboard, reload.
- New `src/ui/ExportSave.tsx`, `src/ui/ImportSave.tsx` (no hooks; state is a prop, as `LoadFailed`); `src/ui/App.tsx` mounts them; `LoadFailed` `importSlot` gets the import control.
- `eslint.config.js`: `no-restricted-syntax` entries for `Object.assign`, `__proto__`, `document.write`; cases in `tests/lint/rules.test.ts`.
- Tests: `src/core/save/transfer.test.ts`, `src/app/transfer.test.ts`, `src/ui/transfer.test.ts`, `tests/e2e/transfer.spec.ts`.
- Docs: architecture 9.4 "As built (Story 7.4)", epics.md 7.4, `deferred-work.md`, `sprint-status.yaml`.

## Tasks & Acceptance

**Execution:**
- [x] Tests first, own `test:` commit, failing for the right reason.
- [x] `transfer.ts`, `index.ts` patterns and entry points, `SaveReason`.
- [x] `src/app/transfer.ts`, `boot.ts`, `main.ts`.
- [x] UI components, App and `LoadFailed` wiring.
- [x] Lint rule and its tests.
- [x] Docs, deferred-work closures, spec and sprint status to `review`.

**Acceptance Criteria:**
- Given Export, when I choose text, then I get `SC1:` plus base64url of the envelope JSON; choosing file downloads `sausage-clicker-<date>.json` with the same envelope.
- Given an import, when it runs, then it goes through the full pipeline.
- Given a valid import, then a preview shows dimension, location and saved time and nothing changes until I confirm; a forced backup is written, then it commits.
- Given each invalid input of the matrix, then it is rejected with a clear message, the game is untouched, and each has its own test.
- Given imported strings, then they are text only, there is no `Object.assign` of parsed data, and a lint rule bans the unsafe patterns.
- Given the all-keys-failed screen, then its import slot holds the import control, through the same pipeline.
- Given an import, then the raw `sc:settings` value is byte-identical (owner decision OD3b; real settings arrive in Story 7.6).

## Implementation Notes

- Built as specced, plus `src/app/transfer-controller.ts` (the state behind the controls, so every button is tested with fakes and no DOM) and `TransferProps` in `src/ui/App.tsx`. `commitToGame` and `commitToFailed` take the platform for the clock.
- The imported game is stored with `savedAt` now and its own `highWater` (so the next load settles its absence); an old `savedAt` would push the replaced game down the backups at the next two autosaves (mutation shown: only "backs up the replaced game to backup 1 first" fails).
- The commit reloads the page instead of booting a second game in place: the runtime has no way to replace its state, the debug panel binds to one runtime, and a reload runs the ordinary load path.
- Decisions the documents left open, to confirm: the preview shows "Dimension 1" from a constant (the save has no dimension before Phase 2); a failed-screen import overwrites the damaged `current` with no copy, as "Start a new game" does (a deferred entry, `owner: owner decision`); a halted runtime cannot back up, so its import stops with "reload"; `configHash` is restricted to lower-case hex.
- Matrix rows and their tests: `src/core/save/transfer.test.ts`, `src/app/transfer.test.ts`, `src/ui/transfer.test.ts`, `src/app/transfer-controller.test.ts`, `tests/e2e/transfer.spec.ts`, `tests/lint/rules.test.ts`.

## Spec Change Log

## Review Triage Log

Three independent reviewers ran (Blind Hunter, Edge Case Hunter, Verification Gap; general-purpose, sonnet, effort high). Verdicts are mine; reviewers' severities were disregarded.

| # | Finding (source) | Verdict | Route and evidence |
|---|---|---|---|
| 1 | `createExport.text` read the state and the meta in two calls (BH) | low | patch: one `input()`; the export test now reads `savedAt` and `highWater` after time has passed and fails if `highWater` is replaced by `savedAt` (mutation shown) |
| 2 | The preview heading's inline `ref` refocused it at every redraw (BH, EC) | medium | patch: a module-level ref; e2e "does not pull focus back" fails with the inline ref (shown) |
| 3 | Export and Importing live regions mounted already holding text (BH) | low | defer: folded into the Epic 10 entry (`owner: epic 10`) |
| 4 | Focus lost after Cancel (BH) | low | defer: same entry |
| 5 | A test named for a backup shift never read backup 1; a forced save part-way (BH) | medium | patch: "shifts a backup that already sat in backup 1 down to backup 2"; partial rotation: wording of the resolved entry corrected, no code change (each key is a whole valid save) |
| 6 | `revokeObjectURL` after 0 ms (BH) | low | patch: 10 s |
| 7 | New meta patterns reject stored saves; reused code `format` (BH) | false | every build that wrote a save wrote `0.1.0` and a lower-case hex hash; `v1.json` and all 7.1 to 7.3 tests load under it; the code is the envelope schema's |
| 8 | Failed-screen confirm text says replaced "the next time the game saves", but `current` is replaced at once (BH) | medium | patch: text corrected; the overwrite itself is the deferred entry `owner: owner decision` |
| 9 | "Start a new game" stays live while a failed-screen import writes; a slow file read replaces a later paste (BH, EC) | medium | patch: `controller.busy()` guards both new-game buttons in `main.ts`; a `taken` counter drops a stale file; two controller tests |
| 10 | Lint bans bypassed by `a["__proto__"]`, `globalThis.Object.assign`, `setPrototypeOf` (BH, EC, VG) | medium | patch: three selectors and three rule-test cases; `{ __proto__: null }` stays banned (use `Object.create(null)`) |
| 11 | No sweep test for the hand-written codec; the "no stray bits" rule and fatal UTF-8 not pinned (BH, VG) | medium | patch: lengths 0 to 64 against Node, `e31`, a non-alphabet character at every position, invalid UTF-8 inside JSON; the last two shown by mutation |
| 12 | "normalise" in a comment (BH) | low | patch |
| 13 | Preview shows an absolute date and a constant dimension (BH) | low | reject: the AC asks for a saved time, not its form; the constant is an owner-to-confirm and a deferred entry |
| 14 | Crafted `highWater`; a second tab (BH, EC) | low / medium | `highWater`: reject, the load path's clock guard already ignores a reading over a year away and a test imports `highWater` 1 and shows no offer; second tab: defer (`owner: unassigned`), nothing in the app locks tabs today |
| 15 | Choosing the same file twice does nothing (BH) | low | patch: the input is cleared; unit test |
| 16 | The export test never read `highWater` (VG) | medium | patch, with finding 1 |
| 17 | Export throws and the click does nothing (EC) | low | patch: `attempt` shows a notice; controller test |
| 18 | Reload does nothing after a stored import (EC) | low | reject: a reload in a page always navigates; no guard worth its branch |
| 19 | `toLocaleString('en-GB')` in core (EC) | low | patch: a plain comma grouping |
| 20 | `onFocus` select-all untested (VG) | low | reject: cosmetic |


## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit`, `npm run test:e2e` -- expected: pass. `make integration` only if `src/core` behaviour changes (it does: `metaSchema` patterns), so run it.
