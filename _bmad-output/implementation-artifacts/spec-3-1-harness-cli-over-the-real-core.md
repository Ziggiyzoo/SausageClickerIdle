---
title: 'Story 3.1: Harness CLI over the real core'
type: 'feature'
created: '2026-12-16'
status: 'in-review'
baseline_commit: 'a6a4c447b727da1b3998e711974ee9770c4cbf18'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Nothing runs the economy without a browser, so balance cannot be checked before it is played. Serves FR46, AR12, NFR7, NFR9 (epics.md, Story 3.1).

**Approach:** `node src/sim/cli.ts run` drives a bot through the real core in event-driven virtual time (one exact `core.step` per decision), using a payback-based purchase policy and idle and active click profiles, and writes a versioned JSON and Markdown report with the exit-code contract of architecture 13.6.

## Boundaries & Constraints

**Always:** Real `core` and `data` only; relative `.ts` imports and erasable syntax; clicks go through `clickBatch` and the real bucket; the bot buys only Grill Master and `regions[0].itemIds` (Story 4.4 removes this); `HARNESS_MAX_JUMP` and `MILESTONE_LOOKAHEAD` come from config; overrides validate through core config.

**Never:** Targets, stall rules, `compare` and `longRun` (Story 3.2); CI and workflow edits and adding the sim to `make integration` (Story 3.4); the debug panel; loosening any check.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Good run | `run --profile idle,active --seeds 1-5 --phase 1` | reports written, no targets exist yet so verdict pass | exit 0 |
| Bad flag, bad override, schema failure | `--nope`, `--set CLICK_CAP=-1` | message on stderr | exit 2 |
| Non-finite state or fault | cash becomes non-finite | message | exit 3 |
| Determinism | first seed run twice differs | message | exit 3 |
| Click rate above cap | 30 clicks per s | counted clicks equal the bucket's, not 30 per s | N/A |
| Later-region item | policy chooses | never chosen | N/A |
| Milestone-gated item | next milestone within lookahead | chosen over cheaper non-gated one | N/A |

</frozen-after-approval>

## Code Map

- `src/sim/cli.ts` -- replace the stub; keep `main` and exit codes; `import.meta.main` entry.
- `src/sim/args.ts`, `profiles.ts`, `policy.ts`, `run.ts`, `report.ts` (new) -- parsing, profiles, payback policy, virtual-time runner, report and Markdown.
- `src/core/config/schema.ts`, `fixture.ts`, `src/data/balance.ts`, `data.test.ts`, GDD constants table -- new keys `HARNESS_MAX_JUMP` (5) and `MILESTONE_LOOKAHEAD` (10).
- `src/core/index.ts` -- `createCore`, `restoreRng`, `applyOverrides`, `parseOverridePairs`. `core/big` `encodeBig`.
- `Makefile` comment -- the sim joins `make integration` in Story 3.4.

## Tasks & Acceptance

**Execution:**
- [x] Config keys, tests first (red run recorded)
- [x] Policy, profiles, runner, report, CLI, tests first
- [x] Architecture, GDD and sprint-status notes

**Acceptance Criteria:**
1. Node runs the CLI through type stripping with no `tsx`.
2. `paybackPolicy` buys the lowest `cost / Δincome` including a milestone within `MILESTONE_LOOKAHEAD`; a milestone-gated item is chosen in a unit test.
3. An item from a later region is never chosen.
4. Waiting is one exact `core.step`, capped at `HARNESS_MAX_JUMP` only while boundaries are pending.
5. The active profile's clicks go through the real bucket.
6. A report has `reportVersion`, `meta`, `stages`, log-spaced `samples` and `verdict`, as JSON and Markdown; `--summary` appends to `$GITHUB_STEP_SUMMARY`.
7. The first seed runs twice; a mismatch exits 3.
8. Exit codes 0, 1, 2, 3 as the matrix.
9. `--set` and `--config` merge onto the shipped config and revalidate.

## Implementation Notes

- Red runs (ATDD): config keys test failed first (`HARNESS_MAX_JUMP`/`MILESTONE_LOOKAHEAD` missing from data and fixture: 2 failures). The sim tests failed with "Cannot find module" for `run.ts`, `policy.ts`, `profiles.ts` before any sim code existed. Mutation checks after: removing the milestone lookahead fails the gated-item test; widening the policy to all regions fails three tests.
- Node type stripping works with no friction (`erasableSyntaxOnly`, `.ts` imports); `tsx` is not added.
- `configHash` pin in `config.test.ts` changed deliberately (two new balance keys).
- `npm run sim -- --profile idle,active --seeds 1-5 --phase 1`: exit 0 in about 4 s. Each run covers `INCOME_CURVE_HORIZON_S` (3600 s): idle ends at 6.3e4 income/s, active at 4.0e5/s with 28,800 counted clicks (8 per s, under the cap). Seeds give identical results because nothing draws from the rng yet.
- Policy trap: the bot's target cost must be `base * growth^level` exactly as `derive` computes it; a geometric-series figure differed by a float and the core refused the buy.
- Simplest readings taken; the owner answered all five questions on PR 33 (below):
  1. No targets exist until Story 3.2, so a run that completes with finite state and does not stop early is `pass`; reports say so and carry `targets: []`.
  2. A run covers `INCOME_CURVE_HORIZON_S`; `--max-sim-days` is Story 3.2's (stall rule), so the flag is rejected for now.
  3. `HARNESS_MAX_JUMP` (5) and `MILESTONE_LOOKAHEAD` (10) are new balance keys with placeholder values.
  4. "Customers or events are possible" is read as "boundaries are pending in state"; none can exist yet.
  5. `--out` writes a JSON array of per-run reports; `gameVersion` is `package.json` version, `0.0.0` while it has none; `meta.startedAt` is omitted so reports compare whole.
  6. `baseline` profile is not shipped (identical to `active` today); CI-sized runs and adding the sim to `make integration` are Story 3.4's. CI Change needed: none in this PR; Story 3.4 adds the step.

## Owner Decisions (PR 33)

1. Early stops are failures. Any `stoppedEarly` run ("no eligible purchase", "income is zero", "jump below clock resolution") has verdict `fail` and the CLI exits 1. Verdict semantics: `pass` means the run completed with finite state AND did not stop early. The reason is in the report (`failures: ["stopped early: <reason>"]`, the `stats.stoppedEarly` field, a Markdown `## Failures` section) and on stderr (`sim: fail: ...`). Exit 3 (fault, non-finite state, failed determinism check) still wins over exit 1; exit 2 is usage. Applied.
2. "Customers or events possible" as `boundaries.length > 0` is accepted. No change.
3. Exit 1 is reached today through early stops (owner decision 1). The `verdictOf` test seam goes when Story 3.2 adds targets; exit 1 for a real target is still untested here. The seam cannot turn an early stop into a pass: a report with `failures` is always `fail`. Applied.
3a. A jump below clock resolution fails the run (it is an early stop). Kept.
3b. On a fault (exit 3) the partial Markdown of the finished runs goes to `--md` and the summary, as the partial JSON goes to `--out`. Applied.
4. The determinism self-check on the first seed of each profile stays as built. No change.
5. No schema floor for `ITEM_COST_GROWTH`. No change.

## Spec Change Log

- Owner decision 1 changed the early-stop behaviour from warn-and-exit-0 to fail-and-exit-1 (`report.ts` `buildReport`, `cli.ts`, tests in `report.test.ts`, `cli.test.ts`).
- Owner decision 1 supersedes the I/O matrix and acceptance criterion 8 for exit 1: exit 1 now also means a run stopped buying early.
- Fix round (PR 33 review): verdict is `fail` whenever `failures` is non-empty; an empty `GITHUB_STEP_SUMMARY` and output paths that resolve to one file are usage errors before any run; a fault writes partial Markdown and removes a stale `--out`.

## Review Triage Log

Review ran three independent subagent layers (blind hunter, edge-case hunter, verification-gap), launched together; no solo review.

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| Early stop (nothing to buy, zero income) reported as plain pass | medium | patched, then made a failure by owner decision 1 | `stats.stoppedEarly`, `failures`, verdict `fail`, exit 1; tests |
| Non-finite wait, or a jump below clock resolution, spins to the decision limit | medium | patched | fault and finish-run guards in `run.ts` |
| Fast-forward ignored the jump cap with boundaries pending | low | patched | capped hops |
| Click batch slicing untested | medium | patched | 2.5e5 s test; red when slicing is removed |
| Unwritable output, same `--out` and `--md`, `__proto__` key in `--config` gave wrong exit or swapped prototype | medium | patched | exit 2 tests |
| Duplicate profiles and seeds run twice | low | patched | de-duplicated, test |
| `small` tier non-null assertion could throw | false | none | schema requires exactly small, big, huge |
| Only small-tier lookahead | false | none | every tier spacing is a multiple of small's, so any milestone is a small multiple (comment added) |
| `clickBatch` refusal drops clicks silently | false | none | `capped` is the bucket's normal answer |
| `not-yet-available` stages absent | false | none | Story 3.2 owns them |
| Exit 1 for a real target untested (early stops reach exit 1 today); `runOne` boundary wiring untested | low | deferred | no targets or boundary producers exist; Story 3.2 and Epic 4 |
| Geometric bundle cost loses precision when `ITEM_COST_GROWTH` is near 1 | low | deferred | placeholder is 1.07 |
| Results lost when a later run faults; `meta.node` differs across Node patches; seeds identical until something draws from the `bot` stream | low | deferred | noted for Story 3.2 compare and the first story that draws randomly |
