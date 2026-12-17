---
title: 'Story 3.2: Targets, stall detection and the compare command'
type: 'feature'
created: '2026-12-16'
status: 'in-review'
baseline_commit: '8db5b9f39d8b588f66294e48d0cb841e8422c319'
route: 'dispatch'
review_loop_iteration: 1
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The harness (Story 3.1) reports pacing but fails nothing, so a balance regression is invisible. Serves FR46, NFR10 (epics.md, Story 3.2); Epic 2 retro item 14.

**Approach:** Targets and stages become data in `src/data/targets/phase1.ts` (nominal bounds as in `test-design-qa.md`, one 0.10 relative tolerance applied outwards). A pure evaluator in `src/sim` turns a run into target results; failures give exit 1. Stall detection (stage ratio, `--max-sim-days`), the `longRun` profile, a formula-exercise count and `compare a.json b.json` are added. Stages with no producer yet are `not-yet-available`.

## Boundaries & Constraints

**Always:** No target value as a literal in `src/sim`; tolerance never edited to pass; the income-curve target must pass for idle and active; the harness exercises items, Grill Master, click cap, milestones and signature effects and counts each; real `core` and `data` only.

**Never:** Location, region, dividend or rival producers (Epics 4 and 5); CI and workflow edits or adding the sim to `make integration` (Story 3.4); the debug panel; loosening any bound.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Good run | `run --profile idle,active --seeds 1-5` | income-curve passes, producerless targets `not-yet-available`, exit 0 | N/A |
| Target fails | first purchase later than effective bound | target `fail`, verdict fail | exit 1 |
| Stall ratio | second location stage over 3.3 times the first | stall-ratio fails | exit 1 |
| Past `--max-sim-days` | run window longer than the cap | `no-stall` fails | exit 1 |
| Phase 1 exit run | `--phase-exit`, a required stage unavailable | run fails (H-1) | exit 1 |
| `milestone-1000-reachable` unavailable at exit | N/A | not required | exit 0 |
| Bad `--max-sim-days` | 0, negative, text | message | exit 2 |
| Compare | two report files | delta table | exit 0; unreadable, invalid or mixed version exit 2 |

</frozen-after-approval>

## Code Map

- `src/data/targets/phase1.ts` (new) -- `TOLERANCE`, `stageDefs`, `targetsFor(balance)`.
- `src/sim/targets.ts`, `exercise.ts`, `compare.ts` (new) -- evaluator, formula probe, delta table.
- `src/sim/run.ts`, `report.ts`, `cli.ts`, `args.ts`, `profiles.ts` -- stages, counts, `--max-sim-days`, `--phase-exit`, `compare`, `longRun`, `baseline`.
- `src/core/config/schema.ts`, `fixture.ts`, `src/data/balance.ts`, GDD constants -- `STALL_RATIO` (3).

## Tasks & Acceptance

**Execution:**
- [x] Config key `STALL_RATIO`, tests first
- [x] Targets data and evaluator, tests first
- [x] Runner stages, counts, max-sim-days; report; CLI exit 1 path; `compare`; mini-config scenario
- [x] Docs and sprint-status

**Acceptance Criteria:** those of Story 3.2 in `epics.md`; mapping in the PR.

## Implementation Notes

- Red runs (ATDD): `STALL_RATIO` tests failed first (undefined key; hash pin changed deliberately). `targets.test.ts`, `exercise.test.ts`, `compare.test.ts`, `report.test.ts`, `args.test.ts` and the new `cli.test.ts` cases failed with missing modules or missing exports before any code existed. The tail-loop decision-limit test hung the run (an unbounded closing loop) until `maxDecisions` bounded it. Two tests were red for a reason found in review of my own test: `0.1 * 0.9` is `0.09000000000000001`, so the documented effective bound 0.09 failed until bounds were rounded to 12 significant digits.
- Mutation checks, each seen red: removing the 12-digit rounding, the non-decreasing-income check, the formula count check; the click-cap probe test failed when `counted < asked` was removed (a test was added for that).
- The shipped targets and numbers: `npm run sim -- --profile idle,active,baseline,longRun --seeds 1-5` exits 0 in about 3 s. Idle: first purchase 0 s, end income 6.32e4/s, 420 items bought, 42 milestones. Active (and baseline, longRun): first purchase 0.625 s, end income 3.97e5/s, 500 items, 228 Grill Master levels, 72 milestones, 28,800 counted clicks. All seeds are identical (nothing draws from the rng yet). `--phase-exit` exits 1, as H-1 requires while location, region, dividend and move-on stages have no producer.
- Epic 2 retro item 14: income-curve passes for idle and active at the shipped horizon and exercises items, Grill Master (clicking profiles), click cap, milestones and signature effects; each is counted in the report and a zero count fails the target. Level 1000 is unreachable by play (R-02), so the click cap and signature effects are exercised by `exercise.ts`, which asks the real `derive` and `apply`: each of the five signature effects is switched off in turn on a copy of the core and must change the derived value at level 1000. Bun and Second Griddle compounding, measured on that probe: Bun Tray alone is x1.5 income; with Second Griddle, click value is x2.68 (income share doubled on top of the Bun lift). Owner to judge whether that is too steep once Epic 4 uses the click share.
- Decisions the epic left open. The owner accepted every one as built (PR 34 review), with the early-stop change in item 5 and the one change in item 10:
  1. `STALL_RATIO` (3) is a new balance key; the `stall-ratio` target reads it, so overrides move the target. The other config-named bounds (`INCOME_CURVE_FIRST_PURCHASE_S`, `LOCATION_MAX_SECONDS`) are read the same way. All other nominal bounds are literals in `data/targets/phase1.ts`.
  2. Tolerance applies to the first-purchase bound of `income-curve` (60 s, effective 66 s) like every other bound, although those bounds are placeholders.
  3. `--phase-exit` is the name of the Phase 1 exit run flag; the epic names the run but not the flag.
  4. `no-stall` is measured now as "the run covered its window within `--max-sim-days`" (default 14); it becomes "reaches the end of region 1" when that stage exists.
  5. Q1 from Story 3.1 (an early-stopped run: fail or warn). Decided by the owner on PR 33: any early stop is a failure. The report carries `failures` ("stopped early: <reason>"), the verdict is `fail`, the Markdown has a Failures section beside the target reasons, and the run exits 1 (3 for a fault still wins, then 2 for usage). `compare` shows a `stopped early` row when it changes. This replaces the earlier warn-and-exit-0 reading.
  6. `baseline` is shipped as a name for `active` (test design P1-02 maps it to this story); `longRun` exists with no targets. Neither can differ from `active` until ads, entitlements and later locations exist.
  7. `compare` is informational (always exit 0 for readable reports, 2 for bad input), pairs runs by profile and seed, refuses mixed `reportVersion`, and shows but does not compare `meta.node`. Report version is now 2.
  8. The three-location mini-config scenario (`scenario.test.ts`) can only exercise `income-curve` and `no-stall` today, because locations have no mechanics; location targets join as their stages land.
  9. `move-on-delay`, `location-attainable`, `first-location-win`, `first-region-complete`, `stall-ratio` (between locations or regions) and `dividend-band` are not-yet-available (Epics 4 and 5). Profiles carry `moveOnDelaySeconds` (0) for them.
  Also accepted as built: the `--phase-exit` name; no schema ceiling on `STALL_RATIO` and the other target keys (`data.test.ts` pins the shipped values only); idle is exempt from the Grill Master requirement; the level-1000 and click-cap counts come from a probe on the real core; the 5-seed CI run (Story 3.4); `move-on-delay` run deferred on purpose to Epics 4 and 5 (a deliberate deferral, not an omission).
  10. Owner change: `milestone-1000-reachable` is a visible target row (id `milestone-1000-reachable`, type check, `idle` and `active`, so `baseline` too; `longRun` still has no targets). It is `not-yet-available` until the `milestone1000` stage has a producer (R-02), shows in the JSON `targets`, the Markdown Targets table and `compare`, never fails a run and is not required at the Phase 1 exit (H-1, H-4). `targets.test.ts` proves an exit run with every required stage present still passes with the row unavailable.
  11. Owner decisions on the PR 34 review: an exit run that passes with `stall-ratio` unmeasurable is deferred to Epic 4 (it should fail then; see `deferred-work.md`); `longRun` stays target-less in Phase 1; the dividend band is every location of a region except its first and last (D21), and the architecture and epics were reworded to match.
  12. Review patches: probe guards (click burst clamped to the core batch limit, missing signature items and out-of-range neutral values count as not exercised), `finished` is false after an early stop, `--max-sim-days` is capped at 36,500 and must give finite seconds, non-finite measurements fail, failure reasons carry the actual and the effective bound, and `compare` checks field types, checks the version first, and warns about empty or mixed comparisons.
- Story 3.1 follow-ups handled: tail loop now counts decisions and checks for faults on each hop (`maxDecisions`); real exit-1 path; `not-yet-available` stages; `compare`; `meta.node` not compared; `--max-sim-days`. Not handled, recorded in `deferred-work.md`: a floor for `HARNESS_MAX_JUMP` or a wall-clock budget (the decision limit bounds it with exit 3), the `ITEM_COST_GROWTH` floor near 1.
- CI Change needed: none in this PR. Story 3.4 adds `node src/sim/cli.ts run --phase 1 --profile idle,active,baseline --seeds 1-5` and uses `--phase-exit` for the exit run.

## Spec Change Log

## Review Triage Log

Three independent subagent layers ran together (blind hunter, edge-case hunter, verification-gap); no solo review. Verdicts are mine.

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| `--phase-exit` passes vacuously for a profile with no target group (longRun) | medium | patched | test red when the group condition is restored |
| `parseReports` lets a version 2 file without `stages`, `verdict` or config hash through; `compareReports([], x)` crashes | medium | patched | tests, mutation-checked |
| Zero-length previous stage gives NaN or Infinity ratio | low | patched | zero-duration test |
| Income-curve passes a run that never reached the horizon | low | patched | test; `no-stall` also fails it |
| `incomeFinite` never observed false through `runOne` | medium | patched | test shows `runOne` throws on non-finite income (sampling refuses it, exit 3); the flag stays as a defence |
| `compare` end income and target deltas not asserted | medium | patched | row asserted in full |
| Click cap and signature effects probed, not played; report said "exercised" | medium | patched | note in Markdown; spec notes say so |
| Probe rebuilds five cores per run | low | patched | cached per core |
| `architecture.md` 13.5 JSON example says version 1; profile comment overstates `longRun`/`moveOnDelaySeconds` | low | patched | edited |
| Literal guard checks few values | low | patched | list extended |
| Probe assumes the four signature ids and `huge` tier exist; a custom config could crash it | low | deferred | the schema already requires the ids; the harness only runs shipped or validated configs |
| `track()` would flag a timed effect expiring as falling income | maybe-false | deferred | no timed effects exist; revisit with the first one (Epic 4 events) |
| `no-stall` cannot fail at defaults (14 days over a 1 hour window) | low | false | by the AC: it fails only past `--max-sim-days`; becomes meaningful with the region stage |
| A `--set STALL_RATIO=100` loosens a target silently | low | false | nominal and effective bounds are printed from the overridden values and `configHash` changes |
| `compare` refuses same-old-version files; ignores formula counts; duplicate keys collapse; `.5` days refused | low | rejected | refusing other versions is the stated contract; the rest is cosmetic with no named harm |
| Fail rows omit `detail` in the Targets table | low | rejected | the Failures section carries it |
