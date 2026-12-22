---
title: 'Story 7.2: Autosave, storage protocol and backups'
type: 'feature'
created: '2026-12-22'
baseline_commit: 'af769a342a7c6952ae87060bf9b2022c222ad3da'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `core.save` can write and read an envelope, but nothing stores it: each load is a new game, a crash costs the whole run, and a bad write could replace the only copy. Serves FR29, FR32, AR9, AR10 (ASVS 14.3.3, 16.5.1, 16.5.3; epics.md, Story 7.2). Not balance-affecting.

**Approach:** A DOM-free save store in `runtime/` implements the architecture 9.2 protocol (keys, time-spaced backups, backup shift before `current`, load order) over the `StorageAdapter` port, and an autosave drives it from a 30 s timer, hidden, `pagehide` and a checkpoint before Move on. The app boots from the store: it loads (restoring from a backup when `current` fails), hands the save's `highWater` to the runtime, and shows the "all keys fail" screen or the "Restored from backup N" notice as plain Preact components. Import is a slot that Story 7.4 wires (OD3a); migration is Story 7.3.

## Boundaries & Constraints

**Always:** `BACKUP_MIN_INTERVAL` (10 minutes) and the 30 s interval are constants in runtime code, not balance keys (OD1). The autosave listener is registered before `runtime.start()` and no event buffer is added (OD2). Every write is a whole valid envelope to one key, issued in order and without awaiting in between (a `pagehide` handler cannot await); the backup shift goes before `current`. A save is written only after `decode` accepts what `encode` produced. A slot that does not decode is never copied over another slot. A save newer than the build is refused and never falls back to a backup. While the "all keys fail" screen shows, no runtime exists and nothing is written. The screen shows a `SaveError`'s `message` only.

**Never:** Migrations, import or export text, settings, number formatting, `.github/workflows/`, balance keys, a new dependency, a change to the envelope or payload shape.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| First visit | no `sc:save:*` key | new game | N/A |
| Load, current good | valid `current` | state and `highWater` loaded; first start settles the gap since it once | N/A |
| Current bad | corrupt or invalid `current`, good `backup:2` | loads `backup:2`, notice "Restored from backup 2 (saved <time>)" | N/A |
| All bad | every present key fails | failure screen: new game, import slot; keys untouched until the player chooses | message only, no stack |
| Newer version | `current` has a higher `schemaVersion` | refused, message names the version, no fallback | as above |
| Rotation due | `current` is 10 minutes or more away from `backup:1` | writes `3<-2`, `2<-1`, `1<-current`, then `current` | N/A |
| Rotation not due | under 10 minutes | only `current` is written | N/A |
| Forced | before Move on (when it will act), import, migration | `3<-2`, `2<-1`, `1<-new`, then `current<-new` | N/A |
| Crash | storage fails after the Nth write, N from 0 | a fresh load finds a valid `current` or backup | N/A |
| Unwritable state | `encode` throws, or its text does not decode | nothing written, error reported | the old keys stay |
| Storage failure | write rejects | outcome says which keys failed, error reported, next save re-reads the keys | game keeps running |

</frozen-after-approval>

## Code Map

- `src/core/save/index.ts` -- `core.save.encode`/`decode`, `SaveError`; reused, not changed. `src/core/index.ts` -- `normalizeLoaded` (called by `decode`), not changed. `src/core/offline/settle.ts` -- floors `minigameReadyAt` at 0.
- `src/runtime/runtime.ts` -- `createRuntime`: gains `onCheckpoint` (hidden, pagehide, before an action), `getSaveInput`, `isRunning`, debug `resetHighWater`; `steppedSinceAnchorMs` is folded into the saved `highWater`.
- New `src/runtime/save-store.ts` (keys, plan, write, load), `src/runtime/autosave.ts` (triggers), tests under `src/app/` (they need `platform/memory`).
- `src/platform/memory/storage.ts` -- `failAfter(n)`, `failReads`, `failRemoves`, `writeKeys`.
- New `src/app/boot.ts`, `src/app/main.ts` -- load, runtime, autosave, screens. New `src/ui/LoadFailed.tsx`, `src/ui/RestoredNotice.tsx`, `src/ui/App.tsx`.
- `src/debug/DebugPanel.tsx`, `tests/e2e/debug.spec.ts` -- Reset highWater enabled.
- `deferred-work.md` (18 entries owned here), architecture 9.2 "As built", `epics.md` (OD3a, OD2 notes), `sprint-status.yaml`.

## Tasks & Acceptance

**Execution:**
- [x] Tests first, own `test:` commit -- save-store, autosave, crash, boot, load-failed UI, runtime hooks, memory storage, e2e.
- [x] `src/platform/memory/storage.ts` -- fault injection.
- [x] `src/runtime/save-store.ts`, `autosave.ts`, `runtime.ts` (checkpoints, `getSaveInput`, `resetHighWater`) and `core/offline/settle.ts` (floors `minigameReadyAt` at 0, the one core change).
- [x] `src/app/boot.ts`, `main.ts`, `src/ui/*`, debug panel.
- [x] Docs, deferred-work, sprint status.

**Acceptance Criteria (test):**
- Autosave on 30 s, hidden, `pagehide`, and before Move on, import, migration -- `autosave.test.ts`.
- Keys, shift before `current`, crash after each write leaves a valid slot -- `save-store.test.ts`, `crash.test.ts`.
- Rotation spacing and forced rotation -- `save-store.test.ts`.
- Backup fallback and notice; all-fail screen and no overwrite; newer version refused -- `boot.test.ts`, `src/ui/screens.test.ts`, `tests/e2e/saves.spec.ts`.
- In-memory storage, fake clock, no browser -- every one of the above.

## Implementation Notes

- Layout: the store and the autosave are in `src/runtime/` (DOM-free; they take the `StorageAdapter` and a clock and timers by type from `core/ports`); `bootGame` is in `src/app/boot.ts`; tests live in `src/app/` because runtime may not import `platform/memory`. `GAME_VERSION` is `'0.1.0'` in `src/app/version.ts` (architecture 9.1's example; no build define exists).
- Forced rotation reading (owner-to-confirm): the epic says forced rotations "shift `2->3`, `1->2`, `current->1`". Built so that backup 1 holds the new save as well as `current` (the autosave is written, then `current->1`), so backup 1 is the exact state about to be replaced. The literal alternative leaves backup 1 up to 30 s older.
- Rotation check (owner-to-confirm): `|current.savedAt - backup1.savedAt| >= BACKUP_MIN_INTERVAL`, with no backup 1 counting as due, and only slots that decode move (a damaged slot is never copied over a good one). The architecture's wording ("current is at least the interval older than backup:1") reads backwards; this is the reading that makes backups at least ten minutes apart.
- A save newer than the build stops the load search (owner-to-confirm): falling back to an older backup would throw that progress away, then be overwritten by the next autosave.
- A Move on is saved from a new `Runtime.onCheckpoint('beforeAction')`, not from the `beforeMoveOn` event, because the event is delivered after the move. The event still triggers an ordinary save of the new location (the OD2 listener).
- `steppedSinceAnchorMs` is saved by folding it into the stored `highWater` (`Runtime.getSaveInput`), so the envelope is unchanged.
- `minigameReadyAt` is floored at 0 in `settleOffline`, not in `normalizeLoaded`: Story 7.1's tests keep a negative value from a save and that stays true.
- Reset highWater (debug) now enabled; the two e2e assertions that it was disabled are replaced by assertions that it works (the entry that owned this says to enable it).
- Import is a slot (`LoadFailed.importSlot`) that stays empty until Story 7.4 (OD3a): the criterion "offers import or a new game" is met for the new game only, so it is reported vacuous for import.
- Not done, by decision: `dispatch` on a stopped runtime still settles and applies (recorded in architecture 9.2); `pageshow` and the `persist` retry (re-owned to epic 10).

## Spec Change Log

## Review Triage Log

Three reviewers ran (Blind Hunter, Edge Case Hunter, Verification Gap; general-purpose, sonnet, high). Verdict, then route.

| # | Finding | Verdict | Evidence and route |
|---|---|---|---|
| E1, B6 | `startNewGame` run twice starts two games on one store | medium | Real (double activation). patch: idempotent, test added. |
| E3, B3 | After a failed write the next `hidden`/`pagehide` save waits on an async re-read | medium | Real: `write` chained `readAll().then(issue)`. patch: `urgent` writes skip the re-read; test fails without it. |
| E5, B4 | A transient read error on `current` falls back to a backup that the next autosave then writes over it | medium | Real data-loss path. patch: a key that cannot be read ends the search (failure screen), test fails without it; my earlier test asserting the fall-back replaced. |
| E4 | An adapter whose `write` throws synchronously leaves the picture unchecked | low | Port returns a promise; the guard is four lines and the case reaches `write`'s catch otherwise. patch, test added. |
| B1, V2 | `resolved`/`note` lines landed under section headings in `deferred-work.md` | medium | Real, from my split script. patch: moved to their entries, blank lines restored. |
| B5 | New-game copy says "damaged save" for a newer-version or unreadable save | low | Real wording. patch: "replaces the saves listed here the next time the game saves". |
| V1 | Boot order (autosave before start) not verified through `bootGame` | low | Real gap. patch: `beforeStart` test asserts the timer is armed and the runtime not running. |
| E2, B8 | Half-started runtime leaks when `start` throws | false | `runtime.start` reads both clocks before subscribing or scheduling (test "a wall clock that throws in start() leaves nothing running"); `beforeStart` throws before `start`. |
| E6 | `core.apply` could throw in the Move on pre-check | false | A refused Move on returns the same state (architecture 4.2; tested "does not save for a Move on the core refuses"); a throw there is reported by the checkpoint and `apply` would throw next. |
| E7 | The timer chain ends if a tick finds the runtime not running | low | Known and recorded (deferred entry, `owner: epic 10`). carried |
| E8, E9 | `main.ts` swallows a failed `startNewGame` or failed boot | low | Boot failure and fatal-error routing stay with Story 10.1 (OD3e). defer, no new entry |
| E10, E11, E12, B2, V3 | Spec Code Map names `core/index.ts`, `writeCount`, `load-failed.test.ts`, architecture 7.2 | low | Agent-owned Code Map text corrected; the build notes already said the floor is in `settleOffline`. |
| B7 | `role="alert"` on a whole section, no focus management, status region announced on mount | medium (unverified) | Real accessibility question that needs a screen reader. defer: `owner: epic 10`, PR checklist entry. |
| B9 | Forced saves bypass the 10 minute spacing | false | The criterion makes forced rotations unconditional ("forced rotations happen before a migration, an import and any Move on"). |
| B10 | Move on check relies on `apply` returning the same object when refused | low | Core contract (architecture 4.2) and the refused-Move-on test pins it. |
| B11 | `GAME_VERSION` is a literal | low | Informational field. defer: `owner: story 7.6`. |
| B12 | A full decode on every save | low | A save is a few kilobytes (architecture 9.4); rejected as a guard adding complexity. |
| B13 | The e2e negative check uses a fixed 500 ms wait | low | No write can be observed except by waiting; the unit test (`boot.test.ts`, no writes through timers and lifecycle) is the exact check. |
| B14 | No player-visible signal for a failing save | medium | Already recorded, `owner: story 7.6` (new entry). carried |
| V4 | Golden report unchanged not confirmed | false | `make integration` ran green and the golden comparison in `make unit` passed; no file under `tests/fixtures` or `reports` changed. |

### Second pass (independent review of PR #73, then resolve and fix, 2026-12-22)

Four reviewers ran (Blind Hunter, Edge Case Hunter, Verification Gap with 32 mutants, Acceptance Auditor). 26 findings.

| # | Finding | Route |
|---|---|---|
| 1, 5, 6 | Mutants M13-M16 survived (`import`/`migration` not forced, `urgent` dropped, `highWater` replaced by `savedAt`) | patch: tests that fail for each mutant (`autosave.test.ts`) |
| 2 | A save queued behind a re-read overwrote a later urgent save | patch: `urgentIssued` guard in `save-store.ts` `write`; test fails without it |
| 3 | Forced save does not back up the pre-migration `current` (architecture 9.3) | defer: `owner: story 7.3` (and 7.4 split out) |
| 4 | New game with no confirmation (WCAG 3.3.6) and untrue copy | patch: confirm step in `LoadFailed`, copy reworded; "Try again" not built, owner-to-confirm |
| 7, 8 | `arm()` after a throwing trigger; forced `saveNow` on a stopped runtime read as success | patch: `saveNow` is `async`, `arm()` first; forced stopped resolves `{ ok: false, failedKeys: [] }` |
| 9 | Debug test passed without the hook | patch: test that fails without it. The premise "no offer for the gap it skips" does not hold: the hook catches up first, which credits an open gap. The hook comment is corrected. |
| 10-14 | Vacuous or over-claiming tests (checkpoint, crash, boot, hidden then pagehide, e2e title) | patch: strengthened or retitled; crash test now pins the write order and compares storage to each prefix of it |
| 15-19, 22 | Comment, `resetHighWater` zeroing, `savedAt` Invalid Date, prop types | patch |
| 20, 21 | Architecture 8.3 and 10 text, deferred entry owners | patch |
| 23-25 | Unreadable backup behind a good `current`; focus and announcements; two tabs and re-arm | defer: `owner: unassigned`, `epic 10`, `owner decision` |
| 26 | Repeated forced rotations evict spaced backups | dismissed: follows the AC |

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: passes
- `make lint unit` -- expected: passes
- `make integration` -- expected: passes, golden harness report unchanged
- `npm run test:e2e` -- expected: passes
