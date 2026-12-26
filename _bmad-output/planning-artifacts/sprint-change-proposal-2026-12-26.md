# Sprint Change Proposal: region-1 targets, events-cost band and nightly bounds

- **Date:** 2026-12-26
- **Trigger:** Epic 9 retrospective action 1 (`sprint-status.yaml` item `epic-9-retro-item-77-…`), owner decision OD16, retro findings B1 to B4, `deferred-work.md` entry "After Epic 9 the owner runs `bmad-correct-course`".
- **Mode:** incremental; every proposal below was approved by the owner one by one in the session.
- **Scope:** Moderate. Planning rules change in this PR; one post-Epic-9 fix carries the code and the retune before Epic 10 starts.

## 1. Issue summary

Story 9.5's bigger customer rewards took `active` region 1 below its nominal target, and the retune that brought it back (`RIVAL_LOCATION_STEP` 2.11 to 2.45, `EVENT_INTERVAL` 120 to 105) passes only on the 10% tolerance. The owner accepted that for Epic 9 (OD16) and asked for this correct-course.

Evidence, re-measured on `main` `d7dcbdf` with `npm run sim -- --phase 1 --profile idle,active --seeds 1-20` and the same run with `--set EVENT_INTERVAL=100000000` for the events cost:

| Setting (seeds 1 to 20) | `active` region 1 (nominal 3,600 to 10,800 s) | Events cost mean / SD / worst (band 0.5 to 1.5%) | `idle` first win (nominal 300 to 1,800 s) |
|---|---|---|---|
| Shipped | 3,272 to 3,581 s: every seed below nominal | 1.27% / 1.65 / 6.80%; 11 of 20 seeds in band | 1,824 to 1,892 s: every seed above nominal |
| `CUSTOMER_BULK_BIG_SECONDS` 300 | 3,690 to 3,851 s | 1.07% / 0.78 / 3.42% | unchanged |
| + `RIVAL_REGION_BASE` 45 | 3,578 to 3,738 s | 0.75% / — / 2.94% | 1,711 to 1,787 s |
| + `RIVAL_REGION_BASE` 40 | 3,429 to 3,582 s | 1.92% / — / 4.39% | 1,584 to 1,670 s |
| + `START_CASH` 20 | 3,686 to 3,898 s | 1.22% / — / 3.53% | 1,767 to 1,843 s |
| `ITEM_COST_GROWTH` 1.08 | 4,295 to 4,877 s | 1.29% / 1.41 / 3.29% | 2,017 to 2,091 s (fails) |
| `RIVAL_LOCATION_STEP` 2 | 2,911 to 3,110 s (fails) | 1.38 to 4.75% on seeds 1 to 5 | unchanged |

What the numbers show:

1. **The per-seed events-cost band measures noise.** One seed's cost moves by several points (and below zero) when an unrelated constant changes. The shipped values meet the band on seeds 1 to 5 because they were searched against those five seeds; seeds 6 to 20 run from −0.92% to 6.80%. The 20-seed mean is stable.
2. **`active` and `idle` are squeezed from opposite ends.** `active` region 1 is under its lower bound while `idle`'s first win is over its upper bound (both pass only on the tolerance, which `test-design-qa.md` says absorbs "seed variance … not design drift"). An economy-wide slowdown breaks `idle`; a rival easing breaks `active`.
3. **Every income feature has been paid for by the rival.** `RIVAL_LOCATION_STEP` 2 → 2.11 → 2.45 and `EVENT_INTERVAL` 240 → 120 → 105 over Stories 8.4, 9.2 and 9.5 (retro B2). Phase 2 adds more income.
4. **Nightly profiles are unbounded.** Story 9.6 moved `longAbsence` end income by up to 6x with nothing failing (B3).
5. **`active` makes no end-of-run before-you-go claim** (B4), decided by the Story 9.6 harness and pending owner confirmation.

## 2. Impact analysis

- **Epic impact:** Epic 9 stays done. Epic 10 is not resequenced; one post-Epic-9 fix (P4) runs before Story 10.1. Story 10.8's exit criteria change (P7). Phase 2 epics inherit the balance-ownership rule (P3).
- **Story impact:** no done story reopens. New: the post-Epic-9 balance fix. Changed: Story 10.8.
- **Artefact conflicts:** GDD (rival-events cost band, balance harness section, balance constants after the fix, decision log); `test-design-qa.md` (tolerance rule, offline targets); PRD M1 and M2 "How measured"; `epics.md` Story 10.8; `deferred-work.md` (OD16 and Story 9.6 owner-to-confirm entries); `docs/standards/testing.md` (rule pointer). Architecture: only if the fix adds a seed-aggregate target type to the harness, recorded by that fix. UX: none.
- **Technical impact (in the fix, not this PR):** `src/data/balance.ts`, `src/data/targets/phase1.ts`, the harness report label, `src/sim/run.test.ts` (events-cost test), nightly evaluation, golden report `tests/fixtures/reports/phase1.json`. No saved field, cap or `maxLevel` changes, so no `SCHEMA_VERSION` bump.

## 3. Recommended approach

**Direct adjustment.** Change the rules now, and retune once against the new rules in one fix. Rollback of Story 9.5 was rejected: the bigger rewards are the feature, and the fix shrinks one of them instead. An MVP review is not needed: M1 to M4 keep their targets; only how a pass is judged becomes stricter.

- **Effort:** low for this PR (documents); medium for the fix (retune search, harness label, test changes, nightly bands).
- **Risk:** medium. No tested setting yet meets every target with margin; the fix may need to come back to the owner with a choice (P4 gives it the knobs it may use).
- **Timeline:** one fix before Epic 10; Epic 10 unchanged.

## 4. Detailed change proposals (all approved)

### P1. Tolerance-only passes are flagged (D35)

`test-design-qa.md`, "Tolerance rule", adds: "A result between the nominal and the effective bound passes CI but is reported as `pass (tolerance)`. A PR that newly produces one, or moves a value further past its nominal bound, lists it with before and after numbers and needs an owner decision. A balance change is not done while a per-PR profile passes only on the tolerance for a seed." PRD M1 and M2 "How measured" add: "nominal range; the 10% tolerance absorbs seed variance only (D35)". The harness label is built in the P4 fix.

### P2. Events-cost band over 20 seeds (D33, replaces D29's per-seed rule)

GDD "Rival events", cost band:

- OLD: "events cost the `active` profile 0.5 to 1.5% of region 1 completion time on every seed 1 to 5."
- NEW: "events cost the `active` profile 0.5 to 1.5% of region 1 completion time on average over seeds 1 to 20, and no single seed more than 4%. A single seed's cost moves by about ±1.5 points with no constant changed, so it is reported but not bounded below."

Applies from the P4 fix, which moves `src/sim/run.test.ts` to the new rule.

### P3. Balance ownership (D34)

New GDD paragraph under "Balance harness", pointed to from `docs/standards/testing.md`:

> **Balance ownership (D34).** A story that adds or enlarges income pays for it from its own constants first: the feature's reward sizes, durations, rates or cooldown. The rival and event knobs (`RIVAL_REGION_BASE`, `RIVAL_REGION_STEP`, `RIVAL_LOCATION_STEP`, `RIVAL_LIMIT_RATIO`, `RIVAL_GROWTH`, `EVENT_INTERVAL`, the event multipliers, durations and `counterFactor`s) and the economy-wide curve (`ITEM_COST_GROWTH`, milestone multipliers) change only by owner decision, proposed with before and after numbers over seeds 1 to 20. If the feature cannot fit at a size its GDD section still recognises, the story stops and asks the owner.

### P4. Post-Epic-9 region-1 balance fix

Spec `spec-post-epic-9-balance.md`, branch `agent/fix/region-1-balance`, before Story 10.1. Serves G2 and PRD M1 to M3.

1. `CUSTOMER_BULK_BIG_SECONDS` 900 → 300 as the starting point (still 5x the free 60 s); the fix may combine it with the Food critic's bigger constants (D34 lets a feature's own constants move).
2. Make `idle`'s first win nominal. The owner authorises the fix to move `RIVAL_REGION_BASE` near 45 together with the customer reward constants (authorised in this proposal; the final numbers are owner-to-confirm in the fix's PR). Other rival or economy knobs stay owner-only (D34).
3. Build the `pass (tolerance)` report label (D35) and move the events-cost test to D33.
4. Set the nightly regression bands (P5).
5. Done when `active`, `baseline` and `idle` pass every timing target on its nominal bounds on seeds 1 to 20, D33 holds, `activeHeld` still passes `move-on-delay`, and the golden report is regenerated. `SCHEMA_VERSION` does not bump (no saved field, cap or `maxLevel` changes). Update GDD D31 and the balance-constants table, the Story 9.5 as-built note, and `docs/standards/testing.md`.

### P5. Nightly regression bands (B3)

`test-design-qa.md` offline profiles (D22) and the `offline` group in `src/data/targets/phase1.ts`: `mixed` and `longAbsence` get bands on region-1 completion time and end income per second, each the post-retune range over seeds 1 to 5 widened by 25% on each side, labelled owner placeholders. They catch movement; they are not design targets. Out of band makes `sim:nightly` exit non-zero, so the nightly job fails as it does for a fault (no workflow change). Moving a band follows D35. Whether `mixed` finishing region 1 before `active` is good design stays with Story 10.8's playthrough.

### P6. Story 9.6 readings confirmed (OD18)

Owner decision OD18 (2026-12-26) accepts: (1) the end of the harness window is not a departure, so `active` makes no end-of-run before-you-go claim and the boost is covered by `src/sim/before-you-go-claim.test.ts` and the nightly profiles; (2) `longAbsence` takes free customer rewards until it has left; (3) `baseline` matching `active` (OD15) is expected while Phase 1 has no ads or payments, re-checked when Phase 4 adds them. The P4 fix re-reports `beforeYouGoClaims`.

### P7. Story 10.8 exit criteria

`epics.md`, Story 10.8, first criterion:

- OLD: "**Then** it passes the first location win, first region complete, stall detection and dividend band targets"
- NEW: "**Then** it passes the first location win, first region complete, stall detection and dividend band targets on their nominal bounds, with no `pass (tolerance)` unless the owner has recorded an exception (D35)"

New criterion: "**Given** the events-cost unit test and the nightly run **When** they run at exit **Then** the events cost meets D33 (mean 0.5 to 1.5% over seeds 1 to 20, no seed above 4%) and `mixed` and `longAbsence` are inside their regression bands"

## 5. Implementation handoff

| Who | What | Done when |
|---|---|---|
| Agent, this PR (`agent/docs/epic-9-correct-course`) | P1, P2, P3, P6, P7 document edits; this proposal; `deferred-work.md` entries resolved or re-owned to the fix; sprint-status item 77 done and the fix added | Owner approves the PR |
| Developer agent, post-Epic-9 balance fix | P4 and P5 code, retune, golden report, GDD numbers | Done criteria in P4; owner confirms the final constants |
| Owner | Merge this PR; confirm the fix's numbers; play region 1 in Story 10.8 | — |

Success criteria: on `main` after the fix, the per-PR harness shows no `pass (tolerance)` on seeds 1 to 5, the 20-seed check shows every timing target nominal, D33 holds, and the nightly job carries bands for `mixed` and `longAbsence`.
