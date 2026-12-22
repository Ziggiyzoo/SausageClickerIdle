---
title: 'Story 6.4: Before-you-go boost'
type: 'feature'
created: '2026-12-22'
baseline_commit: 'c68c2dd744ac3373d7c9f5722ece6d73f1c7f13d'
status: 'in-progress'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A player about to leave cannot make a long break more rewarding. Serves FR26, G1 (epics.md, Story 6.4). Balance-affecting.

**Approach:** `apply({type:'claimBeforeYouGo', band})` stores a pending boost in `GameState` and starts the shared `MINIGAME_COOLDOWN`. `derive` raises `offlineCapSeconds` by `BEFORE_YOU_GO_CAP_HOURS * MINIGAME_REWARD_CAP * bandFraction` hours and `offlineRate` by `BEFORE_YOU_GO_RATE * MINIGAME_REWARD_CAP * bandFraction` (D18) while it is pending. The next settle that welcomes the player back uses it once and clears it. The band comes from a test or debug input only: the real mini-game is Epic 9.

## Boundaries & Constraints

**Always:** One shared cooldown, `minigameReadyAt` (owner decision OD5), with the x2 claim. A rejected claim returns the same state object. The band is untrusted input (ASVS 2.2.1). The pending boost is saved (a player closes the tab to leave); `core.normalizeLoaded` drops a malformed one. Move on keeps it, as it keeps the cooldown (D16).

**Never:** The real mini-game, an AdProvider (OD6), the welcome-back screen, wiring `normalizeLoaded` into a save load (OD3, story 7.2), the Night Shift (6.5), `mixed` (6.6), any dependency, `.github/workflows/`, targets, `TOLERANCE`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Claim | valid band, no boost pending, cooldown passed | boost stored, `minigameReadyAt = time + MINIGAME_COOLDOWN`, revision bumped | N/A |
| Scaling | band fraction f | cap `(OFFLINE_CAP_HOURS + BEFORE_YOU_GO_CAP_HOURS * CAP * f)` h, rate `OFFLINE_RATE + BEFORE_YOU_GO_RATE * CAP * f` | N/A |
| Second claim | boost already pending | `'claimed'`, same state object | N/A |
| Claim in cooldown | `time < minigameReadyAt` (including after an x2 claim) | `'cooldown'`, same state object | N/A |
| Bad band | not one of the four ids | `'unknown'`, same state object | untrusted payload |
| x2 claim after a boost claim | cooldown running | `'cooldown'` | N/A |
| Next settle that welcomes back | credited >= `WELCOME_BACK_MIN_SECONDS` | boosted credit; boost cleared; summary carries `boostCashEarned` | N/A |
| Settle below the minimum | credited < minimum | unboosted; boost kept for the next absence | N/A |
| Settle of 0 seconds | no absence | state unchanged, boost kept | N/A |
| Move on | boost pending | kept | N/A |
| Load | malformed boost | `normalizeLoaded` drops it | N/A |
| Harness | profile with `beforeYouGoBand` | claims once when it leaves (end of run); a refusal is not a fault | N/A |

</frozen-after-approval>

## Code Map

- `src/core/state/types.ts`, `state.ts` -- `GameState.beforeYouGo` (`{ band, fraction } | null`), `OfflineSummary.boostCashEarned`; saved by `serializeState`.
- `src/core/state/derive.ts` -- offline rate and cap read the boost; the boost joins the memo key.
- `src/core/offline/settle.ts` -- applies and clears it; `boostCashEarned` is the credit minus the unboosted credit.
- `src/core/state/apply.ts` -- `claimBeforeYouGo`; reuses `unknown`, `claimed`, `cooldown`.
- `src/core/index.ts` -- `normalizeLoaded` validates the boost.
- `src/runtime/runtime.ts`, `src/debug/DebugPanel.tsx`, `src/app/main.ts` -- debug hook and a Boost button on the existing Band select.
- `src/sim/profiles.ts`, `driver.ts`, `run.ts` -- `beforeYouGoBand`, claim at the end of the run, `RunResult.beforeYouGoClaims` and `finalState`.
- Docs: `epics.md` (OD1), `game-architecture.md` 8, GDD note, golden report if the config hash or report changes.

## Tasks & Acceptance

**Execution:**
- [x] Tests first for each matrix row, seen failing, then the core: state, derive, settle, apply, normaliser
- [x] Runtime hook, debug panel Boost button, e2e
- [x] Harness: driver claim, profile field, tests; shipped `active` claims
- [x] Docs, deferred work, golden report if it changes

**Acceptance Criteria:** the five criteria of Story 6.4 in `epics.md`; the PR carries the mapping to tests.

## Implementation Notes

Owner-to-confirm assumptions (the epic is silent; simplest reading taken):
1. The rate raise is additive (`OFFLINE_RATE + BEFORE_YOU_GO_RATE * CAP * f`), as the epic words it, not 1.25x. At the shipped values the top band gives 0.7 and 12 h. Nothing caps the rate at 1.
2. An absence that credits less than `WELCOME_BACK_MIN_SECONDS` neither uses nor clears the boost, so a brief tab-hide does not waste a claim.
3. Move on keeps the pending boost: D16 clears timed in-play boosts, and this one lasts until the next return, like the cooldown it paid for.
4. A second claim before leaving reports `claimed`; the cooldown and the pending boost are checked after the band, in the order unknown, claimed, cooldown.
5. The boost and an unclaimed x2 offer are independent; claiming either starts the one shared cooldown.
6. `OfflineSummary` gains `boostCashEarned` (Cash the boost added; 0 with none) so a screen and the harness can show the added earnings.
7. The harness claims the boost when a run ends (the player leaves). Shipped `active` gets `beforeYouGoBand: 'good'`; no run has an absence yet, so reports do not change. The added earnings appear in a report when `mixed` exists (6.6, OD1).
8. The debug panel reuses its Band select for a Boost button; the hook marks the run `debugUsed` only when it pays.
9. `epic-6-context.md` was not compiled: the epic, GDD and architecture were read directly (as in 6.3).

## Spec Change Log

## Review Triage Log
