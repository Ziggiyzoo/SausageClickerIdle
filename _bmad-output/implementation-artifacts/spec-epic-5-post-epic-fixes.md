---
title: 'Epic 5 post-epic fixes'
type: 'chore'
created: '2026-12-21'
status: 'done'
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
- [x] H1 `sprint-status.yaml` -- epic-5 done, action items closed
- [x] H2, H3 -- confirmed in the PR, no file change expected
- [x] F1 docs, comments and deferred-work answers
- [x] F2a-F2f small defects and test gaps
- [x] F3 harness guards (stage vanishing; partner stopped early)
- [x] F4a-F4c test gaps, `compare` per-id Franchise levels, direct rival size in the win-check test
- [x] F5 split `derive`'s dividend and Shares lines, golden byte-identical

**Acceptance Criteria:**
- Given each new test, when run against the code before its fix, then it fails; after the fix it passes.
- Given the shipped config, when `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5` runs, then the verdict is pass and the targets match the run before this PR.
- Given F5 alone, when the golden test and all pre-existing tests run, then none changes and all pass.

## Implementation Notes

- Commits (one per item, tests first and seen failing unless noted): H1 `2a2c5a3`; F1 `8857afb`; F2a, F2b, F2d `223d47a`; F2c `0d7f8a4`; F2e `6c5a38d`; F2f `111bf2f` and `203ed98`; F3 and F4a `8907319`; F4b `2420566` and `db10365`; F4c `1064845`; deferred-work `00bf1e2`, `d1e37a8`, `5c33438`; F5 `1bbf535`. Review patches: the commits after `44b385f` on this branch (see the Review Triage Log and the Spec Change Log).
- H2: `CLAUDE.md` has no project-context block and Epic 5 changed no UI framework, big-number library or script name (`git diff 952ebcc b4ab802 -- package.json` is empty), so nothing was edited. H3: there is no `make e2e` (use `npm run test:e2e`; it also runs in `make integration`) and no harness make target (`npm run sim -- --phase 1 ...`; `make migrate seed integration` runs it in CI).
- F3 guard is gated on the run having completed region 1 (a stage `produced` of `region`): short fixed-window runs in tests and a run that stopped early never owed the dividend or moveOn stage.
- F4a (unknown-profile fault) and the exact-ratio config test pass before their change, because they pin guards that already held; each was mutation-checked instead (removing the guard fails the test).
- F5 split derive's loop: the dividend pass now runs before the Shares pass, so a state with two different corrupt records can throw the dividend error where it used to throw the earlier record's bonus error. Both are `StateError`; no existing test pins the order.
- `sharesEarned` can fall by one double-precision unit in a tiny step (Big rounding): found by the F2f invariant, which allows a relative 1e-12 (deferred entry, owner epic 8).
- Report shape unchanged: `REPORT_VERSION` stays 6 and the golden is byte-identical (the harness JSON before and after this PR is identical).

## Spec Change Log

Recorded after the review, in the Spec Change Log because the intent block above is frozen:

- The I/O matrix row "Shares overflow" says "shares are not finite" and `HarnessFault` "shares are not finite". The built check reports "the Shares rate is not finite at region N" and tests `SHARES_BASE x SHARES_TIER_GROWTH^region x (1 + SHARES_DOMINANCE_MAX)`, the largest rate a record can pay. The "shares are not finite" fault is still raised for non-finite held figures.
- The "Partner stopped early" row now reads: a partner that stopped before completing region 1 is a harness fault (exit 3, with the failure lines of finished runs kept on stderr); one that completed it before stopping pairs, and its own report fails when it is in the profile list.
- The Always clause says each `resolved:` line reads "owner decision 2026-12-21, agent/post-epic-5". Lines that close a code fix (the unknown-profile fault, `costGrowth`, `compare` per-id rows, the Franchise win-check test) read "closed by agent/post-epic-5"; lines for owner answers cite the owner decision and the PR comment or OD that carried it.
- The dividend guard is exempt for a config whose region 1 has under three locations (`RunFacts.regionHasDividendWindow`), as the `phase1.ts` comment says.

## Review Triage Log

Reviewers ran as three `general-purpose` subagents, model `sonnet`, effort `high`, none died (Blind Hunter, Edge Case Hunter, Verification Gap with 12 mutants in a throwaway worktree: 9 killed, 3 survived).

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| Stored dividend level bound refuses a save made under another cap or step (BH, EC) | medium | defer | Real, but no save exists before Story 7.1; the loader owns migration. Noted on the 7.1 entry. |
| `ceil` vs `floor` in the level bound is not pinned (VG) | medium | patch | Added a 0.02 / 0.15 test; a `floor` mutant now fails. |
| `sharesEarned >= shares` is exact while Big rounding is not monotonic (EC) | low | patch | Reviewed again after the build: purchases only subtract from `shares`, so the check is exact; the tolerance stays on the monotonic check only. |
| Counterexample not pinned (BH) | low | patch | Added as a fast-check example. |
| `findFault` dominance factor untested (VG) | low | patch | Test where only the factor overflows; mutant killed. |
| Dividend stage needs a region of 3 or more locations; comment says "always" (EC) | low | patch | Comment states it. Shipped region 1 has 4. |
| New config rules not in the architecture (BH) | low | patch | One sentence added to the Franchise entry in `game-architecture.md`. |
| `sprint-status` items 34, 35, 38 left open (BH, EC) | low | patch | Set done in this PR; item 37 stays open (owner picks the `--phase-exit` date). |
| Partner stopped early aborts although it finished region 1 (EC) | medium | patch | Second review agreed: the refusal now needs a partner with no `region` stage, and the failure lines of finished runs are kept on stderr. |
| Partner-not-listed path untested (BH) | false | none | `--profile activeHeld` alone is that path; the test asserts exit 3. |
| Per-id compare rows unordered; sort not asserted (VG) | low | patch | An id-order test was added in the second review. |
| Tolerance 1e-12 wider than the rounding; Shares check only in the harness; unknown-profile test edits the table; no owner on resolved entries; derive error order (BH, EC) | low | none | Accepted: a whole-cost regression still fails (mutant); the harness check is the retro's ask; the table edit is restored in `finally`; resolved entries follow precedent; error order recorded above. |

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: ok
- `make lint unit` -- expected: passes
- `make migrate seed integration` -- expected: exit 0 (build, smoke, Playwright, harness, golden compare)
- `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5` -- expected: overall pass
- `npm run test:e2e` -- expected: passes (there is no `make e2e`)

### Second review (post-build, PR #58)

Patches: the F3 guard exempts a region 1 of under three locations; a held run whose partner never completed region 1 gets its own reason; the partner refusal and `failureLines` as above; `purchases` has no prototype (an item id `constructor`); the dividend level bound is epsilon-tolerant and capped at the largest safe integer; tests for `Object.hasOwn` in the reserved-id check and three `compare` mutants; comments and tags trimmed; architecture, retro citations and deferred-work updated. New tests that passed before their fix (they pin behaviour that already held) were mutation-checked: the compare tests, the `constructor` and `to-string` config test. The pinned fast-check example was run without the tolerance and fails (shrinking to 1.92e-121), so it does reproduce the Big rounding.
