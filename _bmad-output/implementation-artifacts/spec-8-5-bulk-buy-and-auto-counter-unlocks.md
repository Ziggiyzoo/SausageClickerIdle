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
- `src/app/settings.ts` (`bulkBuyUnlocked`), `settings-controller.ts`, `main.ts`; new `src/app/buy-amount.ts`; `src/ui/SettingsPanel.tsx`.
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
- Shell: `bulkBuyUnlocked(core, state)` reads the achievements state; `main.ts` supplies it late (the game loads after settings) and redraws when it flips. The shell has no buy button before Epic 10, so `buyAction` / `effectiveBuyAmount` (`src/app/buy-amount.ts`) are the buy path, tested against the real core; Epic 10 wires the buttons (deferred-work entry).
- e2e: a save built by the real core with the unlock is seeded into storage; no test-only unlock route exists.

## Spec Change Log

## Review Triage Log

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit`, `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`, `npm run sim:nightly`, `make integration`, `npm run test:e2e` -- expected: all pass.
