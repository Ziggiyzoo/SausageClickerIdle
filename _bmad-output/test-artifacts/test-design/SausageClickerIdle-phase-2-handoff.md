---
title: 'TEA to BMAD Integration Handoff, Phase 2'
version: '1.0'
workflowType: 'testarch-test-design-handoff'
sourceWorkflow: 'testarch-test-design'
generatedBy: 'TEA Master Test Architect'
generatedAt: '2026-12-31'
projectName: 'SausageClickerIdle'
inputDocuments:
  - _bmad-output/test-artifacts/test-design-architecture-phase-2.md
  - _bmad-output/test-artifacts/test-design-qa-phase-2.md
  - _bmad-output/planning-artifacts/epics.md
---

# TEA to BMAD integration handoff: Phase 2

## Purpose

This tells sprint planning and each story's author which Phase 2 test-design decisions land in which story. The Phase 2 epics are final (PR #138), so this lists what to add when each story spec is written, not new epics or stories. Phase 1's handoff (`SausageClickerIdle-handoff.md`) is unchanged.

## TEA artefacts inventory

| Artefact | Path | BMAD integration point |
|---|---|---|
| Risks, blockers, testability | `_bmad-output/test-artifacts/test-design-architecture-phase-2.md` | Architecture update (Open Item 19), readiness check |
| Balance targets, coverage plan, execution | `_bmad-output/test-artifacts/test-design-qa-phase-2.md` | Story acceptance criteria and their tests (ATDD) |
| This handoff | `_bmad-output/test-artifacts/test-design/SausageClickerIdle-phase-2-handoff.md` | Sprint planning, story specs |

## Epic-level guidance

| Epic | Risks | Quality gate |
|---|---|---|
| 11 Regions 2 and 3 | R-20, R-23, R-26, R-29, R-30, R-31 | B-5 and H-6, H-7 in place; `stall-ratio`, `location-attainable` and `dividend-band` pass for regions 2 and 3 on seeds 1 to 5; `--phase 1` unchanged; `mixed`'s region 3 reading recorded |
| 12 Dimension prestige | R-20, R-22, R-23, R-24 | B-4 in place before 12.2's code; P0-40 to P0-47 pass; `first-dimension` live nightly with session index; Phase 2 nightly bands set |
| 13 Twists | R-21, R-29, R-33 | Twist branches fork at the Ascend (H-5); `twist-stall-ratio` passes for each twist |
| 14 Tree and Auto-buy | R-21, R-25, R-26 | Auto-buy invariance and offline properties pass; `dim2-region1-ratio` passes, or an owner decision is recorded |
| 15 Condiment Timing, Arcade, customers | R-27, R-32, R-34, R-35 | C1 per PR and the D33 events-cost test pass with the investor and the spy; moved goldens listed |
| 16 Hosted build and playtest | R-23, R-36, R-37 | Fixture chain and newer-save refusal pass; NFR23 checklist complete; exit run gates on seeds 1 to 5 nominal |

Gate for any story marked done: its P0 and P1 scenarios pass with none skipped, and each acceptance criterion maps to at least one test listed in the PR.

## Story-level additions

Scenario IDs are from `test-design-qa-phase-2.md`. Add these to the story spec when it is written; they do not change an acceptance criterion's meaning.

| Story | Add to the story spec |
|---|---|
| 11.1 | B-5: `--phase 1` and `--phase 2` share the shipped config, and only the stop point differs. P0-47 (FR53), P1-34 (tier-up). The save bump decision with its migration and fixture (P0-45) |
| 11.2 | The `phase2.ts` rows live from 11.2 (QA document table); H-6 per-phase `requiredAtPhaseExit`; H-7 start-state builder and Phase 2 mini-config (P0-56, P0-57); P0-58, P0-60; the report-only reading of `mixed`'s `--phase 2` time to region 3's end with its session index; `make integration` time before and after (H-8). Test design's per-PR `--phase 2` profiles are `idle`, `active` and `baseline` |
| 11.3 | P0-54 clamp property, P0-55 offline equivalence with the clamp, P1-35 signature effects by test setup |
| 12.1 | B-4 classification (P0-40), P0-44 payout reference, P0-48 and P0-49 rows for the dimension fields, P1-49 import preview |
| 12.2 | P0-41 to P0-43; the reset reads B-4's classification and nothing beside it |
| 12.3 | P0-42's peak-income part; re-run `dividend-band` (P1-26) |
| 12.4 | `first-dimension` with the session index and both clocks (P1-27); Phase 2 nightly bands by the band rule with end income before events, and the Phase 1 nightly bands retired (P1-28); `longAbsence` stops at the Ascend unlock; C2 and dimension 2 readings (P2-11); P0-53 |
| 12.5 | P1-43, P1-45, P1-46, P1-47 |
| 13.1 | P1-33 twist table; P0-48 row for the twist id; the save bump decision |
| 13.2 | P1-44 |
| 13.3 | H-5 fork (P0-59); `twist-stall-ratio` (P1-29); `make integration` time before and after (H-8) |
| 14.1 | P1-32 tree prices; P0-54 with Long Weekend; P1-48 catch-up at the cap computed from config |
| 14.3 | P0-50 to P0-52; P0-48 row for the Auto-buy switch |
| 14.4 | `dim2-region1-ratio` (P1-30); Auto-buy on equals off (P1-31); tune tree constants only, over seeds 1 to 20 |
| 15.1 | P1-40; the NFR14 exceptions recorded in the spec |
| 15.2 | P1-41; the bot's mini-game stays Sausage Catch |
| 15.3 | P1-42, P2-12 (Perfect Condiment) |
| 15.4 | Name C1 and the D33 events-cost test in the spec (P1-36, P1-37); P1-38; force the investor by config override (TC-7) |
| 15.5 | Name C1 and the D33 events-cost test in the spec (P1-36, P1-37); P1-39; force the spy by config override (TC-7) |
| 16.2 | P0-46 newer-save refusal; P0-45 re-checked across the chain; the `persist` retry decision (R-37) |
| 16.3 | Only if the owner keeps it (Open Item 23): P2-13 |
| 16.5 | P1-50; NFR23 checklist; the playtest kit asks for regular exports (R-37) |
| 16.6 | Exit gate on seeds 1 to 5 on nominal bounds; seeds 6 to 20 reported, with one outside a band an owner item |

**Test hooks.** The project's Playwright tests find elements by role and accessible name, not `data-testid`. New dialogs and tabs need an accessible name and role (`dialog`, `tab`), which NFR16 to NFR19 already require, so no test ids are added.

## Risk-to-story mapping

| Risk | Cat | P×I | Stories | Test level |
|---|---|---|---|---|
| R-20 | BUS | 2×3 | 11.2, 12.4, 16.6 | H |
| R-21 | BUS | 3×2 | 12.4, 13.3, 14.4 | H |
| R-22 | DATA | 2×3 | 12.1, 12.2, 12.3, 12.6 | U, P, E |
| R-23 | DATA | 2×3 | 11.1, 12.1, 13.1, 14.1, 14.3, 16.2 | U |
| R-24 | SEC | 2×3 | 12.1, 13.1, 14.1, 14.3 | U, P, C |
| R-25 | TECH | 2×3 | 14.3, 14.4 | P, U, H |
| R-27 | BUS | 3×2 | 11.2, 15.4, 15.5 | H, U |
| R-29 | OPS | 2×3 | 11.2, 12.4, 13.3, 14.4 | U, H |
| R-26 | PERF | 2×2 | 11.3, 14.1 | P, U |
| R-28 | OPS | 2×2 | 11.2, 13.3 | measurement |
| R-30 | BUS | 2×2 | 11.2 | H |
| R-31 | BUS | 2×2 | 11.2, 12.3 | H |
| R-32 | TECH | 2×2 | 15.2, 15.4, 15.5 | P, H, U |
| R-33 | TECH | 2×2 | 13.1, 13.3 | U, H |
| R-34 | BUS | 2×2 | 15.1, 15.2 | U, E |
| R-37 | DATA | 2×2 | 16.2, 16.3, 16.5 | checklist, E |
| R-39 | BUS | 2×2 | 11.4, 12.5, 13.2, 14.2, 15.3 | E |
| R-36 | SEC | 1×3 | 16.1, 16.5, 16.6 | U, checklist |
| R-35 | BUS | 1×2 | 15.3 | U |
| R-38 | PERF | 1×2 | each UI story | U, scheduled perf |

## Recommended sequence

1. The owner confirms B-4, B-5, H-5 to H-8 and the defaulted choices, and decides Open Items 19 and 23.
2. `gds-check-implementation-readiness`, then `bmad-sprint-planning`.
3. Build each story by ATDD (`bmad-build`): its scenarios first, seen failing, then the code.
4. At each epic end, `bmad-testarch-trace`; before the Phase 2 exit, `bmad-testarch-nfr`.

## Phase transition gates

| From | To | Gate |
|---|---|---|
| Test design | Sprint planning | Every score-6 risk has a mitigation and an owner (done); B-4 and B-5 accepted |
| Story spec | Build | The spec lists its scenarios from this handoff |
| Build | Story done | The story's scenarios pass; none skipped |
| Epic 16 | Phase 2 exit | Every Phase 2 target passes on seeds 1 to 5 on nominal bounds; P0 and P1 at 100% |
