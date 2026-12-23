---
title: 'Keep a damaged current in a backup before it is overwritten'
type: 'bugfix'
created: '2026-12-23'
status: 'in-review'
route: 'oneshot'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/game-architecture.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Three routes overwrite a `sc:save:current` that failed to load (damage, a broken or missing migration, a newer build's save) with no copy of its text: "Start a new game" on the all-keys-failed screen (the first autosave), a backup loading while `current` failed (the first autosave), and an import on the all-keys-failed screen (`commitToFailed`). A text that failed only its migration could have been read by a fixed build; once overwritten it is gone. (Owner decision 2026-12-22, "all recommended", on PRs #73, #74, #75; Epic 7 retro item 57.)

**Approach:** One policy, in the save store, which every route writes through: before the write that replaces a failed `current`, rotate that raw text into a backup. Writes go backups first, `current` last, so a crash at any step leaves a valid save and the damaged text.

</frozen-after-approval>

## Implementation Notes

- Mechanism: `createSaveStore` (`src/runtime/save-store.ts`) remembers the raw text of a `current` that is present but failed (`damaged`) and the raw text of every key (`raws`), set by `load()` and by the stale re-read. The next `issue()` copies it (the `damaged !== null` block, before `put(0, fresh)`). The three routes need no code of their own: "Start a new game" and the backup-loaded autosave write through `store.write`, as does `commitToFailed`.
- Which slot (owner-to-confirm, simplest reading): the highest-numbered backup key that holds nothing, then the highest that holds only a failed text, then backup 3. No backup moves, so with all three good only the oldest goes. The copy is planned after any forced shift, and `put` keeps one write per key, so a forced save cannot push the copy out.
- Already kept: no write when any backup key already holds the text (a retry); `damaged` is cleared when the copy is planned, so two saves issued in one tick copy once.
- A `current` that could not be read at all (`storage`) has no text to keep and is not covered.
- The kept text is a backup like any other: it ages out as ordinary rotation shifts, and is overwritten once a later load reads it as damaged (a damaged backup is overwritten by design). Owner-to-confirm: a dedicated key would hold it for good.
- Tests that pinned the old overwrite are changed in `src/app/migration-backup.test.ts` ("a current that failed only its migration, and the first autosave"): both now assert a key holds the text after the first autosave.
- Acceptance mapping (bug fix, no story ACs): route 1 `damaged-current.test.ts` "route 1"; route 2 "route 2" and `migration-backup.test.ts` "a current that failed only its migration"; route 3 "route 3"; crash safety "a crash at each write step"; slot choice, forced and urgent saves, reload "which backup takes the failed text" and "a forced save before the first autosave".

## Review Triage Log

Blind Hunter (the one-shot route's only reviewer; one subagent, general-purpose, sonnet, high):

- A present-but-failed backup was treated as free and overwritten by the kept text (another failed save, such as a newer build's, lost) — medium, real. Patched: an empty key first, then a failed one, then backup 3; tests.
- A forced write with a damaged `current` rotated twice, wrote keys twice and pushed out two good backups; the comment and 9.2 were wrong — medium, real. Patched: the copy is planned after the forced shift and `put` coalesces writes per key; tests with two and three good backups.
- `savedAt` of the kept slot skews the backup interval — low, false now: the copy never sits in backup 1, which is the only slot the interval reads.
- `raws` drifts from `slots` after a write — low, real, safe because `damaged` is cleared in the same step; commented. The empty `if` branch was inverted.
- Missing tests (urgent save, reload then rotation, newer-build text on the import route, a failing write that is not a crash) — medium, partly real. Patched: all but a single rejected write among accepted ones, which is deferred (see `deferred-work.md`).
- Duplicate and mis-titled tests — low, real. Patched.
- Stale `keepDamaged` references and no AC mapping in the spec — low, real. Patched.
- The slot rule shown in architecture 9.2 as decided — low, real. Patched: it says it awaits confirmation.
- Spec `status` against sprint-status item 57 — false: the instruction sets item 57 `done`; the spec's own `done` is the owner-gated status commit.
- Deferred entry mixes two gaps, trailing blank line — low, real. Patched.
