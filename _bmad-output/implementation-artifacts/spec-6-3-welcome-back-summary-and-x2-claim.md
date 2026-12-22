---
title: 'Story 6.3: Welcome-back summary and x2 claim'
type: 'feature'
created: '2026-12-22'
baseline_commit: '2f797b75b8f7abbdba4c6f2c09af694c6e118528'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A settle that credits an absence leaves the player nothing to hold: no pending summary, and no way to take the one-time x2 on the offline earnings. Serves FR25, G1, UX-DR7 (data only) (epics.md, Story 6.3). Balance-affecting.

**Approach:** A settle that credits at least `WELCOME_BACK_MIN_SECONDS` stores a pending welcome-back record (the summary and an unclaimed x2 offer) in `GameState`. `apply({type:'claimWelcomeBack', band})` pays `cashEarned * MINIGAME_REWARD_CAP * bandFraction`, marks the offer claimed and starts the shared `MINIGAME_COOLDOWN`. Reward bands and `resolveBand(gameId, score)` come from a new `minigames` config table. The band comes from a test or debug input only: the real mini-game is Epic 9.

## Boundaries & Constraints

**Always:** The lowest band is always paid. The cooldown is one shared state field (owner decision OD5), stored as an absolute simulation time, and time away counts towards it. Move on keeps the record and the cooldown (D16). A rejected claim returns the same state object. The band is untrusted input (ASVS 2.2.1).

**Never:** The welcome-back screen (Epic 10), the real mini-game, an AdProvider (owner decision OD6, `owner: epic 9`), the before-you-go boost (6.4), wiring "drop the offer on load" into a real save load (owner decision OD3, `owner: story 7.2`), `mixed` profile claims (6.6), any dependency, `.github/workflows/`, targets, `TOLERANCE`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Settle credits enough | credited >= `WELCOME_BACK_MIN_SECONDS` and > 0 | `welcomeBack` = summary + unclaimed offer | N/A |
| Settle credits too little | credited below the minimum | no record; an older pending one is kept | N/A |
| Claim | offer unclaimed, cooldown passed, valid band | Cash + `cashEarned * CAP * fraction`, offer claimed, cooldown set | N/A |
| Lowest band | band `bad` | still paid `cashEarned * CAP * 0.4` | N/A |
| Second claim | offer already claimed | `'claimed'`, same state object | N/A |
| Claim in cooldown | `time < minigameReadyAt` | `'cooldown'`, same state object | N/A |
| No offer | `welcomeBack` null | `'noOffer'`, same state object | N/A |
| Bad band | not one of the four ids, or not a string | `'unknown'`, same state object | untrusted payload |
| Time away | a settle of `awaySeconds` | `minigameReadyAt` moves back by `awaySeconds` | N/A |
| Move on | pending record, cooldown running | both kept | N/A |
| Reload with unclaimed offer | `dropUnclaimedOffer(state)` | record null (the record is never saved, so a claimed one goes too) | pure function, unwired |
| `resolveBand` | score s >= 0 | highest band whose `minScore <= s`; lowest for any s >= 0 | unknown game or bad score throws |
| Harness `active` | pending offer, `miniGameBand` set | claims once, run passes | N/A |

</frozen-after-approval>

## Code Map

- `src/core/state/types.ts`, `state.ts` -- `GameState.welcomeBack` and `minigameReadyAt`; `OfflineSummary` moves here; `serializeState` saves `minigameReadyAt` only.
- `src/core/offline/settle.ts` -- sets the record and moves the cooldown back; keep `createClockGuard` rule via `offersWelcomeBack`.
- `src/core/state/apply.ts` -- `claimWelcomeBack`; new `ApplyResult` values `noOffer`, `claimed`, `cooldown`.
- `src/core/rewards/` (new) -- `createBands(config)`: `resolveBand`, `fractionOf`. The load normaliser is `core.normalizeLoaded` (in `core/index.ts`; the matrix calls it `dropUnclaimedOffer`).
- `src/core/config/schema.ts`, `fixture.ts`; `src/data/minigames.ts` (new), `src/data/index.ts` -- `minigames` table.
- `src/runtime/runtime.ts` -- `onWelcomeBack` kept; record is also in the snapshot.
- `src/sim/profiles.ts`, `driver.ts`, `run.ts` -- `miniGameBand`, claim hook, `RunOptions.start`.
- `src/debug/DebugPanel.tsx` -- credited seconds and capped note; claim control with a band choice.
- Docs: `epics.md` (OD1), `game-architecture.md`, `deferred-work.md`, golden report (config hash).

## Tasks & Acceptance

**Execution:**
- [x] Config `minigames` table, `data/minigames.ts`, `resolveBand`, with tests seen failing first
- [x] State fields, settle record and cooldown shift, `core.normalizeLoaded`
- [x] `claimWelcomeBack` in `apply` with the matrix
- [x] Harness: `active` claims with a scripted band
- [x] Debug panel claim and capped note; e2e
- [x] Docs, deferred work, golden report

**Acceptance Criteria:** the eight criteria of Story 6.3 in `epics.md`; the PR carries the mapping to tests.

## Implementation Notes

Owner-to-confirm assumptions (the epic is silent; simplest reading taken):
1. Reward bands are a `minigames` config table. `minScore` placeholders 0 / 25 / 50 / 75 on a 0 to 100 score (OD5), not the GDD's Sausage Catch 0 / 10 / 16 / 22; `bandFraction` is the GDD's 0.4 / 0.6 / 0.8 / 1.0.
2. A claim names a band id, not a game, so every game must agree on a band's fraction (a schema rule).
3. The cooldown is `GameState.minigameReadyAt` in simulation time; a settle moves it back by the whole absence (OD5). It is saved; the record is not.
4. A later absence of at least the minimum replaces the record, claimed or not; a shorter one leaves it. An unclaimed record never expires on its own.
5. Check order of a refusal: unknown band, no offer, already claimed, cooldown.
6. Claiming adds Cash only; it adds nothing to `sharesEarned` and does not bump `revision`.
7. `resolveBand` and the band lookups live in `core/rewards` (a `core/minigames` path is barred by the import rules), not `core/customers`.
8. The debug panel gets a claim control and the offline skip's capped note, so the band has a debug input. The existing keyboard e2e gains two expected tab stops (Band, Claim); no assertion was loosened.
9. The harness `active` profile claims `good`; `baseline` and the rest do not. The claim has no effect on any run today (no absences), so the golden changes by config hash alone.
10. The runtime keeps `onWelcomeBack` beside the state record.
11. The epic-6 context file (`epic-6-context.md`) was not compiled: this story used the epic, GDD and architecture directly.

## Spec Change Log

## Review Triage Log

Three reviewer subagents ran (general-purpose, sonnet, high): blind hunter, edge-case hunter, verification-gap. Every finding has a row; the status commit to `done` follows the owner-facing review (AGENTS.md).

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| Debug claim tests start from a run already marked by `setLevel`, so the refusal and marking assertions could not fail | medium | patch | New `untouched` runtime tests in `debug-claim.test.ts` assert false before, true after a paid claim, false after a refusal. |
| `minigameReadyAt` restored as NaN never blocks, as Infinity or far ahead blocks for good | medium | patch | `normalizeLoaded` resets a non-finite value and caps the rest at `time + MINIGAME_COOLDOWN`; tested. |
| Test titled "GDD bands" asserts placeholder minimums; architecture 11 still names `core/customers` | low | patch | Test renamed, a data test pins the GDD fractions, section 11 updated. |
| Cooldown-refusal test depends on a 60 s skip reaching the minimum | low | patch | Uses `WELCOME_BACK_MIN_SECONDS`. |
| No test of a settle replacing an already-claimed record | low | patch | Case added to `welcome-back.test.ts`. |
| Spec calls the load normaliser `dropUnclaimedOffer`; it is `core.normalizeLoaded` | low | patch | Code Map and note corrected (the frozen matrix wording is left; this log names the mapping). |
| `RunOptions.start` ignores the seed argument for streams | low | patch | Comment says so; only tests call it. |
| An offer made while the cooldown runs is unclaimable and the record does not say so | medium | defer | Entry `owner: epic 10` (the screen reads `minigameReadyAt` against `time`). |
| The release build can dispatch a claim with any band | medium | defer | Entry `owner: epic 9`; no UI calls it yet (OD6). |
| `minigameReadyAt` drifts negative | low | none | Same frame as `arrivedAt`, which a settle also moves back; the 7.1 entry says it may be negative. |
| Non-finite `cashEarned` or overflow in the bonus | low | none | The settle only makes finite figures, and the fix adds a branch for an unreachable state. |
| Two `createClockGuard` and `createBands` instances can drift | low | none | Both are pure functions of the same config; they cannot disagree. |
| Driver calls `settle()` on every loop while a claim is refused | low | none | `settle()` is a no-op with no pending time; a pre-check adds a branch for a cheap call. |
| Doubled "Not done: Cannot claim:" prefix | low | none | Reads as a sentence; the e2e pins it. |
| `CLAIM_REFUSALS` is not exhaustive over `ApplyResult` | low | none | The fallback names the result; an exhaustive map adds a type for four values. |
| Claim button enabled with no offer | low | none | The refusal is the feedback, as for Set level with a bad value. |
| Pre-6.3 saves lack the field | false | none | No save exists before Epic 7. |
| Free-form `resolved:` and `note:` lines in deferred work | low | none | `resolved:` is the existing practice; `note:` is one line for a re-owner. |
| Sprint status still `in-progress` | false | none | Synced to `review` after the review, as the workflow directs; `done` is the owner-facing status commit. |
