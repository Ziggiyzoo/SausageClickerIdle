---
title: 'Keep a damaged current in a backup before it is overwritten'
type: 'bugfix'
created: '2026-12-23'
status: 'in-progress'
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

- Mechanism: `createSaveStore` (`src/runtime/save-store.ts`) remembers the raw text of a `current` that is present but failed (`damaged`) and the raw text of every key (`raws`), set by `load()` and by the stale re-read. The next `issue()` calls `keepDamaged` before its ordinary rotation. The three routes need no code of their own: "Start a new game" and the backup-loaded autosave write through `store.write`, as does `commitToFailed`.
- Which slot (owner-to-confirm, simplest reading): the highest-numbered backup that holds no decodable save (absent or damaged), so no good backup moves. With all three backups good it is a forced-style rotation: `shiftDown`, text to backup 1, which pushes out backup 3. A forced write (`force: true`) always takes the rotation, so its own shift cannot push the kept text out.
- Already kept: no write when any backup key already holds the text (a retry, or two saves issued in one tick).
- A `current` that could not be read at all (`storage`) has no text to keep and is not covered.
- The kept text is a backup like any other: it ages out as ordinary rotation shifts, and is overwritten once a later load reads it as damaged (a damaged backup is overwritten by design). Owner-to-confirm: a dedicated key would hold it for good.
- Tests that pinned the old overwrite are changed in `src/app/migration-backup.test.ts` ("a current that failed only its migration, and the first autosave"): both now assert a key holds the text after the first autosave.
