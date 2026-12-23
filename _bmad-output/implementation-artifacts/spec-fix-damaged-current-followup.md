---
title: 'Fix the remaining damaged-current findings from the second review of PR #80'
type: 'bugfix'
created: '2026-12-23'
status: 'in-review'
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

**Approach:** Keep the failed text pending until a settled write has stored `current` (owner guidance on finding 1). Patch findings 4 to 11. Findings 2 and 3 change wording only: the behaviour stays as Story 7.2 defines it. Finding 12 is retried by the next save (see Spec Change Log).

## Boundaries & Constraints

**Always:** the first test of finding 1 fails before the code changes, in its own `test:` commit. Writes stay backups first, `current` last, without waiting between them.

**Never:** change Story 7.2's rules for backups 2 and 3 or for what `shiftDown` moves. Do not make a forced save shift a failed backup 1. Do not await the copy (a `pagehide` save must not be held back). No new key, screen or dependency; no change under `.github/workflows/`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Same-tick rejection | failed `current`; two urgent saves in one tick, every write rejected; then a third urgent save | backup 1 holds the failed text; `current` is the third save | text stays pending after each rejected save |
| Retry past the interval | text already in backup 1 (retry), `current` write rejected, picture-current more than 10 minutes past `kept.at` | text still pending; the next save does not lose it | as above |
| Current stored | a settled write stored `current` | the text is no longer pending; a later save does not copy it again | N/A |
| Copy rejected, current stored | backup 1 write rejected, `current` stored | text stays pending (changed, see Spec Change Log): the next save of any kind, urgent or not, writes it to backup 1 again; the picture no longer claims backup 1 holds it | N/A |
| Reload after a partial rotation | writes stored for backup 2 and 1, then a crash; reboot; first save | backup 1 and backup 2 unchanged, `current` replaced | N/A |

</frozen-after-approval>

## Code Map

- `src/runtime/save-store.ts` -- `createSaveStore`: `damaged`, `kept`, `plan()`, `send`, `issue`, `due`, `remember`, `load`.
- `src/app/damaged-current.test.ts` -- the tests of the first fix; "a crash at each write step" and "the store alone" are changed here.
- `src/ui/LoadFailed.tsx`, `src/ui/ImportSave.tsx`, `src/ui/screens.test.ts`, `src/ui/transfer.test.ts` -- the wording and its tests.
- `_bmad-output/planning-artifacts/game-architecture.md` (9.2, 9.4), `epics.md` (Story 7.2), `deferred-work.md`, `spec-fix-damaged-current-backup.md` -- documents.

## Tasks & Acceptance

**Execution:**
- [x] `src/app/damaged-current.test.ts` -- (finding 1) two same-tick urgent saves with every write rejected, then a third; a retry past the interval with the text already in backup 1; (finding 4) the crash test checks loadability with `broken.save.decode` and that the text is in backup 1 once `current` is written, plus reload after a partial rotation then a save; (finding 5) a test that fails if `send` stops clearing `kept`, or the surviving mutants are shown equivalent and their guards removed; behaviour names for the tests -- test first, `test:` commit, seen failing
- [x] `src/ui/screens.test.ts`, `src/ui/transfer.test.ts` -- (findings 9, 10) the new wording -- in the same `test:` commit
- [x] `src/runtime/save-store.ts` -- (1) `send` takes the pending text; `issue` does not clear `damaged`; `send` clears it when a settled write stored `current`; a rejected copy resets the picture of backup 1 (5) drop equivalent `kept` guards (6) `plan().write` pushes (7) rename the shadowing `kept` in `load` (8) comments keep only decisions
- [x] `src/ui/LoadFailed.tsx`, `src/ui/ImportSave.tsx` -- (9) "if it can be read" (10) the copy of a running game is "kept in your backups" without naming backup 1
- [x] architecture 9.2 and the spec of the first fix (2, 3, 11), `epics.md` Story 7.2 pointer (11), `deferred-work.md` (11, resolved lines)

**Acceptance Criteria:**
- Given a failed `current`, when two urgent saves in one tick are both rejected and a third urgent save is stored, then backup 1 holds the failed text.
- Given an unreadable backup 2 or 3, when a save shifts, then Story 7.2's rules apply unchanged and the documents no longer say otherwise.
- Given the failed screens, when the player is asked to confirm, then the copy is described as made if the text can be read.

## Implementation Notes

- Finding 1: `issue` no longer clears `damaged`; `send` takes it as `failed` and clears it when a settled write stored `current` (`!failedKeys.includes(KEYS[0])`). A rejected backup 1 write resets `raws[1]`, because an urgent save skips the re-read that would correct the picture. The `copied` parameter and the `issued === mine` guard are gone: with `damaged` kept until stored, `copied && ...` was equivalent (only a copy writes backup 1 while a text is pending) and the guard had nothing left to guard.
- Review round 1 (three reviewers) found the same-tick case with a mixed outcome: a save that skipped the copy because an earlier save in the tick had issued it, and the earlier one was rejected. `send` now keeps the text pending until `current` is stored and backup 1 holds the text (`raws[1] === failed`, or backup 1 is unreadable), and a rejected backup 1 write re-arms it. A side effect, owner-to-confirm: the documented gap "copy rejected, `current` stored" (finding 12) is now retried by the next save, so the text is lost only if the page closes first.
- Finding 5, mutants: `damaged === failed` and `copied &&` were equivalent and are removed. `kept = null` in `send` and the two `kept` resets in `remember` and `load` could not be told from a stale `kept` (it is read only while `raws[1] === kept.text`, and a copy sets it again), so they are removed too. The surviving-mutant check was re-run by hand on `send`: removing the `raws[1]` reset fails three tests; the pending clear fails seven.
- Findings 2 and 3 are wording: architecture 9.2, the first fix's spec and the open deferred entries. The behaviour (a forced save in the session that kept the text writes its new save over backup 1; backups 2 and 3 follow 7.2) is unchanged. Owner-to-confirm, recommended accept.
- Finding 10: the preview now says the game is "kept in your backups first", true when `current` failed and a backup was restored (backup 1 is then the failed text, the game's source is backup 2). The same untruth in `src/app/transfer.ts` (failed import write message) is deferred.
- Test mapping: finding 1 `damaged-current.test.ts` "two same-tick saves that are both rejected" and "a retry that finds it in backup 1 is rejected"; the pending clear "stops holding the text once a save has stored current"; the picture "writes the text again when its backup 1 write was rejected and current was stored" (urgent) and "writes the text again on the next ordinary save when…" (not urgent); finding 4 "a crash at each write step" and "after a reload that follows a half-stored rotation"; findings 9 and 10 `screens.test.ts` and `transfer.test.ts`. Five finding-1 tests failed on the old code (seen); "stops holding the text once a save has stored current" and the strengthened crash test pass on it and are regression guards.

- Review round 2 (PR #81): `remember` keeps a re-armed text while the re-read shows backup 1 does not hold it (finding 1). Tests: "writes the text again on the next ordinary save…" (failed first, own `test:` commit); "counts the interval from backup 1 as read…" (the `due` guard); the forced save in "treats an unreadable backup 1 as occupied" (the `|| unreadable[1]` clear); "shifts backup 1 over an unreadable backup 2…" (acceptance criterion 2). Finding 8 is deferred and documented in architecture 9.2.

## Spec Change Log

- 2026-12-23, review of PR #81, finding 4 (owner guidance on finding 1): the matrix row "Copy rejected, current stored" read "text not pending (documented gap, finding 12)" and the Approach left finding 12 as documented. Both now say the text stays pending and the next save of any kind retries it, which is what the code did for urgent saves. Finding 1 of that review: `remember` cleared the text on a re-read that found `current` good, so a 30 s autosave lost it; it now keeps it until backup 1 holds it. KEPT from the frozen intent: the owner decision that the failed text must not be lost before it is in a backup. The row "Retry past the interval" is unchanged: its retry still ends with the text pending until `current` is stored.

## Review Triage Log

Three layers ran as subagents (Blind Hunter, Edge Case Hunter, Verification Gap; sonnet, high). One pass, no loopback.

| Finding | Verdict | Evidence / route |
|---|---|---|
| Same-tick pair: the first save's copy and `current` rejected, the second (copy skipped) stores `current`, so the text is lost (all three layers) | medium | Reproduced in a test (failed first). Patch: `send` clears the pending text only when `current` is stored and backup 1 holds the text, and a rejected backup 1 write re-arms it. Tests: "later one in the same tick stores current", "settles after a later save has stored current". |
| The removed `issued === mine` guard lets a late settlement act on a newer picture | low | The re-arm and the `raws[1]` reset are correct whenever they run: a rejected copy always means backup 1 lacks the text, and a later copy sets `raws[1]` again. Mutation: removing the re-arm fails the out-of-order test. No change. |
| `issued` may be a dead counter | false | `write` reads it (`issued !== before`) to skip a stale re-read. |
| No test that each key is written once per save | low | Rejected: the crash test counts the stored writes per step (3 or 4) and the forced test asserts unique keys; no path writes a key twice. |
| Removing the `kept` resets rests on an argument | low | Rejected: `due` reads `kept` only while `raws[1] === kept.text`, and a copy that sets `raws[1]` to that text sets `kept` too. |
| Wording changes (findings 2, 3) have no tests | low | Wording only, by the owner guidance; nothing to execute. Owner-to-confirm in the PR. |
| The `transfer.ts` import-failure message has the same untruth | low | Deferred (`owner: unassigned`): outside findings 1 to 11. |
| Screen copy promises more than the store guarantees | low | Findings 9 and 10 ask for exactly this hedge; a rejected copy is now retried. |
| Spec bookkeeping (edited after `done`, empty logs, `note:` field) | low | Finding 11 asks for the front matter fix; this log is the fill. No change. |

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: exit 0
- `make lint unit` -- expected: exit 0
- `npm run test:e2e` -- expected: exit 0
