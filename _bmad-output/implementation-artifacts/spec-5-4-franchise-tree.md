---
title: 'Story 5.4: Franchise tree'
type: 'feature'
created: '2026-12-21'
baseline_commit: '944b7b9c16062664b8c85426172700be76a0bacb'
status: 'in-review'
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
- [x] Tests first, each seen red: `franchise.test.ts` (config, buy, rejection, Handbook, Tongs, Open Late, Float, Move on, save, revision, win check), `winCheck` property test, config tests, policy, run, recorder, report, compare
- [x] `src/core/*` -- config, state, derive, apply, Move on
- [x] `src/sim/*` -- policy, stats, report, compare
- [x] Regenerate `tests/fixtures/reports/phase1.json`
- [x] Docs: epics.md (done), epic-5-context, architecture, testing standard, deferred-work.md, sprint-status.yaml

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

- Red runs before the code: `franchise.test.ts` (32 of 39 failed: the four entries and their bad values, level 0, the cost and level of each purchase, every rejection, Handbook on income and dividends and the share, the win check after a purchase, the Tongs hook, Open Late, Float's gift, save, the level check, the memo), `policy.test.ts` (Handbook and Float choices, ranking, maxed upgrades, a run that buys), `run.test.ts` (`stats.franchise`, the Shares samples now read from `sharesEarned`), `report.test.ts` (version 6, the Shares columns, none), `compare.test.ts` (end Shares and levels), `recorder.test.ts` (`sharesEarned`). Moved with the new fields: `derive.test.ts` (memo key), `state.test.ts` (saved keys), `config.test.ts` (hash pin), `ci-files.test.ts` (eight fixed compare metrics per report). `win-property.test.ts` (OD4(a)) passed at first; it was proven by mutants (the Franchise buy not running the win check, a lower threshold, a win that un-sets) and by an inconsistent start it caught in itself.
- Decisions (agent, owner to confirm): (1) `franchise` is a top-level config list with `maxLevel`, `baseCost`, `costGrowth`, `effect`, the effect's meaning fixed by id and range-checked; (2) levels are `state.franchiseLevels` and `Derived.franchise` lines carry the cost; (3) Handbook multiplies the location's item income, so dividend lines and the click's income share scale, the click's flat part does not, and share and the rival see the total; (4) Float: `START_CASH` plus `effect x 60 x level x incomeBeforeEvents` of the location left (dividends in, events out); (5) Open Late scales `customerIntervalMultiplier`; (6) Tongs is `1 + effect x level` through the `counterStrength` hook, which `createCore` now supplies and multiplies by a caller's hook; (7) the bot buys the lowest-payback affordable upgrade before any Cash purchase, values Float at one level's gift over `LOCATION_MAX_SECONDS` (nothing in a region's last location) and never buys Tongs or Open Late; (8) report version 6; (9) the dividend-stage test closes at or before the final win (equal only when Float is held).
- Harness retune (OD1, owner to confirm): Float in the Till 20 to 40 and Handbook 50 to 100 Shares. At the GDD costs idle failed stall-ratio and dividend-band (Float won location 3 on arrival; end Shares then 15.7 to 16.9); at Handbook 50 to 60 active completed region 1 in 2,921 s (below 3,240). From Handbook 90 up and Float 30 to 60 the result is the same and passes. Numbers in the PR.
- Review agent settings: the three review subagents were general-purpose, model sonnet, effort high; none died.

## Spec Change Log

## Review Triage Log

Three independent subagents (Blind Hunter, Edge Case Hunter, Verification Gap) ran on a diff of everything but the golden JSON, the sprint file and this spec. The Verification Gap reviewer mutated in a git worktree (about 21 mutants, removed afterwards).

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| `decisionLoop`'s Franchise exemption from the Cash wait untested (VG) | medium | patch | Mutant passed every test. A run test with Shares and no Cash added; the mutant now fails it. |
| Dividend-stage test relaxed from `<` to `<=` (BH, EC) | medium | patch | Resolve round: equality is allowed only when the last location stage has `durationSec` 0, strict otherwise (a tightening); the deferred entry still asks the owner to confirm. |
| Effect, limit or cost overflow at the level limit (BH, EC) | low | patch | Real: `1e30 ** 20` reached derive as Infinity. A schema check and tests added. |
| Effect boundary values unpinned (VG) | low | patch | Tests accept 1, 1, 0 and 0. |
| Wrong signature named in the `customerIntervalMultiplier` comment (BH) | low | patch | It is Condiment Station's; comment fixed. |
| Handbook's effect on the counter goal unrecorded (BH) | low | patch | Architecture sentence added; a click's value scales with it too. |
| Testing-standard wording; second property test's title; blank line splitting the architecture list; `owner: unassigned` on the event-cost entry (BH) | low | patch | Reworded, retitled, joined, assigned to epic 5. |
| Golden not regenerated (BH) | false | none | It is regenerated in the second commit (excluded from the review diff by design). |
| Franchise keys cannot be swept with `--set` (BH) | false | none | `applyOverrides` takes dotted paths (`franchise.3.baseCost`); the sweep used it. |
| Retune hides a design problem (BH) | low | none | Recorded as an owner-decision entry with numbers. |
| Purchase times not in the report; `compare` sums levels; policy ranking tests; `buy` event has no id; `createFranchise` built four times (BH) | low | none | Each is more complexity than its harm; the event payload belongs to the audio story. |
| `costGrowth` below 1 allowed (EC) | low | none | Same rule as the dividend growth; a config choice. |
| Policy reads a missing region; report without `stats.franchise`; Float derives with empty entitlements (EC) | low | none | A corrupt state throws in `derive` first; version 6 always has the field; entitlement threading is story 6.5's (OD4(c)). |
| Policy claim: Franchise ranked only against itself, Tongs and Open Late never bought (EC) | low | none | Documented in the architecture and a deferred entry. |
| `typeof id` guard and report `filter` equivalent mutants (VG) | false | none | Equivalent to the code around them. |

## Resolve Round

Review patches 1 to 9 applied test-first (exact-cost purchase test, tightened dividend-stage check, explicit zero Cash, per-kind overflow bound in the schema, comments trimmed, report-version comment, deferred-work owners and the golden effect, the OD5 wording in `epics.md`); findings 10 to 15 are deferred-work entries. Owner-to-confirm questions are in the PR comment. Float cost check: base cost 80 or more (growth 2 to 4) leaves `idle` without the instant win and every target passing, but then no profile buys Float in region 1.

## Design Notes

Handbook scales the location's item income, so dividend lines (a percentage of that income) and the share the rival sees scale with it, and the flat part of a click does not. Previous income for Float is `incomeBeforeEvents` of the state at the Move on. Both are agent readings, owner to confirm.
