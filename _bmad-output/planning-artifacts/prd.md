---
title: 'Sausage Clicker: Product Requirements (Phases 1 and 2)'
product_type: website
status: draft
created: 2026-12-12
updated: 2026-12-30
requirements_source: _bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/gdd.md
---

# Sausage Clicker: Product Requirements

This PRD is deliberately thin (owner decision D24, 2026-12-12). It exists because `docs/standards/planning.md` requires one. The GDD holds the requirements and design, `epics.md` numbers them as FRs, and the seed and phase map fix scope. Where this file and the GDD differ, the GDD wins and this file is corrected.

The Phase 2 update (2026-12-30) adds Phase 2 scope, its headline metrics and its non-functional additions, taken from GDD v0.5 and decisions D38 to D53. Its run log is in `prds/prd-SausageClickerIdle-2026-12-30/`.

## Product type

`website`: a browser game for desktop and mobile web. The Phase 2 hosted test build is the same static website. Accessibility follows `docs/standards/accessibility-web.md`.

## Goals

These are the GDD's project goals, unchanged. Epics cite them as G1 to G3.

- **G1** Ship a functional test build (Phase 1, then Phase 2 hosted) that tells the owner whether the loop is fun and whether it lasts to the first dimension.
- **G2** Keep the whole economy modelled by a headless balance harness, so every balance change is checked before a human plays it.
- **G3** Keep the option of a mobile release open (Phase 4) without a backend or telemetry.

## Scope

**Phase 1, the core-loop slice (region 1 only): done.** It exited on 2026-12-27 (`phase-1-exit-report.md`). One post-Phase-1 fix remains: the share bar's win marker (D53, `post-phase-1-share-bar-win-marker`).

**Phase 2, "through the first dimension": in scope now.** It covers the phase map's Phase 2 list, specified in the GDD v0.5 sections named below. Each feature serves a goal, and Phase 2 FRs trace to a feature here.

| Feature | What it adds | GDD section | Decisions | Epic | Goal |
|---|---|---|---|---|---|
| Regions 2 and 3 | High Street (Stand) and Seaside Promenade (Van) with their locations and rivals, items 5 to 8 and their level-1000 signature effects, the region tier-up, and the Phase 2 hand-made achievements | Locations and rival names; Items by region; Region tier-up; Meta-Progression | D38, D39 | P2-E1 | G1 |
| Dimension prestige | Ascend from the final location of region 3 (`dimensionUnlockRegion` = 3), the dimension-complete dialog and its confirmation, Dimension currency from Shares earned in the dimension, the Dimension tab and the dimensions-completed achievements | Ascend; Meta-Progression | D4, D40, D41, D52 | P2-E2 | G1 |
| Permanent tree and Auto-buy | Brand Recognition, Sleeping Partner, Long Weekend and Auto-buy, the `OFFLINE_RATE_MAX` clamp, and the dimension-2 and dimension-3 milestones shown as placeholders | Upgrade Trees; Automation Systems | D5, D42, D43 | P2-E3 | G1 |
| Twists | Vegan and Cut-throat, one picked at each Ascend, each lasting one dimension | Twist choice | D44 | P2-E4 | G1 |
| Condiment Timing and the Arcade | A second mini-game, the player's choice of mini-game on every reward route, and an Arcade tab for free play that pays nothing | Mini-games | D45, D46 | P2-E5 | G1 |
| Investor and rival spy | Two new customer types, in every region including region 1 | Customers | D47, D48, D52 | P2-E5 | G1 |
| Phase 2 harness | Each epic extends the harness for what it adds: the Phase 2 bot policy (Ascend, tree, twist, mini-game choice) and the Phase 2 targets | Balance harness | D50 | Every epic | G2 |
| Hosted test build and friends' playtest | The release deploy serving the Phase 2 config, the game version in Settings and Copy diagnostics, saves that load in every later build, and feedback through Copy diagnostics plus four questions | Platform-Specific Details | D49 | P2-E6 | G1, G3 |

## Success metrics

### Phase 2 (headline)

Each is due at the Phase 2 exit, which P2-E6 runs. No calendar date is set; the owner sets any date.

| # | Metric | Target | How measured, and who collects it |
|---|---|---|---|
| M5 | Wall-clock time from a new game to the Ascend unlock for a player who plays in sessions with long breaks | 86,400 to 172,800 s (1 to 2 days) on the `mixed` profile, seeds 1 to 5 **[ASSUMPTION A1]** | The balance harness `mixed` profile in the nightly run, collected by CI, and the Phase 2 exit run, recorded in the Phase 2 exit report by the P2-E6 build. The friends' playtest notes (M7) confirm it |
| M6 | The Phase 2 harness targets pass: the stall rule in regions 2 and 3, every region 2 and 3 location won by `idle` within `LOCATION_MAX_SECONDS`, the dividend band in each region's middle locations, dimension 2's region 1 within `DIM2_REGION1_RATIO` of dimension 1's for each twist, and each twist passing the stall rule through dimension 2's region 1 | Pass for `idle`, `active` and `baseline` on seeds 1 to 5, on nominal bounds; a `pass (tolerance)` needs an owner decision (D35) **[ASSUMPTION A1]** | The harness CLI as the `integration` check, collected by CI, and the Phase 2 exit run, recorded in the Phase 2 exit report |
| M7 | Friends who reach the Ascend unlock in the hosted Phase 2 build | At least 3 of the friends the owner invites (D10) | The owner, from the friends' Copy diagnostics (the save shows the dimension and region reached) and their answers to the four questions; the count goes in the Phase 2 exit report |
| M8 | The owner's verdict on G1 from the friends' playtest: is the loop fun, and does it last to the first dimension? | A verdict on each question, with the friends' answers summarised, recorded in the P2-E6 exit PR **[ASSUMPTION A2]** | The owner, from the four questions (D49); the P2-E6 build records it as the owner gives it |

**Counter-metrics (do not optimise):**

- **C1 Region 1 keeps its pace.** Phase 1's region-1 targets (M1 to M3) still pass on a new game in the Phase 2 config, with the investor and rival spy in play (D34, D50). This stops M5 being met by speeding up region 1 or by letting customers pay more.
- **C2 Offline never out-earns playing.** The effective offline rate stays at or below `OFFLINE_RATE_MAX` (1.0, D42). `mixed` includes 8-hour absences, so raising offline income is the cheapest way to move M5, and the seed rules it out.

### Phase 1 (met)

Kept as the record of the Phase 1 exit (2026-12-27). Results are in `phase-1-exit-report.md`.

| # | Metric | Target | Result |
|---|---|---|---|
| M1 | Time for an active player to win the first location | 5 to 15 min (10% tolerance) | Met: pass on nominal bounds, seeds 1 to 5 (exit verdict E1) |
| M2 | Time for an active player to complete region 1 | 1 to 3 h (10% tolerance) | Met: pass on nominal bounds (E1) |
| M3 | Harness targets pass: stall ratio, dividend band, `move-on-delay`, `location-attainable` | Pass for `idle`, `active` and `baseline` on seeds 1 to 5 | Met (E1, E2) |
| M4 | The owner completes a full playthrough of region 1 and rates the loop | One complete run with a checklist and a fun verdict | The owner reported the run done and "it seemed quite fun" (2026-12-28). The checklist was reported as a whole, not ticked, and the keyboard-only Sausage Catch run was not reported (E6) |

The GDD's Success Metrics section lists further supporting measures.

## Functional requirements

- **Phase 1:** FR1 to FR48 and FR37a, in the `epics.md` Requirements Inventory, each citing a GDD section and a goal above.
- **Phase 2:** numbered from FR49 by `bmad-create-epics-and-stories` from the GDD's Phase 2 sections. Each cites its GDD section, a feature in the Scope table and a goal. UX requirements come from the GDD and architecture section 16, as in Phase 1, since no UX document exists.

## Non-functional requirements

- **Accessibility:** WCAG 2.2 A and AA plus the adopted-by-default criteria, per `docs/standards/accessibility-web.md`. See NFR4 and NFR5 in `epics.md`. Phase 2 adds:
  - Condiment Timing plays with one key or one tap, announces each attempt's points and the final band, and slows under the Relaxed timing setting. Non-visual play is a recorded 1.1.1 exception, as for Sausage Catch (D37, D45).
  - Ascend asks for confirmation, listing what resets, what is kept and the payout, and can be cancelled (3.3.4, D40).
  - The twist choice is a modal dialog that moves focus in and returns it on cancel, and states each twist's effect in text (1.4.1, D40).
  - The tier-up and dimension-complete dialogs are announced and reachable by keyboard.
  - The Dimension and Arcade tabs get the same axe checks as every other tab.
- **Security:** OWASP ASVS 5.0.0 Level 2, per `docs/standards/security.md`. The architecture records which chapters apply (section 15). Phase 2 adds:
  - Save import validates every new field (dimension number, twist id, permanent-tree levels, Dimension currency, the Auto-buy switch) and rejects the whole import if any field fails.
  - The hosted build ships no debug panel and no secrets.
  - A friend's save loads in every later build through migrations, and an older build refuses a newer save (architecture 9.3). Every story that changes what a save holds bumps `SCHEMA_VERSION` as `AGENTS.md` sets out.
- **Privacy:** the game sends nothing (NFR8). The friends' feedback arrives by hand through a channel the owner chooses (D49). The repository is public, so friends' names, contact details and raw messages never go into the repository, PRs or CI output. Exit reports refer to friends as Friend A, Friend B and so on, and a diagnostics text is committed only after checking that it holds nothing personal. This follows the repository's data rules.
- **Performance:** NFR1 to NFR3 hold for the Phase 2 build. Long Weekend raises the offline cap from 8 h to as much as 24 h, so the NFR3 catch-up bound (under 1 s) applies at the largest cap the tree allows **[ASSUMPTION A3]**.
- Determinism, balance, testing, portability and language: NFR7 and NFR9 to NFR13 in `epics.md`, unchanged.

## Out of scope

- **Never (every phase):** backend, accounts, cloud saves, multiplayer, leaderboards, telemetry.
- **Deferred:** mobile, ads and real money (Phase 4); art and audio (Phase 5); challenge runs (Phase 6).
- **Not in Phase 2:** regions 4 and later, generated regions, Order Memory and the street performer (placeholders only), Phase 3 twists and generated twist combinations, rival scaling by dimension (D41), a "no twist" option, Auto-buy while offline or for Night Shift, Franchise and permanent-tree levels, and permanent-tree QoL unlocks other than Auto-buy (D43).

The GDD Out of Scope section is the full list.

## Open questions

None blocks the Phase 2 epics. Each names who answers it and when.

1. **Level-50 milestones felt weak** (owner, 2026-12-30). An owner decision before the P2-E1 stories, which add items 5 to 8 to the same list (`deferred-work.md`, owner: owner decision).
2. **D38 to D52 were accepted under the owner's standing instruction**, not reviewed one by one. Any can be overridden by a change request. The ones most worth checking are listed in PR #124.
3. **Playtest set-up:** how many friends to invite, how long the playtest runs, and the feedback channel. The owner sets these before P2-E6. M5 expects 1 to 2 days of play to reach the Ascend unlock, so the playtest window needs to be longer than that for M7 to be measurable.
4. **Phase 2 test design** finalises the D50 target values, seeds and tolerances behind M5 and M6, and whether the first-dimension target joins the per-PR profiles. Owner and test design, before the first Phase 2 story that adds a harness target.
5. **Trademark check on rival names** "before any release" (GDD open item 2). The owner decides before P2-E6 whether the hosted friends' build counts as a release.
6. **Phase 2 balance revisits** (GDD open item 6): Fish Friday's missing effect, Night Shift reachability, the nightly band design, whether Cut-throat is felt, and the tree prices against `DIM2_REGION1_RATIO`. Owned by the Phase 2 epics named there.

## Assumptions index

- **A1** (M5, M6): seeds 1 to 5 on nominal bounds, with D35's tolerance rule, as in Phase 1, until Phase 2 test design sets the values.
- **A2** (M8): the owner's verdict on G1's two questions is the headline qualitative measure. The four questions (D49) are its source, and no numeric threshold is set.
- **A3** (Performance): NFR3's catch-up bound applies at the largest offline cap the permanent tree allows.
- **GDD D38 to D52:** Phase 2 design decisions taken as the agent's recommendations under the owner's standing instruction (open question 2).
