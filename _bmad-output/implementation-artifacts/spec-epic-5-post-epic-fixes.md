---
title: 'Epic 5 post-epic fixes'
type: 'chore'
created: '2026-12-21'
status: 'in-progress'
baseline_commit: '181a81eb3ff2884999ad0d0906ba46f9a3ed5d68'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The Epic 5 retrospective (`epic-5-retro-2026-12-21.md`, action items 1, 2, 3, 5 and 6) left housekeeping, owner answers not yet in the documents, small config and harness defects with test gaps, targets that can vanish unseen while `--phase-exit` is off, and a 193-line `derive`. The owner answered "the recommended answer for each PR" on 2026-12-21.

**Approach:** One branch (`agent/post-epic-5`), one Conventional Commit per fix-list item, tests first (seen failing), the refactor last with the golden byte-identical. Not a story: no story key.

## Boundaries & Constraints

**Always:** Balance values unchanged (OD1: if a harness target fails, stop). Golden `tests/fixtures/reports/phase1.json` unchanged unless the report shape changes (then `REPORT_VERSION` bump and the documented regeneration). Each `resolved:` line says "owner decision 2026-12-21, agent/post-epic-5". UK English prose, American English code.

**Never:** Float in the Till redesign; a test-time budget; `--phase-exit` in CI or any change to `scripts/ci-sim-args.mjs` (OD4(d)); `income-curve` back on `activeHeld` (OD3); consumer entries owned by 7.1, 6.1, 6.5, Epic 8, Epic 9; `.github/workflows`; new dependencies or lockfile changes; loosening a target, tolerance or e2e assertion.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error handling |
|----------|--------------|----------|----------------|
| Franchise cost growth | `costGrowth` 0.5 | rejected | `ConfigError` path `franchise.N.costGrowth` |
| Cost overflow | `baseCost x costGrowth^maxLevel` not finite | rejected | path `franchise.N.costGrowth` |
| Dividend price | `DIVIDEND_UPGRADE_SECONDS` 0, `DIVIDEND_UPGRADE_GROWTH` 0.9 | rejected | `ConfigError` on the key |
| Item id clash | item id `dividend` or `franchise` | rejected | `ConfigError` path `items.N.id`, "reserved" |
| Shares overflow | `SHARES_BASE x SHARES_TIER_GROWTH^region` not finite for a config region | harness stops | `HarnessFault` "shares are not finite" |
| Stored dividend level | level above the cap's steps | `derive` throws | `StateError` |
| Stage vanishes | dividend or moveOn stage absent for a profile carrying its target, no `--phase-exit` | verdict fails | reason names the target |
| Partner stopped early | pairing partner `stoppedEarly` | no pairing | `HarnessFault` (exit 3) |
| Unknown partner | profile paired with a name not in the table | no pairing | `HarnessFault` "paired with unknown" |
| Compare Franchise | Handbook level swapped for a Float level | per-id rows differ | n/a |

</frozen-after-approval>

## Code Map

- `sprint-status.yaml` -- H1: `epic-5: done`, item 29 `done`; items 33, 34, 35, 38 done by this PR.
- `CLAUDE.md` -- H2: project-context block; Epic 5 changed no UI framework, big-number library or script names.
- `docs/design/..`, `_bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/gdd.md` -- F1: Franchise table (~291), dividend constants.
- `docs/standards/testing.md` (~67), `src/data/franchise.ts` (~5), `src/data/balance.ts` (~21) -- F1 text and comments only.
- `_bmad-output/implementation-artifacts/deferred-work.md` -- F1 `resolved:` lines, F4 `resolved:` lines, re-owned `phase 5` entries.
- `src/core/config/schema.ts` -- F2a (`costGrowth` min 1, use `at('costGrowth')`), F2b (balance bounds), F2d (reserved purchase keys).
- `src/core/state/derive.ts` -- F2c level bound, F5 split into `dividend.ts` and `shares.ts` beside `franchise.ts`.
- `src/sim/run.ts` (`findFault`), `src/sim/recorder.ts` (purchase keys), `src/sim/targets.ts`, `src/data/targets/phase1.ts` (stage guard), `src/sim/cli.ts` (partner), `src/sim/compare.ts` (~101).
- `src/sim/targets.test.ts` (~85), `src/core/rival/win-property.test.ts`, `src/core/state/franchise.test.ts` (~308), `src/sim/cli.test.ts` -- tests.

## Tasks & Acceptance

**Execution:** one commit per item, tests first.
- [ ] H1 `sprint-status.yaml` -- epic-5 done, action items closed
- [ ] H2, H3 -- confirmed in the PR, no file change expected
- [ ] F1 docs, comments and deferred-work answers
- [ ] F2a-F2f small defects and test gaps
- [ ] F3 harness guards (stage vanishing; partner stopped early)
- [ ] F4a-F4c test gaps, `compare` per-id Franchise levels, direct rival size in the win-check test
- [ ] F5 split `derive`'s dividend and Shares lines, golden byte-identical

**Acceptance Criteria:**
- Given each new test, when run against the code before its fix, then it fails; after the fix it passes.
- Given the shipped config, when `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5` runs, then the verdict is pass and the targets match the run before this PR.
- Given F5 alone, when the golden test and all pre-existing tests run, then none changes and all pass.

## Implementation Notes

## Spec Change Log

## Review Triage Log

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: ok
- `make lint unit` -- expected: passes
- `make migrate seed integration` -- expected: exit 0 (build, smoke, Playwright, harness, golden compare)
- `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5` -- expected: overall pass
- `npm run test:e2e` -- expected: passes (there is no `make e2e`)
