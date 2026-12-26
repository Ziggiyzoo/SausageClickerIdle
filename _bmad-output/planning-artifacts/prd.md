---
title: 'Sausage Clicker: Product Requirements (Phase 1)'
product_type: website
status: draft (owner chose a thin PRD, 2026-12-12)
requirements_source: _bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/gdd.md
---

# Sausage Clicker: Product Requirements

This PRD is deliberately thin. It exists because `docs/standards/planning.md` requires one. The GDD holds the requirements and design, `epics.md` numbers them FR1 to FR48, and the seed and phase map fix scope. Where this file and the GDD differ, the GDD wins and this file is corrected.

## Product type

`website`: a browser game for desktop and mobile web. Accessibility follows `docs/standards/accessibility-web.md`.

## Goals

These are the GDD's project goals, unchanged. Epics cite them as G1 to G3.

- **G1** Ship a functional test build that tells the owner whether the loop is fun.
- **G2** Keep the whole economy modelled by a headless balance harness.
- **G3** Keep the mobile option open with no backend or telemetry.

## Scope

Phase 1, the core-loop slice (region 1 only), as set out in `docs/design/sausage-clicker-phase-map.md`. Later phases are outlined in the GDD and the phase map.

## Success metrics

Phase 1. No calendar date is set; each is due at the Phase 1 exit, and the owner sets any date.

| # | Metric | Target | How measured |
|---|---|---|---|
| M1 | Time for an active player to win the first location | 5 to 15 min (10% tolerance) | The balance harness `active` and `baseline` profiles on seeds 1 to 5 in CI, on the nominal range (the 10% tolerance absorbs seed variance only, D35), confirmed in the owner's playthrough |
| M2 | Time for an active player to complete region 1 | 1 to 3 h (10% tolerance) | The same harness runs, on the nominal range (D35), confirmed in the owner's playthrough |
| M3 | Harness targets pass: stall ratio, dividend band, `move-on-delay`, `location-attainable` | Pass for `idle`, `active` and `baseline` on seeds 1 to 5 | Harness CLI as the `integration` check, collected by CI |
| M4 | The owner completes a full playthrough of region 1 and rates the loop | One complete run with a checklist and a fun verdict in the PR | The owner, recorded in the Story 10.9 PR |

The GDD's Success Metrics section lists further supporting measures. Phase 2 and later metrics (first dimension, friends reaching the end) stay there.

## Functional requirements

FR1 to FR48 and FR37a, in `epics.md` Requirements Inventory, each citing a GDD section and a goal above.

## Non-functional requirements

- **Accessibility:** WCAG 2.2 A and AA plus the adopted-by-default criteria, per `docs/standards/accessibility-web.md`. See NFR4 and NFR5 in `epics.md`.
- **Security:** OWASP ASVS 5.0.0 Level 2, per `docs/standards/security.md`. The architecture records which chapters apply (section 15).
- Performance, determinism, balance, testing, portability and privacy: NFR1 to NFR3 and NFR7 to NFR12 in `epics.md`.

## Out of scope

Backend, accounts, cloud saves, multiplayer, leaderboards and telemetry, in every phase. Mobile, ads and real money are Phase 4. See the GDD Out of Scope section.
