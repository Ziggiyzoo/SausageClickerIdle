---
title: 'Story 5.3: Shares from conquered locations'
type: 'feature'
created: '2026-12-21'
baseline_commit: 'e90d33bedd87bd94b54976f032d85f09791663bc'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Conquered locations pay Cash dividends but earn no Shares, so Story 5.4's Franchise tree has nothing to spend and the Shares families of achievements (Epic 8) have nothing to count. Serves FR19, G1 (epics.md, Story 5.3). Balance-affecting.

**Approach:** `derive` gives each conquered record `sharesPerSec = SHARES_BASE * SHARES_TIER_GROWTH^(regionTier - 1) * (1 + dominanceBonus)` and their sum; `step` accrues it into `shares` (spendable) and `sharesEarned` (never spent), both `Big` and saved; the harness reports Shares over time.

## Boundaries & Constraints

**Always:** Shares accrue in `step`'s `advanceTo` with the rest of the segment's income, so step-size invariance holds. Config keys, no literals. `core` stays pure. Move on keeps both fields. Shares never feed income, cost or any derived value in this story (the Franchise is 5.4). Owner decisions OD1 (retune limited to the listed keys, owner-to-confirm), OD2 (the current location pays no dividend to itself), OD4 apply.

**Never:** The Franchise tree, a `buyFranchise` action, `winCheck` property test (5.4), entitlement threading (6.5), the save loader (7.1), a UI, a change to targets, `TOLERANCE`, formulas, the Epic 2 economy or Epic 4 rival values, a new target, any dependency.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Rate | record in region `r` (0-based) with bonus `b` | `SHARES_BASE * SHARES_TIER_GROWTH^r * (1 + b)`; summed over records | N/A |
| No conquest | empty `conquered` | rate 0, `shares` and `sharesEarned` stay 0 | N/A |
| Final location | record made at the win, player still there | pays Shares (not a dividend, OD2) | N/A |
| Accrual | any split of one span, with income-changing boundaries | same `shares` within 1e-9 | N/A |
| Move on | Shares held | `shares` and `sharesEarned` unchanged | N/A |
| Save | state with Shares | `shares` and `sharesEarned` encoded as `Big` | N/A |
| Corrupt record | bonus NaN, infinite or negative | `derive` throws `StateError` | `StateError` |
| Harness | a run | each sample carries Shares and the rate; a non-finite figure is a fault | exit code 3 |

</frozen-after-approval>

## Code Map

- `src/core/state/types.ts`, `state.ts` -- `GameState.shares`, `sharesEarned`; `Derived.sharesPerSecond`, `shares` lines; `initialState`, `serializeState`.
- `src/core/state/derive.ts` -- the per-record rate in the existing `conquered` loop, before the current-location skip; nothing new in the memo key (it already holds `conquered`).
- `src/core/state/step.ts` -- `advanceTo` adds `rate * span` to both fields.
- `src/core/state/moveon.ts` -- spreads state, so Shares are kept; a test pins it.
- `src/sim/recorder.ts`, `report.ts`, `run.ts` -- sample fields, a Shares table, a finiteness fault; `REPORT_VERSION` 5.
- Reuse `dividendKey` style loops, `encodeBig`. Do not change `core/rival/*`, `apply.ts`.

## Tasks & Acceptance

**Execution:**
- [x] Tests first, each seen red: `src/core/state/shares.test.ts` (rate, sum, accrual, invariance, save, Move on, validation), `state.test.ts`, `derive.test.ts`, `recorder.test.ts`, `report.test.ts`, `run.test.ts`
- [x] `src/core/state/*` -- Shares in core
- [x] `src/sim/*` -- samples, report table, fault
- [x] Regenerate `tests/fixtures/reports/phase1.json` (shape changed)
- [x] Docs: epics.md, architecture, testing standard, deferred-work.md, sprint-status.yaml

**Acceptance Criteria:**
- Given a conquered location, when I derive its rate, then `sharesPerSec = SHARES_BASE * SHARES_TIER_GROWTH^(regionTier - 1) * (1 + dominanceBonus)` using the stored `dominanceBonus`.
- Given time passing, when the core steps, then Shares accrue at the summed rate, exactly across boundaries (step-size invariance with Shares, property test).
- Given Shares, when they are saved, then they are stored as `Big`, and total Shares earned is tracked and saved separately.
- Given the harness, when it runs, then Shares over time is in the report and the run passes with every target unchanged.

## Implementation Notes

- Red runs before the code: `shares.test.ts` (14 of 15 failed: rate per record and region tier, the sum, nothing before a conquest, the final location's record pays Shares but no dividend, a bad bonus refused, Shares feed no income, start at zero, accrual, a spent total kept apart, accrual across a rate-changing boundary, the step-size property, the save as `Big`, the JSON round trip beyond double range, Move on keeps both), `state.test.ts` (saved fields), `derive.test.ts` (memo key classification), `report.test.ts` (version 5, the Shares section, Shares on samples), `run.test.ts` (Shares samples, the finiteness fault), `recorder.test.ts` (the sample reads `shares` from state and the rate from derive). Tests that moved with the version: `targets.test.ts` (`innocent` literal), `cli.test.ts`, `compare.test.ts`; `rival.test.ts`' market-share key guard now ignores the Shares currency's names.
- Decisions (agent, owner to confirm): (1) `regionTier` is the 1-based region number, so the exponent is the record's 0-based `region` (GDD Level Types: region 1 is tier 1); (2) the final location's record pays Shares (resolved by GDD End of content: it "pays dividends and Shares"; OD2 removes only the dividend); (3) `Derived.shares` lines and `sharesPerSecond`, state fields `shares` and `sharesEarned`, are new names; (4) a record's `dominanceBonus` that is NaN, infinite or negative makes `derive` throw (as a bad dividend percentage does), with no upper bound check (the loader's job, Story 7.1); (5) report version 5; (6) no new target, as Shares feed no income yet; (7) a non-finite Shares figure is a harness fault.
- Harness, seeds 1 to 5, four CI profiles: every target row, measured value and verdict is identical before and after (Shares feed nothing), so no OD1 retune was needed. End Shares about 161 to 164 (idle), 86 to 88 (active) and a higher figure for `activeHeld`, whose dominance bonus is larger.

## Spec Change Log

## Review Triage Log

Three independent subagents (Blind Hunter, Edge Case Hunter, Verification Gap), general-purpose, model sonnet, effort high, ran on a diff of everything but the golden JSON, the sprint file and this spec; none died. The Verification Gap reviewer mutated in a git worktree (5 mutants, removed afterwards).

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| "Never feeds income" test served from derive's memo, so it could not fail (VG) | medium | patch | Real: the two states shared revision and `conquered`. The test now uses a separate core per state; the survivor mutant (`state.shares` read in the rate) fails it. |
| `sharesEarned` fault check untested (VG) | low | patch | One assertion added; the mutant that drops the check fails it. |
| Architecture sentence says Shares are in no derived value (BH) | low | patch | Reworded: totals feed nothing; lines and rate depend on `conquered`. |
| No test through the real win path (BH) | low | patch | `dividend.test.ts` plays to the final win and checks the rate rises and the dividend line stays out. |
| Tier test reads growth from config (BH) | low | patch | A worked example in plain numbers added. |
| Markdown prints Infinity beyond double range (BH, EC) | low | patch | Test failed first; the encoded form is printed instead. |
| Offline settle and loader not in deferred-work (BH) | low | defer | Entries owned by story 6.1 and 7.1 added; owner-decision entry for the two readings was already in. |
| Deferred-work entries not committed (EC) | false | none | They were in the working tree when the diff was staged; committed with the review patches. |
| Overloaded `shares` name (BH) | low | none | `Derived.dividends` follows the same plural convention; the regex carve-out in `rival.test.ts` is one line. |
| Wasted `Big` work at rate 0 (BH) | low | none | The unit suite and the harness take the same time as before; a branch would add complexity for no measured gain. |
| Import order in `report.ts` (BH) | false | none | `make lint` passes. |
| Golden and compare step missing (BH) | false | none | The golden is regenerated in the commit (excluded from the review diff by design); `compare` refuses mixed versions already. |
| Story file and AC mapping (BH) | false | none | The spec and `epics.md` are updated; the PR body maps each AC to its tests. |
| Cash test with a dividend-paying record (BH) | low | none | A dividend-paying record changes income, which is the point of dividends; the test only pins that Shares take nothing from Cash. |
| Region NaN, negative or huge; rate overflow (EC) | low | defer | Added to the Story 7.1 loader entry. |
| State lacking the new fields reaches `advanceTo` (EC) | false | none | TypeScript requires the fields; only a loader could build such a state (Story 7.1). |
| `rival.test.ts` edited though core/rival is not to change (EC) | false | none | The Code Map rule is about source; the guard still rejects any rival or market-share key. |

### Resolve round (PR review)

| Finding or query | Route | Evidence |
|---|---|---|
| Events do not scale Shares, unpinned (medium) | patch | Test for `yours` and `rival` events added; the mutant that scales the rate fails it. Comments mark `ShareLine` and `Derived.shares` "before events". |
| "Keeps both across Move on" seeded a duplicate record (low) | patch | Seeds `conquered: []`. |
| Deferred-work wording on the cost of flipping the final-record reading (low) | patch | Corrected: the golden's end rates change. |
| 5.4 entry overloaded (low) | patch | Trimmed; Epic 8 reading split out. |
| `rival.test.ts` guard too loose (low) | patch | Per-object allow list; a mutant adding `sharesPerSecond` to state fails it. |
| Restating comments, architecture sentence about 5.4 (low) | patch | Cut or reworded. |
| Duplicate records, bonus bound, `compare` and Markdown wording (low) | defer | Entries owned by story 7.1 and 5.4. |
| Query 1: does the final record pay Shares? | resolved | GDD End of content: "so it pays dividends and Shares"; OD2 removes only the dividend. Confirms the build. |
| Query 2: does `compare` track Shares? | defer | Not in 5.3's criteria; entry owned by story 5.4. |

## Design Notes

`regionTier` is the 1-based region number (region 1, Cart, is tier 1, GDD Level Types), so the exponent is the record's 0-based `region`. The final location's record pays Shares: the GDD (End of content) says the record "pays dividends and Shares", OD2 removes only the dividend, and Shares have no feedback into the income that earns them. Owner to confirm both.
