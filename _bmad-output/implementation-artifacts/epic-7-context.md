# Epic 7 Context: Saves, settings and number formatting

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

A player keeps their progress across sessions, can move it between devices, can recover from a corrupt save, and chooses how numbers look. The epic carries the save format and migration rules (AR9, AR10), input validation of untrusted saves (ASVS V2, V5) and device-level settings. None of its stories change balance.

## Stories

- Story 7.1: Save envelope and payload schema
- Story 7.2: Autosave, storage protocol and backups
- Story 7.3: Migration chain and fixtures
- Story 7.4: Export and import
- Story 7.5: Number formatting
- Story 7.6: Settings and Copy diagnostics

## Requirements & Constraints

- A save is an envelope (`format`, `schemaVersion`, `gameVersion`, `configHash`, `savedAt`, `highWater`, CRC32 `checksum` over the canonical payload JSON, `payload`). The checksum detects truncation, not tampering. `configHash` is informational and never gates a load.
- Saves and imports are untrusted: strict valibot schemas, bounded numbers, strings and arrays, `Big` fields through `decodeBig`, no `Object.assign` of parsed data into live objects.
- A save with a newer `schemaVersion` than the build is refused and the message names the version. Failures are typed errors that name the cause; no stack trace reaches the player.
- Settings are device-level (`sc:settings`), never part of the payload, so importing a save does not change them.
- Not saved: active customer, active rival event and its boundaries, click tokens, outbox, derived values, entitlements, generated content, mini-game sessions.
- Number formats are pure `format(Big, settings)` functions outside core.

## Technical Decisions

- Modules: `core/save` (envelope, migrations, codec, validate), `platform/web/storage.ts`, `ui/format`, `ui/settings`. Core stays free of DOM and `Date`; the caller passes `savedAt` and `highWater`.
- Keys: `sc:save:current`, `sc:save:backup:1..3`, `sc:settings`. Autosave every 30 s and on hidden, `pagehide`, before Ascend, Move on, import and migration. Backups rotate on a time spacing (`BACKUP_MIN_INTERVAL`, 10 minutes), not per write; write the backup shift first and `current` last. These two constants live in save and app code, not in `balance.ts` (owner decision OD1).
- Load order: current, then backups 1 to 3; if all fail, offer import or a new game and never overwrite the corrupt keys.
- Migrations are pure functions N to N+1, each with its own input schema; defaults for new fields are set in the migration, never at the read site. Every released `schemaVersion` keeps a committed fixture.
- Export is `SC1:` plus base64url of the envelope JSON; file export is the same JSON. Import runs size check, decode, parse, prototype-key rejection, envelope schema, migrate, payload schema, semantic checks, preview, forced backup, commit.
- RNG: `restoreRng` takes exactly the five known streams; a future added stream bumps `schemaVersion` and its migration derives it from the saved seed (owner decision OD5).

## Cross-Story Dependencies

- 7.2 wires storage and autosave to 7.1's encode and decode; 7.3 builds the migration chain on 7.1's envelope; 7.4 reuses 7.1's decode for import; 7.6 adds settings and diagnostics that include the save export.
- Epic 6 left a load-time normaliser (`core.normalizeLoaded`) and saved fields (`minigameReadyAt`, `beforeYouGo`, `dimensionScope`) that the 7.1 decoder must carry.
