---
title: Sausage Clicker - Development Epics
source: gdd.md
phase_map: docs/design/sausage-clicker-phase-map.md
created: 2026-12-11
---

# Development epics

Each phase is one BMAD epic set. Phase 1 order and exit criteria are from the phase map and are kept as written. Stories are created later with `bmad-create-epics-and-stories` or the GDS equivalent, and each names the PRD or GDD requirement it serves.

## Phase 1: Core-loop slice (region 1 only)

| ID | Epic | Scope | GDD sections |
|---|---|---|---|
| P1-E1 | Core engine | State model, tick loop, big numbers, seeded RNG, config loading, platform adapters (no ad provider, no entitlements) | Technical Specifications |
| P1-E2 | Items, Grill Master, milestones | 4 items, click item with core-enforced cap, three milestone tiers, signature effects | Primary Mechanics, Items by region |
| P1-E3 | Balance harness, debug panel, CI | Headless bot, profiles, report, pass/fail targets; dev-only debug panel | Number Balancing, Success Metrics |
| P1-E4 | Rival, market share, rival events | Closed-form rival curve, win threshold, Move on, dominance, events with click counters | Primary Mechanics |
| P1-E5 | Location prestige, dividends, shares, Franchise tree | Additive dividends, upgrades priced in seconds, Shares, basic tree | Prestige and Reset, Upgrade Trees |
| P1-E6 | Offline progress | Base rate and cap, welcome-back x2, before-you-go boost, Night Shift, clock guard | Automation Systems |
| P1-E7 | Saves, settings, number formatting | Autosave, migrations, export/import, 3 backups, three formats, settings list, copy diagnostics | Platform-Specific Details, Number Balancing |
| P1-E8 | Achievements | Core set, generated families, first-1000, bulk-buy and auto-counter unlocks | Meta-Progression |
| P1-E9 | Customers, mini-game interface, Sausage Catch | Food critic, bulk order, shared mini-game interface, Sausage Catch, reward bands | Customers, Mini-games |
| P1-E10 | UI shell and polish | Portrait-first shell, tabs for Phase 1 features, accessibility checks | Art and Audio Direction, Accessibility |

**Exit criteria (phase map):** the harness passes Phase 1 targets (first location win, first region complete, stall detection, dividend share band) for idle and active profiles; all unit and end-to-end tests pass; save round-trip and migration tests pass; full internal playthrough of region 1.

Stories, with acceptance criteria that cite WCAG and ASVS IDs per `docs/standards/planning.md`, are created later. Epic IDs are unique across phases.

## Phase 2: Through the first dimension (proposed, D13)

| ID | Epic | Scope |
|---|---|---|
| P2-E1 | Regions 2 and 3 | High Street and Seaside content, items 5 to 8, signature effects, tier-ups, the Phase 2 hand-made achievements |
| P2-E2 | Dimension prestige | Ascend, `dimensionUnlockRegion = 3`, Dimension currency formula |
| P2-E3 | Permanent tree | Multipliers, offline upgrades, auto-buy, dimension milestones (the dimension-2 unlock shows a placeholder until Order Memory ships in Phase 3) |
| P2-E4 | Twists | Vegan and Cut-throat twists, choice screen |
| P2-E5 | Condiment Timing, Arcade tab, new customers | Condiment Timing, Arcade, investor, rival spy |
| P2-E6 | Hosted build and playtest | Static hosting, diagnostics, friends' playtest |

**Exit criteria:** harness passes Phase 2 targets including the first dimension; hosted build live; friends' playtest run with feedback through copy diagnostics.

## Phases 3 to 6 (outline)

- **Phase 3:** regions 4 to 8 with `dimensionUnlockRegion = 8`; generated regions; more twists and generated combinations; Order Memory and the dimension-3 customer; full achievement list; a full balance pass across at least three dimensions.
- **Phase 4:** Capacitor wrapper, rewarded ads through the ad-provider interface, real-money offline boost through the entitlement interface, UK GDPR consent, privacy policy, store billing check, harness payer profile with the non-paying baseline still passing.
- **Phase 5:** art direction and filling the art slots; audio against the event hooks.
- **Phase 6:** optional restricted challenge runs with unique permanent rewards.
