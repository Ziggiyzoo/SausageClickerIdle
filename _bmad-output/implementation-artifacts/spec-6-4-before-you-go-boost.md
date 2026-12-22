---
title: 'Story 6.4: Before-you-go boost'
type: 'feature'
created: '2026-12-22'
baseline_commit: 'c68c2dd744ac3373d7c9f5722ece6d73f1c7f13d'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 1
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
- `src/runtime/runtime.ts`, `src/debug/DebugPanel.tsx` -- debug hook and a Boost button on the existing Band select.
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
1. The rate raise is additive (`OFFLINE_RATE + BEFORE_YOU_GO_RATE * CAP * f`), as the epic words it, not 1.25x. At the shipped values the top band gives 0.7 and 11.2 h (40320 s). Nothing caps the rate at 1.
2. An absence that credits less than `WELCOME_BACK_MIN_SECONDS` neither uses nor clears the boost, so a brief tab-hide does not waste a claim.
3. Move on keeps the pending boost: D16 clears timed in-play boosts, and this one lasts until the next return, like the cooldown it paid for.
4. A second claim before leaving reports `claimed`; the cooldown and the pending boost are checked after the band, in the order unknown, claimed, cooldown.
5. The boost and an unclaimed x2 offer are independent; claiming either starts the one shared cooldown.
6. `OfflineSummary` gains `boostCashEarned` (Cash the boost added; 0 with none) so a screen and the harness can show the added earnings.
7. The harness claims the boost when a run ends (the player leaves). Shipped `active` gets `beforeYouGoBand: 'good'`; no run has an absence yet, so reports do not change. The added earnings appear in a report when `mixed` exists (6.6, OD1).
8. The debug panel reuses its Band select for a Boost button; the hook marks the run `debugUsed` only when it pays.
9. The boost also raises the Shares credited (they follow the same `offlineRate` and cap, Story 6.1), and an x2 claim pays on the boosted `cashEarned`, so the two stack: a boosted absence then an x2 pays about `(0.7/0.5) * (1 + 0.8)` of a plain absence at the top band. The epic says only "the next absence uses a cap raised ... and a rate raised"; the owner confirms both effects.
10. `epic-6-context.md` was not compiled: the epic, GDD and architecture were read directly (as in 6.3).

Resolved after review: items 1 (additive, `epics.md` Story 6.4 AC 2 and GDD D18 say the rate is "raised by" the scaled amount), 4's order of refusals, 6 and 7 (the epic's harness AC and OD1) and 10 are confirmed by the documents. Still owner-to-confirm: 2 and 3 (also the matching `epics.md` and GDD lines, marked as assumptions), and 9 (the stack).

## Spec Change Log

## Review Triage Log

Three reviewer subagents ran (general-purpose, sonnet, high): blind hunter, edge-case hunter, verification-gap. Every finding has a row.

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| No test of a boost with a running `yours` event, where the plain and boosted segments differ | medium | patch | Two cases in `before-you-go.test.ts` check `cashEarned` and `boostCashEarned` for an event inside the absence and one ending between the two caps. |
| A save with no `beforeYouGo` field is untested | low | patch | `undefined` added to the `normalizeLoaded` table; it resets to null. |
| No run of the shipped `active` profile claims | low | patch | Test added in `before-you-go-claim.test.ts`. |
| Shares are boosted and the x2 stacks with the boost, unrecorded | low | patch | Owner-to-confirm 9 added. |
| Code Map names `main.ts`, which is untouched | low | patch | Removed. |
| `undefined` or NaN fraction reaching derive without `normalizeLoaded` | low | none | `initialState` sets null and the load path normalises (tested); no in-process route leaves it undefined. |
| `derive` is called twice on a boosted settle and swaps the memo entry | low | none | Two cheap calls per absence; removing it needs a second derive path. |
| `RunResult.finalState` holds a whole state | low | none | One state per run; golden and report unchanged. |
| E2E hard-codes 40320 and 28800 | low | none | The existing x2 e2e hard-codes its ratio the same way; a rebalance fails it loudly. |
| `band` typed `string` rather than `BandId` | low | none | The action's payload is untrusted by design and validated by `fractionOf`. |
| Debug panel: Claim has no description, Enter on the select submits Claim | low | none | Debug build only; the 44 px, focus and tab order checks pass in e2e. |
| Harness claims even when the run stopped early or at the cap | low | none | An early stop already fails the run; the claim touches no measured figure. |
| `driver.settle()` at the claim could step carried time | low | none | Every driver action does the same; no profile run changed (golden and the harness diff are identical). |
| Valid boost with extra keys survives `normalizeLoaded` | low | none | derive and `serializeState` read only the two fields. |
| Spec Change Log and review log empty | false | none | This table is the log; the reviewers ran. |
