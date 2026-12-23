---
title: 'Fix the remaining damaged-current findings from the second review of PR #80'
type: 'bugfix'
created: '2026-12-23'
status: 'in-progress'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'b0d08ca982c2b6df8d43a6c3aac813c756272da4'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/spec-fix-damaged-current-backup.md'
  - '{project-root}/_bmad-output/planning-artifacts/game-architecture.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** PR #80 (`spec-fix-damaged-current-backup.md`) keeps a failed `current` in backup 1 before it is overwritten. A second independent review found a path that still loses the text: two urgent saves in one tick (`hidden`, then `pagehide`) with every write rejected leave nothing armed, so a third urgent save overwrites `current` (finding 1). It also found tests that cannot fail, surviving mutants, wording on the failed screens and in the documents that says more than the code does, and stale deferred entries (findings 2 to 11 of `.orchestrator/reports/fix-damaged-current-review2.md`).

**Approach:** Keep the failed text pending until a settled write has stored `current` (owner guidance on finding 1). Patch findings 4 to 11. Findings 2 and 3 change wording only: the behaviour stays as Story 7.2 defines it. Finding 12 stays as documented.

## Boundaries & Constraints

**Always:** the first test of finding 1 fails before the code changes, in its own `test:` commit. Writes stay backups first, `current` last, without waiting between them.

**Never:** change Story 7.2's rules for backups 2 and 3 or for what `shiftDown` moves. Do not make a forced save shift a failed backup 1. Do not await the copy (a `pagehide` save must not be held back). No new key, screen or dependency; no change under `.github/workflows/`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Same-tick rejection | failed `current`; two urgent saves in one tick, every write rejected; then a third urgent save | backup 1 holds the failed text; `current` is the third save | text stays pending after each rejected save |
| Retry past the interval | text already in backup 1 (retry), `current` write rejected, picture-current more than 10 minutes past `kept.at` | text still pending; the next save does not lose it | as above |
| Current stored | a settled write stored `current` | the text is no longer pending; a later save does not copy it again | N/A |
| Copy rejected, current stored | backup 1 write rejected, `current` stored | text not pending (documented gap, finding 12); the picture no longer claims backup 1 holds it | N/A |
| Reload after a partial rotation | writes stored for backup 2 and 1, then a crash; reboot; first save | backup 1 and backup 2 unchanged, `current` replaced | N/A |

</frozen-after-approval>

## Code Map

- `src/runtime/save-store.ts` -- `createSaveStore`: `damaged`, `kept`, `plan()`, `send`, `issue`, `due`, `remember`, `load`.
- `src/app/damaged-current.test.ts` -- the tests of the first fix; "a crash at each write step" and "the store alone" are changed here.
- `src/ui/LoadFailed.tsx`, `src/ui/ImportSave.tsx`, `src/ui/screens.test.ts`, `src/ui/transfer.test.ts` -- the wording and its tests.
- `_bmad-output/planning-artifacts/game-architecture.md` (9.2, 9.4), `epics.md` (Story 7.2), `deferred-work.md`, `spec-fix-damaged-current-backup.md` -- documents.

## Tasks & Acceptance

**Execution:**
- [ ] `src/app/damaged-current.test.ts` -- (finding 1) two same-tick urgent saves with every write rejected, then a third; a retry past the interval with the text already in backup 1; (finding 4) the crash test checks loadability with `broken.save.decode` and that the text is in backup 1 once `current` is written, plus reload after a partial rotation then a save; (finding 5) a test that fails if `send` stops clearing `kept`, or the surviving mutants are shown equivalent and their guards removed; behaviour names for the tests -- test first, `test:` commit, seen failing
- [ ] `src/ui/screens.test.ts`, `src/ui/transfer.test.ts` -- (findings 9, 10) the new wording -- in the same `test:` commit
- [ ] `src/runtime/save-store.ts` -- (1) `send` takes the pending text and whether this save wrote the copy; `issue` does not clear `damaged`; `send` clears it when a settled write stored `current`; a rejected copy resets the picture of backup 1 (5) drop equivalent `kept` guards (6) `plan().write` pushes (7) rename the shadowing `kept` in `load` (8) comments keep only decisions
- [ ] `src/ui/LoadFailed.tsx`, `src/ui/ImportSave.tsx` -- (9) "if it can be read" (10) the copy of a running game is "kept in your backups" without naming backup 1
- [ ] architecture 9.2 and the spec of the first fix (2, 3, 11), `epics.md` Story 7.2 pointer (11), `deferred-work.md` (11, resolved lines)

**Acceptance Criteria:**
- Given a failed `current`, when two urgent saves in one tick are both rejected and a third urgent save is stored, then backup 1 holds the failed text.
- Given an unreadable backup 2 or 3, when a save shifts, then Story 7.2's rules apply unchanged and the documents no longer say otherwise.
- Given the failed screens, when the player is asked to confirm, then the copy is described as made if the text can be read.

## Implementation Notes

## Spec Change Log

## Review Triage Log

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: exit 0
- `make lint unit` -- expected: exit 0
- `npm run test:e2e` -- expected: exit 0
