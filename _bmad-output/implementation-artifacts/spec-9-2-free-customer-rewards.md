---
title: 'Story 9.2: Free customer rewards'
type: 'feature'
created: '2026-12-25'
baseline_commit: '5d66f88097ecb048263e08f62197404884b8d2a4'
status: 'in-progress'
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
- Food critic: `customerBoost = { multiplier, endsAt: time + seconds }` pays no currency. It multiplies `incomePerSecond` (so the rival's share rises with it, as a "yours" event moves it) and is NOT in `incomeBeforeEvents`, so the income curve, offline pricing and dividends never see it. A second critic while one runs replaces it (refreshed, never stacked; owner to confirm). The end boundary, Move on and a settle clear it; a stray end does nothing.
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
| Win | the boost's income lifts share past the threshold | win recorded on the serve's state | N/A |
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
- [ ] failing tests first, in their own `test:` commit -- ATDD
- [ ] core: config keys, `customerBoost`, derive, `serveCustomer`, clears
- [ ] harness: `takesFreeCustomers`, driver serve; retune if OD2 needs it; regenerate the golden report
- [ ] UI: offer, take button, announcement; e2e
- [ ] deferred-work entries, docs, schema decision

**Acceptance Criteria:**
- Given the AC list of Story 9.2 in epics.md, when the tests run, then each criterion maps to a named test (the PR table).

## Implementation Notes

## Spec Change Log

## Review Triage Log

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: pass
- `make lint unit` -- expected: pass
- `npm run test:e2e` -- expected: pass
- `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`, `npm run sim:nightly`, `make integration` -- expected: pass
