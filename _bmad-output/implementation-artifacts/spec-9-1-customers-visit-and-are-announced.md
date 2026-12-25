---
title: 'Story 9.1: Customers visit and are announced'
type: 'feature'
created: '2026-12-25'
baseline_commit: 'cd281c057c05a0fc3e16e1e7da4468d453187e78'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Active play has nothing to notice between rival events: no customer visits. Serves FR40, G1 (epics.md, Story 9.1). WCAG 2.2.1 and 4.1.3; adopted 2.2.6 holds because no customer timeout loses entered data. No reward is paid here (9.2). Payload unchanged: `SCHEMA_VERSION` stays 4. Nothing saved is new: the active customer and the customer boundaries are never saved (they are dropped on a save as event boundaries are), the `customers` stream's words are already in every payload since version 1, and `customersServed` is unchanged. Not balance-affecting by design (nobody takes a customer); if the harness or golden report moves, the PR says exactly what and runs the full balance set (OD4).

**Approach:** A customer chain of two boundary kinds, `customerSpawn` and `customerLeave`, run like the rival events' chain. A spawn due while `attention` is true and no customer is present draws the type (Food critic, Bulk order, by `CUSTOMER_WEIGHT_CRITIC` and `CUSTOMER_WEIGHT_BULK`) and the next gap from the `customers` stream, sets `state.customer`, schedules its leave `CUSTOMER_STAY_SECONDS x timeScale` later, schedules the next spawn, and raises `customerArrived` (with the type id). The core reads `timeScale` from a supplier the shell passes to `createCore`, as it does entitlements. A new `dismissCustomer` action ends a visit with nothing paid. A plain Preact component shows the customer as a native button, a dismiss button and a persistent polite live region.

## Boundaries & Constraints

**Always:**
- Gap: `(0.5 + u) x CUSTOMER_INTERVAL x customerIntervalMultiplier` seconds with `u` from `customers`, so the mean is `CUSTOMER_INTERVAL` (as D26 does for events; owner to confirm the jitter). The next spawn is at `max(arrival + gap, leavesAt)`, so one customer is present at a time and a spawn never finds one. Open Late and the Condiment Station signature are in `customerIntervalMultiplier` (derive).
- The stay is fixed at spawn: `CUSTOMER_STAY_SECONDS x timeScale()`. A changed setting does not alter a customer already present. The supplier must return a finite number above 0, else a `TypeError` (a wiring fault, not a default).
- A spawn due while `attention` is false is dropped, not delayed, and nothing is rescheduled; `prepare` draws a fresh gap once `attention` returns and no customer boundary or customer exists. No customer appears offline: `settleOffline` clears `customer` and the customer boundaries, as it does the event's.
- Never saved: `serializeState` omits `customer` and the customer boundary kinds; the reader skips those kinds if a payload holds them; `decode` sets `customer: null`; a restored state schedules afresh.
- Move on sets `customer: null` and drops the customer boundaries (GDD D16); it never touches `minigameReadyAt`, `beforeYouGo` or `welcomeBack`. A counter ending an event never drops them.
- A customer who leaves, expires or is dismissed pays nothing and moves no counter (`customersServed` is 9.2's).
- Step guard (OD11): a same-instant burst of boundaries above `MAX_BOUNDARIES_PER_STEP` fires each once and carries the rest. The burst test shows the current guard throws on a burst at the call's start instant, so the guard gains a same-head check: it throws only when the boundary left at the cap was created by a handler during this call, never when it was queued at the call's start.
- UI: the customer is a native `<button>` (keyboard reachable) that toggles a short offer line; a second native button dismisses it; a persistent `aria-live="polite"` region (no `role="status"`, which the debug panel already uses) announces the arrival and the leaving. Plain components with no hooks; the controller owns the state.
- Relaxed timing's `timeScale` stretches the stay in the shipped app: `main.ts` passes `() => settingsStore.timeScale()` (1 until the store exists).

**Never:** Pay or offer a reward (9.2), count a serve, build the mini-game host (9.3), save the next spawn, change `.github/workflows/`, add a dependency, change a harness target or tolerance, or style beyond accessibility.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error Handling |
|----------|--------------|----------|----------------|
| Arrival | attention true, time passes | one customer within `[0.5, 1.5] x CUSTOMER_INTERVAL`, `customerArrived` with the type id | N/A |
| Hidden | attention false when a spawn is due | no customer, nothing scheduled; arrives later once attention returns | N/A |
| Offline | `settleOffline` of any length | no customer, no customer boundary, `time` unmoved | N/A |
| Types | weights 50/50; 0/1; 1/0 | both types; only Bulk order; only Food critic | schema keeps the sum above 0 |
| Stay | `timeScale` 1; 2 | `leavesAt - arrivedAt` is 15; 30 | non-finite or non-positive supplier: `TypeError` |
| Expiry | stay ends | `customer` null, no counter moves, next spawn kept | N/A |
| Dismiss | customer present; none | customer and its leave boundary removed, `ok`; same state object and `noCustomer` | N/A |
| Move on | customer present, cooldown running | customer and customer boundaries gone, cooldown kept, next step re-seeds | N/A |
| Save | state with a customer | payload holds no customer and no customer boundary; decode gives `customer: null` | N/A |
| Burst | `cap + 20` boundaries at the call's start instant | each fires once, the rest carry, no throw | runaway handler still throws |

</frozen-after-approval>

## Code Map

- `src/core/state/types.ts` -- add `ActiveCustomer`, `CustomerType`, `GameState.customer`; `customerArrived` gains `id`.
- `src/core/state/state.ts` -- `initialState` `customer: null`; `CUSTOMER_BOUNDARY_KINDS` and `UNSAVED_BOUNDARY_KINDS` beside `EVENT_BOUNDARY_KINDS`; `serializeState` filters unsaved kinds. Do not touch `endCountered`'s use of the event list.
- `src/core/customers/customers.ts` (new) -- `createCustomers(config, derive, timeScale, context)`: `customerSpawn`, `customerLeave`, `prepare`, `dismiss`. Mirrors `src/core/rival/events.ts`.
- `src/core/state/step.ts` -- the cap guard (`fired === cap`); compose `prepare` in `createCore`.
- `src/core/state/apply.ts` -- `dismissCustomer` action, `noCustomer` result.
- `src/core/state/moveon.ts`, `src/core/offline/settle.ts` -- drop `customer` and customer boundaries.
- `src/core/save/payload.ts`, `src/core/save/index.ts` -- skip unsaved kinds; `decode` sets `customer: null`.
- `src/core/index.ts` -- sixth `createCore` parameter `timeScale`, wiring, exports.
- `src/runtime/debug-hooks.ts`, `src/app/debug.test.ts` -- `MAX_DEBUG_SKIP_SECONDS` bound now counts customer cycles.
- `src/ui/Customer.tsx` (new), `src/ui/App.tsx`, `src/app/customer-controller.ts` (new), `src/app/main.ts`, `src/app/render-guard.ts` -- the component, its controller and the wiring.
- `tests/e2e/customers.spec.ts` (new), `src/app/main.ts` probe -- browser check.
- `_bmad-output/implementation-artifacts/deferred-work.md` -- close or re-own this story's entries.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/customers/customers.test.ts`, `src/core/state/step.test.ts`, `src/core/save/customers-save.test.ts`, `src/app/customer-controller.test.ts`, `src/ui/customer.test.ts`, `src/app/debug.test.ts`, `src/sim/customers.test.ts`, `tests/e2e/customers.spec.ts` -- failing tests first, in their own commit -- ATDD
- [x] `src/core/**` -- the customer chain, `dismissCustomer`, Move on and settle clearing, unsaved kinds, `timeScale` supplier, step guard -- the core behaviour
- [x] `src/ui/Customer.tsx`, `src/app/**`, `src/runtime/debug-hooks.ts` -- component, controller, wiring, skip bound
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- resolve or re-own entries; `docs/standards/testing.md` and architecture notes where behaviour changed

**Acceptance Criteria:**
- Given the AC list of Story 9.1 in epics.md, when the tests run, then each criterion maps to a named test (the PR table).

## Implementation Notes

Built 2026-12-25 on `agent/story/9-1-customers-visit-and-are-announced` (baseline `cd281c0`). Red `test:` commit `7f3d830`, then the feature commit.

- **Schema:** `SCHEMA_VERSION` stays 4 (decision per AGENTS.md and OD5): no payload field is added, removed or re-typed and no saved value's range changes. The customer and the customer boundaries are never saved; `src/core/save/customers-save.test.ts` pins both.
- **Step guard (OD11):** the burst test (`step.test.ts`, "fires each boundary of a same-instant burst above the cap once") failed with the guard's `StateError` before the change, so the guard gained the same-head check: it throws only when the boundary left at the cap is not one queued at the call's start (`queued.includes(next)`). A handler that reschedules itself still throws (test "still throws for a handler that reschedules itself ... among queued boundaries"). A handler that rebuilds every boundary object would be read as a runaway, which is the old behaviour.
- **Gap:** uniform in `[0.5, 1.5] x CUSTOMER_INTERVAL x customerIntervalMultiplier`, from the `customers` stream (the GDD says "about every"; D26 gives the events the same jitter). The next spawn is `max(arrival + gap, leavesAt)`, so a stay longer than a gap cannot stack customers.
- **Existing tests changed, and why:** `counter.test.ts` and `auto-counter.test.ts` set `CUSTOMER_INTERVAL` to 1e12 because their search for a state "just below the win line" relied on no boundary running the win check before the event started, and a customer boundary now does; `events.test.ts` no longer expects the `customers` stream untouched (it draws now; `customers.test.ts` pins that events are unaffected); `settle.test.ts` expects the customer spawn beside the event start after a settle; `derive.test.ts` lists `customer` as not an input; `save-property.test.ts` drops `customer` and the customer kinds from the round trip; `debug.test.ts` counts customer cycles in the skip bound.
- **Skip bound:** `MAX_DEBUG_SKIP_SECONDS` went from 1e6 to 4e5 so events and customers recurring at their fastest (about 41,000 boundaries against 50,000) finish inside `MAX_PENDING_PASSES` passes.
- **Harness:** every bot is open, so customers spawn and nobody serves them. The golden report was regenerated; no target, stage status or verdict changed (details in `docs/standards/testing.md` and the PR).
- **UI placeholder:** the customer button opens a one-line offer ("Their offer is not ready yet"); Story 9.2 replaces it with the free reward. Owner to confirm.
- **Deferred entries:** see `deferred-work.md` (Story 9.1 dated lines).

## Spec Change Log

- 2026-12-25 (resolve step): the frozen Offline matrix row says "settleOffline of any length"; a 0 s settle keeps the customer (no time was missed, as for a running event). Built and kept; owner to confirm in PR #97. No frozen text changed.

## Review Triage Log

**Build's own review (bmad-build step 4), 2026-12-25.** Layers that ran, as independent subagents (general-purpose, Sonnet, high effort): Blind Hunter, Edge Case Hunter, Verification Gap. bmad-build has no Acceptance Auditor layer; the author checked every criterion of Story 9.1 against a named test (the PR's table). The independent `bmad-code-review` pass with its four layers (Blind Hunter, Edge Case Hunter, Verification Gap, Acceptance Auditor) is recorded by the review step that follows this build, not here.

| # | Layer | Finding | Verdict | Disposition |
|---|-------|---------|---------|-------------|
| 1 | Verification Gap | Controller's `arrivedAt` comparison unpinned (mutant survived): back-to-back same-type customers | medium | patch: controller tests for the direct transition and the announcement after the leaving; mutant now fails |
| 2 | Verification Gap | Leave-before-spawn tie order unpinned (swapped schedule survived) | medium | patch: the 200 s-stay test counts ties (more than 10); swapped order now fails |
| 3 | Blind Hunter, Edge Case Hunter | Focus falls to the page when the dismissed customer's buttons unmount (WCAG 2.4.3) | medium | patch: `focusRegion` dep, region `tabIndex -1`, unit and e2e assertions. Focus lost when a customer expires on its own is deferred (entry below) |
| 4 | Blind Hunter, Edge Case Hunter | `src/sim/customers.test.ts` met the harness criterion only vacuously (`rng.customers` moves from the first `prepare`; `customersServed` is 0 by construction); `idle` and `active` only; duplicate `vitest` import | medium | patch: counts `customerArrived` through a wrapped `step` on all four profiles, one import |
| 5 | Edge Case Hunter | `stay()` threw after two draws, advancing the stream past `state.rng` | low | patch: read first |
| 6 | Edge Case Hunter | Skip-bound test took `max(gap, stay x RELAXED_TIME_SCALE)`, overstating the margin | low | patch: `max(gap, stay)`; about 41,000 boundaries against 50,000; comments and architecture corrected |
| 7 | Edge Case Hunter | `settleOffline(state, 0)` keeps the customer, though the matrix says "any length" | low | patch: test pins the 0 s case (no time missed, as for a running event); the matrix row is read as any absence |
| 8 | Edge Case Hunter | Stale comment in `settings.ts` ("nothing reads it before Epic 9") | low | patch |
| 9 | Verification Gap | Stray-leave guard and leaving while hidden untested | low | patch: two tests; guard mutant now fails |
| 10 | Blind Hunter | Comments restating the code (`run` helper, `dismiss`) | low | patch: removed |
| 11 | Blind Hunter | Spec's one acceptance criterion cannot fail; AC mapping lives in the PR | false | The spec's criteria are Story 9.1's in epics.md; the mapping table is the PR template's job |
| 12 | Blind Hunter | Golden report not in the diff | false | Left out of the review diff on purpose (2,874 lines); it is in the PR and `make integration` compares it with a fresh run (`scripts/integration.mjs`; `make unit` does not) |
| 13 | Blind Hunter | `testing.md` pins run-specific figures | low | rejected: every earlier story's paragraph does the same; fixing it is a wider rewrite |
| 14 | Blind Hunter | WCAG 2.2.1 rests on Relaxed timing and the player cannot reach it from the customer UI | false | Relaxed timing is the "adjust" option and is in Settings; dismissal is the "turn off"; the shell's layout is Epic 10 |
| 15 | Blind Hunter | `CUSTOMER_NAMES` typed as `Record<string, string>` with a fallback | low | rejected: the type is a string in the UI props on purpose, and a new type is a core change that fails its own tests first |
| 16 | Blind Hunter | Missing config-refusal test for both weights 0 | false | Existing `config.test.ts` covers the schema rule (`CUSTOMER_WEIGHT_CRITIC` sum above 0) |
| 17 | Blind Hunter | `customerProps` optional, `timeScale` positional `undefined`s, probe fields | low | rejected: the probe sits inside the `MODE === 'e2e'` block; the optional prop keeps `render-guard` tests unchanged |
| 18 | Edge Case Hunter | An already-present customer announced at construction may be silent in a live region that is inserted holding text | low | rejected: a new controller starts with no customer (a fresh runtime); nothing reaches that branch in play |
| 19 | Edge Case Hunter, Verification Gap | Back-to-back same-type arrivals repeat the text, so a polite region may not re-announce | low | deferred (entry below, owner epic 10); reachable only with Relaxed timing and the strongest interval modifiers |
| 20 | Edge Case Hunter | `queued` is recomputed per call, so a runaway behind a carried burst is caught one pass later | low | rejected: it is still caught, and the old guard also carried one pass |
| 21 | Blind Hunter | Wired burst test dynamic import; the guard depends on boundary object identity | low | rejected: a test with a handler that spreads each boundary shows the conservative fallback (old behaviour); identity is pinned by the burst tests failing without it |

**Independent review (bmad-code-review), 2026-12-25.** Layers that ran, as independent subagents (sonnet, high): Blind Hunter, Edge Case Hunter, Verification Gap, Acceptance Auditor. Acceptance Auditor verdict: PASS WITH FINDINGS. About 22 mutants were run: 20 killed, 1 equivalent survivor (`<=` against `<` in the type draw), 1 real survivor (finding 1).

| # | Finding | Severity | Disposition |
|---|---------|----------|-------------|
| R1 | No test that a countered event leaves the customer and its boundaries alone (mutant swapping `EVENT_BOUNDARY_KINDS` for `UNSAVED_BOUNDARY_KINDS` in `endCountered` survived) | medium | patch: two tests in `customers.test.ts` (click and auto-counter paths); mutant now fails both |
| R2 | `testing.md` golden paragraph figures inaccurate (max move 2.53e-6 s, stage name, counters) | low | patch: corrected |
| R3 | Stale architecture wording (`MAX_DEBUG_SKIP_SECONDS` 1e6 in 13.4, step guard in 6.1) and spec "about 38,000" | low | patch: 4e5 s, 41,000 boundaries and the handler-made clause everywhere |
| R4 | Triage item 12 said `make unit` compares the golden report | low | patch: reworded to `make integration` (`scripts/integration.mjs`) |
| R5 | Move on test named the welcome-back record but never set it | low | patch: a pending record is seeded and asserted unchanged after Move on (a settle legitimately writes a record, so it is not asserted); mutant now fails |
| R6 | `src/sim/customers.test.ts`: `customersServed === 0` true by construction; determinism compared only the final stream | low | patch: counts `dismissCustomer` actions the bot sends (a driver mutant that dismisses now fails) and compares the arrival sequence (type, time); a `Math.random` gap mutant now fails |
| R7 | `aria-controls` pointed at an id that exists only when open | low | patch: `undefined` while closed, asserted in `customer.test.ts`; mutant now fails |
| R8 | Skip-bound reasoning breaks if `RELAXED_TIME_SCALE < 1` | low | deferred (owner story 9.3) |
| R9 | Restating comments (`prepare`, weight order, `customer-names.ts`, `Customer.tsx`, `dismissCustomer`) | low | patch: removed, decision and trap clauses kept |
| R10 | Over-long comment lines (`debug-hooks.ts`, `moveon.ts`, `settings.ts`) | low | patch: rewrapped |
| R11 | 0 s settle keeps the customer; matrix says "any length" | low | deferred (owner decision); recommended keep; Spec Change Log note |
| R12 | `mount()` never unsubscribes the previous customer controller | low | deferred (owner epic 10) |
| R13 | `onDismiss` focuses the region even on `noCustomer` | low | dismissed: harmless |
| R14 | A bad `timeScale` supplier throws a `TypeError` in the spawn handler, leaving the spawn at the head | low | dismissed: required by the frozen spec; the config is validated |
| R15 | `dismissCustomer` does not bump `revision` | low | deferred (owner story 9.2) |
| R16 | Architecture 7.2 "Customers are paused while hidden" overstates | low | patch: reworded (new customers do not spawn while hidden; a present one leaves on time) |
| R17 | Step guard compares boundary object identity | low | deferred (owner unassigned) |
| R18 | Focus after expiry, repeated same-type announcements, WCAG 2.2.1 beyond Relaxed timing | info | already deferred (owner epic 10) |

Questions to the owner (PR #97): jitter on the customer gap; 0 s settle; "paused while hidden" for a present customer (wording only recommended); WCAG 2.2.1 extend; `customersServed` pin (resolved by R6, not an owner question).

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: pass
- `make lint unit` -- expected: pass
- `npm run test:e2e` -- expected: pass
- `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`, `npm run sim:nightly`, `make integration` -- expected: pass (run because the harness moves)
