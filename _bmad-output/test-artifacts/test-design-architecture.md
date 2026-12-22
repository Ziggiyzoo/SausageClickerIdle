---
workflowStatus: 'completed'
totalSteps: 5
stepsCompleted: ['step-01-detect-mode', 'step-02-load-context', 'step-03-risk-and-testability', 'step-04-coverage-plan', 'step-05-generate-output']
lastStep: 'step-05-generate-output'
nextStep: ''
lastSaved: '2026-12-12'
workflowType: 'testarch-test-design'
inputDocuments:
  - _bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/gdd.md
  - _bmad-output/planning-artifacts/game-architecture.md
  - _bmad-output/planning-artifacts/epics.md
  - docs/design/sausage-clicker-seed.md
  - docs/standards/testing.md
  - docs/standards/security.md
  - docs/standards/accessibility-web.md
---

# Test Design for Architecture: Sausage Clicker, Phase 1

**Purpose:** testability gaps, risks and decisions for the owner and developers. This is the contract between test design and engineering on what must be true before tests can be written.

**Date:** 2026-12-12
**Author:** Master Test Architect (TEA)
**Status:** Owner review pending
**Project:** SausageClickerIdle
**PRD reference:** `prd.md`, a thin wrapper. The GDD is the requirements document and `epics.md` assigns FR1 to FR48.
**ADR reference:** `game-architecture.md` (D-1 to D-12, A-1 to A-8, ADR-1 to ADR-8)
**Companion:** `test-design-qa.md` (coverage plan, confirmed balance targets)

---

## Executive summary

**Scope:** the Phase 1 core-loop slice (region 1, ten epics). A DOM-free TypeScript core, a Preact shell, a headless balance harness, local saves. No backend, no database, no network after load.

**Mode:** system-level. The GDD, architecture and epics all exist, so one risk register and one coverage plan cover all ten epics.

**Risk summary**

- Total risks: 19
- High priority (score 6 or more): 12 (R-01, R-02, R-03, R-05, R-06, R-07, R-08, R-09, R-10, R-11, R-14, R-19)
- R-02 is a target that cannot pass as written and is held by the owner. R-04, a design contradiction in the brief, was resolved with the owner and scores 3.

**What drives the risk.** The game is numbers all the way down. Exponential growth means a small error in a formula is invisible at minute five and ruinous at hour three. Four properties carry most of the weight: exact big-number arithmetic, step-size independence, determinism, and a save that survives change. Each has a property-test strategy below, because example-based tests alone will not find the bug that appears at `1e47`.

---

## Quick guide

### Blockers: decide before the named story starts

| ID | Blocker | Needed by | Recommended owner |
|---|---|---|---|
| B-1 | **Resolved (owner confirmed, 2026-12-12).** No production hook. The equivalence test builds a second core with `RIVAL_GROWTH * RIVAL_OFFLINE_RATE`, steps the whole absence in one call, and compares with `settleOffline` (rival at rate r for T seconds equals full rate with growth scaled by r). Cash is the step result for the credited seconds times the offline rate. | Story 6.1 | Architect |
| B-2 | **Resolved (owner, 2026-12-12).** Dividends are a separate income line, never part of `currentLocationIncome`. Total income is location income plus dividends, and share uses the total. A test proves dividends do not feed their own base. | Story 5.1 | Owner |
| B-3 | **Resolved (owner, 2026-12-12).** `longRun` is `active` play that moves on at the win threshold through every available location, up to `--max-sim-days 14`. Staying put must stay hard, so it no longer measures a stay-forever player. It cannot produce the level-1000 stage until later regions exist. | Story 3.2 | Owner |

### High priority: H-1 to H-3 approved by the owner, 2026-12-12; tolerance on ratios confirmed

| ID | Item | Recommendation |
|---|---|---|
| H-1 (approved) | `not-yet-available` stages report as non-failing (Story 3.2). This is correct while epics land, but at Phase 1 exit it lets a missing stage pass silently. | Add a `requiredAtPhase1Exit` flag per stage. The Phase 1 exit run fails if any required stage is `not-yet-available`. |
| H-2 (approved) | Only `schemaVersion` 1 will exist at Phase 1 exit, so "migration from every prior version" has nothing real to migrate. | Add a test-only synthetic chain (v0 to v1 to v2 fixtures under `tests/fixtures/saves/synthetic/`) that exercises the chain machinery, the forced backup and the failure path. Real fixtures replace it as versions ship. |
| H-3 (approved) | Resolved by Story 3.4: `integration` runs the Phase 1 harness (idle, active, baseline, activeHeld, seeds 1-5). | The PR template's integration-coverage line was an AC of Story 1.1 and stays. |
| H-4 | A permanently failing target would fail `integration` and block every merge (exit code 1). | `milestone-1000-reachable` is `not-yet-available` in Phase 1 and not required at exit, so it cannot block merges. It goes live when the harness can produce it (R-02). |

### Info only

- The click cap, determinism and purity lint rules are well specified. Tests follow the architecture as written.
- `Math.pow` differs across JS engines, so golden-report comparisons use tolerance and never gate (architecture 13.6). Agreed.
- Playwright and axe cover the accessibility NFRs. This document adds no new decisions there.

---

## Risk assessment

Scoring: probability 1 to 3 times impact 3 levels, giving 1 to 9. A score of 6 or more is high priority and needs a mitigation and an owner. Categories: TECH, SEC, PERF, DATA, BUS, OPS.

| ID | Cat | Risk | P | I | Score | Mitigation (test strategy) | Owner | Story |
|---|---|---|---|---|---|---|---|---|
| R-01 | DATA | **Economy maths with big numbers.** Cost growth, milestone tier selection, dividend additivity or click value wrong at large exponents. | 2 | 3 | **6** | Property tests (fast-check) against a plain reference implementation over levels 0 to 5000. Conformance suite against both big-number libraries. Exact-codec round trip. | Dev | 1.2, 2.1, 2.2, 2.4, 5.1 |
| R-02 | BUS | **Level-1000 target cannot pass with the placeholders and is not testable in Phase 1.** With `ITEM_COST_GROWTH` 1.07, Bun Tray level 1000 costs about 3.5e31 cumulative while its output grows about 1.023x per level; level 500 already needs decades. | 3 | 2 | **6** | Owner decision 2026-12-12: keep the target, retune later. It runs under `longRun`, is reported red and tracked. Retune before the stage goes live (Phase 2 or 3); not a Phase 1 gate. | Owner | 2.4, 3.2 |
| R-03 | TECH | **Offline disagrees with online.** `settleOffline` and `step` diverge, so the shortcut is a different game. | 2 | 3 | **6** | Equivalence property test, relative error 1e-9 on Cash and share. Needs B-1. | Dev | 6.1 |
| R-04 | BUS | **Offline rival semantics.** The brief said "rival can win offline"; A-1 and A-3 say nothing is won or lost offline. Resolved: tests assert no win, no loss, share only falls. | 1 | 3 | 3 | Tests assert `shareAfter <= shareBefore`, no location state change, rival advances `RIVAL_OFFLINE_RATE * awaySeconds`. | Owner (decided) | 6.1 |
| R-05 | DATA | **Clock guard.** Clock moved backwards credits time, `highWater` lowers within `CLOCK_JUMP_MAX_DAYS`, a huge jump either way credits time or locks credit out, or live play is credited twice after a set-back. | 2 | 3 | **6** | Fake-clock tests: backwards within the bound gives zero and `highWater` unchanged; beyond `CLOCK_JUMP_MAX_DAYS` either way re-anchors with no credit (ADR-9); `highWater` monotone but for that re-anchor (property). | Dev | 6.2 |
| R-06 | DATA | **Save migration breaks a save.** Payload shape changes without a migration or fixture. | 2 | 3 | **6** | Fixture per released version; current fixture equals `initialState` plus 1 s of play; synthetic chain (H-2); failure path leaves the original untouched. | Dev | 7.3 |
| R-07 | SEC | **Import is untrusted input** (ASVS V2, V5): prototype keys, oversize, HTML in names, non-finite `Big`. | 2 | 3 | **6** | Table-driven hostile-input tests; property test that export then import is the identity; no `innerHTML` (lint). | Dev | 7.4 |
| R-08 | DATA | **Backup rotation or write order loses a save.** Crash mid-sequence leaves neither `current` nor a backup. | 2 | 3 | **6** | Fault-injecting storage adapter that throws after each write step; time-spaced rotation tests with a fake clock. | Dev | 7.2 |
| R-09 | BUS | **Click cap enforced only in the UI.** The runtime does not advance to "now" before a click, or `clickBatch` differs from single clicks. | 2 | 3 | **6** | Core test at 10,000 clicks/s for a simulated minute; batch equals single; runtime test at 1000 events/s with a fake clock. | Dev | 2.3 |
| R-10 | TECH | **Determinism lost.** `Math.random`, `Date.now`, iteration order or a draw added in one system shifts another. | 2 | 3 | **6** | Same seed, config and actions give identical state (property); harness runs seed 1 twice and exits 3 on difference; lint bans the globals; named RNG streams isolate systems. | Dev | 1.4, 1.5, 3.1 |
| R-11 | TECH | **Step-size dependence.** Boundary handling, `MAX_BOUNDARIES_PER_STEP` carry or attention flag make 1 x 60 s differ from 600 x 0.1 s. | 2 | 3 | **6** | Step-size invariance property between purchase-free boundaries, 1e-9. | Dev | 1.5 |
| R-12 | TECH | **break_infinity stale.** No release since 2023-02. Precision or range surprise. | 1 | 3 | 3 | Facade, contract suite on both libraries, lint ban on direct imports. | Dev | 1.2 |
| R-13 | BUS | **Balance verdict flaps.** Target bounds pass on seed 3 and fail on seed 4, or across engines. | 2 | 2 | 4 | Confirmed tolerance of 10% on bounds, five CI seeds all required, golden report compared informationally only. | Owner | 3.2 |
| R-14 | OPS | **Harness passes vacuously.** Stages `not-yet-available`, or a profile that never reaches a stage still reports pass. | 2 | 3 | **6** | H-1: required-stage flag; `--max-sim-days` stall failure; a Vitest mini-config scenario with a deliberately broken policy must fail. | Dev | 3.2 |
| R-15 | SEC | **Debug panel ships in release** (ASVS V13). | 1 | 3 | 3 | `check-release-bundle.mjs` check for both sentinels (`__SC_DEBUG_PANEL__`, `__SC_DEBUG_HOOKS__`) in `make lint`. | Dev | 3.3 |
| R-16 | PERF | **Performance misses.** 60 fps, 8 h offline under 1 s, bundle over 150 kB gzip, load over 3 s. | 2 | 2 | 4 | Offline benchmark in unit; size check in lint; throttled Playwright run; owner checks the iPhone SE at exit. | Dev, Owner | 6.1, 10.7 |
| R-17 | BUS | **Accessibility regression.** Keyboard path, share bar label, reduced motion, Relaxed timing. | 2 | 2 | 4 | axe on every tab; keyboard-only run to Move on. | Dev | 10.4, 10.6 |
| R-18 | TECH | **Dividend circularity** (B-2). | 2 | 2 | 4 | Resolve the definition, then a property test that dividends do not feed their own base. | Architect | 5.1 |
| R-19 | OPS | **CI green with nothing run.** `make` targets that exit 0 without testing. | 2 | 3 | **6** | The `not configured yet` failure stays until real; a PR that adds a target must show a failing run first (ATDD). | Dev | 1.1, 3.4 |

Twelve risks score 6. R-02 is owner-held, so eleven need engineering mitigation.

---

## NFR testability

| NFR | Threshold | Status | Planned evidence |
|---|---|---|---|
| NFR1 60 fps, 10 min active | 60 fps | Threshold known; proxy only in CI | Playwright with 4x CPU throttle; owner's iPhone SE check |
| NFR2 load under 3 s on 4G, bundle under 150 kB gzip | known | Known | `size-limit` in lint; Playwright Slow-4G run |
| NFR3 8 h offline under 1 s | known | Known | Benchmark test in `make unit` (closed form, so constant time) |
| NFR4, NFR5 WCAG 2.2 A and AA | per standard | Known | axe on every tab; keyboard-only run; reduced-motion test |
| NFR6 ASVS 5.0.0 L2, chapters V1 V2 V3 V5 V12 V13 V14 V15 V16 | per standard | Known | Hostile-import table; lint bans; bundle sentinel; PR checklist for V3 and V12 (host headers, not testable in CI) |
| NFR7 determinism | exact on one Node build | Known | Property test; harness self-check |
| NFR9, NFR10 balance | see QA doc | **Confirmed 2026-12-12** | Harness targets in `data/targets/phase1.ts` |

No NFR threshold is UNKNOWN. The iPhone SE proxy calibration is an owner action at exit.

---

## Testability assessment

**Controllability: strong.** Pure core, injected config, injected RNG, ports for clock, storage, lifecycle and frame scheduler. A fake clock and in-memory storage let the runtime run without a browser. Gap: B-1 (rival time scale) and B-2 (dividend base).

**Observability: strong.** `derive` is the single source for income, share and costs, so tests, bots and the UI cannot disagree. The `outbox` exposes milestone and achievement events. Gap: `settleOffline` returns a `summary`, which is enough; no further hooks needed.

**Reliability: good.** No wall-clock reads in core (lint), seeded RNG, serialisable stream state. Residual: cross-engine `Math.pow` variance, handled by tolerance.

---

## Mitigation plans for high-priority risks

| Risk | Plan | Owner | By |
|---|---|---|---|
| R-01 | Reference-implementation property tests land with the formula, not after | Dev | Same story as the formula |
| R-02 | Stage stays `not-yet-available` in Phase 1. Owner retunes `ITEM_COST_GROWTH` or milestone values before it goes live (Phase 2 or 3). `move-on-delay` guards the "stay is hard" intent now | Owner | Before the stage goes live |
| R-03 | Resolve B-1, then write the equivalence test first (red), then the implementation | Architect, Dev | Story 6.1 start |
| R-05 | Clock-guard cases written from Story 6.2 acceptance criteria before the code | Dev | Story 6.2 |
| R-06 | Synthetic chain (H-2) lands with Story 7.3 | Dev | Story 7.3 |
| R-07 | Hostile-input table built from architecture 9.4 pipeline order | Dev | Story 7.4 |
| R-08 | Fault-injecting storage adapter built once in `platform/memory` | Dev | Story 7.2 |
| R-09 | Cap test drives `apply` directly, not through the UI | Dev | Story 2.3 |
| R-10, R-11 | Invariance and determinism properties added in Story 1.5 and kept in the suite | Dev | Story 1.5 |
| R-14 | H-1 flag, plus a "broken policy must fail" scenario | Dev | Story 3.2 |
| R-19 | Keep targets failing until implemented | Dev | Always |

**Residual risk after mitigation:** R-02 stays open until the stage goes live and the owner retunes. Everything else is expected to fall to 3 or below.

---

## Assumptions and dependencies

- The confirmed targets are placeholders from seed section 11, now fixed by the owner (2026-12-12). Changing one later is a config change plus a note in the PR.
- Node 26 type stripping runs the harness; fall back to `tsx` if it causes friction (architecture 13.1).
- `docs/standards/testing.md` already carries the exception for `migrate` and `seed`, so Story 1.1 can define them as documented no-ops.
- The agent cannot edit `.github/workflows/`. Any CI change needed by this plan goes in the PR description.
