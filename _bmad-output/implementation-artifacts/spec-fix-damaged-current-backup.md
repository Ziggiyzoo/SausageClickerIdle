---
title: 'Keep a damaged current in a backup before it is overwritten'
type: 'bugfix'
created: '2026-12-23'
status: 'done'
route: 'dispatch'
review_loop_iteration: 2
context:
  - '{project-root}/_bmad-output/planning-artifacts/game-architecture.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Three routes overwrite a `sc:save:current` that failed to load (damage, a broken or missing migration, a newer build's save) with no copy of its text: "Start a new game" on the all-keys-failed screen (the first autosave), a backup loading while `current` failed (the first autosave), and an import on the all-keys-failed screen (`commitToFailed`). A text that failed only its migration could have been read by a fixed build; once overwritten it is gone. (Owner decision 2026-12-22, "all recommended", on PRs #73, #74, #75; Epic 7 retro item 57.)

**Approach:** One policy, in the save store, which every route writes through: before the write that replaces a failed `current`, rotate that raw text into a backup. Writes go backups first, `current` last, so a crash at any step leaves a valid save and the damaged text.

</frozen-after-approval>

## Implementation Notes

- Built as a one-shot, rebuilt as the rotation after the independent review (hence `review_loop_iteration: 2`); a second independent review after the merge produced `spec-fix-damaged-current-followup.md`.
- Mechanism: `createSaveStore` (`src/runtime/save-store.ts`) remembers the raw text of a `current` that is present but failed (`damaged`), the raw text of every key (`raws`) and which keys could not be read (`unreadable`), set by `load()` and by the stale re-read. The next `issue()` is the rotation of architecture 9.2 with that text as `current`: `shiftDown()` by the 7.2 rules, the text into backup 1, then `current`. The three routes need no code of their own: "Start a new game" and the backup-loaded autosave write through `store.write`, as does `commitToFailed`.
- A forced save (Move on, import) with a failed `current` is the same rotation: its `current->1` step is the failed text, so the new save is not also written to backup 1, and at most the oldest good backup is lost.
- Backup 1 holds the text as a failed slot (`slots[1]` is null, as after a reload). Because 7.2 reads that as "no backup 1", due at the next save, the session also keeps `kept` (the text and when it was kept) so the interval counts from then. This is the one addition to 7.2's rule; a reload loses it, and so does the first forced save after the one that kept it (its new save is written to backup 1). Owner-to-confirm, with the lifetime. Corrected by `spec-fix-damaged-current-followup.md`: this said "a forced save loses it" of the save that itself kept the text.
- Never lost before `current` is overwritten: writes go backups first, `current` last; the text stays pending until a settled write has stored `current` (`spec-fix-damaged-current-followup.md`; first built as re-armed when the `current` write was rejected, which two same-tick rejected saves defeated); a re-read that cannot read `current` keeps what is pending; nothing is written when backup 1 already holds the text; a backup 1 that could not be read is not written over. Backups 2 and 3 follow Story 7.2's rules unchanged (an unreadable one counts as empty).
- Not covered: a `current` that could not be read (`storage`) has no text to keep; a rejected copy write while `current` stores loses the text only if no later save follows (the follow-up keeps it pending and writes it again; awaiting the copy would hold back a `pagehide` save).
- Tests that pinned "replace the oldest backup" (the build's `damaged-current.test.ts`, two in `migration-backup.test.ts`, the "after a restore from backup 2" test in `save-store.test.ts`) are rewritten to the rotation.
- Acceptance mapping (bug fix, no story ACs): route 1 `damaged-current.test.ts` "route 1"; route 2 "route 2" and `migration-backup.test.ts` "a current that failed only its migration"; route 3 "route 3"; forced saves "a forced save before the first autosave"; crash safety "a crash at each write step"; rejected writes, urgent saves, unreadable keys "the store alone"; wording `screens.test.ts` and `transfer.test.ts`.

## Review Triage Log

Build review (one Blind Hunter subagent, one-shot route): 11 findings; two real defects patched in the replace-the-oldest design, since superseded by the rotation below.

Independent review (four reviewers, 24 mutants) and resolve round 2026-12-23. The orchestrator guidance made "rotate" mean architecture 9.2's rotation.

- 1 (damaged cleared when planned, not stored; urgent save loses the text), 11 (a failed re-read of `current` clears it) — patched, with tests; re-armed in `send` when the `current` write fails, kept in `remember`.
- 2 (a later forced shift overwrites the copy), 6 (copy in backup 1 as a good slot), 7 (a forced save lost two good backups) — patched by the rotation: one slot, backup 1, recorded as failed; a forced save loses at most the oldest.
- 3 (an unreadable backup counted as empty) — patched for backup 1 and the copy: occupied, not written over. Backups 2 and 3 follow Story 7.2 (wording corrected by the follow-up).
- 4 (wording now untrue in `LoadFailed.tsx`, `ImportSave.tsx`, `transfer.test.ts`, epics 7.3, architecture 9.2) — patched; the epic 10 entry is dropped.
- 5, 8, 9 (tests that could not fail or passed without the behaviour) — rewritten; mutants m4, m12 and m14 of the review are killed, m8 is gone with its no-op change (finding 10, reverted).
- 12, 13 (architecture "Writes" exception; restating comments) — patched.
- 14 (deferred entries) — rewritten; lifetime and ranking bundled as one owner decision.
- 15 — dismissed or deferred as the review said.
