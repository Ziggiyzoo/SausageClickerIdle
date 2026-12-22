---
title: 'Story 7.2: Autosave, storage protocol and backups'
type: 'feature'
created: '2026-12-22'
baseline_commit: 'af769a342a7c6952ae87060bf9b2022c222ad3da'
status: 'in-progress'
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

- `src/core/save/index.ts` -- `core.save.encode`/`decode`, `SaveError`; reused, not changed. `src/core/index.ts` -- `normalizeLoaded` (called by `decode`); gains `minigameReadyAt` floor at 0. `src/core/offline/settle.ts` -- clamps `minigameReadyAt` at 0.
- `src/runtime/runtime.ts` -- `createRuntime`: gains `onCheckpoint` (hidden, pagehide, before an action), `getSaveInput`, `isRunning`, debug `resetHighWater`; `steppedSinceAnchorMs` is folded into the saved `highWater`.
- New `src/runtime/save-store.ts` (keys, plan, write, load), `src/runtime/autosave.ts` (triggers), tests under `src/app/` (they need `platform/memory`).
- `src/platform/memory/storage.ts` -- `failAfter(n)`, `failReads`, `failRemoves`, `writeCount`.
- New `src/app/boot.ts`, `src/app/main.ts` -- load, runtime, autosave, screens. New `src/ui/LoadFailed.tsx`, `src/ui/RestoredNotice.tsx`, `src/ui/App.tsx`.
- `src/debug/DebugPanel.tsx`, `tests/e2e/debug.spec.ts` -- Reset highWater enabled.
- `deferred-work.md` (18 entries owned here), architecture 7.2 and 9.2 "As built", `epics.md` (OD3a, OD2 notes), `sprint-status.yaml`.

## Tasks & Acceptance

**Execution:**
- [ ] Tests first, own `test:` commit -- save-store, autosave, crash, boot, load-failed UI, runtime hooks, memory storage, e2e.
- [ ] `src/platform/memory/storage.ts` -- fault injection.
- [ ] `src/runtime/save-store.ts`, `autosave.ts`, `runtime.ts`, `settle.ts` and `core/index.ts` clamp.
- [ ] `src/app/boot.ts`, `main.ts`, `src/ui/*`, debug panel.
- [ ] Docs, deferred-work, sprint status.

**Acceptance Criteria (test):**
- Autosave on 30 s, hidden, `pagehide`, and before Move on, import, migration -- `autosave.test.ts`.
- Keys, shift before `current`, crash after each write leaves a valid slot -- `save-store.test.ts`, `crash.test.ts`.
- Rotation spacing and forced rotation -- `save-store.test.ts`.
- Backup fallback and notice; all-fail screen and no overwrite; newer version refused -- `boot.test.ts`, `load-failed.test.ts`, e2e.
- In-memory storage, fake clock, no browser -- every one of the above.

## Implementation Notes

## Spec Change Log

## Review Triage Log

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: passes
- `make lint unit` -- expected: passes
- `make integration` -- expected: passes, golden harness report unchanged
- `npm run test:e2e` -- expected: passes
