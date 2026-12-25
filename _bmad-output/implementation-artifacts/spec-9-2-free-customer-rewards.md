---
title: 'Story 9.2: Free customer rewards'
type: 'feature'
created: '2026-12-25'
baseline_commit: '5d66f88097ecb048263e08f62197404884b8d2a4'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A customer who visits pays nothing (Story 9.1), so stopping to serve one has no point. Serves FR40, G1 (epics.md, Story 9.2). Balance-affecting (⚖): the harness bots take free rewards, so the harness, the golden report and possibly placeholders move (OD2, OD3, OD4). WCAG 2.2.1 and 4.1.3 as in 9.1 (the reward is taken by a native button, and the outcome is announced).

**Approach:** A new `serveCustomer` action takes the present customer's free reward and removes the customer. A Food critic starts a timed income multiplier (`state.customerBoost`, read by `derive` on `incomePerSecond` only, ended by a `customerBoostEnd` boundary); a Bulk order adds Cash of `CUSTOMER_BULK_FREE_SECONDS` of current income. Either way `customersServed` rises once in the same transaction, the revision bumps when income changed, and the win check and the achievements run on that state. The customer button's offer line states the reward and gains a take button.

## Boundaries & Constraints

**Always:**
- Config (balance.ts, schema, fixture, data test): `CUSTOMER_CRITIC_FREE_MULTIPLIER` 2 (above 1), `CUSTOMER_CRITIC_FREE_SECONDS` 30, `CUSTOMER_BULK_FREE_SECONDS` 60 (OD1, the GDD's "Customers" table).
- Food critic: `customerBoost = { multiplier, endsAt: time + seconds }` pays no currency. It multiplies `incomePerSecond` but market share ignores it (it reads `Derived.incomeBeforeBoost`; owner decision OD13, see the Spec Change Log) and it is NOT in `incomeBeforeEvents`, so the income curve, offline pricing and dividends never see it. A second critic while one runs replaces it (refreshed, never stacked; owner to confirm). The end boundary, Move on and a settle clear it; a stray end does nothing.
- Bulk order: Cash and `cashEarned` rise by `incomePerSecond x CUSTOMER_BULK_FREE_SECONDS` (current income, as epics.md says; including a running event or boost; owner to confirm).
- One transaction: the customer and its leave boundary go, `customersServed` rises by 1, `revision` bumps (a critic's boost changes derived income), the win check runs, then the achievements (`after`). A Regular Custom unlock at 25 served is reachable through this action.
- Nothing permanent is paid: `shares`, `sharesEarned`, `dimensionScope`, `franchiseLevels`, `dividendLevels` and `achievements` (apart from an unlock the counter earns) are unchanged. Expiry and dismissal pay nothing and move no counter.
- `serveCustomer` with no customer is `noCustomer` and returns the same state object. A repeat serve is `noCustomer`, so a reward is never paid twice.
- Save: `SCHEMA_VERSION` stays 4. The boost is never saved (dropped on a save as the event and customer are; D16 clears timed boosts on Move on), `customersServed` is already saved, and no saved value's range changes. Config keys are not payload.
- UI: the offer line says what the reward is (from config, in plain words); a native "Take" button serves; the polite region announces the reward taken; focus returns to the customer region (WCAG 2.4.3). Dismiss stays.
- Harness (OD3): `Profile.takesFreeCustomers` is true on active, activeHeld, baseline, mixed and longAbsence; false on idle and longRun. The driver serves a present customer right after each step part (before the click batch). Arrivals stay on the `customers` stream. Retune per OD2 if a target fails; each retune is owner-to-confirm with before and after numbers; if it cannot pass, stop and report.

**Never:** Offer the bigger reward or the mini-game (9.3 to 9.5), save the boost, pay Shares or anything permanent, change `.github/workflows/`, add a dependency, loosen a harness target, tolerance or property, or style beyond accessibility.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error Handling |
|----------|--------------|----------|----------------|
| Critic | critic present, income I | `customerBoost` x2 until `time + 30`, `incomePerSecond` is 2 x, cash unchanged, customer gone, served +1 | N/A |
| Bulk | bulk present, income I | cash and `cashEarned` +60 I, served +1, no boost | N/A |
| Expiry | stay ends unclaimed | customer null; cash, served, boost unchanged | N/A |
| Boost end | 30 s pass | `customerBoost` null, income back, revision bumped | stray end: no change |
| Replace | second critic during a boost | one boost, new end time | N/A |
| None | no customer | `noCustomer`, same state | N/A |
| Move on / settle | boost running | boost and its boundary cleared | N/A |
| Win | a state already past the threshold with no win recorded (the boost never lifts share, OD13) | win recorded on the serve's state | N/A |
| Regular Custom | 24 served, one more | achievement unlocks in the same action | N/A |

</frozen-after-approval>

## Code Map

- `src/data/balance.ts`, `src/core/config/schema.ts`, `src/core/config/fixture.ts`, `src/data/data.test.ts` -- the three keys.
- `src/core/state/types.ts`, `src/core/state/state.ts` -- `CustomerBoost`, `GameState.customerBoost`, `initialState`, `UNSAVED_BOUNDARY_KINDS` gains `customerBoostEnd` (not `CUSTOMER_BOUNDARY_KINDS`, which `prepare` reads).
- `src/core/state/derive.ts` -- multiply `incomePerSecond`; memo key.
- `src/core/customers/customers.ts` -- `customerBoostEnd` handler; `serve` (pure state change for the customer).
- `src/core/state/apply.ts` -- `serveCustomer` action; the Cash-vs-`cashEarned` property and the click-path hoist (re-owned if not touched).
- `src/core/state/moveon.ts`, `src/core/offline/settle.ts`, `src/core/save/payload.ts`, `src/core/save/index.ts` -- clear or omit `customerBoost`.
- `src/core/index.ts` -- wiring and exports.
- `src/sim/profiles.ts`, `src/sim/driver.ts` -- `takesFreeCustomers` and the serve.
- `src/ui/Customer.tsx`, `src/app/customer-controller.ts`, `src/app/main.ts` -- offer, take button, announcement.
- `tests/fixtures/reports/phase1.json`, `docs/standards/testing.md`, architecture and PRD notes -- golden report and wording.
- `_bmad-output/implementation-artifacts/deferred-work.md` -- close or re-own the four entries owned by 9.2 and the Open Late entry.

## Tasks & Acceptance

**Execution:**
- [x] failing tests first, in their own `test:` commit -- ATDD
- [x] core: config keys, `customerBoost`, derive, `serveCustomer`, clears
- [x] harness: `takesFreeCustomers`, driver serve; retune if OD2 needs it; regenerate the golden report
- [x] UI: offer, take button, announcement; e2e
- [x] deferred-work entries, docs, schema decision

**Acceptance Criteria:**
- Given the AC list of Story 9.2 in epics.md, when the tests run, then each criterion maps to a named test (the PR table).

## Implementation Notes

Built 2026-12-25 on `agent/story/9-2-free-customer-rewards`, based on `main` after PR #97 (Story 9.1) merged as `b960bf2`. Red `test:` commit `8d2b8e6`, then the feature commits.

- **Schema decision (OD5):** `SCHEMA_VERSION` stays 4. `customerBoost` and `customerBoostEnd` are never saved (`SavedState` omits the field, the reader skips the boundary kind through `UNSAVED_BOUNDARY_KINDS`, `decode` sets `null`), `customersServed` was already saved, and no saved value's range changes. The new keys are config, not payload. The rival step retune changes no saved value's validity (no saved value is bounded by the rival curve). A reload within 30 s of a critic loses the rest of its boost, as it loses a running event; GDD D16 clears timed boosts at Move on and the settle clears them as it clears events (architecture, settle step 5). No fixture or migration. Resolved from the documents.
- **Market share ignores the boost (a deviation from the original frozen Approach, settled by owner decision OD13 on 2026-12-25).** The original text said the boost raises share "as a yours event moves it". It was built that way first (`incomePerSecond` read by share), and measured: each location's win then fired inside a critic's window, `active` region 1 fell from 3,632 to 3,646 s to 2,070 to 2,684 s, and rival events cost `active` 0.0 to 0.4% of region time on most seeds and 13 to 22% on others, so the owner band of 0.5 to 1.5% (D29, fixed by OD2) could not be met at any retune tried (`RIVAL_LOCATION_STEP` 2.0 to 2.75, `RIVAL_GROWTH`, `RIVAL_LIMIT_RATIO`, `RIVAL_REGION_BASE`, growth scales). A win is permanent and the GDD says customers never pay anything permanent, so share reads `Derived.incomeBeforeBoost` (income with events, without the boost). The win check still runs on the serve's state (a state already past the threshold is won there; tested).
- **Retune (OD2; accepted by the owner, OD14, 2026-12-25):** `RIVAL_LOCATION_STEP` 2 to 2.11 (one value; GDD constant, the tiny test config already uses 2.5). With the free rewards and no retune `active` completes region 1 in 3,456 to 3,505 s (inside the tolerance bound of 3,240 s, under the nominal 3,600 s) and events cost 1.1 to 2.0% on seeds 2 and 3. At 2.11: 3,841 to 3,874 s and costs 0.81, 1.08, 0.70, 0.57 and 1.09%. The cost band is sensitive: 2.10 gives seed 5 0.40% and 2.12 seed 1 1.72%. `active` first location win is 393 to 403 s (405 to 407 before). The `activeHeld` shift (region 1 3,539 to 3,553 s -> 4,525 to 4,599 s) is the retune's, not the customers': on seed 1 a step of 2 with customers gives 3,957 s, 2.11 with customers 4,638 s and 2.11 without customers 4,716 s. `activeHeld` location 4 used to be won on arrival (duration 0, peak share 0.9503) and now takes about 1,068 s, the largest stage change; it loses Cod Almighty on all five seeds (still unlocked on every `idle` seed). Recommended and pending the owner: accept.
- **Bulk order reads `incomePerSecond`** (current income, a running event or boost included), as epics.md says "current income" (the displayed income). Resolved from epics.md; no owner question.
- **A second critic replaces a running boost** (refreshes its end, no stacking). Owner to confirm (recommended: keep).
- **Test changes to existing tests, and why:** `scenario.test.ts` sets `CUSTOMER_INTERVAL` 1e12 in the three-location mini-config (as it has no achievements) because the free rewards moved its region time across a bound; `report.test.ts`'s never-unlocked achievement now waits on an event count nobody reaches (it was customers served, which the bot now raises); `run.test.ts` allows 1e-9 s of float slack in the dividend-stage start comparison (it failed by one ulp); `config.test.ts` re-pins the tiny config hash (three new keys); `derive.test.ts` lists `customerBoost` in the memo key; `tests/e2e/customers.spec.ts` tabs through the new Take button; `customers.test.ts` (9.1) says the bot never dismisses.
- **Deferred entries:** the four owned by 9.2 are resolved or re-owned and Open Late re-owned `unassigned` (not simple; reason in the entry). See `deferred-work.md` (Story 9.2 dated lines).
- **Vacuous harness criteria:** none new. Regular Custom is reached by the harness on `activeHeld` seed 4 (25 served) and not by the others; `src/sim/free-customers.test.ts` serves 25 through the action.

## Spec Change Log

- 2026-12-25 (build): the frozen Approach and Boundaries said the Food critic's boost raises market share. Built so share ignores it (see Implementation Notes).
- 2026-12-25 (owner decision OD13, resolved by the owner): market share ignores the Food critic's boost; the boost raises Cash income only, and every later customer or mini-game reward keeps this (a reward never feeds market share directly). The frozen Boundaries line and the matrix Win row above are reworded to match; recorded in GDD D30. Also OD14: `RIVAL_LOCATION_STEP` 2.11 accepted for this story; Story 9.5 re-checks the events-cost margin (deferred-work entry, owner: story 9.5).

## Review Triage Log

**Build's own review (bmad-build step 4), 2026-12-25.** Layers that ran, as independent subagents (general-purpose, Sonnet, high effort): Blind Hunter, Edge Case Hunter, Verification Gap (16 mutants, 13 effective, 10 killed, 3 survived). bmad-build has no Acceptance Auditor layer; the author checked every criterion of Story 9.2 against a named test (the PR table). The independent `bmad-code-review` pass with its four layers is recorded by the review step that follows this build, not here.

| # | Layer | Finding | Verdict | Disposition |
|---|-------|---------|---------|-------------|
| 1 | Blind Hunter, Edge Case Hunter | `apply.ts` comment says the boost lifts share; the code makes share ignore it | medium | patch: comment corrected |
| 2 | Blind Hunter, Edge Case Hunter | `serve` and the UI wording fall through to the critic or Bulk wording for any other customer type | low | patch: `serve` throws a `StateError`, `offerOf` and `served` switch exhaustively |
| 3 | Edge Case Hunter | Announces "served" when the customer expired during the runtime's catch-up and nothing was paid | medium | patch: counts only if `customersServed` rose; test and mutant |
| 4 | Verification Gap | A Bulk order served during a boost is not tested to read the boosted income (mutant survived) | medium | patch: test; mutant now fails |
| 5 | Verification Gap | The derive memo key on the boost is not tested alone (mutant survived) | medium | patch: test beside the sibling keys; mutant now fails |
| 6 | Blind Hunter | "Share ignores the boost" test runs for the Bulk order too, where it is trivial | low | patch: moved to a Food critic only block |
| 7 | Blind Hunter | The save reader is not tested to skip a stored `customerBoostEnd` | low | patch: added to the crafted-boundary test |
| 8 | Blind Hunter | Cash-versus-`cashEarned` test title claims every action; counter property has 5 runs | low | patch: title says serve and click, 15 runs |
| 9 | Blind Hunter | "memoised" in a test title; restating test comments | low | patch |
| 10 | Blind Hunter | Frozen Approach and the matrix Win row describe a boost that raises share; AC section lists no criteria | medium | rejected as a spec edit (frozen text); the deviation is in the Spec Change Log, Implementation Notes and D30, a test pins the built reading, and the PR carries the criteria table |
| 11 | Blind Hunter | `scenario.test.ts` has no customers, `run.test.ts` 1e-9 slack, `report.test.ts` counter swap look like weakened checks | medium | kept, owner to confirm: each is a setup change with a stated reason (precedent: Story 8.3 removed achievements from the same scenario); no target, tolerance or property changed |
| 12 | Blind Hunter | `RIVAL_LOCATION_STEP` 2.11 found by search and fragile | medium | deferred (owner decision); the sensitivity is in D30 and the PR |
| 13 | Blind Hunter | No visible boost state or Cash amount announced | medium | deferred (owner epic 10) |
| 14 | Edge Case Hunter | Bulk order at zero income is consumed and counted | low | deferred (owner decision) |
| 15 | Edge Case Hunter | Focus is lost when Take holds focus and the customer expires | low | already deferred (9.1, owner epic 10) |
| 16 | Edge Case Hunter | A retune of the rival step needs a schema decision | low | rejected: no saved value's validity depends on the rival curve; the decision is in Implementation Notes |
| 17 | Edge Case Hunter, Blind Hunter | Bulk order path does not bump the revision | low | rejected: income is unchanged; Cash is not in derive's key |
| 18 | Edge Case Hunter | `CUSTOMER_CRITIC_FREE_SECONDS` near `Number.MAX_VALUE` overflows `endsAt` | low | rejected: configuration is validated at boot and no other duration has an upper bound |
| 19 | Verification Gap | The `endsAt > time` guard in `customerBoostEnd` is untested | low | deferred (owner unassigned): unreachable by design; closed by the independent review's patch 4 |
| 20 | Blind Hunter | `epic-9-context.md` outside the Code Map; `deferred-work.md` keys duplicated and `unassigned` for the hoist | low | rejected: every epic has a context file, the template for closed entries has `resolved:` and `note:` lines, and `unassigned` is an allowed owner |
| 21 | Blind Hunter | The e2e serve test covers one type per run | low | deferred (owner unassigned) |
| 22 | Blind Hunter | GDD table value `2.11 (was 2 ...)` mixes history into the table | low | rejected: the GDD's own constants table keeps "was" notes (EVENT_INTERVAL, Franchise costs) |

**Independent review (bmad-code-review), 2026-12-25.** Layers that ran, as independent subagents (Sonnet, high effort): Blind Hunter, Edge Case Hunter, Verification Gap and Acceptance Auditor. Auditor verdict: PASS WITH FINDINGS (all five criteria map to tests; `SCHEMA_VERSION` 4 correct; retune within OD2; share-ignores-boost needed an owner ruling). Verification Gap ran 18 mutants; survivors were the `endsAt > time` stray-end guard, `customerLeave` also clearing the boost, and `customerBoostEnd` also clearing the active event (all three now killed, see patches 4 and 5). No UK spellings found in code.

| # | Layer | Finding | Verdict | Disposition |
|---|-------|---------|---------|-------------|
| 1 | Acceptance Auditor, Blind Hunter | Share reads `incomeBeforeBoost`, contrary to the frozen Approach, Boundaries and Win row | medium | resolved by owner decision OD13: kept; frozen wording and GDD D30 updated |
| 2 | Acceptance Auditor | `activeHeld` shift is the retune's, not the customers'; Cod Almighty lost on all five seeds; location 1.4 no longer won on arrival | medium | patch: Implementation Notes and testing.md state it |
| 3 | Blind Hunter | `driver.ts` comment claims the boost is in force for the following clicks; false (click value ignores the boost) | medium | patch: comment replaced with the true reason |
| 4 | Verification Gap | `endsAt > time` guard and "boost end changes only the boost" untested (two mutants survived) | medium | patch: comment reworded as defence for crafted or loaded states; test added; both mutants fail |
| 5 | Verification Gap | Expiry test starts with no boost, so "boost unchanged" is vacuous | medium | patch: test serves a critic, then lets a second customer leave; the mutant fails |
| 6 | Acceptance Auditor | Win-on-serve test is on a hand-built state and asserts no revision | medium | patch: labelled defensive, revision asserted; a bump mutant fails |
| 7 | Verification Gap | Duration test has a plus or minus 2 s window | low | patch: `toBeCloseTo` the exact figure; a longer-boost mutant fails |
| 8 | Verification Gap | Countered-event test never asserts the click countered | low | patch: asserts no active event and `eventsCountered` plus 1; a mutant fails |
| 9 | All four | Restating or history comments in `Customer.tsx`, `derive.test.ts`, `customers.spec.ts`, `schema.ts`, `profiles.ts`, `free-customers.test.ts`, `customers.test.ts`, `types.ts` | low | patch: removed or reworded |
| 10 | Acceptance Auditor | Docs drift: testing.md dividend range, "stacked on PR #97", deferred-work "22 to 25" and the hoist entry | low | patch: corrected (dividend about 0.12, 0.119 to 0.122) |
| 11 | Edge Case Hunter | After a long catch-up a different customer may be served under the old type's wording | low | defer (unassigned) |
| 12 | Edge Case Hunter | Bulk order served at zero income is consumed, counted and announced as Cash added | low | defer (owner decision; already deferred by the build) |
| 13 | Blind Hunter | `recorder.sample` income includes a running boost | low | defer (unassigned) |
| 14 | Verification Gap | No test that offline Cash is equal with and without a running boost | low | defer (unassigned) |
| 15 | Edge Case Hunter | Driver serves only at step-part end; a jump of at least the stay would expire customers silently | low | defer (unassigned) |
| 16 | Blind Hunter | 1e-9 s slack, `CUSTOMER_INTERVAL` 1e12 and the `eventsCountered` swap look like weakened checks | low | dismissed: setup and float-order changes with stated reasons; no target, tolerance or property changed (stays on the owner-confirm list) |
| 17 | Verification Gap | e2e covers one customer type per run; `mixed` and `longAbsence` checked only as a flag | low | defer (unassigned; existing entry extended) |
| 18 | Acceptance Auditor | Take is shown only after the offer is opened: tight inside the 15 s stay (WCAG 2.2.1) | low | defer (epic 10) |

Owner questions raised by the review: Q1 (share) and Q3 (2.11 knife-edge) decided by OD13 and OD14; Q2 (Bulk reads displayed income), Q6 (a settle clears the boost, as for events) and Q7 (`sim:nightly` ran) resolved from the documents; Q4 (`activeHeld` side effects) and Q5 (Take behind the open offer) are on the owner-to-confirm list in the PR comment; Q8 (Open Late `unassigned`) allowed by OD12.

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: pass
- `make lint unit` -- expected: pass
- `npm run test:e2e` -- expected: pass
- `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`, `npm run sim:nightly`, `make integration` -- expected: pass
