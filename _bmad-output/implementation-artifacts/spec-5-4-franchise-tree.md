---
title: 'Story 5.4: Franchise tree'
type: 'feature'
created: '2026-12-21'
baseline_commit: '944b7b9c16062664b8c85426172700be76a0bacb'
status: 'in-progress'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Shares accrue (Story 5.3) but buy nothing, so conquests do not yet make the business stronger. Serves FR20, G1 (epics.md, Story 5.4). Balance-affecting; the last story of Epic 5.

**Approach:** Four Franchise upgrades (Sharper Tongs, Open Late, Float in the Till, Franchise Handbook) read level limit, base cost and cost growth from config. `{type:'buyFranchise', id}` spends `shares` and raises the level held in game state. `derive` applies Handbook to income, Open Late to a customer-interval factor and Tongs through the Story 4.6 `counterStrength` hook; Move on adds Float's Cash. The harness policy buys by payback.

## Boundaries & Constraints

**Always:** Spend from `shares` only; `sharesEarned` never changes. A rejected purchase (insufficient Shares, unknown id, maxed level, non-string id) returns the same state (ASVS 2.2.1). A purchase bumps the revision and runs the win check. Levels survive Move on and are saved. Owner decisions OD1 (retune limited to the listed keys and the Franchise costs and growth, owner-to-confirm), OD2, OD3, OD4(a) the `winCheck` property test, OD4(b) to (d), OD5 apply. Nothing in the tree is a QoL unlock.

**Never:** Entitlement threading (6.5), the save loader (7.1), a UI, dimension prestige wipe, the events-countered count (7.1), a change to targets, `TOLERANCE`, formulas, the Epic 2 economy or Epic 4 rival values, any dependency, a change under `.github/workflows/`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Buy | enough Shares, level < max | `shares` falls by `baseCost x costGrowth^level`, level + 1, `sharesEarned` unchanged, revision bumped | N/A |
| Short | Shares below cost | same state | `insufficient` |
| Unknown | id not one of the four (or not a string, or `__proto__`) | same state | `unknown` |
| Maxed | level at `maxLevel` | same state | `maxed` |
| Handbook | level n | income lines scaled by `factor^n` (dividend lines are a percentage of it, so they scale too) | N/A |
| Tongs | level n | `counterStrength` times `(1 + perLevel x n)` | hook result must stay positive and finite |
| Open Late | level n | `customerIntervalMultiplier` times `factor^n` (nothing reads it until Epic 9) | N/A |
| Float | Move on at level n | Cash = `START_CASH` + `minutes x 60 x n x previous income` | N/A |
| Save | state with levels | `franchise` is plain JSON | N/A |
| Harness | a run | bot buys by payback; report lists levels bought | non-finite figure is a fault |

</frozen-after-approval>

## Code Map

- `src/core/config/schema.ts`, `src/data/franchise.ts` (new), `src/data/index.ts`, `src/core/config/fixture.ts` -- a top-level `franchise` list (exactly the four ids) with `maxLevel`, `baseCost`, `costGrowth`, `effect`; schema relations.
- `src/core/state/types.ts`, `state.ts` -- `GameState.franchise` (levels by id), `initialState`, `serializeState`.
- `src/core/state/franchise.ts` (new) -- level read, cost, the Tongs hook.
- `src/core/state/derive.ts` -- Handbook on the location income, Open Late on the interval factor, memo key on `franchise`.
- `src/core/state/apply.ts`, `moveon.ts`, `src/core/index.ts` -- `buyFranchise`, Float, wiring the hook.
- `src/sim/policy.ts`, `run.ts`, `recorder.ts`, `report.ts`, `compare.ts` -- payback buying, levels in stats and Markdown, end Shares in compare; `REPORT_VERSION` 6.
- Do not change `core/rival/*` except tests, `data/targets/*`, the workflow files.

## Tasks & Acceptance

**Execution:**
- [ ] Tests first, each seen red: `franchise.test.ts` (config, buy, rejection, Handbook, Tongs, Open Late, Float, Move on, save, revision, win check), `winCheck` property test, config tests, policy, run, recorder, report, compare
- [ ] `src/core/*` -- config, state, derive, apply, Move on
- [ ] `src/sim/*` -- policy, stats, report, compare
- [ ] Regenerate `tests/fixtures/reports/phase1.json`
- [ ] Docs: epics.md (done), epic-5-context, architecture, testing standard, deferred-work.md, sprint-status.yaml

**Acceptance Criteria:**
- Given the four upgrades, when the config loads, then each has its level limit, base cost and cost growth from config, and a bad value is refused.
- Given enough Shares, when I apply `buyFranchise`, then the cost is deducted from `shares` and the level rises; insufficient Shares, an unknown id or a maxed level leaves the state unchanged.
- Given Franchise Handbook, when I derive income, then each level multiplies it by its config factor.
- Given Float in the Till, when I Move on, then starting Cash is `START_CASH` plus the configured minutes of previous income per level (OD5).
- Given Sharper Tongs, when I derive `counterStrength`, then the per-level increase is applied through the hook.
- Given Open Late, when I derive, then the per-level factor shapes `customerIntervalMultiplier` (OD5).
- Given random action sequences, when the win check runs, then a win never precedes the threshold and never un-sets (OD4(a)).
- Given the harness policy, when it chooses, then it buys Franchise upgrades by payback and every target passes.

## Implementation Notes

## Spec Change Log

## Review Triage Log

## Design Notes

Handbook scales the location's item income, so dividend lines (a percentage of that income) and the share the rival sees scale with it, and the flat part of a click does not. Previous income for Float is `incomeBeforeEvents` of the state at the Move on. Both are agent readings, owner to confirm.
