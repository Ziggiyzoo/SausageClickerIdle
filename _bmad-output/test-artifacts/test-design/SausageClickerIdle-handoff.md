---
title: 'TEA to BMAD Integration Handoff'
project: 'SausageClickerIdle'
date: '2026-12-12'
sources:
  - _bmad-output/test-artifacts/test-design-architecture.md
  - _bmad-output/test-artifacts/test-design-qa.md
---

# TEA to BMAD integration handoff

## Purpose

Tells `bmad-sprint-planning`, `bmad-create-epics-and-stories` and the story authors which test-design decisions land in which story. Epics are already final, so this lists additions to make when each story is written, not new epics. The readiness cleanup of 2026-12-12 has folded every row below into `epics.md`; the table stays as the record of why.

## TEA artefacts inventory

| Artefact | Path |
|---|---|
| Architecture-facing risks, blockers | `_bmad-output/test-artifacts/test-design-architecture.md` |
| QA coverage plan, confirmed balance targets | `_bmad-output/test-artifacts/test-design-qa.md` |
| This handoff | `_bmad-output/test-artifacts/test-design/SausageClickerIdle-handoff.md` |

## Epic-level guidance

| Epic | Risks | Quality gate |
|---|---|---|
| 1 Core engine | R-10, R-11, R-12, R-19 | Determinism, step-size invariance, purity and codec properties pass |
| 2 Items, Grill Master, milestones | R-01, R-09 | P0-01 to P0-11 pass; reference implementation in place |
| 3 Harness, debug, CI | R-02, R-13, R-14, R-15 | Targets from the QA doc held as data; a broken policy fails; `move-on-delay` passes; `milestone-1000-reachable` is `not-yet-available` |
| 4 Rival, share, events | R-01 | Win check after every income change; idle and active pass on five seeds |
| 5 Dividends, Shares, tree | R-01, R-18 | B-2 resolved first; additivity property passes |
| 6 Offline | R-03, R-04, R-05 | B-1 resolved first; equivalence 1e-9; no wins offline; clock guard cases |
| 7 Saves | R-06, R-07, R-08 | Synthetic migration chain; hostile-import table; crash injection |
| 8, 9 | R-01, R-10 | Properties and seeded determinism |
| 10 UI | R-16, R-17 | axe clean; keyboard run; proxy performance run |

Gate for any story marked done: its P0 and P1 scenarios pass, none skipped, and each acceptance criterion maps to at least one test listed in the PR.

## Story-level additions

| Story | Add to the story file |
|---|---|
| 3.2 | Targets exactly as in the QA doc (nominal bounds, tolerance 0.10, idle upper bounds doubled); `requiredAtPhase1Exit` flag (H-1); `move-on-delay` target and `moveOnDelaySeconds` profile variants 0 and 600; `longRun` profile (B-3) and a `milestone-1000-reachable` stage that is `not-yet-available` and not required at exit |
| 5.1 | State that dividends are a separate income line, never part of `currentLocationIncome` (B-2, owner decision) |
| 6.1 | Equivalence test uses a second core with `RIVAL_GROWTH * RIVAL_OFFLINE_RATE` (B-1); add AC: `shareAfter <= shareBefore` and no location state change |
| 7.3 | Add AC: a synthetic v0 to v1 to v2 chain exercises the machinery before a second real version exists (H-2) |
| 7.2 | Add AC: a fault-injecting storage adapter drives the crash test |

## Risk-to-story mapping

| Risk | Stories |
|---|---|
| R-01 | 1.2, 2.1, 2.2, 2.4, 4.1, 4.3, 5.1, 5.2 |
| R-02 | 2.4, 3.2 |
| R-03, R-04 | 6.1, 6.2, 6.3 |
| R-05 | 6.2 |
| R-06 | 7.3 |
| R-07 | 7.4 |
| R-08 | 7.2 |
| R-09 | 2.3, 1.7 |
| R-10, R-11 | 1.4, 1.5, 3.1 |
| R-14, R-19 | 1.1, 3.2, 3.4 |

## Recommended sequence

1. B-1 to B-3 are resolved (see the architecture document).
2. Story 1.1 to 1.7, then 2.x, then 3.x, as in the epics. Write each story's tests first (`bmad-testarch-atdd`), see them fail, then implement.
3. After Epic 3, run `bmad-testarch-trace` at each epic end and `bmad-testarch-test-review` on the property tests.
4. Before Phase 1 exit: `bmad-testarch-nfr` for performance and accessibility evidence.
