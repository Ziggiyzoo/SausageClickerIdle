---
title: 'Story 7.1: Save envelope and payload schema'
type: 'feature'
created: '2026-12-22'
baseline_commit: '90f15a04a608a807b9809bac7331c39935d14c8d'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `serializeState` writes a flat JSON-clean object, but nothing wraps it, checks it, or reads it back, so a corrupt, truncated or hand-edited save cannot be told from a good one. Serves FR30, AR9, NFR7 (ASVS 2.2.1, 15.3.5; epics.md, Story 7.1). Not balance-affecting.

**Approach:** A pure `core/save` module encodes a state into the architecture 9.1 envelope (CRC32 over canonical payload JSON) and decodes text back through strict valibot schemas, `decodeBig` and the semantic checks that earlier stories deferred to the loader. Failures are a typed `SaveError` naming the cause. Storage, autosave and backups are Story 7.2; migrations 7.3; import 7.4.

## Boundaries & Constraints

**Always:** The payload is the flat shape `serializeState` returns plus the persisted events-countered count (`counters`). Unknown keys are refused at every level. A decode returns a frozen `GameState` with the transient fields reset (full click bucket at the loaded time, no event, no outbox, no welcome-back, revision 0), runs `normalizeLoaded`, then the win check. `schemaVersion` 1 requires exactly the five RNG streams (OD5). Core stays free of `Date` and DOM: the caller passes `savedAt`, `highWater`, `gameVersion`.

**Never:** Storage, keys, backups, autosave, migrations, import or export text, settings, any `src/ui`, `src/runtime` or `src/app` change, balance or config keys, `.github/workflows/`, a new dependency.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Round trip | any reachable state | deep-equal to the original minus the dropped fields | N/A |
| Truncated or damaged JSON | text cut short | `SaveError` code `unreadable` | message names the cause, no stack |
| Bad checksum | payload edited after encode | `SaveError` code `checksum` | as above |
| Newer version | `schemaVersion` above the build's | `SaveError` code `newer-version`, message names the version | never downgraded |
| Wrong format or extra key | other `format`, unknown envelope or payload key | `SaveError` code `format` or `invalid` | as above |
| Corrupt value | negative Cash, fractional level, unknown item, bad place, missing stream | `SaveError` code `invalid`, message names the field | as above |
| Retuned cap | dividend level above the current top level, bonus above `SHARES_DOMINANCE_MAX` | clamped, not refused | N/A |
| Oversized text | over 1 MiB | `SaveError` code `too-large` | before parsing |

</frozen-after-approval>

## Code Map

- `src/core/state/state.ts` -- `serializeState` (the payload); gains `eventsCountered`. `src/core/state/types.ts`, `apply.ts` (`counterEvent`) -- the new count.
- `src/core/index.ts` -- `createCore` exposes `save`; `normalizeLoaded` is called by decode. `src/core/state/dividend.ts` -- export `topLevel`.
- `src/core/big/codec.ts` (`decodeBig`), `src/core/rng` (`STREAM_NAMES`, `restoreRng`), `src/core/config/hash.ts` (canonical form, reused for the checksum).
- New `src/core/save/`: `crc32.ts`, `error.ts`, `payload.ts` (the strict schemas and the semantic checks), `index.ts` (`createSave`), tests. `src/core/big/codec.ts` (`encodeBig` normalizes), `src/sim/shipped-save.test.ts`.
- `deferred-work.md` -- the 19 entries owned by this story closed or re-owned. `epics.md` has no change in this story: its note that Story 7.2 builds the screen with a new-game choice and an import slot, and 7.4 wires import into it (OD3a), is added in 7.2.

## Tasks & Acceptance

**Execution:**
- [x] Tests first (own `test:` commit): `src/core/save/save.test.ts`, `save-property.test.ts`, `crc32.test.ts`, the events-countered tests.
- [x] `src/core/save/*`, `GameState.eventsCountered`, `createCore().save`, `topLevel` export.
- [x] `deferred-work.md`, architecture 9.1, spec and `sprint-status.yaml` updated (the `epics.md` note belongs to Story 7.2).

**Acceptance Criteria (test):**
- Envelope fields and CRC32 over canonical payload JSON -- `save.test.ts` ("envelope").
- Payload holds only the 9.1 fields; each excluded item asserted -- `save.test.ts` ("payload").
- Strict schema, `decodeBig` for Big fields -- `save.test.ts` ("decode").
- Round trip over reachable states (property) -- `save-property.test.ts`.
- Corrupt checksum or truncated JSON gives a typed error with no stack -- `save.test.ts` ("failures").

## Implementation Notes

- Payload group names of architecture 9.1 are kept as documentation only; the payload stays flat, as `serializeState` already is (owner-to-confirm).
- Reversal from the first build: fields a save lacks (`region`, `location`, `arrivedAt`, `endOfSlice`, `debugUsed`, the rest) are refused, not defaulted. No pre-7.1 save exists, and architecture 9.3 puts defaults in migrations. This closed the deferred entries that asked for a default (owner-to-confirm 2 in the PR).
- A load can carry the events the win check raises (`win`, `regionComplete`): the Always line's "no outbox" means nothing from play. A save that already records its win raises none, so nothing is announced twice.
- `encodeBig` now normalizes the mantissa before writing: the round-trip property found that `add` can leave `0.999999999999998e5`, which `decodeBig` refuses (regression test in `codec.test.ts`). The value moves by at most a couple of ulps, inside the library's own normalization.
- The load runs the win check after `normalizeLoaded` (Epic 4 retro F14). `settleOffline` can leave a peak share lower than the live share, so the round-trip property compares against a checked reference.
- Dividend levels above the current top level and dominance bonuses above `SHARES_DOMINANCE_MAX` are clamped, everything else refused (owner-to-confirm).
- A new `eventsCountered` field on `GameState` (not a derive input) carries the `counters` entry; the derive memo-key test lists it as not an input.
- Only `eventsCountered` exists of the `counters` group today; `dimension`, permanent tree and `achievements` arrive with their stories and a migration.

## Spec Change Log

- Review round 1: the frozen Always line says the transient fields reset to "no outbox"; a load can carry the events its win check raises. The frozen block is not edited; the Implementation Notes and architecture 9.1 state the exact rule, and the test asserts it. The Intent also says over "1 MiB": the limit is 1,048,576 characters (UTF-16 units), per architecture 9.4 as corrected.

## Review Triage Log

Three reviewers ran (Blind Hunter, Edge Case Hunter, Verification Gap; general-purpose, sonnet, high). Verdict, then route.

| # | Finding | Verdict | Evidence and route |
|---|---|---|---|
| VG1 | Boundary rules (time order, non-event kind with handler, event kinds in a text) untested | medium | Verified: no test reached `b.at < last` or the accepting branch. patch: three tests added. |
| VG2 | `owned` at the safe-integer limit not derived | low | Ran `derive` at 9e15: finite, no hang. patch: test added. |
| VG3 | Property tests match the message, not `SaveError` | low | patch: now `toThrow(SaveError)`. |
| EC1, B2 | Deeply nested payload overflows the stack in `canonical` | medium | Corrected in review: on V8 `JSON.parse` itself overflows (about 3000 levels) and that is typed `unreadable`; the `RangeError` catch around `canonical` is unreachable on V8 and kept for engines with other stack limits (Safari). The test asserts `unreadable`. |
| EC3 | `time`, `pending` near `MAX_VALUE` load, then every step throws | medium | patch: time-like fields bounded to the safe-integer range, test added. |
| EC6 | A conquered record for a place not yet reached | medium | Only existence was checked. patch: a record may not be ahead of the player; the property confirms no reachable state breaks it. |
| EC7 | `arrivedAt` or `win.heldSince` after `time` | medium | patch: refused; the property confirms Move on, win and settle keep them at or before `time`. |
| EC8 | `shares` above `sharesEarned` by one rounding step is refused | medium | Real: normalizing a written Big can move a value by an ulp. patch: same slack as the spent check, test added. |
| EC11 | Comment says `counters` object | low | patch: comment says architecture 9.1 `counters`. |
| EC14, B10 | Checksum covers parsed values, not raw text | low | By design (9.1); patch: the limit is a comment on `checksumOf`. |
| EC4, EC5 | Saved boundaries already due, or more due than `MAX_BOUNDARIES_PER_STEP`, or duplicated | medium, unverified | No non-event boundary kind exists to save, so unreachable today. defer: `owner: epic 9`, the first story to save one. |
| EC2, B1 | `encode` writes what `decode` may refuse (non-finite value, over 1 MiB) | medium | Needs a write-side check where autosave can act on it. defer: `owner: story 7.2`. |
| EC9 | `fromParts` could still leave a mantissa outside [1, 10) | low | Not shown to happen; a guard adds a branch for nothing seen. rejected. |
| EC10 | Handler set could drift from `step`'s map | false | `boundaryKinds` and `step` are built from the same `events.handlers` and `extraHandlers` objects in `createCore`. |
| EC12, EC13 | A `SaveError` carries `.stack`, other errors can escape | low | The message is what a player sees; escapes closed by EC1. Noted in the PR. |
| B3 | Metadata is outside the checksum | false | Architecture 9.1 puts the checksum over the payload; the envelope schema bounds the metadata. |
| B4 | No committed v1 fixture | false | Story 7.3's acceptance criteria own fixtures. |
| B5 | Retune policy inconsistent (cap versus refuse) | low | Stated in architecture 9.1 and listed owner-to-confirm in the PR. |
| B8 | `normalizeLoaded` repeats some strict checks | low | Harmless overlap, kept: other callers use it. |
| B9 | A pending welcome-back is lost on reload | false | Story 6.3 decided it: an unclaimed offer is dropped on a load. |
| B6, B11 | Duplicated `clip`, literal, double `configHash`; weak Big comparison | low | `SAVE_FORMAT` now used; rest rejected as cosmetic. |
| B12 | Scope: `eventsCountered`, `encodeBig` | low | Both are in the spec's Implementation Notes and the PR. |

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: passes
- `make lint unit` -- expected: passes
- `make integration` -- expected: passes, golden harness report unchanged
