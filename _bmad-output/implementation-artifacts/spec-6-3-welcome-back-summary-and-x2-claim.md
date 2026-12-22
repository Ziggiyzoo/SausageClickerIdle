---
title: 'Story 6.3: Welcome-back summary and x2 claim'
type: 'feature'
created: '2026-12-22'
baseline_commit: '2f797b75b8f7abbdba4c6f2c09af694c6e118528'
status: 'in-progress'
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
- `src/core/rewards/` (new) -- `createBands(config)`: `resolveBand`, `bandFraction`; `dropUnclaimedOffer` load normaliser.
- `src/core/config/schema.ts`, `fixture.ts`; `src/data/minigames.ts` (new), `src/data/index.ts` -- `minigames` table.
- `src/runtime/runtime.ts` -- `onWelcomeBack` kept; record is also in the snapshot.
- `src/sim/profiles.ts`, `driver.ts`, `run.ts` -- `miniGameBand`, claim hook, `RunOptions.start`.
- `src/debug/DebugPanel.tsx` -- credited seconds and capped note; claim control with a band choice.
- Docs: `epics.md` (OD1), `game-architecture.md`, `deferred-work.md`, golden report (config hash).

## Tasks & Acceptance

**Execution:**
- [x] Config `minigames` table, `data/minigames.ts`, `resolveBand`, with tests seen failing first
- [x] State fields, settle record and cooldown shift, `dropUnclaimedOffer`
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
