---
title: 'Story 8.5: Bulk-buy and auto-counter unlocks'
type: 'feature'
created: '2026-12-23'
baseline_commit: 'ba279275dba623287c981524dbeaca2942972972'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Two achievements carry unlocks (`bulk-buy` on Fête Worse Than Death, `auto-counter` on Not Today, Chippy) that nothing reads yet. Serves FR39, G1 (epics.md, Story 8.5). Balance-affecting. Payload unchanged: `SCHEMA_VERSION` stays 4 (the buy amount is a device setting in `sc:settings`; the unlocks are in the saved `achievements`; the auto-counter's progress is in `activeEvent.counter`, which is never saved).

**Approach:** `{type:'buy', item, amount}` (amount 1, 10, 100 or `max`) buys that many levels at the summed geometric cost, with `max` in closed form; x10, x100 and `max` need `bulk-buy`. The auto-counter is a step-time source of counter progress, `AUTO_COUNTER_RATE * clickValue * counterStrength` per second, active while `auto-counter` is unlocked and an event runs. The Settings control and the shell's effective buy amount read the unlock from the achievements state.

## Boundaries & Constraints

**Always:**
- `amount` absent is 1. Order of refusal: item (`unknown`, `locked`), amount not one of the four (`unknown`), amount above 1 while `bulk-buy` is locked (`notUnlocked`, new `ApplyResult`), then cost (`insufficient`). A partial amount is never bought. Grill Master takes the same action and amounts (owner to confirm).
- The cost of `n` levels from derive's next-level cost `c` is `c * (g^n - 1) / (g - 1)` (`n * c` when `g` is 1); `n = 1` charges derive's own cost exactly. `max` takes `floor(log_g(1 + cash * (g - 1) / c))`, corrected by exact compares, limited to the levels a save can hold; no loop over levels.
- Every crossed milestone counts: the multiplier is level arithmetic; the events are batched in one outbox update and bounded per purchase (a notification, not an effect). Achievement thresholds are found by the existing evaluation after the action.
- Auto-counter: no toggle. Progress is added in `step` per constant-rate segment; the event ends at the exact time the counter reaches the goal (same end as a countered click: `eventsCountered`, `eventCountered`, boundaries dropped, next gap drawn from that time). It earns no click income, never touches the bucket, `clicks` or `locationClicks`. Player clicks add on top. An offline settle drops the running event, so it makes no progress and counters none.
- Sim option unlocks the auto-counter from the start (test setup). `scripts/ci-sim-args.mjs` is unchanged. `AUTO_COUNTER_RATE` is retuned only if a target fails with the option on (OD3).
- Settings shows the Buy amount control only once `bulk-buy` is unlocked, keyboard and screen-reader operable (WCAG 2.1.1, 4.1.2); the shell's buy amount is the stored one once unlocked, else 1.

**Never:** Change targets, `TOLERANCE`, formulas, `ACHIEVEMENT_BONUS` or OD1 thresholds. Build the Epic 10 buy buttons. Edit `.github/workflows/`. Ship a test-only unlock route.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error Handling |
|----------|--------------|----------|----------------|
| Locked | amount 10, no `bulk-buy` | state unchanged | `notUnlocked` |
| x10 | unlocked, cash for 10 | 10 levels, summed cost | N/A |
| Partial | unlocked, cash for 7 of 10 | nothing bought | `insufficient` |
| Max | unlocked | largest affordable count; one more is unaffordable | `insufficient` at 0 |
| Huge cash | 1e300000 | count by logarithm, no per-level work | N/A |
| Milestones | 100 levels across 4 milestones | 4 milestone events, multiplier right | N/A |
| Bad amount | 5, 'all', null, 1.5 | unchanged | `unknown` |
| Auto-counter | unlocked, event active, no clicks | counter rises at the rate, event ends at the goal | N/A |
| Auto plus click | both | both add | N/A |
| Zero-click | auto-counter ends an event | `clicks`, `locationClicks`, Cash, bucket unchanged | N/A |
| Locked auto | not unlocked | no progress | N/A |
| Offline | event running, absence | event dropped, none countered | N/A |
| Harness | `active`, `baseline`, option on | targets pass | N/A |

</frozen-after-approval>

## Code Map

- `src/core/state/apply.ts` -- `buy`, `Action`, `ApplyResult`; `counterEvent`'s ending moves to `src/core/state/countered.ts`; new `src/core/state/bulk.ts` (cost and affordable count).
- `src/core/state/auto-counter.ts` (new), `step.ts` (segments, due time), `src/core/index.ts` (wires `achievements.unlocked`).
- `src/app/settings.ts` (`bulkBuyUnlocked`), `main.ts` (`settings-controller.ts` only had a test comment changed); new `src/app/buy-amount.ts`; `src/ui/SettingsPanel.tsx`.
- `src/sim/run.ts` (option), `cli.ts` and `args.ts` (flag); `report.ts` golden if it moves.
- Tests: `src/core/state/bulk-buy.test.ts`, `auto-counter.test.ts`, `src/sim/auto-counter.test.ts`, `src/sim/bulk-buy.test.ts`, `src/app/settings.test.ts`, `src/ui/settings.test.ts`, `tests/e2e/settings.spec.ts`.

## Tasks & Acceptance

**Execution:**
- [x] Tests first in their own `test:` commit (red for the right reason).
- [x] Core bulk buy, `notUnlocked`, closed-form max.
- [x] Core auto-counter in `step`; sim option and test.
- [x] Settings, controller, shell buy amount; e2e.
- [x] Docs (architecture, testing.md, epics.md as built), deferred-work, spec and sprint status.

**Acceptance Criteria:** the eight Given/When/Then blocks of epics.md Story 8.5, each mapped to a test in the PR.

## Implementation Notes

- `SCHEMA_VERSION` stays 4. Nothing in the payload changed: the buy amount is a `sc:settings` field that already existed, both unlocks are ids in the saved `achievements`, and the auto-counter writes only `activeEvent.counter`, which a save leaves out. No migration and no new fixture.
- Bulk buy: `src/core/state/bulk.ts` holds the geometric cost and the closed-form `max` (logarithm on `Big`, then at most eight exact-compare corrections each way). `n = 1` returns derive's own price so single buys are bit-identical and the golden report did not move. Milestone events are one outbox update, bounded at `MAX_MILESTONE_EVENTS` (1000); the multiplier still counts every milestone because it is level arithmetic. Grill Master takes the same amounts (reading recorded as owner to confirm). A free level (price 0) makes `max` buy one.
- Auto-counter: `src/core/state/auto-counter.ts` plus `step.ts`. Progress is added per constant-rate stretch in `advanceTo`; the event ends at the exact time `dueAt` returns, ahead of the next boundary, through `endCountered` (shared with `apply`'s countered click, extracted to `countered.ts`). `prepare` draws the next gap from that time. The auto end does not count towards `MAX_BOUNDARIES_PER_STEP`: counting it made two `run.test.ts` cases (cap of 1, events every 0.2 s) throw the "handler reschedules itself" error as soon as Chippy unlocked inside the run; it cannot loop because the next event starts at a counted boundary.
- Offline: `settleOffline` already sets `activeEvent: null` and drops the event boundaries, so the auto-counter makes no progress and counters nothing while away; a test pins it.
- Harness: `RunOptions.autoCounter` (CLI `--auto-counter`) adds the `auto-counter` achievement to the starting state. It is the real unlock, so it also pays the 1% bonus: `active` and `baseline` finish region 1 in 3,253 to 3,266 s with it against 3,383 to 3,385 s without, and 3,255 to 3,268 s with `AUTO_COUNTER_RATE=0`, so the shift is the bonus. Every target passes on seeds 1 to 5; `AUTO_COUNTER_RATE` stays 2. The per-PR golden report and nightly report are byte-identical to before: the bot buys single levels and never holds Chippy.
- Shell: `bulkBuyUnlocked(core, state)` reads the achievements state; `main.ts` supplies it late (the game loads after settings) and redraws when it flips. The shell has no buy button before Epic 10, so `buyAction` / `effectiveBuyAmount` (`src/app/buy-amount.ts`) are the buy path, tested against the real core; The acceptance criterion about the shell's buy path is therefore met by that helper against the real core, not delivered as a screen: the buy buttons are Epic 10's (deferred-work entry), and nothing in the shipped shell calls `buyAction` yet.
- Sim option: it stops with an error when the config has no achievement that unlocks the auto-counter (the report would otherwise claim an unlock that never happened), and freezes the state it builds, since `setAttention` returns an attentive start unchanged. `meta.autoCounter` has a row in `compare`.
- e2e: a save built by the real core with the unlock is seeded into storage; no test-only unlock route exists.

## Spec Change Log

- 2026-12-23 (build): `capped` joined the refusal order after `notUnlocked` and before the cost: a purchase that would pass the levels a save can hold (`Number.MAX_SAFE_INTEGER`) is refused as `capped`, for `max` too. The frozen text lists the four refusals players meet; the full order is in architecture 6.4.
- 2026-12-23 (resolve): the check applies to a plain single buy too. A buy of one level at level `Number.MAX_SAFE_INTEGER` used to succeed and store an unsafe integer; it now returns `capped` (unreachable in play: a level of 2^53; refusing beats storing a value a save cannot round-trip, security.md input integrity). Pinned by a test.

## Review Triage Log

**Build's own review (bmad-build step 4).** Layers that ran, as subagents (general-purpose, sonnet, high effort): Blind Hunter, Edge Case Hunter, Verification Gap. The Acceptance Auditor is not a layer of this step; it runs in the independent `bmad-code-review` pass, which is recorded below when it has run. Mutants run by the Verification Gap layer: 18, in a throwaway worktree, removed afterwards.

| # | Layer | Finding | Verdict | Disposition |
|---|-------|---------|---------|-------------|
| 1 | Verification Gap | The auto-counter's goal reads `locationIncomeBeforeEvents`; no test tells it from `incomeBeforeEvents` (mutant survived) | medium | patch: a conquered-location test; mutant now killed |
| 2 | Verification Gap, Blind | `counterStrength` factor untested (mutant survived; test title promised it) | medium | patch: a hook-of-2 test; mutant killed |
| 3 | Verification Gap, Blind | The auto end runs no verified win check or achievement evaluation | medium | patch: a win-at-the-end test (the achievement-only test could not tell, since the end-of-step evaluation also sees the outbox, so the win test is the one that kills the mutant) |
| 4 | Verification Gap, Edge Case | `capped` refusal untested; `max` at the level limit read `insufficient` | low | patch: `room` is checked before the count for every amount; two tests |
| 5 | Verification Gap, Blind | `bulk.ts` growth 1, growth below 1 and zero-price branches untested | low | patch: four tests |
| 6 | Edge Case | `dueAt` with a click value of 0 returns the current time, so every event is countered at once while clicks could never counter it | medium | patch: null when the rate is not above 0; test |
| 7 | Edge Case, Blind | A run with `--auto-counter` leaves no mark in the report | medium | patch: `meta.autoCounter: true` only when the option is on, so every other report keeps its bytes (golden unchanged); CLI test |
| 8 | Edge Case, Blind | `mount` can run twice (new game after a failed boot) and stack `runtime.subscribe` listeners | low | patch: the first listener is stopped before the next is added |
| 9 | Blind, Verification Gap | `step.ts` mixes `next!.` and `next.`; the compiler cannot narrow through two flags | low | patch: one `next === undefined` break, no assertions |
| 10 | Blind | The milestone bound is asserted as at most 2,000 | low | patch: exactly `MAX_MILESTONE_EVENTS` |
| 11 | Verification Gap, Blind | The mid-play redraw when bulk-buy unlocks (`runtime.subscribe` in `main.ts`) has no test; deleting it leaves every test green | medium | defer: owner epic 10 (a mid-play unlock needs the screens or a route that the story forbids; the e2e covers the unlocked first draw only) |
| 12 | Blind | No live announcement when the control appears (WCAG 4.1.3) | medium | defer: already recorded, owner epic 10 |
| 13 | Edge Case | The exact-compare corrections stop after eight steps; a larger estimate error would under-buy | false | the estimate is within one level at every size a save can hold (a 1e300000 cash and the 9e15 limit are tested); the loop is a bound, not a path |
| 14 | Edge Case | Auto-counter ends do not count towards the boundary cap, so the loop is unbounded | false | an end needs an active event and only a counted boundary (`eventStart`) makes one; the cap-1 test cases of `run.test.ts` pin that this does not loop |
| 15 | Edge Case | Float rounding could leave the counter just under the goal at the end of a call | low | rejected: the event then ends at the start of the next call (`dueAt` returns the current time); a fix adds a tolerance that no one would meet |
| 16 | Edge Case | `capped` is not in the spec's refusal order | low | rejected: the order is in architecture 6.4; the spec's frozen text lists the four refusals players meet |
| 17 | Blind | Oracle in `bulk-buy.test.ts` hard-codes the item base cost 10; the ArrowDown e2e is Chromium only; `BUY_AMOUNTS` is written twice; `withAutoCounter` does not freeze | low | rejected for the first three (the config is `tinyConfig`, the e2e projects are Chromium, a test pins the two lists); the freeze part did not hold and was patched by the independent pass (its finding 19), because `setAttention` returns an already attentive start unchanged |
| 18 | Blind | The 13 s margin deferred entry has no owner; the story spec and triage are not in the diff | low | rejected: the entry carries `owner: unassigned` as AGENTS.md allows; the spec was left out of the reviewed diff on purpose |
| 19 | Verification Gap | Tie-break of a boundary at the counter's due time untested | low | corrected by the independent pass (its finding 4): the tie does have an effect, since a boundary due at the same time goes first, so an event that ran to its end is `eventExpired` and `eventsCountered` is not raised. Pinned by a test; the intended order is owner-to-confirm (Q1), code kept |

**Independent `bmad-code-review` pass (PR #92).** Layers that ran, as subagents (sonnet, high effort): Blind Hunter, Edge Case Hunter, Verification Gap, Acceptance Auditor. Auditor verdict: PASS WITH FINDINGS (AC7 and OD8 weakly met: findings 1 and 7). The Verification Gap layer ran 5 mutants; 4 survived (findings 1, 2, 4). The Auditor ran `make lint unit` (3,004 passed); nobody ran the harness, e2e or integration (the resolve pass did). The resolve pass then mutation-checked the new tests (11 mutants, all killed).

| # | Layer | Finding | Sev | Disposition |
|---|-------|---------|-----|-------------|
| 1 | Verification Gap, Auditor | The harness AC test is vacuous: a dead auto-counter still passes (the 1% bonus alone moves times) | medium | patch: `active` seeds 1 to 5 with and without the option, summed `eventsCountered` higher with it, clicks within 2 |
| 2 | Verification Gap | Exact affordability in `bulk.ts` untested (two correction-loop mutants survived) | medium | patch: `bulk.test.ts`, growth 1.0735, 1 and 0.5, exact cash and a hair short |
| 3 | Blind | No `compare` row for `meta.autoCounter` | low | patch: row and test |
| 4 | Verification Gap | Tie between the auto-counter's fill and a boundary untested, and triage row 19 wrong | low | patch: test pins boundary first; row 19 corrected. Order owner-to-confirm (Q1), code kept |
| 5 | Blind | Usage string lacks `--auto-counter` | low | patch: string and test |
| 6 | Verification Gap | Two level-limit and large-cash tests too weak | low | patch: exact `MAX_SAFE_INTEGER`, finite cash, explicit timeout |
| 7 | Auditor | `buyAction` has no production caller; AC7 weakly met | medium | patch: wording in this spec and the PR says met by the helper against the real core, not delivered |
| 8 | Blind, Verification Gap | Auto-counter test titles and a guarded `>= 2` assertion over-promise | low | patch: rename, exact count per event, comment dropped |
| 9 | Verification Gap | `metaOf(...).every` is true on an empty list | low | patch: length asserted first |
| 10 | Verification Gap | A free-price test title over-promises | low | patch: renamed |
| 11 | Blind | Restating comments | low | patch: removed or trimmed; `step.ts` restructured (`if (next === undefined \|\| !boundaryDue) break`) |
| 12 | Blind | `MAX_MILESTONE_EVENTS` comment unclear | low | patch: reworded |
| 13 | Blind | Over-long comment lines | low | patch: re-wrapped to 120 |
| 14 | Auditor | Architecture 6.4 cites testing.md figures it lacks | low | patch: figures added to testing.md |
| 15 | Auditor | Empty Spec Change Log, Code Map entry, this row | low | patch: all three |
| 16 | Edge Case | A single buy at the level limit now returns `capped`, undocumented and untested | low | patch: test and a Spec Change Log line; accepted (Q6) |
| 17 | Edge Case | `fromNumber(g - 1)` cancels for g near 1 and could under-buy; schema only requires positive | low | defer: owner decision (Q3), a later schema constraint; deferred-work.md |
| 18 | Edge Case | A goal of 0 (nothing owned) counters an event at once, bypassing the rate-0 guard | low | defer: owner decision (Q2); the nothing-owned case is pinned by a test, behaviour kept |
| 19 | Edge Case | `withAutoCounter` accepts a config with no unlock and does not freeze an attentive start | low | patch: error on an empty id list, `deepFreeze`; tests |
| 20 | Verification Gap | The `runtime.subscribe` redraw is untested | low | defer: epic 10 (already recorded) |
| 21 | Auditor | No announcement when the control appears (WCAG 4.1.3); 1.4.12 has no test | low | defer: epic 10; PR says 1.4.12 is manual-pending |
| 22 | Verification Gap | The 320 px e2e holds with or without the control | low | patch: the select's box must lie within 0 to 320 |
| 23 | Blind | `recorder.ts` `milestones++` counts events, so the 1000 bound would undercount for a bulk-buying bot | low | defer: unassigned (no such bot today) |
| 24 | all | Dismissed: no UK spellings in code; `SCHEMA_VERSION` 4 correct; no production unlock route for e2e; CI args, golden and fixtures untouched; the cap exclusion cannot loop | n/a | dismissed |

Questions: Q1 and Q2 owner-to-confirm (keep code); Q3 deferred; Q4 owner-to-confirm (tied to the PR 91 family-base decision); Q5 and Q6 resolved.

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit`, `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`, `npm run sim:nightly`, `make integration`, `npm run test:e2e` -- expected: all pass.
